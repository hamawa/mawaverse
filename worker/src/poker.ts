// 인디언 포커. 숫자·카드·정산 계산은 화면과 같은 파일(src/shared/poker.ts)을 쓴다.
//
// 2026-12-21 에 보안 규칙에서 옮겨 왔다. 그 전에는 "상대가 내 카드 칸에 서버 시각을 적고, 규칙이 그 칸을 주인만 못 읽게 막는" 방식으로 카드를 숨겼고,
// 판의 모든 변화(열기·참가·베팅·공개·정산)를 규칙이 경우마다 대조했다(규칙 20KB). 지금은 화면이 "연다·들어간다·콜·레이즈·다이"만 보내고 여기서 고친다.
// 자료의 모양은 그대로다: pkt/{테이블}/hid 지금 판 · pkh/{판} 판 · pkc/{판}/{자리}/at 카드를 정하는 값. 화면은 읽기만 한다.
// 카드를 숨기는 것은 여전히 읽기 규칙이다(pkc 는 그 자리의 주인만 못 읽는다. 공개·종료 뒤에는 모두 읽는다): 카드는 서버의 난수로 여기서 적는다.
//   pokerOpen  판 열기: 참가비를 빼고 판을 만들어 테이블에 올린다
//   pokerJoin  참가: 참가비를 빼고, 두 장을 나누고, 베팅을 시작한다 (나중에 들어온 쪽이 먼저)
//   pokerAct   cancel 기다리던 판 취소 · fold 다이 · call 체크/콜(모자라면 가진 만큼 올인) · raise 레이즈 · time 시간 초과 처리
// 판이 끝나는 순간(다이·공개·시간 초과·취소) 두 사람의 몫을 그 자리에서 준다: 판을 조건부 쓰기로 "끝났다(done · xa · xb)"로 바꾼 요청만 준다.
// 화면이 시간 초과를 청하지 못해도(둘 다 나갔다) 예약 실행이 ops/poker/open 을 보고 끝낸다(sweepPoker). 하루 지난 판도 거기서 지운다.
import { POKER_ANTES, POKER_DEAL_LIMIT_MS, POKER_KEEP_MS, POKER_TABLES, POKER_TABLE_STALE_MS, POKER_TURN_GRACE_MS, POKER_TURN_MS, otherSide, pokerCard, pokerOptions, pokerPayout, pokerWinner, putOf, sideOf } from '../../src/shared/poker';
import type { PokerHand, Side } from '../../src/shared/poker';
import { attempt, coinPath, gain, putBack, spent, takeCoins } from './coins';
import { ActionError } from './ctx';
import type { Action } from './ctx';
import { feeOf, makeId } from './duel';
import { increment } from './rtdb';
import type { Db } from './rtdb';
import { seedOf } from './slots';

/** 서버만 보는 색인 (규칙에 없는 경로). open/{판} = 다시 볼 시각 · done/{판} = 끝난 시각 */
export const POKER_OPS = 'ops/poker';
const openPath = (hid: string): string => `${POKER_OPS}/open/${hid}`;
const donePath = (hid: string): string => `${POKER_OPS}/done/${hid}`;

const KEY = /^[A-Za-z0-9_-]{1,64}$/;
const GONE_MS = 3000;       // 차례인 사람이 접속해 있지 않으면 이만큼만 기다린다
const SWEEP_AFTER_MS = 60000;
const SWEEP_MAX = 20;

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const nick = (v: unknown): string => (typeof v === 'string' && v ? v.slice(0, 20) : '?');
const handOf = (v: unknown): PokerHand | null => {
  const h = obj(v);
  return h && typeof h.a === 'string' && typeof h.A === 'number' && typeof h.pa === 'number' && typeof h.pb === 'number' && typeof h.st === 'string' && typeof h.o === 'number' ? (h as unknown as PokerHand) : null;
};
const live = (h: PokerHand | null): h is PokerHand => !!h && h.st !== 'done';
const cardOf = (v: unknown): number | null => { const at = obj(v)?.at; return typeof at === 'number' ? pokerCard(at) : null; };

