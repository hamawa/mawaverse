// 1:1 내기 (2026-11-12): 주사위 대결과 낚시 내기. 숫자와 승패 계산은 shared/duel.ts.
// 2026-12-21 부터 판돈·수락·정산은 서버 도우미가 한다 (worker/src/duel.ts). 화면은 요청만 보내고 duel/{id}·duelInv/{내 uid} 를 읽기만 한다.
// 신청하는 쪽: 캐릭터 메뉴 → 판돈 고르기 → duelOpen (서버 도우미가 판돈을 빼고 내기와 초대를 만든다) → 수락을 기다린다
// 받는 쪽: duelInv/{내 uid} 를 보고 수락/거절 창 → duelAnswer
// 주사위: 수락하는 순간 서버 도우미가 승패를 정해(r) 이긴 쪽에 바로 준다. 화면은 r 로 같은 주사위를 굴려 보인다 (그동안 코인 표시를 붙잡는다: 결과가 먼저 보이지 않게)
// 낚시: 수락 뒤 5분 동안 각자 잡은 가장 큰 물고기의 크기를 duelFish 로 적는다. 시간이 끝나면 duelEnd 로 마무리를 청한다 (둘 다 나가도 서버 도우미의 예약 실행이 한다)
// 끝나기 전에 나갔다 오면 이 기기에 적어 둔 내기 id 로 이어서 보거나 결과를 알린다 (recover)
import { ref, get, onValue } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { callServer } from '../firebase/server';
import { el } from '../shared/util';
import { betMax } from '../shared/casino';
import { fmtCoins } from '../shared/shop';
import { fmtSize } from '../shared/fish';
import { DUEL_MIN, DUEL_ACCEPT_MS, DUEL_FISH_MS, duelFee, duelPayout, duelWinner, duelDice, duelExpired, duelMaxStake, fishDuelClosed, fishDuelWinner, fishDuelUntil, type Duel, type DuelInvite, type DuelKind } from '../shared/duel';
import { modal } from './ui';
import type { WorldCtx } from './state';

const DICE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const num = (n: number): string => Math.floor(n).toLocaleString('ko-KR');
const OPT_KEY = (uid: string) => `mv-noduel-${uid}`;
const KEEP_KEY = (uid: string) => `mv-duel-${uid}`; // 끝나지 않은 내 내기의 id (이 기기에만 적는다)
const LOST = '응답을 받지 못했어요.';
// 신청이 안 됐을 때의 안내 (서버 도우미가 알려 준 까닭)
const OPEN_FAIL: Record<string, string> = {
  coins: '코인이 모자랍니다.',
  max: '판돈이 한도를 넘습니다.',
  gone: '상대가 접속해 있지 않습니다.',
  room: '방 안에 있는 사람과는 내기를 할 수 없습니다.',
  nodu: '상대가 내기 신청을 받지 않습니다.',
  taken: '상대가 다른 신청을 받는 중입니다. 잠시 후 다시 해 주세요.',
  hours: '지금은 이용 시간이 아닙니다.',
  offline: `${LOST} 신청이 됐다면 상대의 화면에 뜨고, 수락되지 않으면 판돈은 몇 분 안에 돌아옵니다.`,
};
const KIND: Record<DuelKind, { icon: string; name: string }> = { dice: { icon: '🎲', name: '주사위 대결' }, fish: { icon: '🎣', name: '낚시 내기' } };

export class DuelMgr {
  private unsubs: (() => void)[] = [];
  private busy = false;                    // 신청했거나 수락 창이 떠 있거나 내기가 진행 중
  private shown = new Set<string>();       // 초대 창을 띄운 내기 (같은 초대를 두 번 보여 주지 않게)
  private optOut = false;
  // 진행 중인 낚시 내기
  private fish: { id: string; d: Duel; side: 'a' | 'b'; off: () => void; timer: number; bar: HTMLElement; ending: boolean } | null = null;
  // 내기 신청을 받지 않는다는 표시를 접속 표시(presence)에 싣는 일은 world 가 넘겨준다
  // 낚시 내기 중이라는 표시(끝나는 서버 시각. 0 이면 내린다)도 world 가 접속 표시에 실어 준다
  constructor(private w: WorldCtx, private setNoDuel: (on: boolean) => void, private setFishMark: (until: number) => void) {}

