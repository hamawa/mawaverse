// 1:1 내기 (주사위 대결 · 낚시 내기). 숫자와 승패 계산은 화면과 같은 파일(src/shared/duel.ts)을 쓴다.
//
// 2026-12-21 에 보안 규칙에서 옮겨 왔다. 그 전에는 화면이 판돈을 내는 쓰기·수락하는 쓰기·받는 쓰기를 따로 보냈고,
// 지갑 규칙의 내기 갈래와 duel·duelInv 규칙이 서로를 대조했다. 지금은 화면이 "신청한다·수락한다·끝났다"만 보내고 여기서 고친다.
// 자료의 모양은 그대로다: duel/{id} 내기 · duelInv/{받는 사람} 초대. 화면은 읽기만 한다.
//   duelOpen   신청: 신청한 사람의 판돈을 빼고 내기와 초대를 만든다
//   duelAnswer 수락·거절: 수락이면 상대의 판돈을 빼고 수락 시각(acc)을 적는다. 주사위는 그 자리에서 승패를 정해(서버의 난수 r) 이긴 쪽에 준다.
//              거절이면 신청한 사람에게 바로 돌려준다
//   duelFish   낚시 내기 중: 내 최고 크기를 적는다. 크기는 화면이 정한 값이다(낚시와 같은 믿음. 그래서 낚시 내기의 판돈 한도가 낮다)
//   duelEnd    마무리: 수락 시간이 지났으면 돌려주고, 낚시 내기가 끝났으면 큰 쪽에 준다(같으면 둘 다 돌려준다)
// 화면이 마무리를 부르지 못해도(둘 다 나갔다) 예약 실행이 ops/duel/open 을 보고 마저 한다(sweepDuels). 하루 지난 내기도 거기서 지운다.
//
// 한 번만 줘야 하는 돈: 내기 노드를 조건부 쓰기로 "끝났다(paid)"로 바꾼 요청만 돈을 준다. 두 요청이 같이 와도(두 사람의 화면 · 예약 실행) 한 번만 나간다.
// 판돈을 뺀 뒤에 내기 쪽 쓰기가 안 되면 뺀 돈을 도로 넣는다.
import { DUEL_ACCEPT_GRACE_MS, DUEL_ACCEPT_MS, DUEL_FISH_GRACE_MS, DUEL_FISH_MS, DUEL_KEEP_MS, DUEL_MIN, DUEL_STEP, duelExpired, duelFee, duelMaxStake, duelPayout, duelWinner, fishDuelClosed, fishDuelWinner } from '../../src/shared/duel';
import type { Duel } from '../../src/shared/duel';
import { cached } from './cache';
import { attempt, gain, putBack, spent, takeCoins } from './coins';
import { ActionError } from './ctx';
import type { Action, Ctx } from './ctx';
import type { Db } from './rtdb';
import { maxBet, seedOf } from './slots';

/** 서버만 보는 색인 (규칙에 없는 경로). open/{id} = 다시 볼 시각 · done/{id} = 끝난 시각 */
export const DUEL_OPS = 'ops/duel';
const openPath = (id: string): string => `${DUEL_OPS}/open/${id}`;
const donePath = (id: string): string => `${DUEL_OPS}/done/${id}`;

const KEY = /^[A-Za-z0-9_-]{1,64}$/;      // uid · 내기 id (경로에 들어간다)
const INVITE_HOLD_MS = 30000;              // 초대를 받은 사람에게는 이만큼 지나야 다른 초대를 보낼 수 있다
const ACCEPT_UNTIL_MS = DUEL_ACCEPT_MS + DUEL_ACCEPT_GRACE_MS;
const FISH_UNTIL_MS = DUEL_FISH_MS + DUEL_FISH_GRACE_MS;
const SIZE_MAX = 99999;
const SWEEP_MAX = 20;

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const nick = (v: unknown): string => (typeof v === 'string' && v ? v.slice(0, 20) : '?');
const duelOf = (v: unknown): Duel | null => {
  const d = obj(v);
  return d && typeof d.a === 'string' && typeof d.b === 'string' && typeof d.s === 'number' && typeof d.o === 'number' ? (d as unknown as Duel) : null;
};

