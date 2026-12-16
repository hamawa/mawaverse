// 그림 퀴즈 (2026-11-30, 저장소 주인 요청: 그림을 그리고 맞히는 놀이. 실제 게임의 이름·모양을 가져오지 않고 우리 것으로 만든다).
// 커피 거리의 그림방(zone id 'draw')에 들어간 사람끼리 한다. 한 사람씩 돌아가며 제시어를 그리고, 나머지는 방 안 채팅으로 맞힌다.
// 가장 먼저 맞힌 사람과 그린 사람이 점수를 받고 바로 다음 차례로 넘어간다. 모두 두 번씩 그리면 끝난다 (두 바퀴. 2026-12-01 건의: 한 번씩은 아쉽다).
//
// 서버가 없다. 진행은 방에 있는 화면들이 나눠 맡고 보안 규칙이 순서를 지킨다 (database.rules.json 의 draw 블록, 손으로 넣었다).
//   draw/o/p/{uid}  참가자 { n 닉네임, a 캐릭터, s 점수, j 참가 시각 }
//   draw/o/g        판 { id, st 'play'|'end', n 지금 차례(1~), tot 전체 차례 수, d 그리는 사람, at 차례 시작, ord 그리는 순서(두 바퀴를 이어 적는다), len? 제시어 글자 수(힌트), win? 차례 결과, end? 끝난 시각,
//                       used? 이미 나온 제시어 번호들 (아래 "같은 낱말이 또 나오지 않게") }
//   draw/o/s/{키}   이번 차례의 획 (글자열. 아래 "획")
//   draw/o/c/{키}   방 채팅 = 정답 입력 { u, n, t 글, i 그 글이 가리키는 제시어 번호(없으면 -1), ts }
//   draw/sec        이번 차례의 숨은 시각. 그리는 사람이 적고(서버 시각), **차례가 끝나기 전에는 그리는 사람만 읽는다**.
//
// 제시어를 숨기는 방법 (포커의 "주인은 못 읽는 칸"과 같은 생각): 제시어는 draw/sec 에 적힌 서버 시각에서 나온다 (wordIndex).
// 그 칸은 차례가 끝날 때(g.win 이 생길 때)까지 그리는 사람만 읽을 수 있어서, 화면을 고쳐도 남의 제시어를 볼 수 없다.
// 차례가 끝나면 모두가 그 칸을 읽어 정답을 본다: 그리는 사람이 나가 버려도 정답이 공개된다.
// 누가 맞혔는지는 그리는 사람의 화면이 판정한다 (제시어를 아는 화면이 그것뿐이다): 방 채팅에 제시어 번호가 같은 글이 오면 그 사람을 이긴 사람으로 적는다.
// 그래서 그리는 사람의 화면이 꺼지면(폰에서 다른 앱) 그 차례는 정답 처리가 안 되고 시간이 끝나야 넘어간다.
//
// 같은 낱말이 또 나오지 않게 (2026-12-01 건의: "한 판에 같은 단어가 두 번 나왔다"): 판에 이미 나온 제시어 번호를 적어 둔다 (g.used).
//   - 차례가 끝나면 그 낱말은 모두에게 공개된다. 다음 차례로 넘기는 쓰기가 그 번호를 used/t{차례} 에 같이 적는다 (숨길 것이 없는 값이다).
//   - 판을 시작하는 화면은 이 방에서 최근에 본 정답들(지난 판들)도 used/p{번호} 로 실어 준다: 판이 바뀌어도 방금 나온 낱말이 또 나오지 않는다.
//   - 제시어는 숨은 시각에서 뽑되(wordPick) used 에 든 번호면 다시 뽑는다. 모든 화면이 같은 g.used 를 보므로 같은 낱말에 이른다.
//   규칙은 used 를 검사하지 않는다 (판의 다른 칸처럼 참가자가 적는다. 고친 화면은 엉뚱한 번호를 적을 수 있지만 얻는 것이 없다).
// 난이도 (같은 날, 저장소 주인 결정): 제시어 목록이 쉬운 것·어려운 것으로 갈려 있고(drawwords.ts) 어려운 쪽에서 DRAW_HARD_PCT % 가 나온다.
//
// 규칙이 지키는 것: 차례의 순서(시작 → 결과 → 다음 차례/끝 → 정리)와 시각, 결과는 한 번만, 이긴 사람으로 적힌 사람이 이 차례에 실제로 채팅을 쳤는가,
// 점수는 결과를 적는 쓰기에서만 정해진 만큼, 획은 그리는 사람만, 그리는 사람은 제 차례에 채팅을 못 친다, 채팅은 1.5초에 한 번.
// 참가자가 한 명도 없는 판은 누구든(참가하지 않은 사람도) 지울 수 있다: 진행할 화면이 없는 판이라 남겨 두면 대기실이 열리지 않는다 (2026-12-14).
// 규칙이 지키지 못하는 것 (화면을 믿는다): 그리는 순서(다음 사람이 누구인가)·최소 인원, 그림에 글자를 써서 알려 주는 것, 둘이 짜고 답을 알려 주는 것.
// 코인(정답 100 · 그린 사람 50 · 1등 500)은 각자의 화면이 스스로 받는다: 지갑 규칙이 획득 금액을 보지 않으므로(2026-11-10) 규칙으로 막는 것이 아니라 작게 준다.
// 그날 라이브: 누적 획득의 가운데 값이 261만(하루 9만쯤), 마피아 승리 50코인. 한 판 전체를 합쳐 1,400코인쯤이라 재미용이다.

