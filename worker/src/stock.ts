// 거래소: 가격 굴리기와 사고팔기. 숫자와 식은 화면과 같은 파일(src/shared/stock.ts)을 쓴다.
//
// 2026-12-21 에 보안 규칙에서 옮겨 왔다. 그 전에는 화면이 "굴리기(at = 서버 시각)"와 "반영(v = 다음 가격)"을 따로 썼고 규칙이 같은 식으로 검산했으며,
// 거래는 지갑과 보유를 한 번에 쓰고 규칙(stock/h/{uid} 의 .validate)이 금액을 대조했다. 지금은 화면이 요청만 보내고 여기서 고친다.
// 자료의 모양은 그대로다: stock/p/{종목} = { v, at, sa } · stock/hist/{종목}/{칸} = { i, v } · stock/h/{uid}/{종목} = { q, a, iq, ia, r }. 화면은 읽기만 한다.
//   stockRoll   굴릴 때가 된 종목(마지막 굴림에서 5분)을 한 번에 굴리고 반영까지 한다. 다음 가격은 서버의 난수에서 나온다 (요청이 닿은 시각이 아니다).
//               부르는 것은 전처럼 접속해 있는 화면이다: 아무도 없으면 가격은 멈춰 있다 (예약 실행으로 굴리지 않는다. 굴리면 밤새 움직여 게임의 성질이 바뀐다)
//   stockTrade  사기·팔기. 화면이 본 가격(v)을 같이 보내고, 그 사이에 가격이 바뀌었으면 거래하지 않는다
//
// 사기: 코인을 먼저 빼고(조건부 쓰기) 보유를 올린다. 보유 쪽이 안 되면(한도) 뺀 돈을 도로 넣는다.
// 팔기: 보유를 먼저 줄이고(조건부 쓰기) 코인을 준다. 코인 쪽이 안 되면 보유를 되돌린다.
import { HIST_SLOTS, STOCKS, STOCK_CAP, STOCK_INV_CAP, TICK_MS, buyCost, histIndex, invPrice, sellNet, stepPrice, stockOf } from '../../src/shared/stock';
import type { StockHold, StockPrice, StockSym } from '../../src/shared/stock';
import { attempt, gain, putBack, takeCoins } from './coins';
import { ActionError } from './ctx';
import type { Action } from './ctx';

const TRADE_MAX = 1000; // 한 번에 사고파는 수의 상한 (보유 한도와 같다)

const priceOf = (v: unknown): StockPrice | null => {
  const p = v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  return p && typeof p.v === 'number' && typeof p.at === 'number' && typeof p.sa === 'number' && p.v > 0 ? { v: p.v, at: p.at, sa: p.sa } : null;
};
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const holdOf = (v: unknown): StockHold => (v && typeof v === 'object' ? (v as StockHold) : {});

/** 굴릴 때가 된 종목을 굴린다. 돌려주는 값: n 굴린 종목 수 */
export const stockRoll: Action = {
  async run(c) {
    const all = (await c.db.get('stock/p')) as Record<string, unknown> | null;
    const hist: Record<string, unknown> = {};
    let n = 0;
    for (const { sym } of STOCKS) {
      const seen = priceOf(all?.[sym]);
      if (!seen || (seen.sa === seen.at && c.clock() < seen.at + TICK_MS)) continue; // 없는 종목은 만들지 않는다 · 아직 때가 아니다
      const seed = c.rand();
      const r = await c.db.cas<StockPrice | null>(`stock/p/${sym}`, (cur) => {
        const p = priceOf(cur), now = c.clock();
        if (!p) return { abort: null };
        // 옮기기 전의 방식으로 굴려 놓고 반영하지 못한 값이 남아 있으면 그때의 식대로 반영만 한다
        if (p.sa !== p.at) { const next = { v: stepPrice(p.v, p.at, sym), at: p.at, sa: p.at }; return { value: next, result: next }; }
        if (now < p.at + TICK_MS) return { abort: null };
        const next = { v: stepPrice(p.v, seed, sym), at: now, sa: now };
        return { value: next, result: next };
      });
      if (!r.committed || !r.result) continue;
      const i = histIndex(r.result.at);
      hist[`stock/hist/${sym}/${i % HIST_SLOTS}`] = { i, v: r.result.v };
      n++;
    }
    // 그래프용 기록: 못 적어도 가격은 이미 바뀌었다
    if (n) c.defer(attempt(() => c.db.update(hist)));
    return { n };
  },
};