/** 수수료 % (config/duelFee. 숫자면 그대로 쓴다: 화면도 같은 값을 그대로 써서 안내 금액이 맞는다). 포커도 같은 값을 쓴다 */
export async function feeOf(db: Db, now: number): Promise<number> {
  const raw = await cached(db, 'config/duelFee', now);
  return duelFee(typeof raw === 'number' ? raw : null);
}
/** 이긴 사람이 받는 돈 (설정이 이상해도 음수·소수가 나가지 않게) */
const payOf = (stake: number, fee: number): number => {
  const p = Math.floor(duelPayout(stake, fee));
  return Number.isSafeInteger(p) && p > 0 ? p : 0;
};
/** 새 노드의 id: 만든 시각 + 난수 (경로에 쓸 수 있는 글자만) */
export const makeId = (c: Ctx, head = 'd'): string => `${head}${c.clock().toString(36)}${(c.rand() >>> 0).toString(36).padStart(7, '0')}`;

export type DuelEnd = 'wait' | 'done' | 'gone' | 'back' | 'a' | 'b' | 'tie';

/**
 * 끝낼 수 있으면 끝내고 돈을 준다. by 를 주면 그 사람이 낀 내기일 때만.
 *   wait 아직 때가 아니다 · done 이미 끝났다 · gone 없는 내기 · back 수락되지 않아 돌려줬다 · a/b 그쪽이 이겼다 · tie 비겨서 둘 다 돌려줬다
 */
export async function settleDuel(db: Db, id: string, clock: () => number, fee: number, by?: string): Promise<DuelEnd> {
  const r = await db.cas<{ end: DuelEnd; d?: Duel }>(`duel/${id}`, (cur) => {
    const d = duelOf(cur);
    if (!d || (by && d.a !== by && d.b !== by)) return { abort: { end: 'gone' } };
    if (d.paid) return { abort: { end: 'done' } };
    const now = clock();
    if (!d.acc) {
      if (!d.no && !duelExpired(d, now)) return { abort: { end: 'wait' } };
      return { value: { ...d, paid: true }, result: { end: 'back', d } };
    }
    if (d.k === 'fish') {
      if (!fishDuelClosed(d, now)) return { abort: { end: 'wait' } };
      const w = fishDuelWinner(d);
      return { value: w === 'tie' ? { ...d, paid: true, ra: true, rb: true } : { ...d, paid: true }, result: { end: w, d } };
    }
    // 주사위인데 끝났다는 표시가 없다: 옮기기 전의 방식으로 수락된 내기 (그때는 이긴 사람의 화면이 따로 받았다)
    return { value: { ...d, paid: true }, result: { end: duelWinner(typeof d.r === 'number' ? d.r : d.acc), d } };
  });
  const { end, d } = r.result;
  if (!r.committed || !d) return end;
  const upd: Record<string, unknown> = { [openPath(id)]: null, [donePath(id)]: clock() };
  if (end === 'back') Object.assign(upd, gain(d.a, d.s));
  else if (end === 'tie') Object.assign(upd, d.ra ? {} : gain(d.a, d.s), d.rb ? {} : gain(d.b, d.s)); // 옮기기 전에 한쪽이 이미 돌려받았으면 그쪽은 뺀다
  else if (end === 'a' || end === 'b') Object.assign(upd, gain(end === 'a' ? d.a : d.b, payOf(d.s, fee)));
  try {
    await attempt(() => db.update(upd));
  } catch (e) {
    await db.put(`duel/${id}`, d).catch(() => {}); // 돈을 못 줬다: 끝났다는 표시를 되돌려 다음에 다시 하게 한다
    throw e;
  }
  return end;
}