  start(): void {
    const w = this.w;
    try { this.optOut = localStorage.getItem(OPT_KEY(w.uid)) === '1'; } catch { /* ignore */ }
    if (this.optOut) this.setNoDuel(true);
    this.unsubs.push(onValue(ref(db, `duelInv/${w.uid}`), (s) => { const inv = s.val() as DuelInvite | null; if (inv) void this.onInvite(inv); }, () => {}));
    void this.recover();
  }
  stop(): void { for (const u of this.unsubs) u(); this.unsubs = []; this.endFishUi(); }

  optedOut(): boolean { return this.optOut; }
  setOptOut(on: boolean): void {
    this.optOut = on;
    try { if (on) localStorage.setItem(OPT_KEY(this.w.uid), '1'); else localStorage.removeItem(OPT_KEY(this.w.uid)); } catch { /* ignore */ }
    this.setNoDuel(on);
  }

  private fee(): number { return duelFee(this.w.config.duelFee); }
  private rule(kind: DuelKind, stake: number): string {
    const fee = this.fee(), pay = fmtCoins(duelPayout(stake, fee));
    return kind === 'fish'
      ? `판돈 ${fmtCoins(stake)} 씩 걸고 ${DUEL_FISH_MS / 60000}분 동안 낚시합니다. 더 큰 물고기를 잡은 쪽이 ${pay} (수수료 ${fee}%). 크기가 같거나 둘 다 못 잡으면 돌려받습니다. 내기 중에는 두 사람 모두 밀치기·끌기·말랑이를 맞지도 쓰지도 않습니다.`
      : `판돈 ${fmtCoins(stake)} 씩 걸고 주사위를 굴립니다. 이기면 ${pay} (수수료 ${fee}%).`;
  }

