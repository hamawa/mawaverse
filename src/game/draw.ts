// 그림 퀴즈의 진행 (2026-11-30). 설계와 규칙이 지키는 것은 shared/draw.ts 머리말, 판은 drawui.ts.
// 그림방에 들어가 있는 동안만 구독한다 (판이 열릴 때 open, 닫힐 때 close): 그림방 밖의 사람에게는 아무것도 가지 않는다.
// 서버가 없어서 진행을 화면들이 나눠 맡는다:
//   - 제시어: 그리는 사람의 화면이 draw/sec 에 서버 시각을 적고 그것을 읽어 정한다 (남은 차례가 끝나야 읽을 수 있다)
//   - 판정: 그리는 사람의 화면이 방 채팅을 보다가 제시어와 같은 글이 오면 결과(g.win)를 적는다
//   - 시간 끝·다음 차례·끝·정리: 참가한 화면 아무나. 먼저 나설 화면(그리는 사람·다음에 그릴 사람)이 있고 나머지는 저마다 조금 기다렸다가 한다.
//     여럿이 한꺼번에 보내도 규칙이 한 번만 받는다 (결과는 한 번만, 차례 번호는 늘어야 한다)
//   - 참가자가 한 명도 남지 않은 판 (2026-12-14 제보: 모두 나갔는데 판이 안 끝난다): 진행을 맡을 화면이 없다.
//     마지막 참가자가 나갈 때 제 칸과 판을 같이 지우고(unjoin), 끊겨서 남은 판은 그것을 본 화면이 참가하지 않았어도 걷는다 (tick 의 dead).
//     규칙이 "이 쓰기 뒤에 참가자가 없을 때"만 받으므로, 내가 못 본 참가자가 남아 있으면 거부된다
// **내가 보낸 쓰기는 화면에 먼저 반영된다(서버가 거부하면 되돌아온다).** 그래서 결과에 따르는 일(코인·안내)은 내 쓰기가 끝난 뒤에만 한다 (settle):
// 그리는 사람의 판정과 남의 "시간 끝"이 엇갈려 내 쓰기가 거부됐는데 코인을 받는 일이 없게.
import { ref, onValue, onChildAdded, update, set, get, remove, push, onDisconnect, increment, serverTimestamp } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow, onNewChild } from '../firebase/db';
import { sfx } from './audio';
import {
  DRAW_MIN, DRAW_TURN_MS, DRAW_RESULT_MS, DRAW_END_MS, DRAW_STALL_MS, DRAW_GUESS_GAP_MS, DRAW_CHAT_MAX, DRAW_PTS_GUESS, DRAW_PTS_DRAW,
  DRAW_COIN_GUESS, DRAW_COIN_DRAW, DRAW_COIN_TOP, DRAW_NOBODY, STROKE_IDS, SEG_MAX_PTS, DRAW_RECENT_MAX,
  wordPick, usedOf, wordLen, guessIndex, drawOrder, roundsOrder, orderOf, nextTurn, drawTops, drawRank, turnLeft, encodeSeg, decodeOp,
  type DrawPlayer, type DrawGame, type DrawChat, type DrawOp,
} from '../shared/draw';
import { DRAW_WORDS, DRAW_HARD_FROM } from '../shared/drawwords';
import type { WorldCtx } from './state';

export type DrawPhase = 'lobby' | 'play' | 'result' | 'end';

export class DrawMgr {
  players: Record<string, DrawPlayer> = {};
  game: DrawGame | null = null;
  ops: DrawOp[] = [];                       // 이번 차례의 획 (받은 순서)
  private opened = false;
  private offs: (() => void)[] = [];
  private timer = 0;
  private listeners = new Set<() => void>();
  private opListeners = new Set<(op: DrawOp | null) => void>(); // null = 처음부터 다시 그릴 것
  private myKeys = new Set<string>();       // 내가 보낸 획의 키 (돌아온 것을 다시 긋지 않는다)
  private turnKey = '';                     // "판 id:차례". 서버 시각이 아니라 이것으로 "한 번만"을 가른다 (내가 쓴 서버 시각은 두 번 온다)
  private word = -1;                        // 내가 그릴 차례의 제시어 번호
  private wordFor = '';
  private shown = -1;                       // 끝난 차례의 공개된 제시어 번호
  private shownFor = '';
  private did = new Set<string>();
  private busy = false;                     // 내 쓰기 하나가 끝날 때까지 다음 진행을 미룬다
  private jitter = 1000;                    // 남이 먼저 할 일을 기다리는 시간 (화면마다 다르게)
  private strokeId = 0;
  private lastChatAt = 0;
  private lastTry = 0;
  private gotPlayers = false;               // 참가자 목록을 한 번이라도 받았다 (받기 전의 빈 목록을 "아무도 없다"로 읽지 않는다)
  private deadTry = 0;                      // 참가자 없는 판을 걷으려고 마지막으로 보낸 시각 (거부되면 3초 뒤에 다시)
  private recent: number[] = [];            // 이 방에서 내가 본 정답들 (지난 판들 포함. 방을 나갔다 와도 남긴다): 판을 시작할 때 "또 나오면 안 되는 낱말"로 실어 준다

