// 거래소 (2026-11-19, 건의 반영): 가격 구독, 굴리기, 사고팔기. 숫자와 식은 shared/stock.ts.
// 2026-12-21 부터 가격을 굴리는 것과 사고파는 것은 서버 도우미가 한다 (worker/src/stock.ts). 화면은 요청만 보내고 stock/… 을 읽기만 한다.
// 굴려 달라고 청하는 것은 전처럼 접속해 있는 화면이다(5분이 지났으면 저마다 조금씩 다르게 기다렸다가 청한다. 먼저 닿은 요청 하나만 굴린다).
// 그래서 아무도 접속해 있지 않으면 가격은 멈춰 있고, 다음에 누가 들어오면 한 번 움직인다.
import { ref, onValue, get } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { callServer } from '../firebase/server';
import { sfx } from './audio';
import type { WorldCtx } from './state';
import { STOCKS, TICK_MS, STOCK_CAP, STOCK_INV_CAP, HIST_SLOTS, settled, buyCost, histIndex, stockOf, invPrice, stockRank, type StockSym, type StockPrice, type StockHold, type StockRankRow } from '../shared/stock';

const CHECK_MS = 4000;       // 굴릴 때가 됐는지 보는 간격
const ROLL_JITTER_MS = 6000; // 굴릴 때가 되면 이 안에서 저마다 다른 만큼 기다린다 (여럿이 한꺼번에 청하면 하나만 굴리고 나머지는 헛요청이 된다)
const ROLL_BACKOFF_MS = 30000; // 청했는데 굴려지지 않았으면(서버 도우미가 아직 때가 아니라고 했다 · 못 닿았다) 이만큼 쉰다

// lost: 응답을 못 받았다 (됐는지 모른다)
export type TradeResult = 'ok' | 'wait' | 'coins' | 'cap' | 'none' | 'changed' | 'fail' | 'lost';
const TRADE_CODE: Record<string, TradeResult> = { wait: 'wait', coins: 'coins', cap: 'cap', none: 'none', changed: 'changed', offline: 'lost' };
export interface HistPoint { i: number; v: number }

export class StockMgr {
  prices: Partial<Record<StockSym, StockPrice>> = {};
  holds: Partial<Record<StockSym, StockHold>> = {};
  prev: Partial<Record<StockSym, number>> = {}; // 바로 앞 가격 (시세 창의 등락 표시용. 접속한 뒤 가격이 한 번 바뀌면 저절로 채워진다. 그 전에는 loadPrev)
  private prevAsked = false;
  private unsubP: (() => void) | null = null;
  private unsubH: (() => void) | null = null;
  private timer = 0;
  private rollAt = 0;            // 이 시각(서버 시각) 이후에 굴려 달라고 청한다
  private restUntil = 0;         // 이 시각(내 시계)까지는 청하지 않는다
  private busy = false;
  private listeners = new Set<() => void>();
  constructor(private w: WorldCtx) {}