type Verdict = { w: Side | 'tie' | 'void'; why: string; patch?: Partial<PokerHand> };

/**
 * 판을 끝낸다: decide 가 결과를 주면 판을 done 으로 바꾸고 두 사람의 몫을 준다. 이미 끝났거나 decide 가 null 이면 아무것도 하지 않는다.
 * 돌려주는 값: 끝낸 뒤의 판 (끝내지 못했으면 null)
 */
async function finish(db: Db, hid: string, clock: () => number, fee: number, decide: (h: PokerHand, now: number) => Verdict | null): Promise<PokerHand | null> {
  const r = await db.cas<{ before: PokerHand; after: PokerHand } | null>(`pkh/${hid}`, (cur) => {
    const h = handOf(cur);
    if (!live(h)) return { abort: null };
    const v = decide(h, clock());
    if (!v) return { abort: null };
    const after: PokerHand = { ...h, ...(v.patch || {}), st: 'done', w: v.w, why: v.why, xa: true, xb: true };
    return { value: after, result: { before: h, after } };
  });
  if (!r.committed || !r.result) return null;
  const { before, after } = r.result;
  const pay = (s: Side): number => { const p = Math.floor(pokerPayout(after, s, fee)); return Number.isSafeInteger(p) && p > 0 ? p : 0; };
  const upd: Record<string, unknown> = { [openPath(hid)]: null, [donePath(hid)]: clock(), ...gain(after.a, pay('a')) };
  if (after.b) Object.assign(upd, gain(after.b, pay('b')));
  try {
    await attempt(() => db.update(upd));
  } catch (e) {
    await db.put(`pkh/${hid}`, before).catch(() => {}); // 돈을 못 줬다: 판을 되돌려 다음에 다시 끝내게 한다
    throw e;
  }
  return after;
}

/** 내가 낀, 아직 안 끝난 판이 테이블에 있나 (except: 이 판은 빼고) */
function busyIn(hands: (PokerHand | null)[], uid: string): boolean {
  return hands.some((h) => live(h) && !!sideOf(h, uid));
}
async function tableHands(db: Db, tables: unknown): Promise<Record<string, { hid: string | null; hand: PokerHand | null }>> {
  const T = obj(tables) || {};
  const out: Record<string, { hid: string | null; hand: PokerHand | null }> = {};
  await Promise.all(POKER_TABLES.map(async (t) => {
    const hid = obj(T[t])?.hid;
    out[t] = typeof hid === 'string' && KEY.test(hid) ? { hid, hand: handOf(await db.get(`pkh/${hid}`)) } : { hid: null, hand: null };
  }));
  return out;
}

/** 판 열기. 보내는 값: t 테이블 · A 참가비. 돌려주는 값: h 판 id */
export const pokerOpen: Action = {
  async run(c) {
    const t = c.body.t, A = c.body.A;
    if (typeof t !== 'string' || !(POKER_TABLES as readonly string[]).includes(t)) throw new ActionError('bad');
    if (typeof A !== 'number' || !(POKER_ANTES as readonly number[]).includes(A)) throw new ActionError('bad');
    const [tables, me] = await Promise.all([c.db.get('pkt').then((v) => tableHands(c.db, v)), c.db.get(`players/${c.uid}`)]);
    if (!obj(me)) throw new ActionError('away');
    if (busyIn(Object.values(tables).map((x) => x.hand), c.uid)) throw new ActionError('busy');
    const seat = tables[t];
    if (live(seat.hand) && seat.hand.o >= c.clock() - POKER_TABLE_STALE_MS) throw new ActionError('taken'); // 그 테이블에서 판이 돌고 있다
    if (!(await takeCoins(c.db, c.uid, A))) throw new ActionError('coins');
    const hid = makeId(c, 'p'), now = c.clock();
    const hand: PokerHand = { t, A, a: c.uid, an: nick(obj(me)!.n), pa: A, pb: 0, st: 'wait', o: now };
    try {
      await attempt(() => c.db.update({ [`pkh/${hid}`]: hand, [openPath(hid)]: now + SWEEP_AFTER_MS, ...spent(c.uid, A) }));
    } catch (e) {
      await putBack(c.db, c.uid, A);
      throw e;
    }
    // 테이블에 올린다: 내가 본 뒤로 그 테이블이 바뀌지 않았을 때만 (둘이 같이 열면 하나만 올라간다)
    const up = await c.db.cas<boolean>(`pkt/${t}`, (cur) => ((obj(cur)?.hid ?? null) === seat.hid ? { value: { hid }, result: true } : { abort: false }));
    if (!up.committed) {
      await attempt(() => c.db.update({ [`pkh/${hid}`]: null, [openPath(hid)]: null, [coinPath(c.uid)]: increment(A), [`wallet/${c.uid}/sp`]: increment(-A) }));
      throw new ActionError('taken');
    }
    return { h: hid };
  },
};