  constructor(private w: WorldCtx) {}

  listen(f: () => void): () => void { this.listeners.add(f); return () => this.listeners.delete(f); }
  onOps(f: (op: DrawOp | null) => void): () => void { this.opListeners.add(f); return () => this.opListeners.delete(f); }
  private emit(): void { this.listeners.forEach((f) => f()); }
  private emitOp(op: DrawOp | null): void { this.opListeners.forEach((f) => f(op)); }
  private key(g: DrawGame | null = this.game): string { return g ? `${g.id}:${g.n}` : ''; }
  private log(text: string): void { this.w.events.emit('log', { channel: 'dr', from: '', text, ts: serverNow() }); } // 방 채팅과 같은 종류: 채팅창에서 밖의 글과 구별된다
  private nick(uid: string): string { return this.players[uid]?.n || this.w.nickOf(uid) || '?'; }

  // ---- 화면이 묻는 것 ----
  get active(): boolean { return this.opened; }
  joined(): boolean { return !!this.players[this.w.uid]; }
  phase(): DrawPhase { const g = this.game; return !g ? 'lobby' : g.st === 'end' ? 'end' : g.win ? 'result' : 'play'; }
  isDrawer(): boolean { return !!this.game && this.game.st === 'play' && this.game.d === this.w.uid; }
  drawing(): boolean { return this.isDrawer() && !this.game!.win; }                    // 지금 내가 그리는 중 (채팅을 못 친다)
  myWord(): string | null { return this.drawing() && this.wordFor === this.key() && this.word >= 0 ? DRAW_WORDS[this.word] : null; }
  revealed(): string | null { return this.shownFor === this.key() && this.shown >= 0 ? DRAW_WORDS[this.shown] : null; }
  noAnswer(): boolean { return this.shownFor === this.key() && this.shown === -2; }   // 끝난 차례에 제시어가 없었다 (그리는 사람이 뽑기 전에 나갔다)
  timeLeft(): number { return this.game && this.game.st === 'play' && !this.game.win ? turnLeft(this.game, serverNow()) : 0; }
  canStart(): boolean { return !this.game && this.joined() && Object.keys(this.players).length >= DRAW_MIN; }
  count(): number { return Object.keys(this.players).length; }
  // 참가자가 한 명도 남지 않은 판: 진행할 화면이 없다 (모두 방을 나갔거나 끊겼다). 본 화면이 걷는다
  dead(): boolean { return !!this.game && this.gotPlayers && this.count() === 0; }

  // ---- 그림방에 들어왔다 / 나갔다 ----
  open(): void {
    if (this.opened) return;
    this.opened = true;
    this.jitter = 600 + Math.random() * 1400;
    this.offs.push(onValue(ref(db, 'draw/o/p'), (s) => { this.players = (s.val() as Record<string, DrawPlayer> | null) || {}; this.gotPlayers = true; this.emit(); }, () => {}));
    this.offs.push(onValue(ref(db, 'draw/o/g'), (s) => this.onGame(s.val() as DrawGame | null), () => {}));
    this.offs.push(onChildAdded(ref(db, 'draw/o/s'), (s) => this.onStroke(s.key || '', s.val()), () => {}));
    this.offs.push(onNewChild('draw/o/c', serverNow() - 1000, 30, (s) => this.onChat(s.key || '', s.val() as DrawChat)));
    this.timer = window.setInterval(() => { void this.tick(); }, 500);
  }
  close(): void {
    if (!this.opened) return;
    this.opened = false;
    if (this.joined()) void this.unjoin();
    for (const off of this.offs) off();
    this.offs = [];
    clearInterval(this.timer);
    this.players = {}; this.game = null; this.ops = []; this.myKeys.clear(); this.turnKey = ''; this.word = -1; this.wordFor = ''; this.shown = -1; this.shownFor = '';
    this.busy = false; this.gotPlayers = false; this.deadTry = 0;
  }

