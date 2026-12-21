// 슬롯 방 판 (2026-11-12): 슬롯 방에 들어가 있는 동안 뜨는 패널. 탭 두 개: 🎰 슬롯 · 🎲 홀짝. 확률·배수는 shared/slots.ts.
// 경마 판과 같은 자리·같은 모양을 쓴다(#casino 의 스타일을 그대로 받는다. 방은 한 번에 하나만 들어가므로 두 판이 같이 뜨지 않는다). 모바일은 화면 전체.
// 흐름(2026-12-21 부터): 돌리기/홀·짝 → 서버 도우미에 한 판을 요청(slotPlay) → 응답이 올 때까지 그림을 돌리다가 받은 결과에 멈춘다.
//  코인은 서버 도우미가 고친다(건 돈을 빼고 딴 돈을 더한 값으로 한 번에). 그 값이 구독으로 먼저 도착하므로,
//  그림이 멈추기 전에 위쪽 코인 표시가 결과를 알려 주지 않게 도는 동안에는 코인 표시를 붙잡아 둔다(holdCoins).
//  그 전에는 화면이 지갑에 베팅·정산을 직접 썼다(보안 규칙이 금액을 대조). 그 규칙은 걷어 냈다: 되살리지 말 것
import { ref, onValue, push, set, serverTimestamp } from 'firebase/database';
import { db } from '../firebase/app';
import { callServer } from '../firebase/server';
import { el } from '../shared/util';
import { BET_STEP, betMax } from '../shared/casino';
import { fmtCoins } from '../shared/shop';
import { INSTANT_MIN, JACKPOT_MIN_BET, SLOT_TIERS, slotReels, slotResult, oddEvenFace, oddEvenParity, ODD_EVEN_NUM, ODD_EVEN_DEN, type InstantKind } from '../shared/slots';
import type { RouletteFeed } from '../shared/roulette';
import type { WalletMgr } from './wallet';
import type { ServerConfig } from '../shared/types';
import { sfx } from './audio';

export interface SlotHost { uid: string; profile: { nick: string }; wallet: WalletMgr; config: ServerConfig; toast(msg: string, err?: boolean): void; leaveCasino(): Promise<void>; chat: { systemMessage(text: string): void }; holdCoins(on: boolean): void }

const SPIN_MS = 1300;                       // 그림이 도는 가장 짧은 시간 (응답이 늦으면 응답이 올 때까지 더 돈다)
// 서버 도우미가 돌려주는 한 판: r 결과의 씨앗 · win 딴 돈 · jp 잭팟이었나
type Played = { r: number; win: number; jp: boolean };
type Round = { kind: InstantKind; at: number; bet: number; win: number; jackpot: boolean };
const FAIL_TEXT: Record<string, string> = {
  coins: '코인이 모자라요.',
  fast: '너무 빨리 눌렀어요. 잠깐 뒤에 다시 눌러 주세요.',
  max: '한 번에 걸 수 있는 금액을 넘었어요.',
  hours: '지금은 이용 시간이 아니에요.',
  offline: '응답을 받지 못했어요. 코인이 바뀌었는지 확인한 뒤 다시 해 주세요.',
};
const failText = (code: string): string => FAIL_TEXT[code] || '지금은 돌릴 수 없어요. 잠시 뒤에 다시 해 주세요.';
const SPIN_ICONS = ['🍒', '🍋', '🔔', '🍇', '⭐', '🍉', '7️⃣', '🍀'];
const DICE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const num = (n: number): string => Math.floor(n).toLocaleString('ko-KR');
const wait = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));

export class SlotPanel {
  private root: HTMLElement | null = null;
  private offs: (() => void)[] = [];
  private tab: 'slot' | 'oe' = 'slot';
  private amount = 100;
  private busy = false;
  private pool = 0;                         // 잭팟에 쌓인 금액 (slot/jp)
  private streak = 0;                       // 홀짝 연승
  private lastWin = 0;                      // 방금 딴 돈 (홀짝 "그대로 다시 걸기")
  private msg = '';                         // 결과 한 줄
  private reels: [string, string, string] = ['🍒', '🔔', '🍋'];
  private face = 0;                         // 홀짝에서 마지막에 나온 수
  constructor(private h: SlotHost) {}