/** 참가. 보내는 값: h 판 id */
export const pokerJoin: Action = {
  async run(c) {
    const hid = c.body.h;
    if (typeof hid !== 'string' || !KEY.test(hid)) throw new ActionError('bad');
    const [raw, tables, me] = await Promise.all([c.db.get(`pkh/${hid}`), c.db.get('pkt').then((v) => tableHands(c.db, v)), c.db.get(`players/${c.uid}`)]);
    const seen = handOf(raw);
    if (!obj(me)) throw new ActionError('away');
    if (!seen || seen.st !== 'wait') throw new ActionError('taken');
    if (seen.a === c.uid) throw new ActionError('bad');
    if (busyIn(Object.values(tables).map((x) => x.hand), c.uid)) throw new ActionError('busy');
    const A = seen.A;
    if (!(await takeCoins(c.db, c.uid, A))) throw new ActionError('coins');
    let sat = false;
    try {
      sat = (await c.db.cas<boolean>(`pkh/${hid}`, (cur) => {
        const h = handOf(cur);
        return h && h.st === 'wait' && !h.b ? { value: { ...h, st: 'deal', b: c.uid, bn: nick(obj(me)!.n), pb: h.A, tj: c.clock() }, result: true } : { abort: false };
      })).committed;
    } catch (e) {
      await putBack(c.db, c.uid, A);
      throw e;
    }
    if (!sat) {
      await putBack(c.db, c.uid, A);
      throw new ActionError('taken'); // 그새 다른 사람이 들어갔거나 취소됐다
    }
    // 자리를 잡은 요청만 카드를 나눈다 (카드가 판 도중에 다시 적히지 않게). 그 다음 베팅을 시작한다: 나중에 들어온 쪽(b)이 먼저
    await attempt(() => c.db.update({ [`pkc/${hid}/a`]: { at: seedOf(c.rand) }, [`pkc/${hid}/b`]: { at: seedOf(c.rand) }, ...spent(c.uid, A) }));
    await c.db.cas<boolean>(`pkh/${hid}`, (cur) => {
      const h = handOf(cur);
      return h && h.st === 'deal' ? { value: { ...h, st: 'bet', turn: 'b', n: 0, ta: c.clock() }, result: true } : { abort: false };
    });
    return {};
  },
};

// 내가 본 판과 지금 판의 베팅 상태가 같은가 (그 사이에 다른 요청이 판을 바꿨으면 내 요청은 무효다)
const sameBet = (x: PokerHand | null, h: PokerHand): x is PokerHand => !!x && x.st === 'bet' && x.turn === h.turn && (x.n || 0) === (h.n || 0) && x.pa === h.pa && x.pb === h.pb;