  async join(): Promise<boolean> {
    const w = this.w, me = ref(db, `draw/o/p/${w.uid}`);
    try {
      await onDisconnect(me).remove();
      await set(me, { n: w.profile.nick, a: w.profile.avatar, s: 0, j: serverTimestamp() });
      return true;
    } catch { w.toast('참가하지 못했습니다. 잠시 후 다시 눌러 주세요.', true); return false; }
  }
  // 판이 도는데 내가 마지막 참가자면 판도 같은 쓰기에서 지운다: 참가자가 없는 판은 끝낼 화면이 없어 그대로 남는다.
  // (close 가 부른 직후 목록을 비우므로, 마지막인지는 기다리는 일 앞에서 정한다)
  async unjoin(): Promise<void> {
    const uid = this.w.uid, me = ref(db, `draw/o/p/${uid}`);
    const last = !!this.game && !!this.players[uid] && this.count() === 1;
    try {
      await onDisconnect(me).cancel();
      if (last) {
        try { await update(ref(db), { [`draw/o/p/${uid}`]: null, 'draw/o/g': null }); return; } catch { /* 그 사이에 누가 남아 있었다: 나만 빠진다 */ }
      }
      await remove(me);
    } catch { /* 연결이 끊겼으면 onDisconnect 가 지운다 */ }
  }

  // 판 시작: 지금 참가한 사람들이 참가한 순서로 두 바퀴를 돈다 (ord 에 순서를 두 번 이어 적는다). 점수·획·방 채팅·숨은 칸을 같은 쓰기에서 비운다.
  // 이 방에서 최근에 나온 정답들을 used 에 실어 준다: 판이 바뀌어도 방금 나온 낱말이 또 나오지 않는다 (shared/draw.ts "같은 낱말이 또 나오지 않게")
  async start(): Promise<void> {
    if (!this.canStart() || this.busy) return;
    const ord = roundsOrder(drawOrder(this.players));
    const id = push(ref(db, 'draw/o/g')).key!;
    const used: Record<string, number> = {};
    this.recent.slice(-DRAW_RECENT_MAX).forEach((i, k) => { used['p' + k] = i; });
    const upd: Record<string, unknown> = {
      'draw/o/g': { id, st: 'play', n: 1, tot: ord.length, d: ord[0], at: serverTimestamp(), ord, ...(Object.keys(used).length ? { used } : {}) },
      'draw/o/s': null, 'draw/o/c': null, 'draw/sec': null,
    };
    for (const uid of Object.keys(this.players)) upd[`draw/o/p/${uid}/s`] = 0;
    if (!(await this.write(upd))) this.w.toast('시작하지 못했습니다. (다른 사람이 먼저 시작했을 수 있어요)', true);
  }

