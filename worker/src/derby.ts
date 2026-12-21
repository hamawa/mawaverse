// 경마공원: 마권 구매 · 결과 뽑기 · 환급. 시간표·배당·결과 계산·적중 판정은 화면과 같은 파일(src/shared/derby/*)을 쓴다.
//
// 2026-12-21 에 보안 규칙에서 옮겨 왔다. 그 전에는 결과를 미리 알 수 없게 하려고 관리자가 한 달에 한 번 "숨은 결과표"(raceSecret)를 올려 두고,
// 화면이 규칙에 24번 물어 결과를 알아냈다(규칙 11KB, 결과표를 잊으면 경주가 열리지 않았다). 지금은 마감 뒤에 여기서 난수로 뽑는다: 결과표가 없다.
// 자료의 모양은 그대로다 (화면은 읽기만 한다):
//   race/t/{경주}/{uid}/{00~99} = 마권 { t, s1, s2?, a, od }      race/u/{uid}/{경주} = { i 받을 것이 남았다 · s 산 금액 · c 장 수 · {00~99}: true 받은 마권 }
//   race/x/{경주} = { at, o, a, b, c, e } 결과 (o = 뽑은 7자리 숫자의 2진수 24자리 + 1·2·3착 + 일어난 일. 쇼가 이 숫자로 4착 아래를 그린다)
//   지갑의 kd 경주 · kb 마지막 마권 번호 · kt 그 경주에 산 금액 = 화면이 "이 경주에 얼마 샀나"를 바로 아는 칸 (전부터 있던 칸. 여기서만 쓴다)
//
//   derbyBuy    마권 사기 (여러 장을 한 번에). 발매 중인 경주인지·자리(공원·분점)·한도·코인을 보고, 배당은 여기서 적는다
//   derbyDraw   결과 뽑기: 마감이 지난 경주의 결과를 처음 청한 요청이 뽑는다 (조건부 쓰기라 한 번만). 이미 뽑혔으면 그 결과
//   derbySettle 환급: 결승(4:40)이 지난 경주의 내 마권을 한꺼번에 받는다. 결과가 아직 없으면 여기서 뽑는다
// 결과는 마감 전에는 어디에도 없고(뽑지 않았다), 마감 뒤에는 살 수 없다. 받은 마권은 장부(race/u)의 영수증을 조건부 쓰기로 먼저 적은 요청만 준다.
//
// 결과 계산(착순표·시나리오)을 그 자리에서 하면 요청 하나의 계산 시간 한도를 넘는다: 미리 계산해 둔 자료(derbydata.ts)를 쓴다 (src/shared/derby/pack.ts 머리말).
import HOLIDAYS from '../../holidays.json';
import HOURS from '../../hours.json';
import {
  DERBY_BET_TYPES, DERBY_CYCLE_MS, DERBY_FINISH_MS, DERBY_MAX_BRANCH, DERBY_MAX_PARK, DERBY_SALE_MS, DERBY_SECRET_BITS, DERBY_TICKETS_PER_RACE,
  cycleStart, derbyCanon, derbyResolve, parseDerbyDraw, raceNo, raceOdds, raceScheduled, ticketPayout, ticketRecord, ticketWins, useDerbyPack,
} from '../../src/shared/derby';
import type { DerbyBetType, DerbyDraw, DerbyLine, DerbyRes, RaceHours } from '../../src/shared/derby';
import { parseBreaks } from '../../src/shared/hours';
import { cached } from './cache';
import { attempt, gain, putBack, spent, takeCoins } from './coins';
import { ActionError } from './ctx';
import type { Action } from './ctx';
import { DERBY_PACK } from './derbydata';
import type { Db } from './rtdb';

useDerbyPack(DERBY_PACK);

const BREAKS = parseBreaks(HOURS.breaks);
const DRAW_BACK_RACES = 40 * (86400000 / DERBY_CYCLE_MS); // 이보다 오래된 경주의 결과는 청해도 뽑지 않는다 (내 마권이 있는 경주의 환급은 언제든 뽑는다)
const NN = /^[0-9][0-9]$/;

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const raceOf = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : NaN);