/** 판에서 하는 일. 보내는 값: h 판 id · k 'cancel'|'fold'|'call'|'raise'|'time' · by 레이즈 폭 */
export const pokerAct: Action = {
  async run(c) {
    const hid = c.body.h, k = c.body.k;
    if (typeof hid !== 'string' || !KEY.test(hid)) throw new ActionError('bad');
    if (k !== 'cancel' && k !== 'fold' && k !== 'call' && k !== 'raise' && k !== 'time') throw new ActionError('bad');
    const [raw, fee] = await Promise.all([c.db.get(`pkh/${hid}`), feeOf(c.db, c.now)]);
    const h = handOf(raw);
    const side = h ? sideOf(h, c.uid) : null;
    if (!h || !side) throw new ActionError('bad');
    if (h.st === 'done') throw new ActionError('late');
    const end = async (decide: (x: PokerHand, now: number) => Verdict | null): Promise<Record<string, unknown>> => {
      if (!(await finish(c.db, hid, c.clock, fee, decide))) throw new ActionError('late');
      return { done: true };
    };

    if (k === 'cancel') return end((x) => (x.st === 'wait' && x.a === c.uid ? { w: 'void', why: 'cancel' } : null));
    if (k === 'fold') return end((x) => (x.st === 'deal' || x.st === 'bet' ? { w: otherSide(side), why: 'fold' } : null));

    if (k === 'time') {
      // 차례인 사람이 접속해 있지 않으면 오래 기다리지 않는다 (판을 고치기 전에 한 번 본다)
      const turnUid = h.st === 'bet' && h.turn && h.turn !== side ? (h.turn === 'a' ? h.a : h.b) : null;
      const gone = turnUid ? !obj(await c.db.get(`players/${turnUid}`)) : false;
      return end((x, now) => {
        if (x.st === 'deal') return typeof x.tj === 'number' && now > x.tj + POKER_DEAL_LIMIT_MS ? { w: 'void', why: 'deal' } : null;
        if (x.st !== 'bet' || !x.turn || typeof x.ta !== 'number') return null;
        if (x.turn === side) return now > x.ta + POKER_TURN_MS ? { w: otherSide(side), why: 'time' } : null;
        return now > x.ta + POKER_TURN_MS + POKER_TURN_GRACE_MS || (gone && now > x.ta + GONE_MS) ? { w: side, why: 'time' } : null;
      });
    }

    if (h.st !== 'bet' || h.turn !== side) throw new ActionError('late');
    const mine = putOf(h, side), theirs = putOf(h, otherSide(side)), need = Math.max(0, theirs - mine);
    const pKey = side === 'a' ? 'pa' : 'pb';

    if (k === 'call') {
      if (need === 0 && (h.n || 0) === 0) {
        // 첫 차례의 체크: 차례만 넘긴다
        const r = await c.db.cas<boolean>(`pkh/${hid}`, (cur) => {
          const x = handOf(cur);
          return sameBet(x, h) ? { value: { ...x, turn: otherSide(side), n: 1, ta: c.clock() }, result: true } : { abort: false };
        });
        if (!r.committed) throw new ActionError('late');
        return {};
      }
      // 체크(둘째 차례부터) 또는 콜: 카드를 공개하고 끝낸다. 콜은 모자라면 가진 만큼만 낸다(올인)
      const cards = obj(await c.db.get(`pkc/${hid}`));
      const ca = cardOf(cards?.a), cb = cardOf(cards?.b);
      if (ca === null || cb === null) throw new ActionError('late');
      let took = 0;
      if (need > 0) {
        took = (await c.db.cas<number>(coinPath(c.uid), (cur) => {
          const have = typeof cur === 'number' && Number.isFinite(cur) && cur > 0 ? Math.floor(cur) : 0, t = Math.min(need, have);
          return t > 0 ? { value: (cur as number) - t, result: t } : { abort: 0 };
        })).result;
      }
      let after: PokerHand | null = null;
      try {
        after = await finish(c.db, hid, c.clock, fee, (x) => (sameBet(x, h) ? { w: pokerWinner(ca, cb), why: 'show', patch: { [pKey]: mine + took } } : null));
      } catch (e) {
        if (took) await putBack(c.db, c.uid, took);
        throw e;
      }
      if (!after) {
        if (took) await putBack(c.db, c.uid, took);
        throw new ActionError('late');
      }
      if (took) c.defer(attempt(() => c.db.update(spent(c.uid, took))));
      return { done: true };
    }

    // 레이즈: 상대가 건 돈보다 by 만큼 더
    const by = c.body.by;
    if (typeof by !== 'number' || !Number.isSafeInteger(by) || by <= 0 || by % h.A !== 0) throw new ActionError('bad');
    const have = await c.db.get(coinPath(c.uid));
    if (by > pokerOptions(h, side, typeof have === 'number' ? have : 0).maxRaise) throw new ActionError('bad');
    const target = theirs + by, add = target - mine;
    if (!(await takeCoins(c.db, c.uid, add))) throw new ActionError('coins');
    let ok = false;
    try {
      ok = (await c.db.cas<boolean>(`pkh/${hid}`, (cur) => {
        const x = handOf(cur);
        return sameBet(x, h) ? { value: { ...x, [pKey]: target, turn: otherSide(side), n: (x.n || 0) + 1, ta: c.clock() }, result: true } : { abort: false };
      })).committed;
    } catch (e) {
      await putBack(c.db, c.uid, add);
      throw e;
    }
    if (!ok) {
      await putBack(c.db, c.uid, add);
      throw new ActionError('late');
    }
    c.defer(attempt(() => c.db.update(spent(c.uid, add))));
    return {};
  },
};

