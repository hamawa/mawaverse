// 인디언 포커 진행 (2026-11-12). 숫자·카드·정산 계산은 shared/poker.ts.
// 2026-12-21 부터 판을 열고·들어가고·베팅하고·끝내는 것은 서버 도우미가 한다 (worker/src/poker.ts). 화면은 요청만 보내고 pkt·pkh·pkc 를 읽기만 한다.
// 포커 방 안에 있는 동안만 테이블(pkt)과 그 판(pkh)을 구독한다. 내가 낀 판은 500ms 마다 살펴 시간 초과를 서버 도우미에 알린다
// (내 차례 20초를 넘기면 내가 지고, 상대가 넘기면 내가 이긴다. 판정은 서버 도우미가 제 시각으로 한다).
// 판이 끝나면 서버 도우미가 그 자리에서 두 사람의 몫을 준다: 화면은 결과만 알린다.
// 방을 나가면 진행 중인 내 판은 다이(기다리던 판은 취소)로 처리한다. 끝내지 못하고 나갔으면 다음 접속 때 한다(recover: 이 기기에 적어 둔 판 id).
// 둘 다 나가 버린 판은 서버 도우미의 예약 실행이 끝낸다
import { ref, get, onValue } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { callServer } from '../firebase/server';
import { duelFee } from '../shared/duel';
import { POKER_TABLES, POKER_TURN_MS, POKER_TURN_GRACE_MS, POKER_DEAL_LIMIT_MS, POKER_TABLE_STALE_MS, otherSide, sideOf, putOf, pokerCard, pokerPayout, pokerOptions, type PokerHand, type Side } from '../shared/poker';
import type { WorldCtx } from './state';
import { sfx } from './audio';

export interface TableView { t: string; hid: string | null; hand: PokerHand | null; mySide: Side | null; oppCard: number | null; cards: { a?: number; b?: number } }
const num = (n: number): string => Math.floor(n).toLocaleString('ko-KR');
const KEEP_KEY = (uid: string) => `mv-poker-${uid}`; // 끝나지 않은 내 판의 id (이 기기에만 적는다)
// 서버 도우미가 알려 준 까닭 → 안내 글 (없는 것은 부르는 쪽이 준 글)
const FAIL: Record<string, string> = {
  coins: '코인이 모자랍니다.',
  busy: '진행 중인 판이 있습니다.',
  late: '그 사이 판이 바뀌었습니다.',
  hours: '지금은 이용 시간이 아닙니다.',
  offline: '응답을 받지 못했어요. 판과 코인을 확인한 뒤 다시 해 주세요.',
};

export class PokerMgr {
  private opened = false;
  private offs: (() => void)[] = [];
  private hid: Record<string, string | null> = {};
  private hands: Record<string, PokerHand | null> = {};        // 판 id → 판
  private handOff: Record<string, () => void> = {};
  private oppCards: Record<string, number> = {};               // 판 id → 상대 카드 (내가 낀 판)
  private oppOff: Record<string, () => void> = {};
  private shownCards: Record<string, { a?: number; b?: number }> = {}; // 공개된 판의 두 카드
  private did = new Set<string>();                             // 한 번만 할 일의 표시 ("cards:판", "res:판" …)
  private played = new Set<string>();                          // 이번 접속에서 내가 끼어 도는 것을 본 판 (끝났을 때 결과를 알린다)
  private lastTry: Record<string, number> = {};
  private timer = 0;
  private busy = false;                                        // 요청 하나가 끝날 때까지 다음 행동을 막는다
  private listeners = new Set<() => void>();

  constructor(private w: WorldCtx) {}

  listen(f: () => void): () => void { this.listeners.add(f); return () => this.listeners.delete(f); }
  private emit(): void { this.listeners.forEach((f) => f()); }
  private fee(): number { return duelFee(this.w.config.duelFee); }