type Ticket = { t: DerbyBetType; s1: string; s2?: string; a: number; od: number };
const rankCh = (v: unknown): v is string => typeof v === 'string' && /^[0-7]$/.test(v);
// race/t/{경주}/{uid} → 마권들 (모양이 틀린 것은 버린다)
function ticketsOf(v: unknown): Record<string, Ticket> {
  const out: Record<string, Ticket> = {};
  for (const [nn, raw] of Object.entries(obj(v) || {})) {
    const t = obj(raw);
    if (!NN.test(nn) || !t || !DERBY_BET_TYPES.includes(t.t as DerbyBetType) || !rankCh(t.s1) || typeof t.a !== 'number' || typeof t.od !== 'number') continue;
    out[nn] = { t: t.t as DerbyBetType, s1: t.s1, ...(rankCh(t.s2) ? { s2: t.s2 } : {}), a: t.a, od: t.od };
  }
  return out;
}
const sumOf = (tk: Record<string, Ticket>): number => Object.values(tk).reduce((s, t) => s + t.a, 0);

/** 0 이상 k 미만의 고른 난수 (치우치는 값은 버리고 다시 뽑는다) */
function uniform(rand: () => number, k: number): number {
  const limit = Math.floor(0x100000000 / k) * k;
  for (;;) {
    const x = rand() >>> 0;
    if (x < limit) return x % k;
  }
}

// race/x/{경주} 에 적는 모양: o = 뽑은 숫자의 2진수 24자리 + 1·2·3착 + 일어난 일 (화면의 parseDerbyDraw 가 읽는다)
const drawValue = (at: number, digits: string, res: DerbyRes): Record<string, unknown> =>
  ({ at, o: Number(digits).toString(2).padStart(DERBY_SECRET_BITS, '0') + res.a + res.b + res.c + res.e, a: res.a, b: res.b, c: res.c, e: res.e });

/** 경주 n 의 결과: 있으면 그 결과, 없고 마감이 지났으면 뽑아서 적는다 (먼저 적은 요청의 것이 결과다). 마감 전이면 null */
export async function drawRace(db: Db, n: number, clock: () => number, rand: () => number): Promise<DerbyDraw | null> {
  if (clock() < cycleStart(n) + DERBY_SALE_MS) return null;
  const r = await db.cas<unknown>(`race/x/${n}`, (cur) => {
    const x = parseDerbyDraw(cur);
    if (x?.res) return { abort: cur };
    if (clock() < cycleStart(n) + DERBY_SALE_MS) return { abort: null };
    const digits = String(uniform(rand, 10_000_000)).padStart(7, '0');
    const value = drawValue(x ? x.at : clock(), digits, derbyResolve(n, digits).res);
    return { value, result: value };
  });
  return parseDerbyDraw(r.result);
}

// 그 사람이 살 수 있는 자리와 한도: 경마공원 맵에 있으면 공원, 광장의 경마분점 방(zone id casino)에 들어가 있으면 분점. 아니면 null
async function capOf(db: Db, uid: string, now: number): Promise<number | null> {
  const [me, max] = await Promise.all([db.get(`players/${uid}`), cached(db, 'config/raceMax', now)]);
  const p = obj(me), m = obj(max) || {};
  if (!p) return null;
  const num = (v: unknown, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : def);
  if (p.m === 'race-park') return num(m.park, DERBY_MAX_PARK);
  if ((p.m === undefined || p.m === 'main') && p.r === 'casino') return num(m.branch, DERBY_MAX_BRANCH);
  return null;
}

type BuyWhy = 'line' | 'coins' | 'cap' | 'full' | 'closed' | 'denied';
type BuyLine = { ok: true; nn: string; a: number; od: number } | { ok: false; why: BuyWhy };