export const DRAW_ROOM = 'draw';          // 방의 zone id (map.ts buildCoffeeStreet. 규칙의 rooms/draw 에 글자로 들어 있다)
export const DRAW_MIN = 3;                // 시작할 수 있는 최소 인원 (화면이 지킨다)
export const DRAW_MAX = 8;                // 한 판에서 그리는 사람 수의 한도 (먼저 참가한 순서. 그 뒤에 참가한 사람은 맞히기만 한다)
export const DRAW_ROUNDS = 2;             // 한 판에 도는 바퀴 수: 모두 이만큼씩 그린다 (규칙의 tot 범위 = 인원 × 이 값: 6~16)
export const DRAW_HARD_PCT = 80;          // 어려운 낱말에서 뽑는 비율 (%)
export const DRAW_RECENT_MAX = 30;        // 판을 시작할 때 실어 주는 "최근에 나온 낱말"의 한도
export const DRAW_TURN_MS = 80000;        // 한 차례 (규칙의 80000 과 같다)
export const DRAW_RESULT_MS = 4000;       // 차례 결과를 보여 주는 시간 (규칙은 3000 부터 다음 차례를 받는다: 화면마다 시계가 조금씩 달라서)
export const DRAW_END_MS = 10000;         // 끝난 뒤 순위를 보여 주는 시간 (규칙은 8000 부터 정리를 받는다)
export const DRAW_STALL_MS = 30000;       // 진행이 이만큼 멈춰 있으면 참가자 누구든 판을 정리한다 (규칙의 30000). 참가자가 한 명도 없는 판은 기다리지 않고 누구든 걷는다 (game/draw.ts 의 dead)
export const DRAW_GUESS_GAP_MS = 1500;    // 방 채팅 간격 (규칙의 1500. 제시어를 마구 찍어 넣지 못하게)
export const DRAW_CHAT_MAX = 60;          // 방 채팅 글자 수 (규칙의 60)
export const DRAW_PTS_GUESS = 2;          // 맞힌 사람 점수 (규칙의 + 2)
export const DRAW_PTS_DRAW = 1;           // 그린 사람 점수 (규칙의 + 1)
export const DRAW_COIN_GUESS = 100;
export const DRAW_COIN_DRAW = 50;
export const DRAW_COIN_TOP = 500;         // 판 1등 (점수가 1점 이상이어야 한다. 동점이면 모두 받는다)
export const DRAW_NOBODY = '-';           // g.win.u: 맞힌 사람이 없다 (시간 끝·넘기기·그리는 사람이 나감)

export interface DrawPlayer { n: string; a: string; s: number; j: number }
export interface DrawWin { u: string; k?: string; at: number }
// len: 제시어의 글자 수 (힌트. 그리는 사람이 적는다). used: 이미 나온 제시어 번호 (열쇠 t{차례} = 이 판의 그 차례, p{번호} = 지난 판들에서 실어 온 것)
export interface DrawGame { id: string; st: 'play' | 'end'; n: number; tot: number; d: string; at: number; ord: string[] | Record<string, string>; len?: number | null; win?: DrawWin | null; end?: number | null; used?: Record<string, number> | null }
export interface DrawChat { u: string; n: string; t: string; i: number; ts: number }