/** 신청. 보내는 값: to 상대 uid · k 'dice'|'fish' · s 판돈. 돌려주는 값: id */
export const duelOpen: Action = {
  async run(c) {
    const to = c.body.to, k = c.body.k, s = c.body.s;
    if (typeof to !== 'string' || !KEY.test(to) || to === c.uid) throw new ActionError('bad');
    if (k !== 'dice' && k !== 'fish') throw new ActionError('bad');
    if (typeof s !== 'number' || !Number.isSafeInteger(s) || s < DUEL_MIN || s % DUEL_STEP !== 0) throw new ActionError('bad');
    const [themRaw, meRaw, invRaw, max] = await Promise.all([c.db.get(`players/${to}`), c.db.get(`players/${c.uid}`), c.db.get(`duelInv/${to}`), maxBet(c)]);
    if (s > duelMaxStake(k, max)) throw new ActionError('max');
    const them = obj(themRaw), me = obj(meRaw), inv = obj(invRaw);
    if (!me) throw new ActionError('away');            // 내 접속 표시가 없다
    if (!them) throw new ActionError('gone');          // 상대가 접속해 있지 않다
    if (me.r || them.r) throw new ActionError('room'); // 방 안에서는 신청하지도 받지도 않는다
    if (them.nd === true) throw new ActionError('nodu');
    if (inv && typeof inv.t === 'number' && inv.t > c.clock() - INVITE_HOLD_MS) throw new ActionError('taken'); // 상대가 다른 신청을 받는 중
    if (!(await takeCoins(c.db, c.uid, s))) throw new ActionError('coins');
    const id = makeId(c), t = c.clock(), an = nick(me.n), bn = nick(them.n);
    try {
      await attempt(() => c.db.update({
        [`duel/${id}`]: { a: c.uid, b: to, an, bn, k, s, o: t },
        [`duelInv/${to}`]: { id, f: c.uid, fn: an, s, k, t },
        [openPath(id)]: t + ACCEPT_UNTIL_MS,
        ...spent(c.uid, s),
      }));
    } catch (e) {
      await putBack(c.db, c.uid, s);
      throw e;
    }
    return { id };
  },
};

/** 수락·거절 (받은 사람만). 보내는 값: id · yes. 돌려주는 값: 수락이면 acc 수락 시각, 주사위면 r 결과를 정한 값도 */
export const duelAnswer: Action = {
  async run(c) {
    const id = c.body.id, yes = c.body.yes;
    if (typeof id !== 'string' || !KEY.test(id) || typeof yes !== 'boolean') throw new ActionError('bad');
    const [raw, invRaw, fee] = await Promise.all([c.db.get(`duel/${id}`), c.db.get(`duelInv/${c.uid}`), feeOf(c.db, c.now)]);
    const d = duelOf(raw);
    if (!d || d.b !== c.uid) throw new ActionError('bad');
    const clearInv: Record<string, unknown> = obj(invRaw)?.id === id ? { [`duelInv/${c.uid}`]: null } : {};

    if (!yes) {
      const r = await c.db.cas<boolean>(`duel/${id}`, (cur) => {
        const x = duelOf(cur);
        return !x || x.acc || x.no || x.paid ? { abort: false } : { value: { ...x, no: true, paid: true }, result: true };
      });
      if (r.committed) await attempt(() => c.db.update({ ...clearInv, [openPath(id)]: null, [donePath(id)]: c.clock(), ...gain(d.a, d.s) }));
      else if (Object.keys(clearInv).length) await c.db.update(clearInv);
      return {};
    }

    if (d.acc || d.no || d.paid || c.clock() > d.o + ACCEPT_UNTIL_MS) throw new ActionError('late');
    if (!(await takeCoins(c.db, c.uid, d.s))) throw new ActionError('coins');
    const seed = seedOf(c.rand);
    let acc = 0;
    try {
      const r = await c.db.cas<number>(`duel/${id}`, (cur) => {
        const x = duelOf(cur), t = c.clock();
        if (!x || x.acc || x.no || x.paid || t > x.o + ACCEPT_UNTIL_MS) return { abort: 0 };
        return x.k === 'fish' ? { value: { ...x, acc: t }, result: t } : { value: { ...x, acc: t, r: seed, paid: true }, result: t };
      });
      acc = r.committed ? r.result : 0;
    } catch (e) {
      await putBack(c.db, c.uid, d.s);
      throw e;
    }
    if (!acc) {
      await putBack(c.db, c.uid, d.s);
      throw new ActionError('late');
    }
    const upd: Record<string, unknown> = { ...clearInv, ...spent(c.uid, d.s) };
    if (d.k === 'fish') upd[openPath(id)] = acc + FISH_UNTIL_MS;
    else Object.assign(upd, gain(duelWinner(seed) === 'a' ? d.a : d.b, payOf(d.s, fee)), { [openPath(id)]: null, [donePath(id)]: acc });
    await attempt(() => c.db.update(upd));
    return d.k === 'fish' ? { acc } : { acc, r: seed };
  },
};