  // ---- 판이 바뀌었다 ----
  private onGame(g: DrawGame | null): void {
    this.game = g;
    const key = this.key(g);
    if (key !== this.turnKey) {
      // 차례가 바뀌었다: 그림판을 비운다. 처음 받은 것(방에 막 들어옴)이면 비우지 않는다: 그 차례의 획이 먼저 와 있을 수 있다
      if (this.turnKey) { this.ops = []; this.myKeys.clear(); this.emitOp(null); }
      this.turnKey = key; this.strokeId = 0;
    }
    if (!this.busy) this.settle();
    this.emit();
  }
  // 판의 상태에 따르는 일들 (한 번씩만): 차례 안내, 결과에 따른 코인, 끝난 판의 1등 보너스. 내 쓰기가 진행 중일 때는 부르지 않는다
  private settle(): void {
    const g = this.game, w = this.w;
    if (!g || this.dead()) return; // 참가자가 없는 판: 곧 걷힌다 (차례 안내를 띄우지 않는다)
    const key = this.key(g), me = w.uid;
    if (g.st === 'play' && !g.win && !this.did.has('turn:' + key)) {
      this.did.add('turn:' + key);
      this.log(`🎨 ${g.n}번째 차례: ${g.d === me ? '내가 그릴 차례예요! (글자·숫자를 써서 알려 주면 안 돼요)' : `${this.nick(g.d)} 님이 그립니다.`}`);
      if (g.d === me) sfx('on');
    }
    if (g.win && !this.did.has('win:' + key)) {
      this.did.add('win:' + key);
      const u = g.win.u, won = u !== DRAW_NOBODY;
      if (won && u === me) { void w.wallet.earn(DRAW_COIN_GUESS); sfx('win'); }
      else if (won && g.d === me) { void w.wallet.earn(DRAW_COIN_DRAW); sfx('coin'); }
      else sfx('ui');
      void this.reveal(key).then((word) => {
        const ans = word ? `「${word}」` : '(알 수 없음)';
        if (won) this.log(`✅ ${this.nick(u)} 님 정답! ${ans}${u === me ? ` 💰+${DRAW_COIN_GUESS}` : g.d === me ? ` 💰+${DRAW_COIN_DRAW}` : ''}`);
        else this.log(`⏰ 맞힌 사람이 없어요. 정답은 ${ans}`);
      });
    }
    if (g.st === 'end' && !this.did.has('end:' + g.id)) {
      this.did.add('end:' + g.id);
      const tops = drawTops(this.players), rank = drawRank(this.players);
      if (tops.includes(me)) { void w.wallet.earn(DRAW_COIN_TOP); sfx('win', { k: 2 }); if (rank.length && rank[0].s > 0) w.events.emit('ach', 'drawTop'); } // 업적 수첩: 그림 퀴즈 1등 (점수가 난 판만. 2026-12-07)
      this.log(rank.length && rank[0].s > 0 ? `🏁 그림 퀴즈 끝! 1등 ${tops.map((u) => this.nick(u)).join(' · ')} (${rank[0].s}점)${tops.includes(me) ? ` 💰+${DRAW_COIN_TOP}` : ''}` : '🏁 그림 퀴즈 끝! 이번 판은 점수를 낸 사람이 없어요.');
    }
  }
  // 끝난 차례의 정답: 숨은 칸이 이제 모두에게 열렸다. 그린 사람은 이미 알고 있다
  private async reveal(key: string): Promise<string | null> {
    if (this.wordFor === key && this.word >= 0) { this.shown = this.word; this.shownFor = key; this.remember(this.word); this.emit(); return DRAW_WORDS[this.word]; }
    try {
      const sec = (await get(ref(db, 'draw/sec'))).val() as number | null;
      if (this.key() !== key) return null;
      if (typeof sec !== 'number') { this.shown = -2; this.shownFor = key; this.emit(); return null; }
      this.shown = wordPick(sec, DRAW_WORDS.length, DRAW_HARD_FROM, usedOf(this.game)); this.shownFor = key; this.remember(this.shown); this.emit();
      return DRAW_WORDS[this.shown] ?? null;
    } catch { return null; }
  }
  private remember(i: number): void {
    if (i < 0 || this.recent.includes(i)) return;
    this.recent.push(i);
    if (this.recent.length > DRAW_RECENT_MAX * 2) this.recent.shift();
  }

