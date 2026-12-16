// 그림방 판 (2026-11-30): 그림방에 들어가 있는 동안 뜨는 패널. 진행은 draw.ts, 설계는 shared/draw.ts.
// 포커·슬롯 판과 같은 뿌리(#casino)를 써서 자리·모양·폰의 전체 화면을 그대로 받는다. PC 에서는 그림판이 들어가게 더 넓다 (styles.css 의 #casino.draw).
// 정답은 채팅으로 적는다 (chat.ts 가 그림방 안의 일반 채팅을 방 채팅으로 돌린다): 판에는 입력칸이 없다. 폰에서는 화면 아래 216px 이 채팅 자리다.
// **그림판(canvas)은 판을 여는 동안 한 번만 만든다**: 다시 만들면 긋던 획이 끊긴다. 바뀌는 것은 둘레의 글·단추뿐이고, 그것도 내용이 달라졌을 때만 다시 그린다.
import { el } from '../shared/util';
import { confirmModal } from './ui';
import {
  PAD_W, PAD_H, DRAW_COLORS, DRAW_ERASER, DRAW_PAPER, DRAW_WIDTHS, DRAW_MIN, DRAW_TURN_MS, DRAW_NOBODY, DRAW_PTS_GUESS, DRAW_PTS_DRAW,
  drawRank, liveOps, typingBox, strokeColor, strokeWidth, brushCursor, CURSOR_RING, CURSOR_TICK_GAP, CURSOR_TICK_LEN, DRAW_WIDTH_NAMES, type DrawOp,
} from '../shared/draw';
import type { DrawMgr } from './draw';

export interface DrawHost { uid: string; draw: DrawMgr; toast(msg: string, err?: boolean): void; leaveCasino(): Promise<void> }
const SCALE = 2;          // 그림판의 실제 픽셀은 좌표의 두 배 (선이 덜 거칠다)
const MIN_STEP = 2.5;     // 이보다 덜 움직인 점은 버린다 (좌표 단위)
const FLUSH_PTS = 24;     // 점이 이만큼 모이면 보낸다
const FLUSH_MS = 300;     // 아니면 이만큼마다 보낸다

export class DrawPanel {
  private root: HTMLElement | null = null;
  private offs: (() => void)[] = [];
  private timer = 0;
  private cv!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private parts!: { turn: HTMLElement; time: HTMLElement; bar: HTMLElement; word: HTMLElement; banner: HTMLElement; tools: HTMLElement; scores: HTMLElement; hint: HTMLElement };
  private sigs: Record<string, string> = {};
  private color = 0;
  private width = 1;
  private curSig = '';                              // 지금 입혀 둔 마우스 커서 (색·굵기·그림판 너비)
  private curCv: HTMLCanvasElement | null = null;   // 커서 그림을 만드는 작은 캔버스
  private typingSig = '';                           // 폰에서 정답을 치는 동안 맞춰 둔 자리 (빈 글 = 안 맞춤)
  private cur: { id: number; pts: number[]; sent: number; at: number; c: number; w: number } | null = null; // 긋는 중인 획 (sent: 보낸 점까지의 자리. c·w: 시작할 때의 색·굵기)
  constructor(private h: DrawHost) {}

  get open(): boolean { return !!this.root; }