  // ---- 포커 방에 들어왔다 / 나갔다 ----
  open(): void {
    if (this.opened) return;
    this.opened = true;
    this.offs.push(onValue(ref(db, 'pkt'), (s) => {
      const v = (s.val() as Record<string, { hid?: string }> | null) || {};
      for (const t of POKER_TABLES) this.watch(t, v[t]?.hid ?? null);
      this.emit();
    }, () => {}));
    this.timer = window.setInterval(() => { void this.tick(); }, 500);
  }
  close(): void {
    if (!this.opened) return;
    this.opened = false;
    void this.leaveHands(); // 진행 중인 내 판은 다이, 기다리던 판은 취소
    for (const off of this.offs) off();
    this.offs = [];
    for (const k of Object.keys(this.handOff)) this.handOff[k]();
    for (const k of Object.keys(this.oppOff)) this.oppOff[k]();
    this.handOff = {}; this.oppOff = {}; this.hid = {}; this.hands = {};
    clearInterval(this.timer);
  }
  private watch(t: string, hid: string | null): void {
    const old = this.hid[t];
    if (old === hid) return;
    if (old) {
      // 테이블이 다음 판으로 넘어갔다: 앞 판은 그만 보되, 내가 끼어 있던 판이면 결과를 마저 알린다
      this.handOff[old]?.(); delete this.handOff[old];
      const h = this.hands[old]; delete this.hands[old];
      if (h && sideOf(h, this.w.uid) && this.played.has(old)) void this.report(old);
    }
    this.hid[t] = hid;
    if (!hid) return;
    this.handOff[hid] = onValue(ref(db, `pkh/${hid}`), (s) => { this.hands[hid] = s.val() as PokerHand | null; this.onHand(hid); this.emit(); }, () => {});
  }
  // 판이 바뀔 때: 내가 낀 판이면 상대 카드를 구독하고, 공개됐으면 두 카드를 읽는다. 내가 끼어 돌던 판이 끝났으면 결과를 알린다
  private onHand(hid: string): void {
    const h = this.hands[hid]; if (!h) return;
    const me = sideOf(h, this.w.uid);
    if (me && h.st !== 'wait' && !this.oppOff[hid]) {
      this.oppOff[hid] = onValue(ref(db, `pkc/${hid}/${otherSide(me)}/at`), (s) => { const at = s.val(); if (typeof at === 'number') { this.oppCards[hid] = pokerCard(at); this.emit(); } }, () => {});
    }
    if ((h.st === 'show' || h.st === 'done') && !this.shownCards[hid] && !this.did.has('cards:' + hid)) {
      this.did.add('cards:' + hid);
      void this.readCards(hid).then((c) => { if (c) { this.shownCards[hid] = c; this.emit(); } else this.did.delete('cards:' + hid); });
    }
    if (me && h.st !== 'done') this.played.add(hid);
    if (me && h.st === 'done' && this.played.has(hid)) this.announce(hid, h, me);
  }
  private async readCards(hid: string): Promise<{ a?: number; b?: number } | null> {
    try {
      const [a, b] = await Promise.all([get(ref(db, `pkc/${hid}/a/at`)), get(ref(db, `pkc/${hid}/b/at`))]);
      const c: { a?: number; b?: number } = {};
      if (typeof a.val() === 'number') c.a = pokerCard(a.val());
      if (typeof b.val() === 'number') c.b = pokerCard(b.val());
      return c;
    } catch { return null; }
  }

  tables(): TableView[] {
    return POKER_TABLES.map((t) => {
      const hid = this.hid[t] ?? null, hand = hid ? this.hands[hid] ?? null : null;
      const mySide = hand ? sideOf(hand, this.w.uid) : null;
      return { t, hid, hand, mySide, oppCard: hid ? this.oppCards[hid] ?? null : null, cards: (hid && this.shownCards[hid]) || {} };
    });
  }
  // 내가 낀, 아직 안 끝난 판
  myActive(): { hid: string; hand: PokerHand; side: Side } | null {
    for (const [hid, h] of Object.entries(this.hands)) {
      if (!h || h.st === 'done') continue;
      const side = sideOf(h, this.w.uid);
      if (side) return { hid, hand: h, side };
    }
    return null;
  }
  // 새 판에 들어갈 수 있나: 진행 중인 판이 없다 (서버 도우미도 같은 것을 본다)
  private free(): boolean { return !this.myActive(); }
  // 그 테이블에 새 판을 열 수 있나
  tableOpen(v: TableView): boolean { return !v.hand || v.hand.st === 'done' || v.hand.o < serverNow() - POKER_TABLE_STALE_MS; }