  // ---- 0.5초마다: 내가 맡을 진행이 있나 ----
  async tick(): Promise<void> {
    const g = this.game;
    if (!g || this.busy) return;
    const now = serverNow(), me = this.w.uid, key = this.key(g);
    // 참가자가 한 명도 없는 판은 누가 보든 걷는다 (참가하지 않은 구경꾼·방에 막 들어온 사람도). 판만 지운다: 남은 획·방 채팅·숨은 칸은 다음 판을 시작하는 쓰기가 비운다
    if (this.dead()) { if (now - this.deadTry >= 3000) { this.deadTry = now; await this.write({ 'draw/o/g': null }); } return; }
    if (!this.joined()) return; // 그 밖의 진행은 참가한 사람만 맡는다 (규칙도 참가자의 쓰기만 받는다)
    if (g.st === 'play' && !g.win) {
      const mine = g.d === me;
      if (mine && this.wordFor !== key) { if (now - this.lastTry > 1500) { this.lastTry = now; await this.pickWord(key); } return; }
      const over = now - (g.at + DRAW_TURN_MS);
      if (over >= DRAW_STALL_MS) { await this.write({ 'draw/o/g': null }); return; }                 // 아무도 끝내지 못한 판 (모두 나갔다)
      if (!this.players[g.d]) { if (this.waited('gone:' + key, this.jitter)) await this.endTurn(DRAW_NOBODY); return; } // 그리는 사람이 나갔다
      if (over >= (mine ? 0 : 1000 + this.jitter)) await this.endTurn(DRAW_NOBODY);                 // 시간 끝
    } else if (g.st === 'play' && g.win) {
      const since = now - g.win.at;
      const next = nextTurn(g, (u) => !!this.players[u]);
      const first = next ? orderOf(g)[next - 1] === me : g.d === me; // 먼저 나설 화면: 다음에 그릴 사람 (끝나는 판이면 방금 그린 사람)
      if (since >= DRAW_STALL_MS) await this.write({ 'draw/o/g': null });
      else if (since >= DRAW_RESULT_MS + (first ? 0 : this.jitter)) await this.advance(next);
    } else if (g.st === 'end') {
      if (now - (g.end || 0) >= DRAW_END_MS + (g.d === me ? 0 : this.jitter)) await this.write({ 'draw/o/g': null, 'draw/o/s': null, 'draw/o/c': null, 'draw/sec': null });
    }
  }
  private since: Record<string, number> = {};
  private waited(k: string, ms: number): boolean { const t = performance.now(); if (!this.since[k]) this.since[k] = t; return t - this.since[k] >= ms; }

  // 내 차례의 제시어: 숨은 칸에 서버 시각을 적고(이미 있으면 그대로: 새로고침한 경우) 읽어서 정한다
  private async pickWord(key: string): Promise<void> {
    this.busy = true;
    try {
      const r = ref(db, 'draw/sec');
      let sec = (await get(r)).val() as number | null;
      if (typeof sec !== 'number') { await set(r, serverTimestamp()); sec = (await get(r)).val() as number | null; }
      if (typeof sec === 'number' && this.key() === key) {
        this.word = wordPick(sec, DRAW_WORDS.length, DRAW_HARD_FROM, usedOf(this.game)); this.wordFor = key; // 어려운 낱말 위주로, 이미 나온 낱말은 피해서
        const len = wordLen(DRAW_WORDS[this.word]); // 글자 수만 모두에게 알린다 (힌트)
        if (this.game && this.game.len !== len) await update(ref(db), { 'draw/o/g/len': len });
      }
    } catch { /* 다음에 다시 */ }
    this.busy = false;
    this.settle(); this.emit();
  }
  // 차례의 결과를 적는다 (한 번만 받아들여진다). 맞힌 사람이 있으면 점수도 같은 쓰기에
  private async endTurn(u: string, k?: string): Promise<boolean> {
    const g = this.game; if (!g || g.win) return false;
    const upd: Record<string, unknown> = { 'draw/o/g/win': { u, at: serverTimestamp(), ...(k ? { k } : {}) } };
    if (u !== DRAW_NOBODY) { upd[`draw/o/p/${u}/s`] = increment(DRAW_PTS_GUESS); upd[`draw/o/p/${g.d}/s`] = increment(DRAW_PTS_DRAW); }
    return this.write(upd);
  }
  private async advance(next: number): Promise<void> {
    const g = this.game; if (!g) return;
    // 방금 끝난 차례의 정답 번호를 같이 적는다: 이 판의 남은 차례에 그 낱말이 또 나오지 않게 (아직 못 읽었으면 적지 않는다: 그 낱말만 다시 나올 수 있다)
    const seen = this.shownFor === this.key(g) && this.shown >= 0 ? { [`draw/o/g/used/t${g.n}`]: this.shown } : {};
    if (next) await this.write({ 'draw/o/g/n': next, 'draw/o/g/d': orderOf(g)[next - 1], 'draw/o/g/at': serverTimestamp(), 'draw/o/g/win': null, 'draw/o/g/len': null, 'draw/o/s': null, 'draw/sec': null, ...seen });
    else await this.write({ 'draw/o/g/st': 'end', 'draw/o/g/end': serverTimestamp(), 'draw/o/s': null });
  }
  // 진행을 바꾸는 쓰기 하나. 거부돼도(남이 먼저 했다) 조용히 넘어간다. 끝난 뒤에 상태에 따르는 일을 한다
  private async write(upd: Record<string, unknown>): Promise<boolean> {
    this.busy = true;
    let ok = true;
    try { await update(ref(db), upd); } catch { ok = false; }
    this.busy = false;
    this.settle(); this.emit();
    return ok;
  }
  // 그리는 사람: 모르는 낱말이면 넘긴다 (점수 없이 다음 차례)
  async pass(): Promise<void> { if (this.drawing() && !this.busy) await this.endTurn(DRAW_NOBODY); }