  get open(): boolean { return !!this.root; }

  show(): void {
    if (this.root) return;
    const root = el('div', { id: 'casino', class: 'slots' });
    (document.getElementById('app') || document.body).append(root);
    document.body.classList.add('in-casino');
    this.root = root;
    this.offs.push(onValue(ref(db, 'slot/jp'), (s) => { this.pool = Number(s.val()) || 0; this.paintPool(); }, () => {}));
    this.offs.push(this.h.wallet.listen(() => { if (!this.busy) this.render(); }));
    this.msg = '';
    this.render();
  }
  hide(): void {
    if (!this.root) return;
    for (const off of this.offs) off();
    this.offs = [];
    this.root.remove(); this.root = null;
    document.body.classList.remove('in-casino');
    this.h.holdCoins(false); // 도는 중에 나갔으면 붙잡아 둔 코인 표시를 푼다
  }

  private max(): number { return betMax(this.h.config.casinoMax); }
  private paintPool(): void {
    const e = this.root?.querySelector('.jp b');
    if (e) e.textContent = num(this.pool);
  }

  private render(): void {
    const root = this.root; if (!root) return;
    const max = this.max();
    this.amount = Math.max(INSTANT_MIN, Math.min(max, this.amount));
    root.innerHTML = '';
    const out = el('button', { class: 'btn small out', text: '🚪 나가기', title: '슬롯 방에서 나가기' });
    out.onclick = () => { out.disabled = true; void this.h.leaveCasino().finally(() => { out.disabled = false; }); };
    root.append(el('div', { class: 'ch' }, [el('b', { text: '🎰 슬롯 방' }), el('span', { class: 'cnt' }), out]));
    const tabs = el('div', { class: 'tabs' });
    for (const [id, label] of [['slot', '🎰 슬롯'], ['oe', '🎲 홀짝']] as const) {
      const b = el('button', { class: 'btn small' + (this.tab === id ? ' on' : ''), text: label });
      b.disabled = this.busy;
      b.onclick = () => { if (this.busy || this.tab === id) return; this.tab = id; this.msg = ''; this.render(); };
      tabs.append(b);
    }
    root.append(tabs);
    if (this.tab === 'slot') this.renderSlot(root); else this.renderOddEven(root);
  }

  // 금액 고르기 (경마 판과 같은 모양)
  private amounts(): HTMLElement {
    const max = this.max();
    const amts = el('div', { class: 'amts' });
    const options = [100, 500, 1000, 3000, 5000, 10000].filter((a) => a <= max);
    if (!options.includes(max)) options.push(max);
    for (const a of options) {
      const b = el('button', { class: 'btn small' + (a === this.amount ? ' on' : ''), text: a.toLocaleString('ko-KR') });
      b.disabled = this.busy;
      b.onclick = () => { this.amount = a; this.render(); };
      amts.append(b);
    }
    const custom = el('input', { type: 'number', min: String(INSTANT_MIN), max: String(max), step: String(BET_STEP), value: String(this.amount), title: '직접 입력 (100 단위)' });
    custom.disabled = this.busy;
    custom.onchange = () => { const v = Math.round((Number(custom.value) || 0) / BET_STEP) * BET_STEP; this.amount = Math.max(INSTANT_MIN, Math.min(max, v)); this.render(); };
    custom.addEventListener('keydown', (e) => e.stopPropagation());
    amts.append(custom);
    return amts;
  }