// ---------- 제시어 ----------
// 숨은 시각에서 제시어 번호를 뽑는다. 시각의 끝자리(밀리초)까지 써서 그리는 사람도 고를 수 없다
export function wordIndex(sec: number, count: number): number {
  if (!(count > 0) || !Number.isFinite(sec)) return -1;
  const s = Math.floor(Math.abs(sec));
  return ((s % 9973) * 31 + (s % 613) * 17 + (s % 1000)) % count;
}
// 맞히는 글을 견줄 때의 모양: 빈칸을 없애고 영문은 소문자로. "붕어 빵" 도 "붕어빵" 이다
export const normGuess = (t: string): string => t.normalize('NFC').replace(/\s+/g, '').toLowerCase();
// 그 글이 가리키는 제시어 번호 (목록에 없는 글이면 -1)
export function guessIndex(t: string, words: readonly string[]): number {
  const g = normGuess(t);
  if (!g) return -1;
  for (let i = 0; i < words.length; i++) if (normGuess(words[i]) === g) return i;
  return -1;
}
// 글자 수 힌트에 쓰는 길이 (한글 한 글자 = 1. 속담의 빈칸은 세지 않는다)
export const wordLen = (w: string): number => [...w.replace(/\s+/g, '')].length;
// 이 차례의 제시어를 뽑을 때 피할 번호들: 지난 판들에서 실어 온 것(p…)과 이 판의 앞선 차례들(t1 … t{n-1}).
// 지금 차례와 그 뒤의 열쇠는 뺀다: 뽑을 때와 공개할 때(다음 차례로 넘어가기 직전) 같은 답이 나와야 한다
export function usedOf(g: Pick<DrawGame, 'n' | 'used'> | null | undefined): number[] {
  const out: number[] = [];
  for (const [k, v] of Object.entries(g?.used || {})) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) continue;
    if (k[0] === 't' && !(Number(k.slice(1)) < (g?.n ?? 0))) continue;
    out.push(v);
  }
  return out;
}
// 제시어 번호를 뽑는다: 어려운 낱말(hardFrom 번부터) 쪽에서 DRAW_HARD_PCT %, 이미 나온 번호(used)는 피한다.
// 숨은 시각 하나에서 전부 정해진다: 같은 시각·같은 used 를 보는 화면은 같은 번호에 이른다. 겹치면 시각을 일정하게 밀어 다시 뽑는다
export function wordPick(sec: number, count: number, hardFrom: number, used: readonly number[] = []): number {
  if (!(count > 0) || !Number.isFinite(sec)) return -1;
  const s = Math.floor(Math.abs(sec));
  const nEasy = Math.max(0, Math.min(count, Math.floor(hardFrom))), nHard = count - nEasy;
  for (let k = 0; k < 48; k++) {
    const t = s + k * 7919;
    const hard = nHard > 0 && (nEasy === 0 || Math.floor(t / 13) % 100 < DRAW_HARD_PCT);
    const i = hard ? nEasy + wordIndex(t, nHard) : wordIndex(t, nEasy);
    if (!used.includes(i)) return i;
  }
  for (let i = count - 1; i >= 0; i--) if (!used.includes(i)) return i; // 거의 다 쓴 목록 (일어나지 않는다)
  return wordIndex(s, count);
}

// ---------- 순서·순위 ----------
// 그리는 순서: 먼저 참가한 사람부터 (같으면 uid 순). DRAW_MAX 명까지. 판의 ord 에는 이 순서를 DRAW_ROUNDS 번 이어 적는다 (roundsOrder)
export function drawOrder(p: Record<string, DrawPlayer> | null | undefined): string[] {
  return Object.entries(p || {}).sort((a, b) => (a[1].j - b[1].j) || (a[0] < b[0] ? -1 : 1)).slice(0, DRAW_MAX).map(([uid]) => uid);
}
export const roundsOrder = (one: readonly string[]): string[] => Array.from({ length: DRAW_ROUNDS }, () => one).flat();
export const orderOf = (g: Pick<DrawGame, 'ord'>): string[] => (Array.isArray(g.ord) ? g.ord : Object.keys(g.ord || {}).sort((a, b) => Number(a) - Number(b)).map((k) => (g.ord as Record<string, string>)[k]));
// 다음 차례 번호: 지금 차례 뒤에서, 아직 방에 남아 있는 사람의 차례. 없으면 0 (판이 끝난다)
export function nextTurn(g: Pick<DrawGame, 'n' | 'tot' | 'ord'>, present: (uid: string) => boolean): number {
  const ord = orderOf(g);
  for (let n = g.n + 1; n <= g.tot; n++) if (ord[n - 1] && present(ord[n - 1])) return n;
  return 0;
}
// 순위: 점수 높은 순, 같으면 먼저 참가한 순
export function drawRank(p: Record<string, DrawPlayer> | null | undefined): { uid: string; n: string; s: number }[] {
  return Object.entries(p || {}).map(([uid, v]) => ({ uid, n: v.n, s: v.s || 0, j: v.j })).sort((a, b) => (b.s - a.s) || (a.j - b.j)).map(({ uid, n, s }) => ({ uid, n, s }));
}
// 1등들 (1점 이상. 동점이면 여럿)
export function drawTops(p: Record<string, DrawPlayer> | null | undefined): string[] {
  const r = drawRank(p);
  return r.length && r[0].s > 0 ? r.filter((x) => x.s === r[0].s).map((x) => x.uid) : [];
}
// 차례의 남은 시간 (ms)
export const turnLeft = (g: Pick<DrawGame, 'at'>, now: number): number => Math.max(0, g.at + DRAW_TURN_MS - now);