  show(): void {
    if (this.root) return;
    const root = el('div', { id: 'casino', class: 'draw' });
    const head = el('div', { class: 'ch' });
    const turn = el('span', { class: 'turn' }), time = el('span', { class: 'time' });
    const out = el('button', { class: 'btn small out', text: '나가기' });
    out.onclick = () => { void this.h.leaveCasino(); };
    head.append(el('b', { text: '🎨 그림방' }), turn, el('span', { class: 'sp' }), time, out);
    const barBox = el('div', { class: 'dbar' }), bar = el('i');
    barBox.append(bar);
    const word = el('div', { class: 'dword' });
    const padBox = el('div', { class: 'dpadbox' });
    const cv = el('canvas', { class: 'dpad' });
    cv.width = PAD_W * SCALE; cv.height = PAD_H * SCALE;
    const banner = el('div', { class: 'dbanner' });
    padBox.append(cv, banner);
    const tools = el('div', { class: 'dtools' }), scores = el('div', { class: 'dscores' }), hint = el('div', { class: 'dhint' });
    root.append(head, barBox, word, padBox, tools, scores, hint);
    (document.getElementById('app') || document.body).append(root);
    document.body.classList.add('in-casino');
    this.root = root; this.cv = cv; this.ctx = cv.getContext('2d')!;
    this.parts = { turn, time, bar, word, banner, tools, scores, hint };
    this.sigs = {}; this.cur = null; this.curSig = '';
    this.bindPad();
    this.h.draw.open();
    this.offs.push(this.h.draw.listen(() => this.sync()));
    this.offs.push(this.h.draw.onOps((op) => { if (op && op.k === 'p') this.drawSeg(op); else this.redraw(); }));
    this.timer = window.setInterval(() => this.tick(), 250);
    // 폰: 채팅칸을 열고 닫을 때, 키보드가 올라오고 내려갈 때 다시 맞춘다 (tick 도 0.25초마다 본다: 알림이 안 오는 기기)
    document.body.classList.add('in-draw');
    const inp = document.getElementById('chat-input'), vv = window.visualViewport, fit = (): void => this.syncTyping();
    for (const [t, ev] of [[inp, 'focus'], [inp, 'blur'], [vv, 'resize'], [vv, 'scroll']] as const) { t?.addEventListener(ev, fit); this.offs.push(() => t?.removeEventListener(ev, fit)); }
    this.redraw();
    this.sync();
  }
  hide(): void {
    if (!this.root) return;
    clearInterval(this.timer);
    for (const off of this.offs) off();
    this.offs = [];
    this.h.draw.close();
    this.root.remove(); this.root = null; this.cur = null;
    this.setTyping(null);
    document.body.classList.remove('in-casino', 'in-draw');
  }

  // ---- 폰에서 정답을 치는 동안 (2026-12-16 건의) ----
  // 키보드 위에 보이는 자리에 게임 화면(#app)을 맞추고, 판은 제시어 줄 · 그림판 · 채팅 두 줄 · 입력칸만 남긴다 (styles.css 의 body.draw-typing).
  // 내가 그릴 차례가 되면 키보드를 닫는다: 그리는 동안에는 채팅을 칠 수 없고 도구가 보여야 한다
  private syncTyping(): void {
    if (!this.root || !document.body.classList.contains('mobile')) return;
    const inp = document.getElementById('chat-input'), vv = window.visualViewport;
    if (!inp || !vv || document.activeElement !== inp) { this.setTyping(null); return; }
    if (this.h.draw.drawing()) { inp.blur(); this.setTyping(null); return; }
    const dock = document.body.classList.contains('dj-dock') ? parseFloat(document.body.style.getPropertyValue('--dj-dock')) || 0 : 0;
    this.setTyping(typingBox(vv.offsetTop, vv.height, dock));
  }
  private setTyping(box: { top: number; height: number } | null): void {
    const sig = box ? `${box.top}|${box.height}` : '';
    if (sig === this.typingSig) return;
    this.typingSig = sig;
    const b = document.body, log = document.getElementById('chat-log');
    b.classList.toggle('draw-typing', !!box);
    if (box) { b.style.setProperty('--ty-top', `${box.top}px`); b.style.setProperty('--ty-h', `${box.height}px`); }
    else { b.style.removeProperty('--ty-top'); b.style.removeProperty('--ty-h'); }
    if (log) log.scrollTop = log.scrollHeight; // 채팅창의 높이가 달라졌다: 맨 아래(가장 새 글)를 보여 준다
  }

  // 내용이 달라졌을 때만 그 칸을 다시 그린다 (누르던 단추가 사라지지 않게)
  private part(name: keyof DrawPanel['parts'], sig: string, build: (box: HTMLElement) => void): void {
    if (this.sigs[name] === sig) return;
    this.sigs[name] = sig;
    const box = this.parts[name];
    box.innerHTML = '';
    build(box);
  }

