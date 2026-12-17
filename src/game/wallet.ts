import { ref, get, set, query, orderByChild, equalTo, onValue, runTransaction, update, serverTimestamp, increment } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { type BatKind, cleanPetName, GOLD_COST, AWAKEN_MAX, awakenItem, awakenLevelOf, AUTO_MAX_MS, GIFT_MSG_MAX, ROD_MAX_STARS, KING_ROD_ID, ICE_ROD_ID, ICE_ROD_STARS, KING_CRAFT_GOLD, KING_ENHANCE_GOLD, KING_NEED_STARS, KING_BASE_STARS, KING_MAX_STARS, autoItemMs, autoKindOf, enhanceChance, foodCost, CUSTOM_TITLE_ID, cleanTitleName, EQUIP_KEY, SKI_GLOVES_EQ, isOwnItem, itemById, canSell, shouldDeliver, type ShopItem, type Wallet, type Equip, type CosmeticKind, type ToggleKey, type GiftMark, type RodFamily } from '../shared/shop';
import { PICK_MAX, PICK_ITEM, pickCost, pickLevelOf, goldMax } from '../shared/mine';
import { dayKey, kstDayStart } from '../shared/util';
import { JACKPOT_SEED, jackpotAdd, slotResult, oddEvenPayout, type InstantKind } from '../shared/slots';
import { DERBY_BET_TYPES, DERBY_CYCLE_MS, DERBY_SALE_MS, DERBY_FINISH_MS, DERBY_TICKETS_PER_RACE, DERBY_SECRET_BITS, raceNo, raceClock, raceOdds, cycleStart, ticketRecord, ticketWins, ticketPayout, validTicketAmount, derbyResolve, derbyProbeSuffix, derbyBitMayBeOne, derbyBitsDigits, parseDerbyDraw, type DerbyBetType, type DerbyDraw, type DerbyRes, type DerbyTicket } from '../shared/derby';
import type { WorldCtx } from './state';

// ---- 경마공원 지갑 칸 (2026-11-23). shared/shop.ts 의 Wallet 에는 없고, 규칙(tools/gen-rules.cjs)이 결제·환급 쓰기에만 묶는다 ----
//  결제(b='derby'): kd 경주 번호 · kb 그 경주의 마지막 마권 번호 '00'~'99' · kt 그 경주 누적 구매액 (공원·분점 합산)
//  환급: kn 경주 번호 · kr 마권 번호 (영수증 race/u/{uid}/{kn}/{kr} 과 같은 쓰기에서)
type DerbyWallet = Wallet & { kd?: string; kb?: string; kt?: number; kn?: string; kr?: string };
// 마권 한 장: 인기 순위 0~7 (W·P 는 s2 = −1), 금액 100 단위
export interface DerbyLine { t: DerbyBetType; s1: number; s2: number; a: number }
// 장마다의 결과. nn = 마권 번호 '00'~'99', od = 마권에 적은 배당 ×10
//  line 형식이 틀림 · coins 잔액 부족 · cap 한 경주 한도 · full 한 경주 100장 · closed 그 경주 발매가 아님 · denied 규칙이 거부(발매 중지·하트비트·자리 등)
export type DerbyBuyResult = { ok: true; n: number; nn: string; a: number; od: number } | { ok: false; why: 'line' | 'coins' | 'cap' | 'full' | 'closed' | 'denied' };
// 환급 결과: 받은 적중금 · 받은 장 수 · 결과를 기다리는 경주 수
export interface DerbySettle { paid: number; tickets: number; pending: number }
type DerbyTicketRec = { t: DerbyBetType; s1: string; s2?: string; a: number; od: number };
const denied = (e: unknown) => /permission/i.test(String((e as Error)?.message ?? e));
// 마권마다 영수증이 있다 = 다 받은 경주: 더 읽지 않는다
const derbyLedgerDone = (led: Record<string, unknown>) => typeof led.c === 'number' && Object.keys(led).filter((k) => /^[0-9][0-9]$/.test(k) && led[k] === true).length >= led.c;
// 환급 한 묶음에 결과·마권을 읽는 마감한 경주 수. 밀린 경주는 묶음씩 차례로 끝까지 보고, 묶음 사이에 공원의 경주별 환급(settleDerby(n))이 끼어든다
export const DERBY_SETTLE_RACES = 8;

// 규칙이 받는 모양으로: 순위는 0~7 정수, W·P 는 s2 없음(−1), 복승·복연승은 작은 순위가 앞, 같은 말 두 번은 안 됨, 금액은 100 단위
function derbyCanon(l: DerbyLine): (DerbyTicket & { a: number }) | null {
  const rank = (x: number) => Number.isInteger(x) && x >= 0 && x < 8;
  if (!DERBY_BET_TYPES.includes(l.t) || !rank(l.s1) || !validTicketAmount(l.a)) return null;
  if (l.t === 'W' || l.t === 'P') return l.s2 === -1 ? { t: l.t, s1: l.s1, s2: -1, a: l.a } : null;
  if (!rank(l.s2) || l.s1 === l.s2) return null;
  const [s1, s2] = l.t === 'E' || l.s1 < l.s2 ? [l.s1, l.s2] : [l.s2, l.s1];
  return { t: l.t, s1, s2, a: l.a };
}

// 코인 지갑. 구매는 트랜잭션 또는 원자적인 다중 경로 update, 빈번한 획득은 increment. 규칙이 노드 단위로 검사한다:
//  - 잔액 증가 ≤ 획득 − 사용. (획득 속도 상한 — 한 번 200·10분 3000 — 은 2026-11-10 에 없앴다: 정상 플레이에서 지급이 막히는 일이 있어서. 치팅은 감수)
//  - 사용(sp 증가)은 b 에 산 품목 id 를 적고 금액이 가격표(config/prices)와 정확히 같아야 한다. 자동 버프·미끼·주문서·펫 먹이는 그 쓰기에서만 늘 수 있다
//  - 보유(users/{uid}/own/{id})는 지갑의 b 가 그 품목일 때만 쓸 수 있다 → 구매는 "지갑 차감(b 기록) → 보유 등록" 두 단계
// 무엇을 낚았는지·강화가 성공했는지 같은 "결과"는 규칙이 알 수 없다.
export class WalletMgr {
  wallet: Wallet = { c: 0, e: 0 };
  loaded = false;
  private unsub: (() => void) | null = null;
  private listeners = new Set<() => void>();

  constructor(private w: WorldCtx) {}

  start(): void {
    this.unsub = onValue(ref(db, `wallet/${this.w.uid}`), (s) => {
      this.wallet = (s.val() as Wallet | null) || { c: 0, e: 0 };
      const first = !this.loaded;
      this.loaded = true;
      if (first) { void this.deliverPending().then(() => { void this.healAwaken(); }); void this.healStars(); void this.settlePendingInstant(); void this.settlePendingDerby(); }
      this.checkGift();
      this.listeners.forEach((f) => f());
    });
  }
  private stopped = false;
  stop(): void { this.stopped = true; this.unsub?.(); this.unsub = null; this.listeners.clear(); for (const t of this.derbyTimers.values()) clearTimeout(t); this.derbyTimers.clear(); }

  // 관리자가 코인을 지급·회수했으면(gf) 한 번 알린다. 본 것은 브라우저에 기억해 두어, 접속해 있지 않을 때 받은 것도 다음에 들어오면 뜬다
  private giftSeen = -1;
  private checkGift(): void {
    const g = this.wallet.gf;
    if (!g || typeof g.at !== 'number' || typeof g.n !== 'number') return;
    const key = `mv-gift-${this.w.uid}`;
    if (this.giftSeen < 0) { this.giftSeen = 0; try { this.giftSeen = Number(localStorage.getItem(key)) || 0; } catch { /* ignore */ } }
    if (g.at <= this.giftSeen) return;
    this.giftSeen = g.at;
    try { localStorage.setItem(key, String(g.at)); } catch { /* ignore */ }
    const amount = Math.abs(g.n).toLocaleString('ko-KR');
    const text = g.n >= 0 ? `🎁 관리자가 ${amount}코인을 지급했습니다.` : `관리자가 ${amount}코인을 회수했습니다.`;
    this.w.toast(text);
    this.w.events.emit('log', { channel: 'notice', from: '', text, ts: g.at });
  }
  listen(f: () => void): () => void { this.listeners.add(f); return () => this.listeners.delete(f); }