// ---------- 획 ----------
// 그림판은 PAD_W × PAD_H 칸의 좌표로 주고받는다 (화면 크기와 무관). 그리는 사람은 획을 0.3초쯤마다 잘라 한 줄씩 보낸다.
//   'p' + 획 번호(2글자) + 색(1) + 굵기(1) + 점들(점 하나가 x 2글자 + y 2글자, 36진수)   같은 획 번호의 줄은 이어서 긋는다
//   'u' 마지막 획 지우기 (되돌리기)   'x' 전부 지우기
// 한 줄은 규칙이 400자까지 받는다 (점 90개쯤). 응답 하나가 85B + 내용이라 점을 줄이는 것보다 줄 수를 줄이는 쪽이 싸다
export const PAD_W = 480;
export const PAD_H = 360;
export const DRAW_COLORS = ['#222222', '#e03131', '#f08c00', '#f2c200', '#2f9e44', '#1c7ed6', '#9c36b5', '#a8591c'] as const;
export const DRAW_ERASER = DRAW_COLORS.length;       // 색 번호 8 = 지우개 (바탕색으로 긋는다)
export const DRAW_PAPER = '#fdfdf8';
export const DRAW_WIDTHS = [3, 7, 14] as const;
export const DRAW_ERASER_WIDTHS = [10, 20, 34] as const;
export const SEG_MAX_PTS = 90;                       // 한 줄에 싣는 점의 한도
export const SEG_MAX_LEN = 400;                      // 규칙의 400
export const STROKE_IDS = 36 * 36;                   // 획 번호는 0~1295 를 돌려 쓴다

export type DrawOp = { k: 'p'; id: number; c: number; w: number; pts: number[] } | { k: 'u' } | { k: 'x' };

const b36 = (v: number): string => { const s = Math.max(0, Math.min(1295, Math.round(v))).toString(36); return s.length < 2 ? '0' + s : s; };
export function encodeSeg(id: number, c: number, w: number, pts: readonly number[]): string {
  let s = 'p' + b36(id % STROKE_IDS) + Math.max(0, Math.min(DRAW_ERASER, c)).toString(36) + Math.max(0, Math.min(DRAW_WIDTHS.length - 1, w)).toString(36);
  const n = Math.min(pts.length >> 1, SEG_MAX_PTS);
  for (let i = 0; i < n; i++) s += b36(Math.min(PAD_W - 1, pts[i * 2])) + b36(Math.min(PAD_H - 1, pts[i * 2 + 1]));
  return s;
}
// 받은 줄을 푼다. 모양이 틀리면 null (남이 보낸 글자라 그대로 믿지 않는다)
export function decodeOp(s: unknown): DrawOp | null {
  if (typeof s !== 'string' || !s || s.length > SEG_MAX_LEN) return null;
  if (s === 'u') return { k: 'u' };
  if (s === 'x') return { k: 'x' };
  if (s[0] !== 'p' || s.length < 9 || (s.length - 5) % 4 !== 0 || !/^p[0-9a-z]+$/.test(s)) return null;
  const id = parseInt(s.slice(1, 3), 36), c = parseInt(s[3], 36), w = parseInt(s[4], 36);
  if (!(c >= 0 && c <= DRAW_ERASER) || !(w >= 0 && w < DRAW_WIDTHS.length)) return null;
  const pts: number[] = [];
  for (let i = 5; i < s.length; i += 4) {
    const x = parseInt(s.slice(i, i + 2), 36), y = parseInt(s.slice(i + 2, i + 4), 36);
    if (!(x >= 0 && x < PAD_W) || !(y >= 0 && y < PAD_H)) return null;
    pts.push(x, y);
  }
  return { k: 'p', id, c, w, pts };
}
// 지금 그림판에 남아 있는 획들: 되돌리기('u')는 마지막 획 번호의 줄을 전부 빼고, 전체 지우기('x')는 비운다
export function liveOps(ops: readonly DrawOp[]): Extract<DrawOp, { k: 'p' }>[] {
  let out: Extract<DrawOp, { k: 'p' }>[] = [];
  for (const op of ops) {
    if (op.k === 'x') out = [];
    else if (op.k === 'u') { if (out.length) { const id = out[out.length - 1].id; let i = out.length; while (i > 0 && out[i - 1].id === id) i--; out = out.slice(0, i); } }
    else out.push(op);
  }
  return out;
}
export const strokeColor = (c: number): string => (c >= DRAW_ERASER ? DRAW_PAPER : DRAW_COLORS[c] || DRAW_COLORS[0]);
export const strokeWidth = (c: number, w: number): number => (c >= DRAW_ERASER ? DRAW_ERASER_WIDTHS : DRAW_WIDTHS)[w] || DRAW_WIDTHS[1];
export const DRAW_WIDTH_NAMES = ['가는 선', '보통 선', '굵은 선'] as const; // 굵기 단추의 이름 (DRAW_WIDTHS 와 같은 차례)