  private sync(): void {
    if (!this.root) return;
    const d = this.h.draw, g = d.game, me = this.h.uid, ph = d.phase();
    const joined = d.joined(), drawing = d.drawing(), myWord = d.myWord(), shown = d.revealed() || (d.noAnswer() ? '없음' : null);
    const rank = drawRank(d.players);
    const who = (uid: string): string => d.players[uid]?.n || '?';
    this.root.classList.toggle('mine', drawing);
    if (!drawing && this.cur) this.cur = null; // 차례가 끝났다: 긋던 획을 버린다

    this.part('turn', `${ph}|${g?.n}|${g?.tot}`, (b) => { b.textContent = g && ph !== 'end' ? `${g.n} / ${g.tot} 차례` : ph === 'end' ? '끝' : '대기실'; });

    this.part('word', `${ph}|${g?.d}|${who(g?.d || '')}|${myWord}|${shown}|${g?.len}`, (b) => {
      if (!g) { b.append(el('span', { text: `한 사람씩 돌아가며 그리고, 나머지는 채팅으로 맞혀요.` })); return; }
      if (ph === 'end') { b.append(el('span', { text: '이번 판이 끝났어요.' })); return; }
      if (ph === 'result') { b.append(el('span', { text: '정답' }), el('b', { class: 'w', text: shown || '…' })); return; }
      if (drawing) { b.append(el('span', { text: '내가 그릴 차례 · 제시어' }), el('b', { class: 'w', text: myWord || '뽑는 중…' })); return; }
      b.append(el('span', { text: `${who(g.d)} 님이 그리는 중` }), el('span', { class: 'sp' }));
      if (g.len) { const s = el('span', { class: 'slots' }); for (let i = 0; i < g.len; i++) s.append(el('i')); b.append(el('span', { text: `정답 ${g.len}글자` }), s); }
    });

    this.part('banner', `${ph}|${joined}|${d.count()}|${d.canStart()}|${g?.win?.u}|${shown}|${ph === 'end' || ph === 'lobby' ? rank.map((r) => r.uid + r.s).join(',') : ''}|${drawing && !myWord}`, (b) => {
      b.className = 'dbanner' + (ph === 'lobby' || ph === 'end' ? ' full' : ph === 'result' ? ' strip' : drawing && !myWord ? ' strip' : ' off');
      if (ph === 'lobby') {
        b.append(el('div', { class: 'big', text: `참가 ${d.count()}명` }));
        b.append(el('div', { class: 'sub', text: d.count() >= DRAW_MIN ? '참가한 사람이 두 번씩 그리면 끝나요. (두 바퀴)' : `${DRAW_MIN}명부터 시작할 수 있어요.` }));
        if (rank.length) b.append(el('div', { class: 'names', text: rank.map((r) => r.n).join(' · ') }));
        const row = el('div', { class: 'row' });
        const j = el('button', { class: 'btn' + (joined ? '' : ' primary'), text: joined ? '참가 취소' : '참가' });
        j.onclick = () => { j.disabled = true; void (joined ? d.unjoin() : d.join()).finally(() => { j.disabled = false; }); };
        row.append(j);
        if (joined) { const s = el('button', { class: 'btn primary', text: '시작' }); s.disabled = !d.canStart(); s.onclick = () => { s.disabled = true; void d.start(); }; row.append(s); }
        b.append(row);
      } else if (ph === 'end') {
        b.append(el('div', { class: 'big', text: '🏁 결과' }));
        const list = el('div', { class: 'rank' });
        rank.slice(0, 8).forEach((r, i) => list.append(el('div', { class: i === 0 && r.s > 0 ? 'top' : '', text: `${i + 1}. ${r.n}${r.uid === me ? ' (나)' : ''} · ${r.s}점` })));
        b.append(list, el('div', { class: 'sub', text: '잠시 후 대기실로 돌아갑니다.' }));
      } else if (ph === 'result' && g?.win) {
        const u = g.win.u;
        b.append(el('div', { class: 'big', text: u === DRAW_NOBODY ? '⏰ 맞힌 사람이 없어요' : `✅ ${who(u)} 님 정답!` }));
        b.append(el('div', { class: 'sub', text: d.noAnswer() ? '제시어를 뽑기 전에 차례가 끝났어요.' : `정답은 「${shown || '…'}」` }));
      } else if (drawing && !myWord) b.append(el('div', { class: 'sub', text: '제시어를 뽑는 중…' }));
    });

    this.part('tools', `${drawing}|${this.color}|${this.width}`, (b) => {
      b.style.display = drawing ? '' : 'none';
      if (!drawing) return;
      const r1 = el('div', { class: 'row' });
      DRAW_COLORS.forEach((c, i) => { const s = el('button', { class: 'sw' + (this.color === i ? ' on' : '') }); s.style.background = c; s.onclick = () => { this.color = i; this.sync(); }; r1.append(s); });
      r1.append(el('span', { class: 'sp' }));
      // 굵기: 그 굵기의 짧은 선을 보여 준다 (전에는 흰 점 셋이라 굵기 단추인 줄 알아보기 어려웠다). 글자 "굵기"는 PC 에서만 (폰은 줄이 꽉 찬다)
      const wds = el('span', { class: 'wds' });
      wds.append(el('span', { class: 'lab', text: '굵기' }));
      DRAW_WIDTHS.forEach((wd, i) => {
        const s = el('button', { class: 'wd' + (this.width === i ? ' on' : ''), title: DRAW_WIDTH_NAMES[i], 'aria-label': DRAW_WIDTH_NAMES[i] });
        const line = el('i'); line.style.height = `${wd}px`;
        s.append(line); s.onclick = () => { this.width = i; this.sync(); }; wds.append(s);
      });
      r1.append(wds);
      const r2 = el('div', { class: 'row' });
      const er = el('button', { class: 'btn small' + (this.color === DRAW_ERASER ? ' on' : ''), text: '지우개' });
      er.onclick = () => { this.color = this.color === DRAW_ERASER ? 0 : DRAW_ERASER; this.sync(); };
      const un = el('button', { class: 'btn small', text: '↶ 되돌리기' });
      un.onclick = () => { this.flush(true); this.h.draw.undo(); };
      const cl = el('button', { class: 'btn small', text: '전체 지우기' });
      cl.onclick = () => { this.cur = null; this.h.draw.wipe(); };
      const ps = el('button', { class: 'btn small', text: '넘기기' });
      ps.onclick = async () => { if (await confirmModal('이 제시어를 넘길까요? 점수 없이 다음 사람 차례가 돼요.', '넘기기')) void this.h.draw.pass(); };
      r2.append(er, un, cl, el('span', { class: 'sp' }), ps);
      b.append(r1, r2);
    });

    this.part('scores', `${ph}|${g?.d}|${rank.map((r) => r.uid + r.n + r.s).join(',')}`, (b) => {
      b.style.display = ph === 'lobby' ? 'none' : '';
      for (const r of rank) {
        const s = el('span', { class: (g && g.st === 'play' && r.uid === g.d ? 'd ' : '') + (r.uid === me ? 'me' : '') });
        s.append(document.createTextNode(`${g && g.st === 'play' && r.uid === g.d ? '🎨 ' : ''}${r.n}${r.uid === me ? ' (나)' : ''}`), el('b', { text: String(r.s) }));
        b.append(s);
      }
    });

    this.part('hint', `${ph}|${joined}|${drawing}`, (b) => {
      b.textContent = ph === 'lobby' ? '' : drawing ? '글자·숫자를 써서 알려 주면 안 돼요.'
        : !joined ? '구경 중이에요. 대기실에서 "참가"를 누르면 다음 판부터 같이 해요.'
        : ph === 'play' ? `채팅으로 정답을 적으세요. 가장 먼저 맞힌 사람 +${DRAW_PTS_GUESS}점, 그린 사람 +${DRAW_PTS_DRAW}점.` : '';
    });
    this.tick();
  }