  // ---- 끝나지 않은 내 판의 id 를 이 기기에 적어 둔다 (끝내지 못하고 나갔을 때 다음 접속에서 마무리하게) ----
  private kept(): string { try { return localStorage.getItem(KEEP_KEY(this.w.uid)) || ''; } catch { return ''; } }
  private keep(hid: string): void { try { localStorage.setItem(KEEP_KEY(this.w.uid), hid); } catch { /* ignore */ } }
  private drop(hid: string): void { try { if (localStorage.getItem(KEEP_KEY(this.w.uid)) === hid) localStorage.removeItem(KEEP_KEY(this.w.uid)); } catch { /* ignore */ } }

  // ---- 행동: 서버 도우미에 청한다 ----
  private async run(action: string, body: Record<string, unknown>, fail: string): Promise<Record<string, unknown> | null> {
    if (this.busy) return null;
    this.busy = true; this.emit();
    const r = await callServer(action, body);
    this.busy = false; this.emit();
    if (r.ok) { sfx('chip'); return r; }
    this.w.toast(FAIL[r.code] || fail, true);
    return null;
  }
  get working(): boolean { return this.busy; }

  async openHand(t: string, ante: number): Promise<boolean> {
    const w = this.w;
    if (!this.free()) { w.toast('진행 중인 판이 있습니다.', true); return false; }
    if (w.wallet.balance < ante) { w.toast('코인이 모자랍니다.', true); return false; }
    const r = await this.run('pokerOpen', { t, A: ante }, '판을 열지 못했습니다. 그새 다른 판이 열렸을 수 있어요.');
    if (r && typeof r.h === 'string') this.keep(r.h);
    return !!r;
  }
  async join(hid: string): Promise<boolean> {
    const w = this.w, h = this.hands[hid];
    if (!h || h.st !== 'wait') return false;
    if (!this.free()) { w.toast('진행 중인 판이 있습니다.', true); return false; }
    if (w.wallet.balance < h.A) { w.toast('코인이 모자랍니다.', true); return false; }
    const r = await this.run('pokerJoin', { h: hid }, '참가하지 못했습니다. 그새 다른 사람이 들어갔을 수 있어요.');
    if (r) this.keep(hid);
    return !!r;
  }
  private act(hid: string, k: string, fail: string, by?: number): Promise<boolean> {
    return this.run('pokerAct', by === undefined ? { h: hid, k } : { h: hid, k, by }, fail).then((r) => !!r);
  }
  cancel(hid: string): Promise<boolean> { return this.act(hid, 'cancel', '취소하지 못했습니다.'); }
  fold(hid: string, _side: Side): Promise<boolean> { return this.act(hid, 'fold', '다이하지 못했습니다.'); }
  // 체크 또는 콜 (모자라면 가진 만큼 올인. 얼마를 낼지는 서버 도우미가 내 코인을 보고 정한다)
  call(hid: string): Promise<boolean> {
    const w = this.w, h = this.hands[hid]; if (!h) return Promise.resolve(false);
    const side = sideOf(h, w.uid); if (!side || h.st !== 'bet' || h.turn !== side) return Promise.resolve(false);
    const o = pokerOptions(h, side, w.wallet.balance);
    return this.act(hid, 'call', o.canCheck ? '체크하지 못했습니다.' : '콜하지 못했습니다.');
  }
  // 레이즈: 상대가 건 돈보다 by 만큼 더
  raise(hid: string, by: number): Promise<boolean> {
    const w = this.w, h = this.hands[hid]; if (!h) return Promise.resolve(false);
    const side = sideOf(h, w.uid); if (!side || h.st !== 'bet' || h.turn !== side) return Promise.resolve(false);
    const o = pokerOptions(h, side, w.wallet.balance);
    if (by <= 0 || by > o.maxRaise || by % h.A !== 0) return Promise.resolve(false);
    return this.act(hid, 'raise', '레이즈하지 못했습니다.', by);
  }