// ---------- 붓 커서 ----------
// 그리는 사람의 마우스 커서는 지금 고른 색·굵기의 점이다 (2026-12-07, 저장소 주인 요청: 기본 십자 커서는 가늘어서 종이 위에서도, 긋는 선 위에서도 잘 안 보였다).
// 점의 크기는 화면에 그어질 굵기와 같다 (scale = 그림판의 화면 너비 / PAD_W). 어느 바탕에서나 보이게 점 둘레에 흰 테와 어두운 테를 두르고,
// 가는 붓은 점이 작아서 네 방향에 짧은 눈금을 더한다. 그림은 한 변이 홀수인 정사각형이고 가운데 칸(hot)이 누르는 자리다.
// 브라우저는 128px 보다 큰 커서 그림을 받지 않는다: 넘으면 null 을 돌려주고, 그때 화면은 CSS 의 십자 커서를 그대로 쓴다
// ---- 폰에서 정답을 치는 동안 (2026-12-16 건의: 키보드를 열면 그림이 안 보인다) ----
// 폰의 키보드는 페이지를 줄이지 않고 덮거나 위로 밀어 올린다. 그래서 화면 맨 위에 있는 그림판이 밖으로 나갔다.
// 채팅칸에 글을 치는 동안에는 게임 화면을 "키보드 위에 실제로 보이는 자리"(visualViewport)에 맞춘다. 돌려주는 것: 그 자리의 위쪽 끝과 높이 (CSS px).
// top: 보이는 자리의 위쪽 끝 · height: 그 높이 · dock: 위에 붙여 둔 유튜브 창의 높이 (그 위로는 올라가지 않는다). 남는 높이가 너무 낮으면 null (전처럼 둔다)
export const TYPING_MIN_H = 210;
export function typingBox(top: number, height: number, dock = 0): { top: number; height: number } | null {
  if (![top, height, dock].every((v) => Number.isFinite(v))) return null;
  const t = Math.max(0, Math.round(Math.max(top, dock))), h = Math.round(top + height) - t;
  return h >= TYPING_MIN_H ? { top: t, height: h } : null;
}

export const CURSOR_RING = 3;        // 점 바깥의 테 (흰 테 2 + 어두운 테 1)
export const CURSOR_TICK_GAP = 2;    // 테와 눈금 사이
export const CURSOR_TICK_LEN = 5;    // 눈금의 길이
export const CURSOR_TICK_BELOW = 3;  // 점의 반지름이 이보다 작으면 눈금을 더한다
export const CURSOR_MAX = 127;
export interface BrushCursor { size: number; hot: number; r: number; ticks: boolean }
export function brushCursor(c: number, w: number, scale: number): BrushCursor | null {
  if (!(scale > 0) || !isFinite(scale)) return null;
  const r = Math.max(1, (strokeWidth(c, w) * scale) / 2);
  const ticks = r < CURSOR_TICK_BELOW;
  const hot = Math.ceil(r + CURSOR_RING) + (ticks ? CURSOR_TICK_GAP + CURSOR_TICK_LEN : 0) + 1;
  const size = hot * 2 + 1;
  return size > CURSOR_MAX ? null : { size, hot, r, ticks };
}