/** 마권 사기. 보내는 값: n 경주 · lines [{ t, s1, s2, a }] (인기 순위). 돌려주는 값: res = 줄마다 { ok, nn, a, od } 또는 { ok: false, why } */
export const derbyBuy: Action = {
  async run(c) {
    const n = raceOf(c.body.n), raw = c.body.lines;
    if (!(n > 0) || !Array.isArray(raw) || !raw.length || raw.length > DERBY_TICKETS_PER_RACE) throw new ActionError('bad');
    const lines = raw.map((v) => {
      const l = obj(v);
      return l && typeof l.s1 === 'number' && typeof l.a === 'number' ? derbyCanon({ t: l.t, s1: l.s1, s2: typeof l.s2 === 'number' ? l.s2 : -1, a: l.a } as DerbyLine) : null;
    });
    const all = (why: BuyWhy): Record<string, unknown> => ({ res: lines.map((l): BuyLine => ({ ok: false, why: l ? why : 'line' })) });
    const open = (): boolean => { const t = c.clock(); return raceNo(t) === n && t - cycleStart(n) < DERBY_SALE_MS; };
    if (!open()) return all('closed');
    const T = `race/t/${n}/${c.uid}`, U = `race/u/${c.uid}/${n}`;
    const [hours, block, cap, mine, coins] = await Promise.all([
      cached(c.db, 'config/raceHours', c.now), cached(c.db, 'config/hoursBlock', c.now), capOf(c.db, c.uid, c.now), c.db.get(T), c.db.get(`wallet/${c.uid}/c`),
    ]);
    // 운영 시간(관리자 설정)이고 이용 시간 차단에 걸리지 않는 경주인가 (화면의 판정과 같은 함수)
    if (!raceScheduled(n, hours as RaceHours | null, { holidays: HOLIDAYS as Record<string, unknown>, hoursBlock: block === true, breaks: BREAKS })) return all('denied');
    if (cap === null) return all('denied');
    // 줄마다: 장 수 · 한도 · 코인이 남는 만큼만 받는다 (앞줄부터)
    const had = ticketsOf(mine);
    let count = Object.keys(obj(mine) || {}).length, total = sumOf(had), left = typeof coins === 'number' && Number.isFinite(coins) ? coins : 0, cost = 0;
    const res: BuyLine[] = [], take: { i: number; tk: NonNullable<(typeof lines)[number]>; od: number }[] = [];
    lines.forEach((tk, i) => {
      if (!tk) res.push({ ok: false, why: 'line' });
      else if (count >= DERBY_TICKETS_PER_RACE) res.push({ ok: false, why: 'full' });
      else if (total + tk.a > cap) res.push({ ok: false, why: 'cap' });
      else if (tk.a > left) res.push({ ok: false, why: 'coins' });
      else {
        const od = raceOdds(n, tk.t, tk.s1, tk.s2);
        res.push({ ok: true, nn: '', a: tk.a, od });
        take.push({ i, tk, od });
        count++; total += tk.a; left -= tk.a; cost += tk.a;
      }
    });
    if (!take.length) return { res };
    const failAll = (why: BuyWhy): Record<string, unknown> => { for (const x of take) res[x.i] = { ok: false, why }; return { res }; };
    // 받을 것이 남은 경주라는 표시를 먼저 켠다 (마권만 적히고 표시가 빠지면 환급을 찾지 못한다. 마권 없이 표시만 남은 것은 환급 때 내린다)
    const [paid] = await Promise.all([takeCoins(c.db, c.uid, cost), attempt(() => c.db.update({ [`${U}/i`]: true }))]);
    if (!paid) return failAll('coins');
    // 마권을 적는다: 내 마권 묶음을 조건부 쓰기로 (다른 탭·분점에서 같이 사도 번호가 겹치지 않고 한도를 넘지 않는다). 그 사이 마감됐으면 사지 않는다
    let wrote: { why: BuyWhy } | { last: string; s: number; n: number };
    try {
      wrote = (await c.db.cas<{ why: BuyWhy } | { last: string; s: number; n: number }>(T, (cur) => {
        if (!open()) return { abort: { why: 'closed' } };
        const now = obj(cur) || {}, at = Object.keys(now).length, s0 = sumOf(ticketsOf(now));
        if (at + take.length > DERBY_TICKETS_PER_RACE) return { abort: { why: 'full' } };
        if (s0 + cost > cap) return { abort: { why: 'cap' } };
        const next: Record<string, unknown> = { ...now };
        let last = '';
        take.forEach((x, k) => {
          last = String(at + k).padStart(2, '0');
          next[last] = { ...ticketRecord(x.tk, x.tk.a), od: x.od };
          res[x.i] = { ok: true, nn: last, a: x.tk.a, od: x.od };
        });
        return { value: next, result: { last, s: s0 + cost, n: at + take.length } };
      })).result;
    } catch (e) {
      await putBack(c.db, c.uid, cost);
      throw e;
    }
    if ('why' in wrote) {
      await putBack(c.db, c.uid, cost);
      return failAll(wrote.why);
    }
    // 장부의 합계와 화면이 보는 지갑 칸 (못 적어도 마권과 코인은 맞다: 화면의 표시만 늦는다)
    const done = wrote;
    await attempt(() => c.db.update({
      [`${U}/s`]: done.s, [`${U}/c`]: done.n, ...spent(c.uid, cost),
      [`wallet/${c.uid}/kd`]: String(n), [`wallet/${c.uid}/kb`]: done.last, [`wallet/${c.uid}/kt`]: done.s,
    })).catch(() => {});
    return { res };
  },
};