  private renderSlot(root: HTMLElement): void {
    const jp = el('div', { class: 'jp' });
    jp.append('💎 잭팟 ', el('b', { text: num(this.pool) }), ` 코인 · ${num(JACKPOT_MIN_BET)}코인 이상 걸면 도전`);
    const reels = el('div', { class: 'reels' });
    for (const s of this.reels) reels.append(el('span', { text: s }));
    const res = el('div', { class: 'res', text: this.msg || '세 칸이 맞으면 당첨!' });
    const go = el('button', { class: 'btn primary go', text: `돌리기 (${num(this.amount)}코인)` });
    go.disabled = this.busy || this.h.wallet.balance < this.amount;
    go.onclick = () => { void this.spin(); };
    let prev = 0;
    const table = SLOT_TIERS.slice(1).map((t, i) => { const p = ((t.below - (i === 0 ? SLOT_TIERS[0].below : prev)) / 99.73).toFixed(1); prev = t.below; return `${t.icon} ${t.name} ×${t.mult} (${p}%)`; }).join(' · ');
    root.append(jp, reels, res, el('div', { class: 'sub', text: `베팅액 (잔액 ${fmtCoins(this.h.wallet.balance)})` }), this.amounts(), go, el('div', { class: 'sub pay', text: table }));
  }

  private renderOddEven(root: HTMLElement): void {
    const die = el('div', { class: 'reels die' }, [el('span', { text: this.face ? DICE[this.face] : '🎲' })]);
    const res = el('div', { class: 'res', text: this.msg || `홀·짝을 맞히면 ${ODD_EVEN_NUM / ODD_EVEN_DEN}배!` });
    const row = el('div', { class: 'picks' });
    for (const [pick, label] of [[1, '홀 (1·3·5)'], [0, '짝 (2·4·6)']] as const) {
      const b = el('button', { class: 'btn primary go', text: label });
      b.disabled = this.busy || this.h.wallet.balance < this.amount;
      b.onclick = () => { void this.roll(pick); };
      row.append(b);
    }
    root.append(die, res, el('div', { class: 'sub', text: `베팅액 (잔액 ${fmtCoins(this.h.wallet.balance)})${this.streak > 1 ? ` · 🔥 ${this.streak}연승` : ''}` }), this.amounts(), row);
    // 방금 딴 돈을 그대로 다시 걸기 (100 단위로 내리고 한도까지)
    const again = Math.min(this.max(), Math.floor(this.lastWin / BET_STEP) * BET_STEP);
    if (again >= INSTANT_MIN && again !== this.amount) {
      const b = el('button', { class: 'btn small', text: `🔥 딴 돈 그대로 다시 걸기 (${num(again)}코인)` });
      b.disabled = this.busy;
      b.onclick = () => { this.amount = again; this.render(); };
      root.append(b);
    }
  }

  // 슬롯 한 판
  private async spin(): Promise<void> {
    if (this.busy) return;
    const bet = this.amount;
    this.busy = true; this.msg = ''; this.render();
    this.h.holdCoins(true);
    sfx('spin');
    // 그림 돌리기: 응답이 올 때까지 돌고, 결과를 받으면 칸마다 차례로 멈춘다
    const spans = [...(this.root?.querySelectorAll('.reels span') || [])] as HTMLElement[];
    const start = performance.now();
    let final: [string, string, string] | null = null, stops = [0, 0, 0], failed = false;
    const anim = new Promise<void>((done) => {
      const tick = () => {
        if (!this.root || failed) { done(); return; }
        const t = performance.now() - start, f = final;
        spans.forEach((sp, i) => { sp.textContent = f && t >= stops[i] ? f[i] : SPIN_ICONS[Math.floor(Math.random() * SPIN_ICONS.length)]; });
        if (f && t >= stops[2]) done(); else window.setTimeout(tick, 70);
      };
      tick();
    });
    const res = await callServer<Played>('slotPlay', { k: 's', b: bet });
    if (!res.ok) { failed = true; await anim; this.fail(res.code); return; }
    const t = performance.now() - start;
    stops = [Math.max(SPIN_MS * 0.5, t + 100), Math.max(SPIN_MS * 0.75, t + 350), Math.max(SPIN_MS, t + 600)];
    final = slotReels(res.r, bet);
    await anim;
    this.finish({ kind: 's', at: res.r, bet, win: res.win, jackpot: res.jp });
  }