/** 낚시 내기 중에 내 최고 크기를 적는다. 보내는 값: id · z 크기 */
export const duelFish: Action = {
  async run(c) {
    const id = c.body.id, z = c.body.z;
    if (typeof id !== 'string' || !KEY.test(id) || typeof z !== 'number' || !(z > 0) || z > SIZE_MAX) throw new ActionError('bad');
    const d = duelOf(await c.db.get(`duel/${id}`));
    if (!d) throw new ActionError('bad');
    const key = d.a === c.uid ? 'fa' : d.b === c.uid ? 'fb' : null;
    if (!key) throw new ActionError('bad');
    if (d.k !== 'fish' || typeof d.acc !== 'number' || d.paid || c.clock() > d.acc + FISH_UNTIL_MS) throw new ActionError('late');
    await c.db.cas<boolean>(`duel/${id}/${key}`, (cur) => (typeof cur === 'number' && cur >= z ? { abort: false } : { value: z, result: true }));
    return {};
  },
};

/** 마무리 (낀 사람만). 보내는 값: id. 돌려주는 값: end (settleDuel 의 결과) */
export const duelEnd: Action = {
  async run(c) {
    const id = c.body.id;
    if (typeof id !== 'string' || !KEY.test(id)) throw new ActionError('bad');
    return { end: await settleDuel(c.db, id, c.clock, await feeOf(c.db, c.now), c.uid) };
  },
};

/** 예약 실행: 화면이 마무리하지 못한 내기를 끝내고, 끝난 지 하루 지난 내기를 지운다 */
export async function sweepDuels(db: Db, clock: () => number): Promise<{ settled: number; removed: number }> {
  const ops = obj(await db.get(DUEL_OPS));
  if (!ops) return { settled: 0, removed: 0 };
  const now = clock();
  const pick = (m: unknown, late: (t: number) => boolean): string[] =>
    Object.entries(obj(m) || {}).filter(([id, t]) => KEY.test(id) && typeof t === 'number' && late(t)).map(([id]) => id).slice(0, SWEEP_MAX);
  let settled = 0;
  const due = pick(ops.open, (t) => now > t);
  if (due.length) {
    const fee = await feeOf(db, now);
    for (const id of due) {
      const end = await settleDuel(db, id, clock, fee);
      if (end === 'done' || end === 'gone') await db.update({ [openPath(id)]: null });
      if (end !== 'wait') settled++;
    }
  }
  const old = pick(ops.done, (t) => now > t + DUEL_KEEP_MS);
  if (old.length) {
    const upd: Record<string, unknown> = {};
    for (const id of old) {
      upd[`duel/${id}`] = null;
      upd[donePath(id)] = null;
    }
    await db.update(upd);
  }
  return { settled, removed: old.length };
}