/** 결과 뽑기. 보내는 값: n 경주. 돌려주는 값: x = race/x/{n} 의 값 (마감 전이면 early 로 거절) */
export const derbyDraw: Action = {
  async run(c) {
    const n = raceOf(c.body.n), cur = raceNo(c.clock());
    if (!(n > 0) || n > cur || n < cur - DRAW_BACK_RACES) throw new ActionError('bad');
    const x = await drawRace(c.db, n, c.clock, c.rand);
    if (!x?.res || !x.digits) throw new ActionError('early');
    return { x: drawValue(x.at, x.digits, x.res) };
  },
};

/** 환급. 보내는 값: n 경주. 돌려주는 값: paid 받은 적중금 · tickets 이번에 받은 장 수 · pending 아직 못 받는 경주면 1 */
export const derbySettle: Action = {
  async run(c) {
    const n = raceOf(c.body.n);
    if (!(n > 0) || n > raceNo(c.clock())) throw new ActionError('bad');
    if (c.clock() < cycleStart(n) + DERBY_FINISH_MS) return { paid: 0, tickets: 0, pending: 1 }; // 결승 전에는 받지 않는다 (달리는 동안 결과를 미리 알게 된다)
    const U = `race/u/${c.uid}/${n}`;
    const tickets = ticketsOf(await c.db.get(`race/t/${n}/${c.uid}`));
    const keys = Object.keys(tickets).sort();
    if (!keys.length) {
      await c.db.update({ [`${U}/i`]: null }); // 마권 없이 표시만 남았다
      return { paid: 0, tickets: 0, pending: 0 };
    }
    const res = (await drawRace(c.db, n, c.clock, c.rand))?.res;
    if (!res) return { paid: 0, tickets: 0, pending: 1 };
    // 영수증을 먼저 적은 요청만 준다 (두 기기가 같이 청해도 한 번만 나간다). 다 받았으니 받을 것이 남았다는 표시도 내린다
    const r = await c.db.cas<{ before: Record<string, unknown>; fresh: string[] } | null>(U, (cur) => {
      const led = obj(cur) || {};
      const fresh = keys.filter((nn) => led[nn] !== true);
      if (!fresh.length && led.i !== true) return { abort: null };
      const next: Record<string, unknown> = { ...led };
      delete next.i;
      for (const nn of fresh) next[nn] = true;
      return { value: next, result: { before: led, fresh } };
    });
    if (!r.committed || !r.result) return { paid: 0, tickets: 0, pending: 0 };
    let pay = 0;
    for (const nn of r.result.fresh) {
      const t = tickets[nn];
      try { if (ticketWins(t, res)) pay += ticketPayout(t.a, t.od); } catch { /* 모양이 틀린 마권은 꽝으로 본다 */ }
    }
    if (pay > 0) {
      try {
        await attempt(() => c.db.update(gain(c.uid, pay)));
      } catch (e) {
        await c.db.put(U, r.result.before).catch(() => {}); // 못 줬다: 영수증을 되돌려 다음에 다시 받게 한다
        throw e;
      }
    }
    return { paid: pay, tickets: r.result.fresh.length, pending: 0 };
  },
};