/**
 * 사기·팔기. 보내는 값: y 종목 · s 'b' 사기 | 's' 팔기 · n 수량 · i 하락 상품이면 1 · v 화면이 본 종목 가격
 * 거절: bad 모양이 틀림 · wait 가격이 바뀌는 중 · changed 화면이 본 가격과 다름 · coins 코인이 모자람 · cap 한도를 넘음 · none 그만큼 갖고 있지 않음
 */
export const stockTrade: Action = {
  async run(c) {
    const sym = c.body.y, side = c.body.s, n = c.body.n, inv = c.body.i === 1, seen = c.body.v;
    if (typeof sym !== 'string' || !stockOf(sym)) throw new ActionError('bad');
    if (side !== 'b' && side !== 's') throw new ActionError('bad');
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1 || n > TRADE_MAX) throw new ActionError('bad');
    if (c.body.i !== undefined && c.body.i !== 0 && c.body.i !== 1) throw new ActionError('bad');
    const p = priceOf(await c.db.get(`stock/p/${sym}`));
    if (!p) throw new ActionError('bad');
    if (p.sa !== p.at) throw new ActionError('wait');
    if (typeof seen === 'number' && seen !== p.v) throw new ActionError('changed');
    const value = inv ? invPrice(p.v) : p.v;
    const qKey = inv ? 'iq' : 'q', aKey = inv ? 'ia' : 'a', cap = inv ? STOCK_INV_CAP : STOCK_CAP;
    const holdPath = `stock/h/${c.uid}/${sym as StockSym}`;

    if (side === 'b') {
      const cost = buyCost(n, value);
      // 한도는 코인을 빼기 전에 한 번 보고(대부분 여기서 걸러진다), 보유를 고칠 때 다시 본다
      if (num(holdOf(await c.db.get(holdPath))[qKey]) + n > cap) throw new ActionError('cap');
      if (!(await takeCoins(c.db, c.uid, cost))) throw new ActionError('coins');
      let ok = false;
      try {
        ok = (await c.db.cas<boolean>(holdPath, (cur) => {
          const h = holdOf(cur);
          if (num(h[qKey]) + n > cap) return { abort: false };
          return { value: { ...h, [qKey]: num(h[qKey]) + n, [aKey]: num(h[aKey]) + cost }, result: true };
        })).committed;
      } catch (e) {
        await putBack(c.db, c.uid, cost);
        throw e;
      }
      if (!ok) {
        await putBack(c.db, c.uid, cost);
        throw new ActionError('cap');
      }
      return { paid: cost };
    }

    const net = sellNet(n, value);
    const r = await c.db.cas<StockHold | null>(holdPath, (cur) => {
      const h = holdOf(cur), have = num(h[qKey]), paid = num(h[aKey]);
      if (have < n) return { abort: null };
      const left = have - n, keep = left > 0 ? Math.max(0, Math.round(paid * (left / have))) : 0; // 남은 것의 산 값 (평단은 그대로)
      return { value: { ...h, [qKey]: left, [aKey]: keep, r: num(h.r) + net - (paid - keep) }, result: h };
    });
    if (!r.committed) throw new ActionError('none');
    try {
      await attempt(() => c.db.update(gain(c.uid, net)));
    } catch (e) {
      await c.db.put(holdPath, r.result).catch(() => {}); // 코인을 못 줬다: 보유를 되돌린다
      throw e;
    }
    return { got: net };
  },
};