  // ---- 방 채팅 = 정답 입력 ----
  // chat.ts 가 그림방 안에서 보내는 일반 채팅을 이리로 돌린다. 돌려주는 것: 한 번에 쓸 칸들, 또는 못 보내는 까닭(글)
  chatUpdate(text: string, logKey: string): Record<string, unknown> | string {
    const w = this.w, now = serverNow();
    if (this.drawing()) return '그리는 동안에는 채팅을 칠 수 없어요.';
    if (now - this.lastChatAt < DRAW_GUESS_GAP_MS) return '조금 천천히 적어 주세요. (1.5초에 한 번)';
    this.lastChatAt = now;
    const t = text.slice(0, DRAW_CHAT_MAX);
    const base = { u: w.uid, n: w.profile.nick, ts: serverTimestamp() };
    const key = push(ref(db, 'draw/o/c')).key!;
    return {
      [`draw/o/c/${key}`]: { ...base, t, i: guessIndex(t, DRAW_WORDS) },
      [`users/${w.uid}/lastMsg`]: serverTimestamp(),
      [`logs/chat/${logKey}`]: { ...base, c: 'dr', t },
    };
  }
  chatFailed(): void { this.lastChatAt = 0; }
  private onChat(key: string, c: DrawChat | null): void {
    if (!c || typeof c.t !== 'string') return;
    const w = this.w, me = w.uid;
    w.events.emit('log', { channel: 'dr', uid: c.u, from: c.n, text: c.t, ts: c.ts, self: c.u === me });
    w.setBubble(c.u, { text: c.t, kind: 'near', at: performance.now() });
    // 내가 그리는 중이면 판정한다: 제시어와 같은 글을 처음 쓴 참가자가 맞힌 사람이다
    const g = this.game;
    if (g && this.drawing() && this.wordFor === this.key(g) && c.i === this.word && c.u !== me && this.players[c.u] && !this.busy) void this.endTurn(c.u, key);
  }

  // ---- 그리기 ----
  newStroke(): number { this.strokeId = (this.strokeId + 1) % STROKE_IDS; return this.strokeId; }
  // 획의 한 토막을 보낸다 (내 화면에는 바로 그려져 있다: 판이 직접 긋는다)
  seg(id: number, c: number, wd: number, pts: number[]): void {
    if (!this.drawing() || pts.length < 2) return;
    for (let i = 0; i < pts.length; i += SEG_MAX_PTS * 2) this.send({ k: 'p', id, c, w: wd, pts: pts.slice(i, i + SEG_MAX_PTS * 2) }, false);
  }
  undo(): void { if (this.drawing()) this.send({ k: 'u' }, true); }
  wipe(): void { if (this.drawing()) this.send({ k: 'x' }, true); }
  private send(op: DrawOp, redraw: boolean): void {
    const key = push(ref(db, 'draw/o/s')).key!;
    this.myKeys.add(key);
    this.ops.push(op);
    if (redraw) this.emitOp(null);
    set(ref(db, `draw/o/s/${key}`), op.k === 'p' ? encodeSeg(op.id, op.c, op.w, op.pts) : op.k).catch(() => {});
  }
  private onStroke(key: string, v: unknown): void {
    if (this.myKeys.has(key)) return;
    const op = decodeOp(v);
    if (!op) return;
    this.ops.push(op);
    if (op.k === 'p' && this.isDrawer()) this.strokeId = Math.max(this.strokeId, op.id); // 그리다가 새로고침했다: 획 번호를 이어 간다
    this.emitOp(op.k === 'p' ? op : null);
  }
}