  // 홀짝 한 판. pick: 1 홀 · 0 짝
  private async roll(pick: 0 | 1): Promise<void> {
    if (this.busy) return;
    const bet = this.amount;
    this.busy = true; this.msg = ''; this.render();
    this.h.holdCoins(true);
    sfx('spin');
    const sp = this.root?.querySelector('.reels span') as HTMLElement | null;
    const start = performance.now();
    let stop = false;
    const anim = (async () => { while (!stop && this.root) { if (sp) sp.textContent = DICE[1 + Math.floor(Math.random() * 6)]; await wait(80); } })();
    const res = await callServer<Played>('slotPlay', { k: 'o', b: bet, p: pick });
    const left = SPIN_MS * 0.7 - (performance.now() - start);
    if (res.ok && left > 0) await wait(left);
    stop = true; await anim;
    if (!res.ok) { this.fail(res.code); return; }
    this.finish({ kind: 'o', at: res.r, bet, win: res.win, jackpot: false });
  }

  // 한 판이 되지 않았다 (코인은 그대로다. 'offline' 만은 됐는지 알 수 없다: 코인 표시를 풀면 구독으로 받은 값이 보인다)
  private fail(code: string): void {
    this.h.holdCoins(false);
    this.busy = false;
    this.msg = failText(code);
    if (this.root) this.render(); else this.h.toast(this.msg, true);
  }

  // 결과를 알린다 (코인은 서버 도우미가 이미 고쳤다)
  private finish(r: Round): void {
    const h = this.h;
    h.holdCoins(false);
    this.busy = false;
    sfx(r.win > 0 ? 'win' : 'lose', { k: r.win >= r.bet * 10 ? 2 : 0 });
    if (r.kind === 's') {
      const res = slotResult(r.at, r.bet);
      this.reels = slotReels(r.at, r.bet);
      if (r.jackpot) { this.msg = `💎 잭팟!! +${num(r.win)}코인`; this.feed('jp', r.win); h.toast(`💎 잭팟!! 💰 +${num(r.win)}`); }
      else if (r.win > 0) { this.msg = `${SLOT_TIERS[res.tier].icon} ${SLOT_TIERS[res.tier].name}! +${num(r.win)}코인`; if (res.mult >= 50) this.feed('777', r.win); }
      else this.msg = '꽝… 다시 한 번!';
      if (r.jackpot || res.mult >= 10) h.chat.systemMessage(`🎰 슬롯 ${num(r.bet)}코인 → ${r.jackpot ? '잭팟' : SLOT_TIERS[res.tier].name} 💰+${num(r.win)}`); // 큰 당첨만 채팅창에 남긴다 (판마다 남기면 도배)
    } else {
      const parity = oddEvenParity(r.at);
      this.face = oddEvenFace(r.at);
      if (r.win > 0) { this.streak++; this.lastWin = r.win; this.msg = `${this.face} ${parity ? '홀' : '짝'}! 맞혔다 +${num(r.win)}코인`; }
      else { this.streak = 0; this.lastWin = 0; this.msg = `${this.face} ${parity ? '홀' : '짝'}… 틀렸다`; }
    }
    // 도는 중에 방을 나갔으면 판이 없다: 딴 것만 알림으로 알린다
    if (this.root) this.render();
    else if (r.win > 0 && !r.jackpot) h.toast(`${r.kind === 's' ? '🎰 슬롯' : '🎲 홀짝'} 💰 +${num(r.win)}`);
  }

  // 잭팟·트리플 세븐은 모두에게 알린다 (오늘의 룰렛 공지와 같은 길)
  private feed(k: 'jp' | '777', v: number): void {
    if (v < 500) return;
    const f: RouletteFeed = { u: this.h.uid, n: this.h.profile.nick, v, ts: serverTimestamp() as unknown as number, k };
    set(push(ref(db, 'roulette/feed')), f).catch(() => {});
  }
}