  // 남은 시간 (0.25초마다): 글자와 막대만 고친다. 긋는 중이면 모인 점을 보낸다
  private tick(): void {
    if (!this.root) return;
    const d = this.h.draw, left = d.timeLeft(), playing = d.phase() === 'play';
    this.parts.time.textContent = playing ? `⏱ ${Math.ceil(left / 1000)}` : '';
    this.parts.time.classList.toggle('hurry', playing && left <= 10000);
    this.parts.bar.style.width = playing ? `${Math.max(0, Math.min(100, (left / DRAW_TURN_MS) * 100))}%` : '0%';
    this.syncCursor();
    this.syncTyping();
    if (this.cur && performance.now() - this.cur.at >= FLUSH_MS) this.flush(false);
  }

  // ---- 그림판 ----
  private redraw(): void {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = DRAW_PAPER; c.fillRect(0, 0, this.cv.width, this.cv.height);
    for (const op of liveOps(this.h.draw.ops)) this.drawSeg(op);
  }
  private drawSeg(op: Extract<DrawOp, { k: 'p' }>): void { this.stroke(op.c, op.w, op.pts); }
  private stroke(col: number, wd: number, pts: readonly number[]): void {
    const c = this.ctx;
    c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    c.strokeStyle = c.fillStyle = strokeColor(col);
    c.lineWidth = strokeWidth(col, wd); c.lineCap = 'round'; c.lineJoin = 'round';
    if (pts.length === 2) { c.beginPath(); c.arc(pts[0], pts[1], c.lineWidth / 2, 0, Math.PI * 2); c.fill(); return; }
    c.beginPath(); c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.stroke();
  }
  private pos(e: PointerEvent): [number, number] {
    const r = this.cv.getBoundingClientRect();
    const x = ((e.clientX - r.left) / Math.max(1, r.width)) * PAD_W, y = ((e.clientY - r.top) / Math.max(1, r.height)) * PAD_H;
    return [Math.max(0, Math.min(PAD_W - 1, Math.round(x))), Math.max(0, Math.min(PAD_H - 1, Math.round(y)))];
  }
  // ---- 마우스 커서 ----
  // 내가 그릴 차례에는 지금 고른 색·굵기의 점을 커서로 쓴다 (설계와 크기 계산은 shared/draw.ts 의 "붓 커서").
  // 색·굵기·그림판의 화면 너비가 바뀔 때만 다시 만든다 (창 크기를 바꾸면 그림판도 커지거나 작아진다: tick 이 0.25초마다 본다).
  // 만들지 못하면 비워 둔다: 그때는 styles.css 의 십자 커서가 그대로 쓰인다
  private syncCursor(): void {
    const on = this.h.draw.drawing();
    const wpx = on ? Math.round(this.cv.getBoundingClientRect().width) : 0;
    const sig = `${on}|${this.color}|${this.width}|${wpx}`;
    if (sig === this.curSig) return;
    this.curSig = sig;
    this.cv.style.cursor = (on && wpx > 0 && this.cursorCss(wpx / PAD_W)) || '';
  }
  private cursorCss(scale: number): string | null {
    const b = brushCursor(this.color, this.width, scale);
    if (!b) return null;
    try {
      const cv = this.curCv || (this.curCv = document.createElement('canvas'));
      cv.width = cv.height = b.size;
      const c = cv.getContext('2d');
      if (!c) return null;
      const m = b.hot + 0.5, dark = 'rgba(0, 0, 0, 0.8)';
      const disc = (r: number, fill: string): void => { c.beginPath(); c.arc(m, m, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); };
      disc(b.r + CURSOR_RING, dark); disc(b.r + CURSOR_RING - 1, '#fff'); disc(b.r, strokeColor(this.color)); // 어두운 테 → 흰 테 → 점
      if (b.ticks) {
        const a = Math.ceil(b.r + CURSOR_RING) + CURSOR_TICK_GAP, n = CURSOR_TICK_LEN;
        for (const [fill, pad] of [['#fff', 1], [dark, 0]] as const) { // 흰 바탕을 한 칸 넓게 깔고 그 위에 어두운 눈금
          c.fillStyle = fill;
          c.fillRect(b.hot + a - pad, b.hot - pad, n + pad * 2, 1 + pad * 2);
          c.fillRect(b.hot - a - n + 1 - pad, b.hot - pad, n + pad * 2, 1 + pad * 2);
          c.fillRect(b.hot - pad, b.hot + a - pad, 1 + pad * 2, n + pad * 2);
          c.fillRect(b.hot - pad, b.hot - a - n + 1 - pad, 1 + pad * 2, n + pad * 2);
        }
      }
      return `url(${cv.toDataURL('image/png')}) ${b.hot} ${b.hot}, crosshair`;
    } catch { return null; }
  }
  // 리스너는 그림판 자신에만 건다 (창·문서에는 걸지 않는다: 판을 닫으면 그림판과 함께 사라진다). 손가락·마우스를 붙잡아 판 밖으로 나가도 획이 이어진다
  private bindPad(): void {
    const cv = this.cv, d = this.h.draw;
    cv.addEventListener('pointerdown', (e) => {
      if (!e.isTrusted || !d.drawing() || !d.myWord() || this.cur) return;
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch { /* 붙잡지 못해도 그릴 수는 있다 */ }
      const [x, y] = this.pos(e);
      this.cur = { id: d.newStroke(), pts: [x, y], sent: 0, at: performance.now(), c: this.color, w: this.width };
      this.stroke(this.color, this.width, [x, y]);
    });
    cv.addEventListener('pointermove', (e) => {
      const cur = this.cur; if (!cur) return;
      const [x, y] = this.pos(e), n = cur.pts.length, lx = cur.pts[n - 2], ly = cur.pts[n - 1];
      if (Math.hypot(x - lx, y - ly) < MIN_STEP) return;
      this.stroke(cur.c, cur.w, [lx, ly, x, y]);
      cur.pts.push(x, y);
      if ((cur.pts.length - cur.sent) / 2 >= FLUSH_PTS) this.flush(false);
    });
    const end = (): void => { this.flush(true); };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('lostpointercapture', end);
  }
  // 모인 점을 보낸다. 앞 토막의 마지막 점부터 실어서 선이 이어지게 한다. done: 획이 끝났다
  private flush(done: boolean): void {
    const cur = this.cur; if (!cur) return;
    const from = Math.max(0, cur.sent - 2);
    if (cur.pts.length > cur.sent) { this.h.draw.seg(cur.id, cur.c, cur.w, cur.pts.slice(from)); cur.sent = cur.pts.length; }
    cur.at = performance.now();
    if (done) this.cur = null;
  }
}