  // ---- 자동으로 할 일 (500ms 마다): 시간이 지났으면 서버 도우미에 알린다 (판정은 서버 도우미가 제 시각으로 한다) ----
  private due(key: string, gapMs: number): boolean { const now = performance.now(); if (now - (this.lastTry[key] || 0) < gapMs) return false; this.lastTry[key] = now; return true; }
  private timeUp(hid: string): void { void callServer('pokerAct', { h: hid, k: 'time' }); }
  private async tick(): Promise<void> {
    if (!this.opened || this.busy) return;
    const w = this.w, now = serverNow();
    for (const [hid, h] of Object.entries(this.hands)) {
      if (!h) continue;
      const side = sideOf(h, w.uid);
      if (!side) continue;
      if (h.st === 'deal') {
        // 카드는 서버 도우미가 나눈다. 한참 안 나오면(나누다 끊겼다) 판을 취소해 달라고 한다
        if (h.tj && now > h.tj + POKER_DEAL_LIMIT_MS + 1500 && this.due('void:' + hid, 3000)) this.timeUp(hid);
      } else if (h.st === 'bet' && h.ta) {
        if (h.turn === side) {
          if (now > h.ta + POKER_TURN_MS && this.due('fold:' + hid, 3000)) { w.toast('⏰ 시간이 지나 다이 처리됩니다.', true); this.timeUp(hid); }
        } else {
          const oppUid = side === 'a' ? h.b : h.a;
          const gone = !!oppUid && !w.players.has(oppUid);
          if ((now > h.ta + POKER_TURN_MS + POKER_TURN_GRACE_MS + 500 || (gone && now > h.ta + 3500)) && this.due('time:' + hid, 3000)) this.timeUp(hid);
        }
      }
    }
  }
  // 끝난 판의 결과를 한 번 알린다 (돈은 서버 도우미가 이미 줬다)
  private announce(hid: string, h: PokerHand, side: Side): void {
    if (this.did.has('res:' + hid)) return;
    this.did.add('res:' + hid);
    this.drop(hid);
    const w = this.w;
    const pay = pokerPayout(h, side, this.fee()), put = putOf(h, side);
    const text = h.w === 'void' ? `🃏 판이 취소되어 ${num(pay)}코인을 돌려받았습니다.`
      : h.w === 'tie' ? `🃏 비겼습니다. 건 돈 ${num(pay)}코인을 돌려받았습니다.`
      : h.w === side ? `🃏 인디언 포커 승리! 💰 +${num(pay - put)} (받은 돈 ${num(pay)})`
      : `🃏 인디언 포커 패배. ${num(put - pay)}코인을 잃었습니다.`;
    w.toast(text, h.w !== side && h.w !== 'tie' && h.w !== 'void');
    sfx(h.w === side ? 'win' : h.w === 'tie' || h.w === 'void' ? 'card' : 'lose');
    w.events.emit('log', { channel: 'sys', from: '', text, ts: serverNow() });
    this.emit();
  }
  // 화면이 보고 있지 않은 판(테이블이 다음 판으로 넘어갔다 · 방을 나갔다)을 읽어 끝났으면 결과를 알린다
  private async report(hid: string): Promise<void> {
    try {
      const h = (await get(ref(db, `pkh/${hid}`))).val() as PokerHand | null;
      const side = h ? sideOf(h, this.w.uid) : null;
      if (h && side && h.st === 'done') this.announce(hid, h, side);
    } catch { /* 다음 접속 때 */ }
  }

  // 방을 나갈 때: 기다리던 내 판은 취소, 진행 중이면 다이
  private async leaveHands(): Promise<void> {
    const mine = this.myActive();
    if (!mine) return;
    await this.quit(mine.hid, mine.hand);
  }
  private async quit(hid: string, hand: PokerHand): Promise<void> {
    if (hand.st === 'wait') await callServer('pokerAct', { h: hid, k: 'cancel' });
    else if (hand.st === 'deal' || hand.st === 'bet') { const r = await callServer('pokerAct', { h: hid, k: 'fold' }); if (r.ok) this.w.toast('🃏 방을 나가 진행 중인 판은 다이 처리됐습니다.', true); }
    this.played.add(hid);
    await this.report(hid);
  }

  // 접속할 때: 이 기기에 적어 둔 끝나지 않은 판이 있으면 마무리한다 (기다리던 판은 취소, 진행 중이던 판은 다이: 방을 나간 것과 같다)
  async recover(): Promise<void> {
    const w = this.w, hid = this.kept();
    if (!hid || this.opened) return; // 방 안에서는 tick 이 한다
    try {
      const h = (await get(ref(db, `pkh/${hid}`))).val() as PokerHand | null;
      if (!h || !sideOf(h, w.uid)) { this.drop(hid); return; }
      await this.quit(hid, h);
    } catch { /* 다음 접속 때 다시 */ }
  }
}