  get balance(): number { return this.wallet.c || 0; }
  get bait(): number { return this.wallet.bait || 0; }
  get baitOn(): boolean { return this.wallet.bu !== false; }
  // 자동 회수 버프 만료 시각 (서버 시각). 없거나 지났으면 0
  autoReelUntil(): number { const ar = this.wallet.ar || 0; return ar > serverNow() ? ar : 0; }
  autoReelActive(): boolean { return this.autoReelUntil() > 0; }
  // 자동 채집 버프
  autoBugUntil(): number { const ab = this.wallet.ab || 0; return ab > serverNow() ? ab : 0; }
  autoBugActive(): boolean { return this.autoBugUntil() > 0; }
  autoBugLeftText(): string {
    const left = Math.max(0, this.autoBugUntil() - serverNow());
    const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }
  autoReelLeftText(): string {
    const left = Math.max(0, this.autoReelUntil() - serverNow());
    const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  // fn 이 null 을 돌려주면 중단. (로컬 캐시가 비어 있을 때도 값을 돌려주므로 서버에 묻는다) 규칙에 걸려도 false
  private tx(fn: (cur: Wallet) => Wallet | null): Promise<boolean> {
    return runTransaction(ref(db, `wallet/${this.w.uid}`), (cur: Wallet | null) => {
      const next = fn({ ...(cur || { c: 0, e: 0 }) });
      return next === null ? undefined : next;
    }, { applyLocally: false }).then((r) => r.committed).catch(() => false);
  }

  // 자주 일어나는 지갑 변경(낚을 때·미끼·채광)은 바뀐 칸만 보낸다 (2026-11-20 사용량 검토, v46).
  // 트랜잭션은 지갑 전체를 올리고, 서버는 그 응답과 구독 양쪽으로 지갑 전체를 한 번씩 내려보낸다: 에뮬레이터에서 웹소켓으로 잰 값이 지갑 181B 에 443B,
  // 라이브의 지갑(약 500B)이면 한 번에 약 1KB 였다 (낚는 사람마다 하루 2,000번쯤). update + increment 는 바뀐 칸만 오가서 약 150B 다.
  // 결과로 남는 지갑은 트랜잭션 때와 같아서 규칙이 보는 값도 같다. 규칙에 걸리거나 끊기면 false.
  // 화면에는 서버 응답 전에 먼저 반영된다 (거부되면 되돌아온다). 가끔 하는 구매·강화처럼 지갑의 지금 값을 보고 정해야 하는 것은 그대로 트랜잭션(tx)을 쓴다
  private patch(fields: Record<string, unknown>): Promise<boolean> {
    return update(ref(db, `wallet/${this.w.uid}`), fields).then(() => true).catch(() => false);
  }

  // 획득: 잔액과 누적 획득이 같이 오른다. (예전 10분 창 wt/we·신화 md 는 더 쓰지 않는다: 남아 있는 지갑이면 같이 지운다)
  earn(pts: number): Promise<boolean> {
    if (pts <= 0) return Promise.resolve(false);
    const w = this.wallet, old: Record<string, null> = {};
    if (w.wt !== undefined) old.wt = null;
    if (w.we !== undefined) old.we = null;
    if (w.md !== undefined) old.md = null;
    return this.patch({ c: increment(pts), e: increment(pts), ...old });
  }
  // 사용: 잔액이 모자라면 false. item 은 가격표의 품목 id (규칙이 금액 = 그 품목 가격인지 본다). mut 으로 같은 트랜잭션 안에서 다른 칸도 바꾼다
  // price 가 함수면 트랜잭션 안의 현재 지갑으로 가격을 정한다 (펫 먹이: 먹은 수에 따라 오르므로)
  private spend(item: string, price: number | ((c: Wallet) => number), mut?: (c: Wallet) => Wallet): Promise<boolean> {
    return this.tx((c) => {
      const p = typeof price === 'function' ? price(c) : price;
      if ((c.c || 0) < p) return null;
      const n: Wallet = { ...c, c: (c.c || 0) - p, sp: (c.sp || 0) + p, b: item };
      delete n.gt; // 선물이 아닌 구매: 선물 대상 표시를 지운다 (있으면 규칙이 내 보유 등록을 막는다)
      return mut ? mut(n) : n;
    });
  }
  // 자동 버프 구매(10분·30분·1시간). 개수 제한 없음 (하루 10개 한도는 2026-11-05 에 없앴다: 제한하니 접속 자체가 줄어서). 옛 한도 카운트 ad/an/bn 은 지운다.
  // 켜져 있으면 남은 시간 뒤에 이어 붙이되, 남은 시간 + 새 시간이 AUTO_MAX_MS 를 넘으면 'full' (규칙 상한 now + 61분)
  buyAuto(itemId: string, price: number): Promise<'ok' | 'coins' | 'full'> {
    const ms = autoItemMs(itemId), kind = autoKindOf(itemId);
    if (!ms || !kind) return Promise.resolve('coins');
    const key = kind === 'fish' ? 'ar' : 'ab';
    const now = serverNow();
    const left = Math.max(0, (this.wallet[key] || 0) - now);
    if (left + ms > AUTO_MAX_MS + 1000) return Promise.resolve('full');
    return this.spend(itemId, price, (n) => {
      delete n.ad; delete n.an; delete n.bn;
      n[key] = Math.max(serverNow(), n[key] || 0) + ms;
      return n;
    }).then((ok) => (ok ? 'ok' : 'coins'));
  }
  // ---- 슬롯 방의 즉석 게임: 슬롯·홀짝 (2026-11-12. 설계는 shared/slots.ts 머리말) ----
  // 정산 안 한 판이 남아 있나 (it != ic)
  instantPending(): boolean { const w = this.wallet; return typeof w.it === 'number' && w.ic !== w.it; }
  // 베팅: 지갑에서 값을 빼며 it = 서버 시각을 남긴다 (슬롯이면 같은 쓰기에서 잭팟에 3% 를 쌓는다). 돌려주는 값은 서버가 적은 그 판의 시각. 실패하면 null
  async instantBet(kind: InstantKind, bet: number, pick?: number): Promise<number | null> {
    if (this.balance < bet) return null;
    const uid = this.w.uid, W = `wallet/${uid}`;
    const upd: Record<string, unknown> = {
      [`${W}/c`]: increment(-bet), [`${W}/sp`]: increment(bet), [`${W}/b`]: kind === 's' ? 'slot' : 'oddeven', [`${W}/gt`]: null,
      [`${W}/ik`]: kind, [`${W}/ib`]: bet, [`${W}/ip`]: kind === 'o' ? pick : null, [`${W}/it`]: serverTimestamp(),
    };
    if (kind === 's') upd['slot/jp'] = increment(jackpotAdd(bet));
    try {
      await update(ref(db), upd);
      const it = (await get(ref(db, `${W}/it`))).val(); // 서버가 적은 시각 (쓰기 직후 내 화면에 먼저 오는 추정값이 아니라)
      return typeof it === 'number' ? it : null;
    } catch (e) { console.warn('즉석 게임 베팅이 거부됨', e); return null; }
  }
  // 정산: 그 판(it)의 결과대로 받는다. 꽝이면 0 을 받는 정산(ic 만 바뀐다). 잭팟이면 쌓인 금액을 받고 같은 쓰기에서 시작 금액으로 되돌린다.
  // 돌려주는 값은 받은 돈 (정산할 판이 없거나 실패하면 null)
  async instantSettle(): Promise<{ kind: InstantKind; at: number; bet: number; win: number; jackpot: boolean } | null> {
    const uid = this.w.uid, W = `wallet/${uid}`;
    for (let tries = 0; tries < 3; tries++) {
      const cur = (await get(ref(db, W))).val() as Wallet | null;
      if (!cur || typeof cur.it !== 'number' || cur.ic === cur.it || !cur.ik || !cur.ib) return null;
      const at = cur.it, bet = cur.ib, kind = cur.ik;
      const upd: Record<string, unknown> = { [`${W}/ic`]: at };
      let win = 0, jackpot = false;
      if (kind === 's') {
        const r = slotResult(at, bet);
        jackpot = r.jackpot;
        if (jackpot) { win = Number((await get(ref(db, 'slot/jp'))).val()) || 0; upd['slot/jp'] = JACKPOT_SEED; }
        else win = bet * r.mult;
      } else win = oddEvenPayout(at, bet, cur.ip ?? -1);
      if (win > 0) { upd[`${W}/c`] = increment(win); upd[`${W}/e`] = increment(win); }
      try { await update(ref(db), upd); return { kind, at, bet, win, jackpot }; }
      catch (e) { console.warn('즉석 게임 정산이 거부됨 (잭팟 금액이 그새 바뀌었으면 다시 읽어 시도)', e); if (!jackpot) return null; }
    }
    return null;
  }
  // 접속할 때: 지난번에 정산하지 못한 판(돌리는 중에 나갔거나 끊김)이 있으면 받는다
  private async settlePendingInstant(): Promise<void> {
    if (!this.instantPending()) return;
    const r = await this.instantSettle();
    if (r && r.win > 0) this.w.toast(`${r.kind === 's' ? '🎰 지난 슬롯' : '🎲 지난 홀짝'} 판의 💰 ${r.win.toLocaleString('ko-KR')} 을 받았습니다.`);
  }
  // ---- 1:1 내기 (2026-11-12. 설계는 shared/duel.ts 머리말) ----
  // 판돈 내기: 지갑(값 빼기, b='duel', dl=id)과 내기 쪽 쓰기(extra: 내기 만들기+초대, 또는 수락)를 쓰기 한 번에. 어느 한쪽이라도 규칙에 걸리면 통째로 거부되어 코인이 빠지지 않는다
  async duelStake(id: string, stake: number, extra: Record<string, unknown>): Promise<boolean> {
    if (this.balance < stake) return false;
    const W = `wallet/${this.w.uid}`;
    try {
      await update(ref(db), { ...extra, [`${W}/c`]: increment(-stake), [`${W}/sp`]: increment(stake), [`${W}/b`]: 'duel', [`${W}/gt`]: null, [`${W}/dl`]: id });
      return true;
    } catch (e) { console.warn('내기 판돈 쓰기가 거부됨', e); return false; }
  }
  // 정산: 이겨서 받는 돈 또는 수락되지 않아 돌려받는 돈. 같은 쓰기에서 duel/{id}/paid 를 적는다 (규칙이 누가 얼마를 받을 수 있는지 대조)
  // flag: 내기 노드에 남기는 표시. 승리·미수락 환불은 paid, 낚시 내기가 비겨서 각자 돌려받을 때는 ra(신청한 쪽)·rb(수락한 쪽)
  async duelClaim(id: string, amount: number, flag: 'paid' | 'ra' | 'rb' = 'paid'): Promise<boolean> {
    const W = `wallet/${this.w.uid}`;
    try {
      await update(ref(db), { [`${W}/c`]: increment(amount), [`${W}/e`]: increment(amount), [`${W}/dc`]: id, [`duel/${id}/${flag}`]: true });
      return true;
    } catch (e) { console.warn('내기 정산이 거부됨', e); return false; }
  }
  // ---- 낚시 대회 상금 (2026-11-23. shared/contest.ts 머리말) ----
  // 상금과 받았다는 표시를 쓰기 한 번에: 표시가 이미 있거나 금액이 결과와 다르면 규칙이 통째로 거부한다 (코인이 두 번 들어오지 않는다)
  async contestPrize(key: string, amount: number): Promise<boolean> {
    if (amount <= 0) return false;
    const uid = this.w.uid, W = `wallet/${uid}`;
    try { await update(ref(db), { [`${W}/c`]: increment(amount), [`${W}/e`]: increment(amount), [`fish/cprize/${key}/${uid}`]: amount }); return true; }
    catch (e) { console.warn('대회 상금 쓰기가 거부됨 (이미 받았거나 결과와 다름)', e); return false; }
  }
  // ---- 인디언 포커 (2026-11-12. 설계는 shared/poker.ts 머리말) ----
  // 판에 돈 걸기: 지갑(값 빼기, b='poker', pk=판 id, ps=자리)과 판 쪽 쓰기(extra)를 쓰기 한 번에. amount 가 0 이면(체크, 가진 게 없는 올인) 판 쪽만 쓴다
  async pokerPut(hid: string, side: 'a' | 'b', amount: number, extra: Record<string, unknown>): Promise<boolean> {
    if (amount > this.balance) return false;
    const W = `wallet/${this.w.uid}`;
    const upd: Record<string, unknown> = { ...extra };
    if (amount > 0) Object.assign(upd, { [`${W}/c`]: increment(-amount), [`${W}/sp`]: increment(amount), [`${W}/b`]: 'poker', [`${W}/gt`]: null, [`${W}/pk`]: hid, [`${W}/ps`]: side });
    try { await update(ref(db), upd); return true; } catch (e) { console.warn('포커 쓰기가 거부됨', e); return false; }
  }
  // 정산: 내 몫(0 일 수도 있다)을 받으며 판에 내 정산 표시를 남긴다. 이걸 해야 다음 판에 들어갈 수 있다
  async pokerClaim(hid: string, side: 'a' | 'b', amount: number): Promise<boolean> {
    const W = `wallet/${this.w.uid}`;
    const upd: Record<string, unknown> = { [`${W}/pc`]: hid, [`pkh/${hid}/x${side}`]: true };
    if (amount > 0) { upd[`${W}/c`] = increment(amount); upd[`${W}/e`] = increment(amount); }
    try { await update(ref(db), upd); return true; } catch (e) { console.warn('포커 정산이 거부됨', e); return false; }
  }
  // ---- 경마공원 마권 (2026-11-23. 설계는 SPEC "경마공원", 규칙은 tools/gen-rules.cjs 의 derbyPay · derbyClaim · derbyBlocks) ----
  // 경주 n 에 지금까지 산 금액 (공원·분점 합산)과 다음 마권 번호 (0~99, 다 썼으면 100)
  derbySpent(n: number): number { const w = this.wallet as DerbyWallet; return w.kd === String(n) ? w.kt || 0 : 0; }
  derbyNextIndex(n: number): number { const w = this.wallet as DerbyWallet; return w.kd === String(n) && w.kb ? Number(w.kb) + 1 : 0; }
  // 마권 구매: 한 장마다 쓰기 한 번 (지갑 결제 + 마권 race/t/{n}/{uid}/{nn} + 경주 표시 race/u/{uid}/{n}/i). 하나라도 규칙에 걸리면 그 장은 통째로 거부되어 코인이 빠지지 않는다.
  // 장마다 결과를 돌려준다. increment 로 차감하고 영구 합계(s) 위에 kt 를 정한다. 다른 탭이 먼저 샀으면
  // 합계 변경을 확인한 경우에만 다시 읽어 시도한다(최대 3번). 합계가 그대로면 규칙의 발매·자리·한도 거부다.
  // cap is advisory; the immutable per-race ledger, not a tab's wallet cache, owns the combined cap.
  async buyDerby(n: number, lines: readonly DerbyLine[], cap: number): Promise<DerbyBuyResult[]> {
    const uid = this.w.uid, W = `wallet/${uid}`, ns = String(n);
    const read = async (): Promise<DerbyWallet> => ((await get(ref(db, W))).val() as DerbyWallet | null) || { c: 0, e: 0 };
    const out: DerbyBuyResult[] = [];
    for (const line of lines) {
      const tk = derbyCanon(line);
      if (!tk) { out.push({ ok: false, why: 'line' }); continue; }
      const now = serverNow();
      if (raceNo(now) !== n || now - n * DERBY_CYCLE_MS >= DERBY_SALE_MS) { out.push({ ok: false, why: 'closed' }); continue; }
      let res: DerbyBuyResult = { ok: false, why: 'denied' };
      for (let tries = 0; tries < 3; tries++) {
        const cur = await read();
        const ledger = ((await get(ref(db, `race/u/${uid}/${ns}`))).val() || {}) as { s?: number; c?: number };
        const spent = ledger.s || 0, idx = ledger.c || 0;
        if (idx >= DERBY_TICKETS_PER_RACE) { res = { ok: false, why: 'full' }; break; }
        if (spent + tk.a > cap) { res = { ok: false, why: 'cap' }; break; }
        if ((cur.c || 0) < tk.a) { res = { ok: false, why: 'coins' }; break; }
        const nn = String(idx).padStart(2, '0'), od = raceOdds(n, tk.t, tk.s1, tk.s2);
        try {
          await update(ref(db), {
            [`${W}/c`]: increment(-tk.a), [`${W}/sp`]: increment(tk.a), [`${W}/b`]: 'derby', [`${W}/gt`]: null,
            [`${W}/kd`]: ns, [`${W}/kb`]: nn, [`${W}/kt`]: spent + tk.a,
            [`race/t/${ns}/${uid}/${nn}`]: { ...ticketRecord(tk, tk.a), od }, [`race/u/${uid}/${ns}/i`]: true,
            [`race/u/${uid}/${ns}/s`]: spent + tk.a, [`race/u/${uid}/${ns}/c`]: idx + 1,
          });
          res = { ok: true, n, nn, a: tk.a, od };
          this.watchDerby(n); // 이 경주가 끝나면 어디에 있든 환급한다
          break;
        } catch (e) {
          const total = Number((await get(ref(db, `race/u/${uid}/${ns}/s`))).val()) || 0;
          const moved = total !== spent;
          if (!moved) { console.warn('마권 구매가 거부됨 (마감·발매 중지·자리·한도)', e); break; }
        }
      }
      out.push(res);
    }
    return out;
  }
  // ---- 경마공원 추첨과 공개 (운영 PC 없이. 칸 모양과 순서는 shared/derby/secret.ts 머리말, 규칙은 gen-rules.cjs derbyBlocks) ----
  // 추첨: 마감 뒤 race/x/{n}/at 에 서버 시각을 한 번 쓴다. 먼저 쓴 한 사람만 받아들여지고, 그 숨은 칸(at % 4)이 무엇인지는 쓰는 사람도 모른다
  async drawDerby(n: number): Promise<boolean> {
    if (serverNow() < cycleStart(n) + DERBY_SALE_MS) return false;
    try { await set(ref(db, `race/x/${n}/at`), serverTimestamp()); return true; }
    catch (e) { if (!denied(e)) throw e; return false; } // 이미 추첨됐거나 숨은 칸이 없는 경주
  }
  // 공개: 아직 추첨 전이면 추첨하고, 추첨된 칸의 앞 24자리를 한 자리씩 묻는다 (race/q/{n}/{앞자리+'1'} 에 null 쓰기: 허용이면 1, 거부면 0. 저장되는 것은 없다).
  //  알아낸 7자리 숫자 뒤에 지금 결과 계산의 1·2·3착·일어난 일을 붙여 race/x/{n} 에 { o, a, b, c, e } 를 쓴다(규칙이 숨은 칸과 같을 때만 받는다).
  //  거부되면(결과표를 만든 뒤 계산 코드가 바뀜) 칸에 적힌 뒷부분을 마저 물어 그대로 쓴다: 공개값은 언제나 숨은 칸 그대로다. 다른 사람이 먼저 공개했으면 그 값.
  //  한 탭 안에서 같은 경주는 한 번만 돈다. 공개된 결과, 공개할 수 없으면(마감 전·숨은 칸 없음) 공개 전 칸이나 null
  private revealing = new Map<number, Promise<DerbyDraw | null>>();
  revealDerby(n: number): Promise<DerbyDraw | null> {
    let p = this.revealing.get(n);
    if (!p) {
      p = this.revealOnce(n).finally(() => this.revealing.delete(n));
      this.revealing.set(n, p);
    }
    return p;
  }
  private async revealOnce(n: number): Promise<DerbyDraw | null> {
    const X = `race/x/${n}`, read = async () => parseDerbyDraw((await get(ref(db, X))).val());
    let x = await read();
    if (!x) { await this.drawDerby(n); x = await read(); } // 거부됐어도 그새 다른 사람이 추첨했을 수 있다
    if (!x || x.res) return x;
    const ask = async (p: string): Promise<boolean> => {
      try { await set(ref(db, `race/q/${n}/${p}`), null); return true; } catch (e) { if (!denied(e)) throw e; return false; }
    };
    let bits = '';
    while (bits.length < DERBY_SECRET_BITS) bits += derbyBitMayBeOne(bits) && await ask(`${bits}1`) ? '1' : '0';
    const digits = derbyBitsDigits(bits);
    if (!digits) return read();
    const put = (r: DerbyRes) => update(ref(db, X), { o: bits + r.a + r.b + r.c + r.e, a: r.a, b: r.b, c: r.c, e: r.e })
      .then(() => true, (e) => { if (!denied(e)) throw e; return false; });
    if (!(await put(derbyResolve(n, digits).res))) {
      x = await read();
      if (x?.res) return x;
      const stored = await derbyProbeSuffix(ask, bits);
      if (stored) await put(stored);
    }
    return read();
  }
  // 환급: 공개된 결과의 맞힌 마권은 금액 × 배당 / 10 을 한 장씩 받는다 (쓰기 한 번 = 지갑 + 영수증 race/u/{uid}/{n}/{nn}).
  // 영수증은 지울 수 없어 같은 마권을 두 번 받지 못한다. 꽝도 0원 영수증을 남기며, 순서와 상관없이 앞 경주를 받을 수 있다.
  // 마감했는데 결과가 공개되지 않은 경주는 이 화면이 추첨·공개한다 (revealDerby).
  // 다 받은 경주(영수증 수 = 발권 장수 c)는 색인 한 번 읽기 외에 아무것도 읽지 않는다. 나머지는 오래된 것부터 DERBY_SETTLE_RACES 경주씩 묶어
  //  끝까지 한 번씩 본다(색인은 처음 한 번만 읽는다). 공개하지 못한 경주(숨은 칸이 없거나 망가짐)는 이 접속 동안 다시 묻지 않아 뒤 경주를 막지 않는다
  //  (다음 접속 때 한 번 더 해 본다). 그래서 한 번의 환급이 보내는 요청은 밀린 경주 수만큼이고, 같은 경주를 되풀이하지 않는다.
  // The index, tickets, totals and receipts are retained; no high-water cursor can skip an earlier ticket.
  // n 을 주면 그 경주만 본다 (공원에서 결과가 났을 때: 지난 경주 색인 전체를 다시 읽지 않는다). 한 탭 안에서는 묶음·경주별 환급이 차례로 돈다
  private settleTail: Promise<unknown> = Promise.resolve();
  private derbyStuck = new Set<number>(); // 이 접속에서 공개하지 못한 경주
  private queueSettle<T>(f: () => Promise<T>): Promise<T> {
    const run = this.settleTail.then(f, f);
    this.settleTail = run.catch(() => {});
    return run;
  }
  settleDerby(n?: number): Promise<DerbySettle> {
    const uid = this.w.uid, sum: DerbySettle = { paid: 0, tickets: 0, pending: 0 };
    if (n !== undefined) return this.queueSettle(async () => {
      const led = (await get(ref(db, `race/u/${uid}/${n}`))).val() as Record<string, unknown> | null;
      if (led?.i === true) await this.settleDerbyRace(n, led, sum);
      return sum;
    });
    return this.queueSettle(async () => {
      const races = ((await get(query(ref(db, `race/u/${uid}`), orderByChild('i'), equalTo(true)))).val() || {}) as Record<string, Record<string, unknown>>;
      const todo: [number, Record<string, unknown>][] = [];
      for (const ns of Object.keys(races).sort((p, q) => Number(p) - Number(q))) {
        const n = Number(ns), led = races[ns];
        if (derbyLedgerDone(led)) { this.dropDerbyIndex(n); continue; }
        if (serverNow() < cycleStart(n) + DERBY_FINISH_MS) { this.watchDerby(n); sum.pending++; continue; } // 아직 달리는 경주: 끝나면 받는다
        if (this.derbyStuck.has(n)) { sum.pending++; continue; }
        todo.push([n, led]);
      }
      return todo;
    }).then(async (todo) => {
      for (let i = 0; i < todo.length; i += DERBY_SETTLE_RACES) {
        const batch = todo.slice(i, i + DERBY_SETTLE_RACES);
        await this.queueSettle(async () => {
          for (const [n, led] of batch) {
            try { await this.settleDerbyRace(n, led, sum); } catch (e) { this.derbyStuck.add(n); sum.pending++; console.warn(`제${n}경주 마권 정산 실패`, e); }
          }
        });
      }
      return sum;
    });
  }
  private async settleDerbyRace(n: number, led: Record<string, unknown>, sum: DerbySettle): Promise<void> {
    const uid = this.w.uid, W = `wallet/${uid}`, ns = String(n);
    if (derbyLedgerDone(led)) { this.dropDerbyIndex(n); return; }
    if (serverNow() < cycleStart(n) + DERBY_FINISH_MS) { sum.pending++; return; } // 결승 전에는 받지 않는다 (경주 중에 적중금이 먼저 들어오면 결과를 미리 알게 된다)
    const res = (await this.revealDerby(n))?.res;
    if (!res) { this.derbyStuck.add(n); sum.pending++; return; }
    this.derbyStuck.delete(n);
    const tickets = ((await get(ref(db, `race/t/${ns}/${uid}`))).val() || {}) as Record<string, DerbyTicketRec>;
    let left = 0;
    for (const nn of Object.keys(tickets).sort()) {
      if (led[nn] === true) continue; // 이미 받은 마권
      const tk = tickets[nn];
      let pay: number;
      try { pay = ticketWins(tk, res) ? ticketPayout(tk.a, tk.od) : 0; } catch { left++; continue; }
      try {
        await update(ref(db), { [`${W}/c`]: increment(pay), [`${W}/e`]: increment(pay), [`${W}/kn`]: ns, [`${W}/kr`]: nn, [`race/u/${uid}/${ns}/${nn}`]: true });
        sum.paid += pay;
        sum.tickets++;
        if (pay > 0) this.w.events.emit('ach', 'derbyHit'); // 업적 수첩: 경마 적중 (2026-12-07)
      } catch (e) {
        if ((await get(ref(db, `race/u/${uid}/${ns}/${nn}`))).val() !== true) { left++; console.warn('마권 환급이 거부됨', e); } // 영수증이 있으면 다른 탭이 먼저 받았다
      }
    }
    if (left) sum.pending++;
    else if (typeof led.c === 'number' && Object.keys(tickets).length >= led.c) this.dropDerbyIndex(n); // 발권한 장수만큼 마권을 읽었고 전부 받았을 때만
  }
  // 다 받은 경주는 내 경주 색인(race/u/{uid}/{n}/i)을 내린다: 접속할 때의 환급 확인은 i 가 켜진 경주를 통째로 읽으므로,
  //  내리지 않으면 지난 경주가 전부 로그인마다 다시 내려오고 그 양이 끝없이 는다 (2026-11-24, 검토 반영). 마권·합계·장수·영수증은 그대로 남는다.
  //  경주가 끝난 뒤에만 부른다 (더 살 수 없는 경주). 실패해도 다음 환급 확인 때 다시 내린다
  private dropDerbyIndex(n: number): void {
    set(ref(db, `race/u/${this.w.uid}/${n}/i`), null).catch((e) => console.warn('경마 색인을 내리지 못했습니다', e));
  }
  // 내 마권이 있는 경주가 끝나면(결승 + 몇 초) 이 화면이 스스로 환급한다: 공원·분점을 떠나 있어도, 창이 뒤에 있어도 적중금이 들어온다 (2026-11-24, 검토 반영.
  //  전에는 그 자리에 머물러 있거나 다시 로그인해야 받았다). 공원에 있으면 판 쪽(DerbyLive)이 먼저 받고 여기는 받을 것이 없어 조용히 끝난다.
  //  결과를 공개하지 못했으면 30초 뒤에 두 번까지 다시 해 보고, 그래도 안 되면 다음 접속 때 받는다
  private derbyTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private watchDerby(n: number, tries = 0): void {
    if (this.stopped || this.derbyTimers.has(n)) return;
    const wait = tries ? 30000 : Math.max(0, cycleStart(n) + DERBY_FINISH_MS - serverNow()) + 1500 + Math.floor(Math.random() * 2000);
    const t = setTimeout(() => {
      this.derbyTimers.delete(n);
      if (this.stopped) return;
      this.settleDerby(n).then((r) => {
        if (r.paid > 0) this.w.toast(`🏇 ${raceClock(n)} 경주 적중! 💰 ${r.paid.toLocaleString('ko-KR')} 을 받았어요.`);
        else if (r.tickets > 0) this.w.toast(`🏇 ${raceClock(n)} 경주 결과: 이번에는 적중한 마권이 없어요.`);
        if (r.pending > 0 && tries < 2) this.watchDerby(n, tries + 1);
      }, (e) => console.warn('마권 환급을 마치지 못했습니다. 다음 접속 때 다시 받습니다.', e));
    }, wait);
    (t as { unref?: () => void }).unref?.(); // Node(시험)에서는 이 타이머가 프로세스를 붙잡지 않게
    this.derbyTimers.set(n, t);
  }
  // 접속할 때: 접속하지 않은 동안 끝난 경주의 마권을 받는다
  private async settlePendingDerby(): Promise<void> {
    const r = await this.settleDerby().catch((e) => { console.warn('마권 정산을 완료하지 못했습니다. 미정산 기록은 유지됩니다.', e); return null; });
    if (r && r.paid > 0) this.w.toast(`🏇 지난 경마 마권 ${r.tickets}장의 💰 ${r.paid.toLocaleString('ko-KR')} 을 받았습니다.`);
  }
  // 자동 버프를 더 살 수 있는 최대 시간(ms): 남은 시간을 뺀 것
  autoRoom(kind: 'fish' | 'bug'): number { return Math.max(0, AUTO_MAX_MS - Math.max(0, (this.wallet[kind === 'fish' ? 'ar' : 'ab'] || 0) - serverNow())); }
  buyBait(price: number, n = 1): Promise<boolean> {
    return this.spend('bait', price * n, (c) => ({ ...c, bait: (c.bait || 0) + n }));
  }
  // 미끼 하나 소모. 없으면 false
  takeBait(): Promise<boolean> {
    if ((this.wallet.bait || 0) <= 0) return Promise.resolve(false);
    return this.patch({ bait: increment(-1) }); // 던질 때마다 나가는 쓰기라 바뀐 칸만 보낸다 (patch 머리말). 0 아래로는 규칙이 막는다
  }
  // 오늘 룰렛을 돌렸나. rd 는 KST 오늘 0시(ms). 예전 값은 'YYYYMMDD' 문자열이라 그것도 같이 본다
  rouletteDoneToday(): boolean { const rd = this.wallet.rd; return rd === kstDayStart(serverNow()) || rd === dayKey(); }
  // 룰렛 당첨금: 날짜를 오늘로 바꾸면서 한 번만 (규칙: rd 가 오늘 0시로 바뀌는 쓰기 한 번만 1000까지 증가 허용)
  claimRoulette(prize: number): Promise<boolean> {
    return this.tx((c) => {
      const today = kstDayStart(serverNow());
      return c.rd === today || c.rd === dayKey() ? null : { ...c, c: (c.c || 0) + prize, e: (c.e || 0) + prize, rd: today };
    });
  }
  setBaitUse(on: boolean): Promise<boolean> {
    return this.tx((c) => ({ ...c, bu: on }));
  }

  // ---- 펫 먹이·레벨 (2026-11-10) ----
  petXp(petId: string): number { return this.wallet.px?.[petId] || 0; }
  // 먹이 n 개를 petId 에게: 구매와 먹이기가 한 쓰기 (b='petfood', pp=펫, px/펫 += n, 사용액 = foodCost(기본가, 지금 먹은 수, n)). 규칙이 같은 식으로 금액을 대조하고 pp 에 적은 펫만 오르는지 본다
  feedPet(petId: string, base: number, n: number): Promise<boolean> {
    if (n <= 0) return Promise.resolve(false);
    return this.spend('petfood', (c) => foodCost(base, c.px?.[petId] || 0, n), (c) => ({ ...c, pp: petId, px: { ...(c.px || {}), [petId]: (c.px?.[petId] || 0) + n } }));
  }

  // ---- 빠따 (2026-11-11) ----
  get bats(): number { return this.wallet.bt || 0; }
  get batOn(): boolean { return this.wallet.bo !== false; }
  // 지금 쓸 수 있는 빠따 수 (자동 사용을 꺼 두었으면 0). 쓰는 것은 Net 의 밀치기·말랑이·끌기 쓰기가 같은 쓰기에서 bt 를 줄인다
  batsReady(): number { return this.batOn ? this.bats : 0; }
  buyBats(price: number, n = 1): Promise<boolean> {
    return this.spend('bat', price * n, (c) => ({ ...c, bt: (c.bt || 0) + n }));
  }
  setBatUse(on: boolean): Promise<boolean> {
    return this.tx((c) => ({ ...c, bo: on }));
  }
  // ---- 어둠의 빠따 (2026-11-17): 지갑 bd. "먼저 쓰기"는 이 브라우저에만 적는다 (지갑 칸과 규칙을 더 늘리지 않으려고) ----
  get darks(): number { return this.wallet.bd || 0; }
  get darkOn(): boolean { try { return localStorage.getItem(`mv-dark-off-${this.w.uid}`) !== '1'; } catch { return true; } }
  setDarkUse(on: boolean): void {
    try { if (on) localStorage.removeItem(`mv-dark-off-${this.w.uid}`); else localStorage.setItem(`mv-dark-off-${this.w.uid}`, '1'); } catch { /* ignore */ }
    this.listeners.forEach((f) => f());
  }
  // 지금 쓸 수 있는 어둠의 빠따 수 (빠따 자동 사용을 껐거나 먼저 쓰기를 껐으면 0)
  darksReady(): number { return this.batOn && this.darkOn ? this.darks : 0; }
  // 방어 중인 상대 한 명을 지금 치면 쓰게 될 빠따: 2 어둠의 빠따(있으면 먼저) · 1 빠따 · 0 없음
  nextBat(): BatKind { return this.darksReady() > 0 ? 2 : this.batsReady() > 0 ? 1 : 0; }
  buyDarks(price: number, n = 1): Promise<boolean> {
    return this.spend('darkbat', price * n, (c) => ({ ...c, bd: (c.bd || 0) + n }));
  }

  // ---- 코인 주기 (2026-12-17, v99. game/give.ts 가 부른다. 저장 방식은 shared/give.ts 머리말) ----
  // 주기: 잔액만 준다 (산 것이 아니라서 사용액 sp·구매 표시 b 는 그대로). 받는 사람에게 갈 줄·오늘 준 합계·관리자 기록(extra)과 쓰기 한 번에: 하나라도 어긋나면 규칙이 통째로 거부한다
  giveCoins(n: number, extra: Record<string, unknown>): Promise<boolean> {
    if (!Number.isInteger(n) || n <= 0 || n > this.balance) return Promise.resolve(false);
    return update(ref(db), { [`wallet/${this.w.uid}/c`]: increment(-n), ...extra }).then(() => true).catch((e) => { console.warn('코인 주기가 거부됨', e); return false; });
  }
  // 받기: 보통 획득이고, 같은 쓰기에서 나에게 온 그 줄을 지운다 (extra). 이미 받아서 없는 줄이면 규칙이 거부한다 (두 번 들어오지 않는다)
  takeCoins(n: number, extra: Record<string, unknown>): Promise<boolean> {
    const p = `wallet/${this.w.uid}`;
    return update(ref(db), { [`${p}/c`]: increment(n), [`${p}/e`]: increment(n), ...extra }).then(() => true).catch((e) => { console.warn('코인 받기가 거부됨', e); return false; });
  }

  // ---- 금광 채광 (2026-11-11) ----
  get gold(): number { return this.wallet.gn || 0; }
  // 캔 것 팔기 (2026-12-14, v91. game/sell.ts 가 부른다): 코인과 누적 획득이 같이 오르고(보통 획득), 금덩이를 판 것이면 금덩이가 준다.
  // 같은 쓰기에 다른 경로(오늘 판 수 · 나무)를 싣는다. 규칙: 보통 획득 갈래가 "금덩이가 늘지 않았다"를 본다 (gen-rules.cjs gnNoUp). 금덩이가 모자라면 0 아래가 되어 통째로 거부된다
  sellMined(coins: number, gold: number, extra: Record<string, unknown>): Promise<boolean> {
    if (!Number.isInteger(coins) || coins <= 0 || !Number.isInteger(gold) || gold < 0 || gold > this.gold) return Promise.resolve(false);
    const p = `wallet/${this.w.uid}`;
    return update(ref(db), { [`${p}/c`]: increment(coins), [`${p}/e`]: increment(coins), ...(gold > 0 ? { [`${p}/gn`]: increment(-gold) } : {}), ...extra }).then(() => true).catch(() => false);
  }
  // 곡괭이질 한 번의 보상: 금덩이 n 개와 채광 시각. 규칙이 지난 채광(ga)에서 MINE_GAP_MS 이상 지났는지, n 이 내 지갑의 곡괭이 단계로 나올 수 있는 최대(goldMax) 이하인지 본다.
  // 코인·구매 기록·곡괭이 단계는 건드리지 않는다
  mine(n: number): Promise<boolean> {
    if (n <= 0 || n > goldMax(pickLevelOf(this.wallet.pi))) return Promise.resolve(false);
    return this.patch({ gn: increment(n), ga: serverTimestamp() }); // 곡괭이질마다 나가는 쓰기라 바뀐 칸만 보낸다 (patch 머리말)
  }

  // ---- 곡괭이 업그레이드 (코인 전용·확정, shared/mine.ts) ----
  get pickLevel(): number { return pickLevelOf(this.wallet.pi); }
  get pickMaxed(): boolean { return this.pickLevel >= PICK_MAX; }
  // 다음 단계로 올리는 값. 최고 단계면 null
  get pickNextCost(): number | null { return this.pickLevel >= PICK_MAX ? null : pickCost(this.pickLevel + 1); }
  private upgrading = false; // 업그레이드 쓰기가 진행 중 (그 사이에 또 누른 것은 무시)
  // 지금 단계 +1 만 올린다 (트랜잭션 안의 최신 단계가 눌렀을 때와 다르면 중단). 'coins': 모자람, 'max': 최고 단계, 'fail': 그새 바뀌었거나 규칙이 거부
  async upgradePickaxe(): Promise<'ok' | 'coins' | 'max' | 'fail'> {
    if (this.upgrading) return 'fail';
    const level = this.pickLevel;
    if (level >= PICK_MAX) return 'max';
    const target = level + 1, cost = pickCost(target);
    if (this.balance < cost) return 'coins';
    this.upgrading = true;
    try {
      const ok = await this.tx((c) => {
        if (pickLevelOf(c.pi) !== level || (c.c || 0) < cost) return null;
        const n: Wallet = { ...c, c: (c.c || 0) - cost, sp: (c.sp || 0) + cost, b: PICK_ITEM, pi: target };
        delete n.gt; // 선물이 아닌 구매 (규칙도 gt 가 없을 때만 받는다)
        return n;
      });
      return ok ? 'ok' : 'fail';
    } finally { this.upgrading = false; }
  }

  // ---- 낚싯대 강화 (2026-11-10) ----
  get scrolls(): number { return this.wallet.es || 0; }
  get stars(): number { return this.w.profile.own?.rod2 ? this.wallet.rs || 0 : 0; } // rod2 가 없으면 성도 없다 (부서진 뒤 남은 값은 다음 강화 쓰기에서 0 으로)
  buyScrolls(price: number, n = 1): Promise<boolean> {
    return this.spend('scroll', price * n, (c) => ({ ...c, es: (c.es || 0) + n }));
  }
  // 강화 1회: 주문서 1장을 쓰며 성공이면 rs+1, 실패면 명품 낚싯대가 부서진다. 결과는 여기서 굴린다 (낚시처럼 클라이언트 신뢰)
  // 'none': 주문서 없음/최대, 'ok': 성공, 'broke': 실패(부서짐. 보관함에서도 이미 지웠다. 좋은 낚싯대 rod1 은 남는다)
  private enhancing = false; // 강화 쓰기가 진행 중 (그 사이에 또 누른 것은 무시)
  // 일반 명품 낚싯대(rod2)만 강화한다. 얼음 낚싯대(iceRod)는 성능이 고정이라 강화 경로가 없다
  async enhanceRod(): Promise<'none' | 'ok' | 'broke'> {
    const stars = this.stars;
    if (this.enhancing || this.scrolls <= 0 || stars >= ROD_MAX_STARS || !this.w.profile.own?.rod2) return 'none';
    const ok = Math.random() < enhanceChance(stars);
    this.enhancing = true;
    try {
      if (ok) {
        const done = await this.tx((c) => {
          if ((c.es || 0) <= 0) return null;
          const cur = c.rs || 0;
          if (cur !== stars) return null; // 다른 탭에서 바뀜
          return { ...c, es: (c.es || 0) - 1, rs: cur + 1 };
        });
        return done ? 'ok' : 'none';
      }
      return (await this.breakWrite('rod2', { es: increment(-1), rs: 0 })) ? 'broke' : 'none';
    } finally { this.enhancing = false; }
  }
  // 부서지는 쓰기: 지갑(주문서 −1, 성 0, 구매 표시 삭제)과 보관함의 낚싯대 삭제를 쓰기 한 번에 한다 (2026-11-11).
  //  - 따로 쓰던 때에는 그 사이에 상점이 다시 그려지며 생긴 "강화 100%" 버튼이 눌려, 곧 지워질 낚싯대가 ★1 이 되고 낚싯대만 사라진 지갑이 생겼다.
  //    그러면 "성이 있으면 낚싯대 보유" 규칙에 걸려 그 지갑의 모든 쓰기가 거부됐다 (실제 발생, 계정 하나)
  //  - 구매 표시 b 를 지우는 이유: 남겨 두면 그게 이 낚싯대일 때 다음 접속의 deliverPending 이 공짜로 다시 등록해 준다
  private async breakWrite(item: string, walletPatch: Record<string, unknown>): Promise<boolean> {
    const uid = this.w.uid;
    const upd: Record<string, unknown> = { [`wallet/${uid}/b`]: null, [`users/${uid}/own/${item}`]: null };
    for (const [k, v] of Object.entries(walletPatch)) upd[`wallet/${uid}/${k}`] = v;
    try { await update(ref(db), upd); } catch (e) { console.warn('강화 실패 쓰기가 거부됨', e); return false; }
    const p = this.w.profile;
    if (p.own) { const own = { ...p.own }; delete own[item]; p.own = own; }
    this.listeners.forEach((f) => f());
    return true;
  }
  // 낚싯대가 없는데 성이 남은 지갑을 0 으로 바로잡는다 (접속할 때 한 번). 규칙은 그 낚싯대가 보관함에 없을 때만 주문서 없이 0 으로 되돌리기를 받는다
  private async healStars(): Promise<void> {
    const own = this.w.profile.own || {};
    const badRs = (this.wallet.rs || 0) > 0 && !own.rod2, badKs = (this.wallet.ks || 0) > 0 && !own[KING_ROD_ID];
    if (!badRs && !badKs) return;
    const ok = await this.tx((c) => ({ ...c, ...(badRs ? { rs: 0 } : {}), ...(badKs ? { ks: 0 } : {}) }));
    if (ok) console.info('낚싯대 없이 남아 있던 강화 성을 0 으로 바로잡음');
  }

  // ---- 킹 낚싯대 (2026-11-11) ----
  get kingStars(): number { return this.w.profile.own?.rod3 ? this.wallet.ks || 0 : 0; } // rod3 가 없으면 성도 없다
  // 낚시 확률에 쓰는 성: 킹 낚싯대는 킹 성과 상관없이 명품 35성으로 고정
  get fishStars(): number { return this.w.profile.own?.rod3 ? KING_BASE_STARS : this.stars; }
  // 남에게 보이는 성 (찌 옆 ★n): 킹 낚싯대면 킹 성
  get shownStars(): number { return this.w.profile.own?.rod3 ? this.kingStars : this.stars; }
  // ---- 킹 낚싯대 각성 (2026-12-14. shared/shop.ts 의 "킹 낚싯대 각성") ----
  get awaken(): number { return awakenLevelOf(this.w.profile.own); }
  // 각성: ① 다음 단계의 품목을 산다 (보통 구매) ② 킹 낚싯대를 ★0 으로 되돌린다 (킹 강화 실패와 같은 모양의 쓰기: 주문서 −1 · 금덩이 −1 · ks 0. 낚싯대는 그대로).
  // ①과 ② 사이에 끊기면 다음 접속 때 ②를 마저 한다 (이 기기에 적어 둔 표시로: healAwaken). 다른 기기로 들어오면 ★30 이 남는다 (감수)
  // 돌려주는 값: 'half' = 단계는 올랐는데 ★0 으로 되돌리지 못했다 (다음에 마저 한다) · 'resumed' = 앞에서 못 끝낸 되돌리기를 지금 마저 했다 (새로 각성하지는 않았다)
  async awakenKing(price: number): Promise<'ok' | 'half' | 'resumed' | 'need' | 'max' | 'coins' | 'scroll' | 'gold' | 'fail'> {
    const lv = this.awaken;
    if (lv >= AWAKEN_MAX) return 'max';
    if (!this.owns(KING_ROD_ID) || this.kingStars < KING_MAX_STARS) return 'need';
    if (this.balance < price) return 'coins';
    if (this.scrolls <= 0) return 'scroll';
    if (this.gold < KING_ENHANCE_GOLD) return 'gold';
    if (this.enhancing || price <= 0) return 'fail';
    this.enhancing = true;
    try {
      // 앞의 각성에서 ★0 으로 되돌리지 못한 것이 남아 있으면 그것부터 마저 한다: 되돌리지 않은 ★30 으로 한 단계를 더 올리지 못하게
      const owed = await this.healAwaken();
      if (owed === 'reset') return 'resumed';
      if (owed === 'failed') return 'half';
      this.awakenMark(lv + 1);
      if (!(await this.buyCosmetic(awakenItem(lv + 1), price))) { if (!this.owns(awakenItem(lv + 1))) this.awakenMark(0); return 'fail'; }
      return (await this.resetKingStars()) ? 'ok' : 'half';
    } finally { this.enhancing = false; }
  }
  private awakenMark(level: number): void {
    try { const k = `mv-kaw-${this.w.uid}`; if (level > 0) localStorage.setItem(k, String(level)); else localStorage.removeItem(k); } catch { /* 저장소를 못 쓰는 브라우저 */ }
  }
  private async resetKingStars(): Promise<boolean> {
    const p = `wallet/${this.w.uid}`;
    try { await update(ref(db), { [`${p}/es`]: increment(-1), [`${p}/gn`]: increment(-KING_ENHANCE_GOLD), [`${p}/ks`]: 0 }); } catch (e) { console.warn('각성 뒤 ★0 으로 되돌리기 실패', e); return false; }
    this.awakenMark(0);
    return true;
  }
  // 값은 냈는데 ★0 으로 되돌리기 전에 끊긴 각성을 마저 한다 (접속할 때 한 번. deliverPending 이 품목 등록을 끝낸 뒤)
  // 돌려주는 값: 'none' 남은 것이 없다 · 'reset' 지금 되돌렸다 · 'failed' 되돌려야 하는데 쓰기가 실패했다 (표시는 남는다) · 'cleared' 되돌릴 것이 아니어서 표시만 지웠다
  private async healAwaken(): Promise<'none' | 'reset' | 'failed' | 'cleared'> {
    let lv = 0;
    try { lv = Number(localStorage.getItem(`mv-kaw-${this.w.uid}`)) || 0; } catch { return 'none'; }
    if (!lv) return 'none';
    if (this.owns(awakenItem(lv)) && this.owns(KING_ROD_ID) && (this.wallet.ks || 0) >= KING_MAX_STARS && this.scrolls > 0 && this.gold >= KING_ENHANCE_GOLD) return (await this.resetKingStars()) ? 'reset' : 'failed';
    this.awakenMark(0);
    return 'cleared';
  }
  // 낚싯대 계열별 성 (낚시가 맵에 맞는 계열을 고른다). 얼음 낚싯대는 가졌을 때만 명품 20성으로 고정, 남에게 보이는 성·킹 성은 없다 (강화·킹 사이즈 불가)
  fishStarsFor(family: RodFamily = 'normal'): number { return family === 'ice' ? (this.owns(ICE_ROD_ID) ? ICE_ROD_STARS : 0) : this.fishStars; }
  shownStarsFor(family: RodFamily = 'normal'): number { return family === 'ice' ? 0 : this.shownStars; }
  kingStarsFor(family: RodFamily = 'normal'): number { return family === 'ice' ? 0 : this.kingStars; }
  // 제작: 명품 낚싯대 30성이 있어야 하고, 코인(가격표)과 금덩이 KING_CRAFT_GOLD 개가 한 쓰기에서 같이 준다 (b='rod3'). 명품 낚싯대와 그 30성은 그대로.
  // 'need': 자격 미달, 'gold'/'coins': 모자람, 'fail': 그새 바뀌었거나 규칙이 거부
  async craftKing(price: number): Promise<'ok' | 'need' | 'gold' | 'coins' | 'fail'> {
    if (this.owns(KING_ROD_ID)) return 'fail';
    if (!this.owns('rod2') || (this.wallet.rs || 0) < KING_NEED_STARS) return 'need';
    if (this.gold < KING_CRAFT_GOLD) return 'gold';
    if (this.balance < price) return 'coins';
    const ok = await this.tx((c) => {
      if ((c.c || 0) < price || (c.gn || 0) < KING_CRAFT_GOLD || (c.rs || 0) !== KING_NEED_STARS) return null;
      const n: Wallet = { ...c, c: (c.c || 0) - price, sp: (c.sp || 0) + price, b: KING_ROD_ID, gn: (c.gn || 0) - KING_CRAFT_GOLD, ks: 0 };
      delete n.gt; // 선물할 수 없는 품목: 규칙도 gt 가 없을 때만 받는다
      return n;
    });
    if (!ok) return 'fail';
    await this.deliver(KING_ROD_ID);
    this.listeners.forEach((f) => f());
    return 'ok';
  }
  // 킹 낚싯대 강화 1회: 주문서 1장 + 금덩이 1개. 성공이면 ks+1, 실패면 킹 낚싯대가 부서진다 (보관함에서도 같은 쓰기로 지운다. 명품 낚싯대 rod2 와 그 30성은 남는다)
  async enhanceKing(): Promise<'none' | 'ok' | 'broke'> {
    const stars = this.kingStars;
    if (this.enhancing || !this.owns(KING_ROD_ID) || this.scrolls <= 0 || this.gold < KING_ENHANCE_GOLD || stars >= KING_MAX_STARS) return 'none';
    const ok = Math.random() < enhanceChance(stars);
    this.enhancing = true;
    try {
      if (ok) {
        const done = await this.tx((c) => {
          if ((c.es || 0) <= 0 || (c.gn || 0) < KING_ENHANCE_GOLD) return null;
          const cur = c.ks || 0;
          if (cur !== stars) return null; // 다른 탭에서 바뀜
          return { ...c, es: (c.es || 0) - 1, gn: (c.gn || 0) - KING_ENHANCE_GOLD, ks: cur + 1 };
        });
        return done ? 'ok' : 'none';
      }
      return (await this.breakWrite(KING_ROD_ID, { es: increment(-1), gn: increment(-KING_ENHANCE_GOLD), ks: 0 })) ? 'broke' : 'none';
    } finally { this.enhancing = false; }
  }

  // 변경 요금 (외모·닉네임, 2026-11-17): 가격표의 값을 낸다. 보관함에 들어가는 품목이 아니다
  payFee(itemId: string, price: number): Promise<boolean> { return this.spend(itemId, price); }
  // 교환권을 썼다 (2026-11-17): 보관함에서 지운다. 내 프로필 아래라 주인이 지울 수 있다 (부서진 낚싯대를 지우는 것과 같은 길)
  async useTicket(itemId: string): Promise<boolean> {
    try { await update(ref(db), { [`users/${this.w.uid}/own/${itemId}`]: null }); } catch (e) { console.warn('교환권 사용 처리 실패', e); return false; }
    const own = { ...(this.w.profile.own || {}) };
    delete own[itemId];
    this.w.profile.own = own;
    this.listeners.forEach((f) => f());
    return true;
  }
  // 금덩이가 함께 드는 품목 (2026-11-18, shop.ts GOLD_COST): 코인 값과 금덩이를 쓰기 한 번에 내고 보관함에 넣는다. 규칙: b 가 그 품목이고 금덩이가 정확히 그만큼 줄어야 한다. 선물 불가
  async buyGold(itemId: string, price: number, gold: number): Promise<boolean> {
    if (this.owns(itemId) || GOLD_COST[itemId] !== gold || price <= 0) return false;
    if (this.balance < price || this.gold < gold) return false;
    const ok = await this.tx((c) => {
      if ((c.c || 0) < price || (c.gn || 0) < gold) return null;
      const n: Wallet = { ...c, c: (c.c || 0) - price, sp: (c.sp || 0) + price, b: itemId, gn: (c.gn || 0) - gold };
      delete n.gt;
      return n;
    });
    if (!ok) return false;
    this.markPending(itemId);
    await this.deliver(itemId);
    this.listeners.forEach((f) => f());
    return true;
  }
  // 꾸미기·장비 구매: 지갑에서 값을 빼며 무엇을 샀는지(b) 적고, 이어서 보관함에 넣는다 (규칙이 b 를 보고 보유 등록을 허용)
  async buyCosmetic(itemId: string, price: number): Promise<boolean> {
    if (!(await this.spend(itemId, price))) return false;
    this.markPending(itemId);
    await this.deliver(itemId);
    return true;
  }
  private async deliver(itemId: string): Promise<boolean> {
    try { await update(ref(db), { [`users/${this.w.uid}/own/${itemId}`]: true }); } catch (e) { console.warn('보유 등록 실패', e); return false; }
    const p = this.w.profile;
    p.own = { ...(p.own || {}), [itemId]: true };
    this.markPending(null);
    return true;
  }
  // 값을 냈고 등록을 아직 못 끝낸 구매를 이 브라우저에 적어 둔다 (2026-11-26). 판 품목(보관함 값 false)을 다시 사다가 끊겼을 때만 쓰인다:
  // 그 칸이 false 인 것만으로는 "팔았다"와 "다시 샀는데 등록이 안 됐다"를 가를 수 없다. 선물은 '품목>받는 사람'
  private pendKey(): string { return `mv-pend-${this.w.uid}`; }
  private markPending(v: string | null): void {
    try { if (v) localStorage.setItem(this.pendKey(), v); else localStorage.removeItem(this.pendKey()); } catch { /* 저장소를 못 쓰면 표시 없이 간다 */ }
  }
  private pendingIs(v: string): boolean { try { return localStorage.getItem(this.pendKey()) === v; } catch { return false; } }
  // 치장템 판매 (2026-11-26, shop.ts sellPrice): 환불(잔액·누적 획득이 같이 오른다)과 보관함 내리기를 쓰기 한 번에 한다. 착용 중이면 먼저 벗는다.
  // 보관함 칸은 지우지 않고 false 로 둔다 (shop.ts 의 판매 머리말: 지우면 다음 접속 때 공짜로 되돌아올 수 있다). 규칙: 가진 칸을 false 로 내리는 것은 주인만
  private selling = false;
  async sellItem(item: ShopItem, refund: number): Promise<boolean> {
    if (this.selling || !canSell(item) || !this.owns(item.id) || refund <= 0 || refund % 1 !== 0) return false;
    this.selling = true;
    try {
      const kind = item.kind as CosmeticKind, uid = this.w.uid, w = this.wallet;
      if (this.equipped(kind) === item.id) await this.equip(kind, null);
      const upd: Record<string, unknown> = { [`wallet/${uid}/c`]: increment(refund), [`wallet/${uid}/e`]: increment(refund), [`users/${uid}/own/${item.id}`]: false };
      if (item.id === CUSTOM_TITLE_ID) upd[`users/${uid}/eq/ttn`] = null; // 작명 칭호를 팔면 지은 글자도 지운다 (다시 사면 처음 짓는 것은 다시 무료)
      for (const k of ['wt', 'we', 'md'] as const) if (w[k] !== undefined) upd[`wallet/${uid}/${k}`] = null; // 옛 칸이 남은 지갑이면 같이 지운다 (earn 과 같다)
      await update(ref(db), upd);
      this.w.profile.own = { ...(this.w.profile.own || {}), [item.id]: false };
      if (item.id === CUSTOM_TITLE_ID && this.w.profile.eq) this.w.profile.eq = { ...this.w.profile.eq, ttn: null };
      if (this.pendingIs(item.id)) this.markPending(null);
      this.listeners.forEach((f) => f());
      return true;
    } catch (e) { console.warn('판매 실패', e); return false; } finally { this.selling = false; }
  }
  // 선물 (2026-11-09): 내 지갑에서 값을 빼며 b=품목, gt=받는 사람을 적고, 받는 사람의 보유(own)·선물 표시(gifts, gift)를 한 번에 쓴다.
  // 규칙: gt 가 있으면 그 품목의 보유 등록은 받는 사람에게만 된다 (한 번 결제 = 한 번 등록). 'owned' 는 상대가 이미 가진 경우
  async giftItem(itemId: string, price: number, to: { uid: string; nick: string }, msg: string): Promise<'ok' | 'coins' | 'owned' | 'fail'> {
    try { if ((await get(ref(db, `users/${to.uid}/own/${itemId}`))).val() === true) return 'owned'; } catch { /* 읽기 실패면 그냥 진행 */ }
    const ok = await this.spend(itemId, price, (n) => ({ ...n, gt: to.uid }));
    if (!ok) return 'coins';
    this.markPending(`${itemId}>${to.uid}`);
    if (!(await this.deliverGift(itemId, to.uid, msg))) return 'fail';
    this.w.events.emit('ach', 'gift'); // 업적 수첩: 선물하기 (2026-12-14)
    return 'ok';
  }
  private async deliverGift(itemId: string, toUid: string, msg: string): Promise<boolean> {
    const mark: GiftMark = { f: this.w.uid, fn: this.w.profile.nick, i: itemId, at: serverTimestamp() as unknown as number, ...(msg ? { m: msg.slice(0, GIFT_MSG_MAX) } : {}) };
    try {
      await update(ref(db), { [`users/${toUid}/own/${itemId}`]: true, [`users/${toUid}/gifts/${itemId}`]: true, [`users/${toUid}/gift`]: mark });
      this.markPending(null);
      return true;
    } catch (e) { console.warn('선물 전달 실패', e); return false; }
  }
  // 값은 냈는데 보유 등록이 안 된 구매(도중에 끊김)가 있으면 접속할 때 마저 등록한다. 선물(gt)이면 받는 사람에게.
  // 보관함 값이 false 면 가졌다가 판 것이라 다시 주지 않는다 (shop.ts shouldDeliver. 2026-11-26 판매 기능: 안 그러면 판 물건이 접속할 때마다 공짜로 돌아온다)
  private async deliverPending(): Promise<void> {
    const b = this.wallet.b, gt = this.wallet.gt;
    if (!b || !isOwnItem(b)) return;
    if (gt) {
      let has: unknown;
      try { has = (await get(ref(db, `users/${gt}/own/${b}`))).val(); } catch { return; }
      if (shouldDeliver(has, this.pendingIs(`${b}>${gt}`))) await this.deliverGift(b, gt, '');
    } else if (shouldDeliver(this.w.profile.own?.[b], this.pendingIs(b)) && (await this.deliver(b))) this.listeners.forEach((f) => f());
  }
  owns(itemId: string): boolean { return !!this.w.profile.own?.[itemId]; }
  // 풍선·머리핀·날개가 모자 칸에 들어가던 때(v60)에 착용한 것을 제 칸으로 옮긴다 (2026-11-26, v61. 접속할 때 한 번, 접속 표시를 올리기 전에).
  // 옮기지 않으면 모자 칸이 그 품목으로 차 있어서 모자와 같이 쓸 수 없고, 상점의 모자 구역에는 그 품목이 없어 벗을 길도 없다
  fixSlots(): void {
    this.dropRideMark();
    const p = this.w.profile, eq = p.eq, id = eq?.h, it = id ? itemById(id) : undefined;
    if (!eq || !id || !it || (it.kind !== 'pin' && it.kind !== 'wing' && it.kind !== 'hand')) return;
    const key = EQUIP_KEY[it.kind], uid = this.w.uid;
    const upd: Record<string, unknown> = { [`users/${uid}/eq/h`]: null };
    const next: Equip = { ...eq, h: null };
    if (!eq[key]) { next[key] = id; upd[`users/${uid}/eq/${key}`] = id; } // 그 칸이 비어 있을 때만 (이미 다른 것을 꽂았으면 모자 칸만 비운다)
    p.eq = next;
    void update(ref(db), upd).catch(() => {});
  }
  // 탑승을 없앴다 (2026-12-01): 옛 "내려서 데리고 다니기" 칸(eq.nr)이 남아 있으면 지운다. 규칙에서도 그 칸을 뺐기 때문에,
  // 남겨 두면 착용 칸을 통째로 쓰는 쓰기가 "모르는 칸"으로 거부된다 (칸 하나만 쓰는 쓰기는 상관없다). 접속할 때 한 번
  private dropRideMark(): void {
    const eq = this.w.profile.eq as (Equip & { nr?: unknown }) | undefined;
    if (!eq || eq.nr === undefined || eq.nr === null) return;
    const next = { ...eq }; delete next.nr;
    this.w.profile.eq = next;
    void update(ref(db), { [`users/${this.w.uid}/eq/nr`]: null }).catch(() => {});
  }
  equipped(kind: CosmeticKind): string | null { const v = this.w.profile.eq?.[EQUIP_KEY[kind]]; return typeof v === 'string' ? v : null; }
  // 착용/해제: 프로필과 presence 에 같이 쓴다 (규칙: 가진 것만)
  async equip(kind: CosmeticKind, itemId: string | null): Promise<void> {
    const key = EQUIP_KEY[kind];
    const p = this.w.profile;
    const eq: Equip = { ...(p.eq || {}), [key]: itemId };
    p.eq = eq;
    // 펫을 바꾸면 그 펫의 이름을 presence 에 싣는다. 펫을 집에 두면 펫 모자·안경·이름도 presence 에서 내린다 (프로필의 착용 값은 그대로)
    const extra: Record<string, unknown> = kind === 'pet' ? { [`players/${this.w.uid}/pn`]: (itemId && cleanPetName(eq.pns?.[itemId])) || null, [`players/${this.w.uid}/ph`]: itemId && eq.ph && this.owns(eq.ph) ? eq.ph : null, [`players/${this.w.uid}/pg`]: itemId && eq.pg && this.owns(eq.pg) ? eq.pg : null }
      : kind === 'title' ? { [`players/${this.w.uid}/ttn`]: (itemId === CUSTOM_TITLE_ID && cleanTitleName(eq.ttn)) || null } // 작명 칭호를 달면 그 글자도 싣고, 다른 칭호로 바꾸거나 벗으면 내린다
      : {};
    const pres = (kind === 'pethat' || kind === 'petglass') && !(eq.pt && this.owns(eq.pt)) ? null : itemId; // 펫이 없으면 presence 에는 싣지 않는다
    await update(ref(db), { [`users/${this.w.uid}/eq/${key}`]: itemId, [`players/${this.w.uid}/${key}`]: pres, ...extra }).catch(() => {});
    this.listeners.forEach((f) => f());
  }
  // 펫 이름 (2026-11-20): 펫마다 하나. 프로필에 적고, 지금 데리고 있는 펫이면 presence 에도
  petName(petId: string): string { return cleanPetName(this.w.profile.eq?.pns?.[petId]); }
  async setPetName(petId: string, name: string | null): Promise<boolean> {
    const p = this.w.profile, nm = cleanPetName(name) || null;
    const pns = { ...(p.eq?.pns || {}) };
    if (nm) pns[petId] = nm; else delete pns[petId];
    try { await update(ref(db), { [`users/${this.w.uid}/eq/pns/${petId}`]: nm, ...(p.eq?.pt === petId ? { [`players/${this.w.uid}/pn`]: nm } : {}) }); } catch (e) { console.warn('펫 이름 실패', e); return false; }
    p.eq = { ...(p.eq || {}), pns };
    this.listeners.forEach((f) => f());
    return true;
  }
  // 작명 칭호의 글자 (2026-11-27): 프로필에 적고, 지금 그 칭호를 달고 있으면 presence 에도. 요금은 부른 쪽이 받는다 (world.titleNameFlow)
  private ttnRaw: unknown = undefined;
  private ttnClean = '';
  private titleBusy = false;
  titleName(): string {
    if (!this.owns(CUSTOM_TITLE_ID)) return '';
    const raw = this.w.profile.eq?.ttn;
    if (raw !== this.ttnRaw) { this.ttnRaw = raw; this.ttnClean = cleanTitleName(raw); } // 화면을 그릴 때마다 불린다: 글자가 바뀌었을 때만 다듬는다
    return this.ttnClean;
  }
  async setTitleName(name: string): Promise<boolean> {
    const p = this.w.profile, nm = cleanTitleName(name), uid = this.w.uid;
    if (!nm || this.titleBusy || !this.owns(CUSTOM_TITLE_ID)) return false;
    this.titleBusy = true;
    try { await update(ref(db), { [`users/${uid}/eq/ttn`]: nm, ...(p.eq?.tt === CUSTOM_TITLE_ID ? { [`players/${uid}/ttn`]: nm } : {}) }); }
    catch (e) { console.warn('작명 칭호 실패', e); return false; }
    finally { this.titleBusy = false; }
    p.eq = { ...(p.eq || {}), ttn: nm };
    this.listeners.forEach((f) => f());
    return true;
  }
  // 갑옷 입기/벗기 (철벽 pa, 푹신 ta): 프로필과 presence 에 같이. 벗으면 키를 지운다
  armorOn(key: ToggleKey): boolean { return !!this.w.profile.eq?.[key]; }
  // 스키 장갑(sg)은 프로필에만 쓴다: 눈 뭉치기·던지기 상태를 남에게 보이려고 presence 를 쓰지 않는다 (규칙이 던질 때 프로필의 sg 를 본다)
  async setArmor(key: ToggleKey, on: boolean): Promise<void> {
    const p = this.w.profile;
    p.eq = { ...(p.eq || {}), [key]: on ? true : null };
    await update(ref(db), { [`users/${this.w.uid}/eq/${key}`]: on ? true : null, ...(key === SKI_GLOVES_EQ ? {} : { [`players/${this.w.uid}/${key}`]: on ? true : null }) }).catch(() => {});
    this.listeners.forEach((f) => f());
  }
}