  // ---- 신청하는 쪽 ----
  // 캐릭터 메뉴에서: 판돈을 고르는 창
  openChallenge(uid: string, kind: DuelKind = 'dice'): void {
    const w = this.w, K = KIND[kind];
    const rp = w.players.get(uid);
    if (!rp) { w.toast('상대가 접속해 있지 않습니다.', true); return; }
    if (this.busy) { w.toast('진행 중인 내기가 있습니다.', true); return; }
    if (w.me.roomId) { w.toast('방 안에서는 내기를 신청할 수 없습니다.', true); return; }
    if (rp.st.r) { w.toast(`${rp.st.n} 님은 방 안에 있어 신청할 수 없습니다.`, true); return; }
    if (rp.st.nd) { w.toast(`${rp.st.n} 님은 내기 신청을 받지 않습니다.`, true); return; }
    const max = duelMaxStake(kind, betMax(w.config.casinoMax));
    let stake = Math.min(1000, max);
    const body = el('div', { class: 'duel-pick' });
    const info = el('p', { class: 'muted' });
    const amts = el('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' });
    const paint = () => {
      info.textContent = `${this.rule(kind, stake)} 상대가 20초 안에 수락하지 않으면 돌려받습니다.`;
      amts.querySelectorAll('button').forEach((b) => b.classList.toggle('primary', Number(b.dataset.a) === stake));
    };
    const options = [100, 500, 1000, 3000, 5000, 10000].filter((a) => a <= max);
    if (!options.includes(max)) options.push(max);
    for (const a of options) { const b = el('button', { class: 'btn small', 'data-a': String(a), text: num(a) }); b.onclick = () => { stake = a; paint(); }; amts.append(b); }
    body.append(el('p', { text: `${K.icon} ${rp.st.n} 님에게 ${K.name}를 신청합니다.` }), amts, info);
    paint();
    modal(`${K.icon} ${K.name}`, body, [{ label: '취소', onClick: () => {} }, { label: '신청', primary: true, onClick: () => { void this.challenge(uid, stake, kind); } }]);
  }

  private async challenge(uid: string, stake: number, kind: DuelKind): Promise<void> {
    const w = this.w, K = KIND[kind];
    const rp = w.players.get(uid);
    if (!rp || this.busy) return;
    if (stake < DUEL_MIN || w.wallet.balance < stake) { w.toast('코인이 모자랍니다.', true); return; }
    this.busy = true;
    const r = await callServer<{ id: string }>('duelOpen', { to: uid, k: kind, s: stake });
    if (!r.ok) {
      this.busy = false;
      w.toast(OPEN_FAIL[r.code] || '신청하지 못했습니다. 잠시 후 다시 해 주세요.', true);
      return;
    }
    this.keep(r.id);
    w.toast(`${K.icon} ${rp.st.n} 님에게 ${K.name}를 신청했습니다. (판돈 ${num(stake)})`);
    this.waitFor(r.id);
  }

  // 끝나지 않은 내 내기의 id 를 이 기기에 적어 둔다 (나갔다 와도 이어서 보게)
  private kept(): string { try { return localStorage.getItem(KEEP_KEY(this.w.uid)) || ''; } catch { return ''; } }
  private keep(id: string): void { try { localStorage.setItem(KEEP_KEY(this.w.uid), id); } catch { /* ignore */ } }
  private drop(id: string): void { try { if (localStorage.getItem(KEEP_KEY(this.w.uid)) === id) localStorage.removeItem(KEEP_KEY(this.w.uid)); } catch { /* ignore */ } }

  // 내가 신청한 내기를 지켜본다: 수락되면 시작, 거절·시간 초과면 서버 도우미가 판돈을 돌려준다
  private waitFor(id: string): void {
    const w = this.w;
    let done = false, timer = 0, asking = false;
    const finish = () => { done = true; off(); clearInterval(timer); };
    const check = (d: Duel | null) => {
      if (done) return;
      if (!d) { finish(); this.drop(id); this.busy = false; return; }
      if (d.acc) { finish(); void this.begin(id, d); return; }
      const K = KIND[d.k] || KIND.dice;
      if (d.no || d.paid) {
        finish(); this.drop(id); this.busy = false;
        w.toast(d.no ? `${K.icon} ${d.bn} 님이 내기를 거절했습니다. 판돈을 돌려받았습니다.` : `${K.icon} ${d.bn} 님이 수락하지 않아 판돈을 돌려받았습니다.`);
        return;
      }
      if (duelExpired(d, serverNow()) && !asking) {
        // 수락 시간이 지났다: 서버 도우미에 마무리를 청한다 (돌려주면 paid 가 적혀 위에서 알린다). 아직이라고 하거나 못 닿으면 3초 뒤에 다시 청한다
        asking = true;
        void callServer('duelEnd', { id }).then(() => { window.setTimeout(() => { asking = false; }, 3000); });
      }
    };
    let last: Duel | null = null;
    const off = onValue(ref(db, `duel/${id}`), (s) => { last = s.val() as Duel | null; check(last); }, () => {});
    timer = window.setInterval(() => { if (last) check(last); }, 1000); // 시간 초과는 값이 바뀌지 않아도 봐야 한다
  }

  // ---- 받는 쪽 ----
  private async onInvite(inv: DuelInvite): Promise<void> {
    const w = this.w;
    if (!inv || typeof inv.id !== 'string' || this.shown.has(inv.id)) return;
    this.shown.add(inv.id);
    const left = inv.t + DUEL_ACCEPT_MS - serverNow();
    if (left < 2000) return; // 지나간 초대 (서버 도우미가 다음 초대로 덮어쓴다)
    const kind: DuelKind = inv.k === 'fish' ? 'fish' : 'dice', K = KIND[kind];
    // 받을 수 없는 상태면 바로 거절한다 (신청한 사람이 기다리지 않게)
    if (this.busy || this.optOut || w.me.roomId || w.wallet.balance < inv.s) { await this.decline(inv.id); return; }
    this.busy = true;
    const body = el('div');
    const count = el('b');
    body.append(el('p', { text: `${K.icon} ${inv.fn} 님이 ${K.name}를 신청했습니다.` }), el('p', { class: 'muted', text: this.rule(kind, inv.s) }), el('p', { class: 'muted' }, [count]));
    let answered = false;
    const m = modal(`${K.icon} ${K.name} 신청`, body, [
      { label: '거절', onClick: () => { answered = true; clearInterval(timer); void this.decline(inv.id).then(() => { this.busy = false; }); } },
      { label: '수락', primary: true, onClick: () => { answered = true; clearInterval(timer); void this.accept(inv); } },
    ], false, () => { if (!answered) { answered = true; clearInterval(timer); void this.decline(inv.id).then(() => { this.busy = false; }); } }); // Esc 로 닫으면 거절
    const tick = () => {
      const l = Math.max(0, Math.ceil((inv.t + DUEL_ACCEPT_MS - serverNow()) / 1000));
      count.textContent = `${l}초 안에 정해 주세요`;
      if (l <= 0 && !answered) { answered = true; clearInterval(timer); m.close(); void this.decline(inv.id).then(() => { this.busy = false; }); }
    };
    const timer = window.setInterval(tick, 500);
    tick();
  }

  private async decline(id: string): Promise<void> {
    await callServer('duelAnswer', { id, yes: false }); // 서버 도우미가 신청한 사람에게 판돈을 바로 돌려준다
  }

  private async accept(inv: DuelInvite): Promise<void> {
    const w = this.w;
    w.holdCoins(true); // 주사위는 이긴 돈이 응답보다 먼저 들어온다: 굴리는 그림이 끝날 때까지 코인 표시를 붙잡는다
    const r = await callServer<{ acc: number; r?: number }>('duelAnswer', { id: inv.id, yes: true });
    // 응답을 못 받았어도 수락은 됐을 수 있다: 내기 노드를 읽어서 정한다
    const d = r.ok || r.code === 'offline' ? ((await get(ref(db, `duel/${inv.id}`)).catch(() => null))?.val() as Duel | null) : null;
    if (!d?.acc) {
      w.holdCoins(false);
      w.toast(r.ok ? '수락하지 못했습니다.' : r.code === 'coins' ? '코인이 모자라 수락하지 못했습니다.' : r.code === 'late' ? '수락하지 못했습니다. (시간이 지났습니다)' : '수락하지 못했습니다. 잠시 후 다시 해 주세요.', true);
      if (!r.ok && r.code !== 'late') await this.decline(inv.id); // 신청한 사람이 기다리지 않게
      this.busy = false;
      return;
    }
    this.keep(inv.id);
    await this.begin(inv.id, d, true);
  }

  // 수락됐다: 종류에 따라 시작
  // held: 코인 표시를 이미 붙잡아 뒀다 (수락한 쪽)
  private begin(id: string, d: Duel, held = false): Promise<void> {
    if (d.k === 'fish') { if (held) this.w.holdCoins(false); return this.startFish(id, d); }
    return this.play(id, d, held);
  }

  // ---- 주사위 ----
  private async play(id: string, d: Duel, held = false): Promise<void> {
    const w = this.w;
    if (!d.acc) return;
    if (!held) w.holdCoins(true); // 이긴 돈은 곧 들어온다: 주사위가 멈출 때까지 코인 표시를 붙잡는다
    const me: 'a' | 'b' = d.a === w.uid ? 'a' : 'b';
    const seed = typeof d.r === 'number' ? d.r : d.acc; // r 이 없는 것은 옮기기 전의 내기
    const winner = duelWinner(seed), [da, db2] = duelDice(seed);
    const won = winner === me;
    const fee = this.fee(), pay = duelPayout(d.s, fee);
    // 굴리는 창
    const body = el('div', { class: 'duel-roll' });
    const left = el('div', { class: 'side' }, [el('div', { class: 'nm', text: d.an }), el('div', { class: 'die', text: '🎲' })]);
    const right = el('div', { class: 'side' }, [el('div', { class: 'nm', text: d.bn }), el('div', { class: 'die', text: '🎲' })]);
    const res = el('p', { class: 'res', text: '주사위를 굴립니다…' });
    body.append(el('div', { class: 'row', style: 'justify-content:space-around' }, [left, el('div', { class: 'vs', text: 'VS' }), right]), res);
    modal('🎲 주사위 대결', body, [{ label: '닫기', onClick: () => {} }]);
    const dl = left.querySelector('.die') as HTMLElement, dr = right.querySelector('.die') as HTMLElement;
    const start = performance.now();
    await new Promise<void>((done) => {
      const tick = () => {
        const t = performance.now() - start;
        dl.textContent = t >= 1100 ? DICE[da] : DICE[1 + Math.floor(Math.random() * 6)];
        dr.textContent = t >= 1700 ? DICE[db2] : DICE[1 + Math.floor(Math.random() * 6)];
        if (t >= 1700) done(); else window.setTimeout(tick, 80);
      };
      tick();
    });
    w.holdCoins(false);
    (winner === 'a' ? left : right).classList.add('win');
    const winNick = winner === 'a' ? d.an : d.bn;
    res.textContent = won ? `${da} : ${db2} · 이겼다! 💰 +${num(pay)}` : `${da} : ${db2} · ${winNick} 님 승리. 판돈 ${num(d.s)}코인을 잃었습니다.`;
    if (won) {
      w.events.emit('ach', 'duelWin'); // 업적 수첩: 내기 승리 (2026-12-14)
      w.toast(`🎲 주사위 대결 승리! 💰 +${num(pay)}`);
    }
    w.events.emit('log', { channel: 'sys', from: '', text: `🎲 주사위 대결 ${d.an} ${da} : ${db2} ${d.bn} · ${won ? `승리 💰+${num(pay)}` : `패배 (판돈 ${num(d.s)})`}`, ts: serverNow() });
    this.drop(id);
    this.busy = false;
  }

  // ---- 낚시 내기 ----
  // 위쪽에 작은 띠를 띄우고(남은 시간, 내 최고·상대 최고) 내기 노드를 지켜본다. 물고기를 잡으면 onCatch 가 내 최고 크기를 적는다
  private async startFish(id: string, d: Duel): Promise<void> {
    const w = this.w;
    if (!d.acc || this.fish) return;
    const side: 'a' | 'b' = d.a === w.uid ? 'a' : 'b';
    this.busy = true;
    const bar = el('div', { id: 'duel-bar' });
    (document.getElementById('hud') || document.body).append(bar);
    const f = { id, d, side, off: () => {}, timer: 0, bar, ending: false };
    this.fish = f;
    this.keep(id);
    this.setFishMark(fishDuelUntil(d)); // 이때부터 끝날 때까지 두 사람은 건드릴 수 없다 (shared/duel.ts)
    f.off = onValue(ref(db, `duel/${id}`), (s) => { const v = s.val() as Duel | null; if (v) { f.d = v; this.paintFish(); } }, () => {});
    f.timer = window.setInterval(() => { this.paintFish(); if (fishDuelClosed(f.d, serverNow()) && !f.ending) { f.ending = true; void this.endFish(); } }, 500);
    this.paintFish();
    const opp = side === 'a' ? d.bn : d.an;
    w.toast(`🎣 ${opp} 님과 낚시 내기 시작! ${DUEL_FISH_MS / 60000}분 동안 더 큰 물고기를 잡으세요. 그동안은 아무도 두 사람을 건드릴 수 없어요.`);
    w.events.emit('log', { channel: 'sys', from: '', text: `🎣 ${opp} 님과 낚시 내기 시작 (판돈 ${num(d.s)}, ${DUEL_FISH_MS / 60000}분)`, ts: serverNow() });
  }
  private paintFish(): void {
    const f = this.fish; if (!f) return;
    const d = f.d, mine = (f.side === 'a' ? d.fa : d.fb) || 0, theirs = (f.side === 'a' ? d.fb : d.fa) || 0;
    const left = Math.max(0, (d.acc || 0) + DUEL_FISH_MS - serverNow());
    const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
    const time = left > 0 ? `${mm}:${ss < 10 ? '0' : ''}${ss}` : '집계 중…';
    f.bar.textContent = `🎣 낚시 내기 vs ${f.side === 'a' ? d.bn : d.an} · ${time} · 나 ${mine ? fmtSize(mine) : '-'} / 상대 ${theirs ? fmtSize(theirs) : '-'}`;
    f.bar.classList.toggle('lead', mine > theirs);
  }
  // 물고기를 잡았다 (fishing.ts 가 부른다): 내기 시간 안이고 내 최고보다 크면 적는다
  onCatch(size: number): void {
    const f = this.fish;
    if (!f || !(size > 0) || !f.d.acc || serverNow() > f.d.acc + DUEL_FISH_MS) return;
    const key = f.side === 'a' ? 'fa' : 'fb';
    if (size <= (f.d[key] || 0)) return;
    f.d = { ...f.d, [key]: size }; // 바로 다음 물고기와 견줄 수 있게 먼저 기억한다
    void callServer('duelFish', { id: f.id, z: size }).then((r) => { if (r.ok) this.w.toast(`🎣 내기 기록 갱신! ${fmtSize(size)}`); });
    this.paintFish();
  }
  // 지금 낚시 내기가 돌고 있다 (수락 뒤 5분): 밀치기·끌기·말랑이·빠따·날라차기·눈덩이를 맞지도 쓰지도 않는다
  fishing(): boolean { const f = this.fish; return !!f && serverNow() < fishDuelUntil(f.d); }
  private endFishUi(): void {
    const f = this.fish; if (!f) return;
    f.off(); clearInterval(f.timer); f.bar.remove();
    this.fish = null;
    this.setFishMark(0);
  }
  // 시간이 끝났다: 서버 도우미에 마무리를 청하고(상대 화면이나 예약 실행이 먼저 했으면 이미 끝나 있다) 결과를 알린다
  private async endFish(): Promise<void> {
    const f = this.fish; if (!f) return;
    let d: Duel | null = null;
    for (let i = 0; i < 4; i++) {
      const r = await callServer<{ end: string }>('duelEnd', { id: f.id });
      d = ((await get(ref(db, `duel/${f.id}`)).catch(() => null))?.val() as Duel | null) || d;
      if (d?.paid || (r.ok && r.end !== 'wait')) break;
      await new Promise((res) => setTimeout(res, 1500)); // 아직 때가 아니라고 했다(시각 어림의 차이) · 못 닿았다: 잠깐 뒤에 다시
    }
    this.endFishUi();
    this.showFish(d || f.d, true);
    this.drop(f.id);
    this.busy = false;
  }
  // 낚시 내기의 결과를 알린다. 돈은 서버 도우미가 이미 줬거나(paid) 곧 준다
  private showFish(d: Duel, announce: boolean): void {
    const w = this.w;
    const me: 'a' | 'b' = d.a === w.uid ? 'a' : 'b';
    const res = fishDuelWinner(d), pay = duelPayout(d.s, this.fee());
    const mine = (me === 'a' ? d.fa : d.fb) || 0, theirs = (me === 'a' ? d.fb : d.fa) || 0;
    const score = `나 ${mine ? fmtSize(mine) : '못 잡음'} : 상대 ${theirs ? fmtSize(theirs) : '못 잡음'}`;
    let text: string;
    if (res === 'tie') text = `🎣 낚시 내기 비김 (${score}). ${d.paid ? `판돈 ${num(d.s)}코인을 돌려받았습니다.` : '판돈은 몇 분 안에 돌아옵니다.'}`;
    else if (res === me) {
      w.events.emit('ach', 'duelWin');
      text = `🎣 낚시 내기 승리! (${score}) ${d.paid ? `💰 +${num(pay)}` : '상금은 몇 분 안에 들어옵니다.'}`;
    } else text = `🎣 낚시 내기 패배 (${score}). 판돈 ${num(d.s)}코인을 잃었습니다.`;
    if (!announce) { if (res === me || res === 'tie') w.toast(text); return; }
    w.toast(text, res !== me && res !== 'tie');
    w.events.emit('log', { channel: 'sys', from: '', text, ts: serverNow() });
  }

  // 접속할 때: 이 기기에 적어 둔 끝나지 않은 내기가 있으면 살펴본다 (신청해 둔 채 나갔거나, 낚시 내기 도중이었거나, 나가 있는 동안 끝났거나)
  private async recover(): Promise<void> {
    const w = this.w;
    const id = this.kept();
    if (!id) return;
    try {
      const read = async (): Promise<Duel | null> => (await get(ref(db, `duel/${id}`))).val() as Duel | null;
      let d = await read();
      if (!d || (d.a !== w.uid && d.b !== w.uid)) { this.drop(id); return; }
      const me: 'a' | 'b' = d.a === w.uid ? 'a' : 'b';
      if (d.acc && d.k === 'fish') {
        if (!d.paid && !fishDuelClosed(d, serverNow())) { await this.startFish(id, d); return; } // 아직 시간 안이다: 이어서 한다
        if (!d.paid) { await callServer('duelEnd', { id }); d = (await read()) || d; }
        this.showFish(d, false);
      } else if (d.acc) {
        // 주사위: 나가 있는 동안 수락되어 끝났다
        if (duelWinner(typeof d.r === 'number' ? d.r : d.acc) === me) w.toast(`🎲 지난 주사위 대결에서 이겨 💰 ${num(duelPayout(d.s, this.fee()))} 을 받았습니다.`);
      } else if (me === 'a' && !d.paid && !d.no) {
        this.busy = true; this.waitFor(id); // 아직 답을 기다리는 중이다 (시간이 지났으면 waitFor 가 마무리를 청한다)
        return;
      } else if (me === 'a') w.toast(`수락되지 않은 내기의 판돈 💰 ${num(d.s)} 을 돌려받았습니다.`);
      this.drop(id);
    } catch { /* ignore */ }
  }
}