/** 예약 실행: 둘 다 나가 멈춘 판을 끝내고(취소·시간 초과), 끝난 지 하루 지난 판과 그 카드를 지운다 */
export async function sweepPoker(db: Db, clock: () => number): Promise<{ ended: number; removed: number }> {
  const ops = obj(await db.get(POKER_OPS));
  if (!ops) return { ended: 0, removed: 0 };
  const now = clock();
  const pick = (m: unknown, late: (t: number) => boolean): string[] =>
    Object.entries(obj(m) || {}).filter(([id, t]) => KEY.test(id) && typeof t === 'number' && late(t)).map(([id]) => id).slice(0, SWEEP_MAX);
  let ended = 0;
  const due = pick(ops.open, (t) => now > t);
  if (due.length) {
    const fee = await feeOf(db, now);
    for (const hid of due) {
      const h = handOf(await db.get(`pkh/${hid}`));
      if (!live(h)) { await db.update({ [openPath(hid)]: null }); continue; }
      // 기다리는 판: 연 사람이 접속해 있지 않거나 15분이 지났으면 취소한다
      const ownerGone = h.st === 'wait' ? !obj(await db.get(`players/${h.a}`)) : false;
      const after = await finish(db, hid, clock, fee, (x, t) => {
        if (x.st === 'wait') return ownerGone || t > x.o + POKER_TABLE_STALE_MS ? { w: 'void', why: 'cancel' } : null;
        if (x.st === 'deal') return typeof x.tj === 'number' && t > x.tj + POKER_DEAL_LIMIT_MS ? { w: 'void', why: 'deal' } : null;
        if (x.st === 'bet' && x.turn && typeof x.ta === 'number') return t > x.ta + POKER_TURN_MS + POKER_TURN_GRACE_MS ? { w: otherSide(x.turn), why: 'time' } : null;
        // 옮기기 전의 방식으로 공개(show)에서 멈춘 판 등: 15분이 지났으면 취소로 끝낸다 (각자 건 돈을 돌려받는다)
        return t > x.o + POKER_TABLE_STALE_MS ? { w: 'void', why: 'cancel' } : null;
      });
      if (after) ended++;
    }
  }
  const old = pick(ops.done, (t) => now > t + POKER_KEEP_MS);
  if (old.length) {
    const upd: Record<string, unknown> = {};
    for (const hid of old) {
      upd[`pkh/${hid}`] = null;
      upd[`pkc/${hid}`] = null;
      upd[donePath(hid)] = null;
    }
    await db.update(upd);
  }
  return { ended, removed: old.length };
}