  start(): void {
    this.unsubP = onValue(ref(db, 'stock/p'), (s) => {
      const old = this.prices;
      this.prices = (s.val() as Partial<Record<StockSym, StockPrice>> | null) || {};
      // 바로 앞 가격을 기억한다 (시세 창의 등락 표시용): 새 굴림이 반영될 때마다 그 전 값. 값이 그대로여도(변동 0) 바꾼다
      for (const { sym } of STOCKS) { const a = old[sym], b = this.prices[sym]; if (a && b && settled(b) && b.sa !== a.sa) this.prev[sym] = a.v; }
      this.emit();
    }, () => {});
    this.unsubH = onValue(ref(db, `stock/h/${this.w.uid}`), (s) => { this.holds = (s.val() as Partial<Record<StockSym, StockHold>> | null) || {}; this.emit(); }, () => {});
    this.timer = window.setInterval(() => void this.tick(), CHECK_MS);
  }
  stop(): void {
    this.unsubP?.(); this.unsubH?.(); this.unsubP = this.unsubH = null;
    if (this.timer) { clearInterval(this.timer); this.timer = 0; }
    this.listeners.clear();
  }
  listen(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit(): void { for (const fn of this.listeners) fn(); }

  price(sym: StockSym): number { return this.prices[sym]?.v ?? 0; }
  held(sym: StockSym): number { return this.holds[sym]?.q ?? 0; }
  // 하락 상품 (2026-11-25): 값은 종목 가격에서 나온다 (가격이 내리면 오른다)
  heldInv(sym: StockSym): number { return this.holds[sym]?.iq ?? 0; }
  invPrice(sym: StockSym): number { const v = this.price(sym); return v > 0 ? invPrice(v) : 0; }
  // 다음 가격 변동까지 남은 시간 (ms. 가장 늦게 굴린 종목 기준. 값이 없으면 0)
  untilNext(): number {
    const ats = STOCKS.map((s) => this.prices[s.sym]?.at ?? 0).filter((t) => t > 0);
    return ats.length ? Math.max(0, Math.min(...ats) + TICK_MS - serverNow()) : 0;
  }

  // 굴릴 때가 된 종목이 있으면 서버 도우미에 굴려 달라고 청한다 (어느 화면이 청해도 결과는 같다: 서버 도우미가 간격을 보고 제 난수로 굴린다).
  // 옮기기 전의 방식으로 굴려 놓고 반영하지 못한 값(sa != at)이 남아 있을 때도 청한다: 서버 도우미가 반영한다
  private async tick(): Promise<void> {
    if (this.busy || !this.w.online) return;
    const list = STOCKS.map((s) => this.prices[s.sym]).filter((p): p is StockPrice => !!p && typeof p.v === 'number');
    if (!list.length) return;
    const now = serverNow();
    if (!list.some((p) => !settled(p) || now >= p.at + TICK_MS + 300)) { this.rollAt = 0; return; }
    if (performance.now() < this.restUntil) return;
    if (!this.rollAt) { this.rollAt = now + Math.random() * ROLL_JITTER_MS; return; }
    if (now < this.rollAt) return;
    this.rollAt = 0;
    this.busy = true;
    try {
      const r = await callServer<{ n: number }>('stockRoll');
      if (!r.ok || !(r.n > 0)) this.restUntil = performance.now() + ROLL_BACKOFF_MS;
    } finally { this.busy = false; }
  }

  // 사기: 코인이 값 × 수량 + 수수료만큼 줄고 보유가 는다. inv: 하락 상품 (값 = invPrice(가격), 보유 칸 iq·ia).
  // 내가 본 가격(v)을 같이 보낸다: 그 사이에 가격이 바뀌었으면 서버 도우미가 거래하지 않는다
  async buy(sym: StockSym, q: number, inv = false): Promise<TradeResult> {
    const p = this.prices[sym];
    if (!p || !stockOf(sym) || q < 1 || q % 1 !== 0) return 'fail';
    if (!settled(p)) return 'wait';
    if ((inv ? this.heldInv(sym) : this.held(sym)) + q > (inv ? STOCK_INV_CAP : STOCK_CAP)) return 'cap';
    if (this.w.wallet.balance < buyCost(q, inv ? invPrice(p.v) : p.v)) return 'coins';
    return this.trade({ y: sym, s: 'b', n: q, i: inv ? 1 : 0, v: p.v });
  }
  // 팔기: 보유가 줄고 코인이 값 × 수량 − 수수료만큼 는다. 실현 손익(r)도 서버 도우미가 같이 적는다 (손익 순위에 쓰는 표시용 값)
  async sell(sym: StockSym, q: number, inv = false): Promise<TradeResult> {
    const p = this.prices[sym], h = this.holds[sym];
    if (!p || !stockOf(sym) || q < 1 || q % 1 !== 0) return 'fail';
    if (((inv ? h?.iq : h?.q) || 0) < q) return 'none';
    if (!settled(p)) return 'wait';
    return this.trade({ y: sym, s: 's', n: q, i: inv ? 1 : 0, v: p.v });
  }
  private async trade(body: Record<string, unknown>): Promise<TradeResult> {
    const r = await callServer('stockTrade', body);
    if (r.ok) { sfx('coin'); return 'ok'; }
    return TRADE_CODE[r.code] ?? 'fail';
  }
  // 손익 순위 (2026-11-25): 모두의 보유를 한 번 읽어 지금 가격으로 줄 세운다 (판에서 순위를 열 때만. 구독하지 않는다)
  async ranking(): Promise<StockRankRow[]> {
    try {
      const all = (await get(ref(db, 'stock/h'))).val() as Record<string, Partial<Record<StockSym, StockHold>>> | null;
      return stockRank(all, (sym) => this.price(sym));
    } catch { return []; }
  }
  // 바로 앞 가격을 한 번 읽는다 (시세 창을 켤 때. 접속한 뒤 아직 가격이 바뀐 적이 없으면 등락을 알 수 없어서): 종목마다 기록의 바로 앞 칸 하나만.
  // 그 칸이 바로 앞 굴림의 것이 아니면(한동안 아무도 없어 굴림이 건너뛰었다) 모르는 채로 둔다: 다음에 가격이 바뀌면 채워진다
  async loadPrev(): Promise<void> {
    if (this.prevAsked || !STOCKS.some((s) => settled(this.prices[s.sym]))) return; // 가격을 아직 못 받았으면 받은 뒤에 (시세 창이 가격이 올 때마다 다시 부른다)
    this.prevAsked = true;
    await Promise.all(STOCKS.map(async ({ sym }) => {
      const p = this.prices[sym];
      if (!p || !settled(p) || this.prev[sym] !== undefined) return;
      const i = histIndex(p.at) - 1;
      try {
        const x = (await get(ref(db, `stock/hist/${sym}/${((i % HIST_SLOTS) + HIST_SLOTS) % HIST_SLOTS}`))).val() as HistPoint | null;
        if (x && x.i === i && typeof x.v === 'number' && this.prev[sym] === undefined && this.prices[sym]?.sa === p.sa) this.prev[sym] = x.v;
      } catch { /* 못 읽으면 모르는 채로 */ }
    }));
    this.emit();
  }
  // 가격 기록 (그래프용): 판을 열 때 한 번 읽는다. 굴림 번호 순으로, 너무 오래된 것(8시간 넘게 지난 칸)은 뺀다
  async history(sym: StockSym): Promise<HistPoint[]> {
    try {
      const raw = (await get(ref(db, `stock/hist/${sym}`))).val() as Record<string, HistPoint> | HistPoint[] | null;
      const cur = histIndex(serverNow());
      return Object.values(raw || {}).filter((x): x is HistPoint => !!x && typeof x.i === 'number' && typeof x.v === 'number' && x.i > cur - HIST_SLOTS && x.i <= cur).sort((a, b) => a.i - b.i);
    } catch { return []; }
  }
}
