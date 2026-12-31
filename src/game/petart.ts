// 펫 특성의 그림 (2026-12-29. 언제 하는지는 shared/pettrait.ts). 펫 그림과 같은 크기의 칸으로 찍는다.
// 자리는 전부 펫 그림의 칸이다: 왼쪽 위가 (0, 0), 보통 펫은 12 × 10칸. 왼쪽을 볼 때는 좌우를 뒤집어 찍는다
import { CRUMB_LIFE_MS, DIG_CYCLE_MS, FIREFLY_MS, fireflyGlow, type Crumb } from '../shared/pettrait';

export interface PetBox { x: number; y: number; k: number; ky: number; cols: number; rows: number; flip: boolean } // (x, y) 그림의 왼쪽 위 (px) · k 한 칸의 크기
type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];
type Pal = Readonly<Record<string, string>>;

function cell(ctx: Ctx, b: PetBox, col: number, row: number, w: number, h: number, c: string): void {
  const c0 = b.flip ? b.cols - col - w : col;
  const l = Math.round(b.x + c0 * b.k), t = Math.round(b.y + row * b.ky), r = Math.round(b.x + (c0 + w) * b.k), e = Math.round(b.y + (row + h) * b.ky);
  ctx.fillStyle = c; ctx.fillRect(l, t, Math.max(1, r - l), Math.max(1, e - t));
}
function stamp(ctx: Ctx, b: PetBox, col: number, row: number, rows: Rows, pal: Pal): void {
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) { const c = pal[rows[y][x]]; if (c) cell(ctx, b, col + x, row + y, 1, 1, c); }
}
// 잠깐 흐리게: 구경꾼의 펫처럼 이미 흐린 화면이면 그만큼 더 흐리다
function faded(ctx: Ctx, a: number, draw: () => void): void {
  const ga = ctx.globalAlpha;
  ctx.globalAlpha = ga * Math.max(0, Math.min(1, a)); draw(); ctx.globalAlpha = ga;
}

// 밤에 빛나는 것 (월드 좌표 px). render 가 낮밤 덧칠 뒤에 얹는다 (각성한 낚싯대의 빛과 같은 자리). 프레임마다 비운다
export interface PetGlow { x: number; y: number; r: number; c: string; a: number }
export const petGlows: PetGlow[] = [];
function glow(b: PetBox, col: number, row: number, r: number, c: string, a: number): void {
  petGlows.push({ x: b.x + (b.flip ? b.cols - col : col) * b.k, y: b.y + row * b.ky, r: r * b.k, c, a });
}

// ---- 몸의 다른 그림 ----
// 날개를 한 칸 든 그림: 날개 글자의 칸만 위로 옮긴다 (그 자리가 몸이면 그대로 가려진다)
export function wingsUp(rows: Rows, wing: string): string[] {
  const g = rows.map((r) => [...r].map((c) => (c === wing ? '.' : c)));
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === wing && y > 0 && g[y - 1][x] === '.') g[y - 1][x] = wing; }));
  return g.map((r) => r.join(''));
}
export const WING_KEY: Pal = { petbee: 'w', petbat: 'd', petfirefly: 'w' };
// 가시를 세우고 몸을 만 고슴도치 (빛깔 글자는 펫 그림과 같다)
export const HEDGEHOG_BALL: Rows = [
  '..d..dd..d..',
  '...dddddd...',
  'd.dsddsdsd.d',
  '.dddsddsddd.',
  '.dsddsddsdd.',
  'dddsddsddsdd',
  '.dsddsddsdd.',
  '.dddsddsddd.',
  'd.dsddsdsd.d',
  '...dddddd...',
];
// 맞아서 무너진 꼬마 해골 (빛깔 글자는 펫 그림과 같다)
export const BONE_FALL: Rows = [
  '............',
  '............',
  '............',
  '..wwwwww....',
  '.wwwwwwww...',
  '.wkkwwkkw..w',
  '.wkkwwkkw.ww',
  '.wwwkkwww.w.',
  'wwswkwkwsww.',
  'ww.wwwww.wsw',
];

// ---- 여우불 ----
const FOXFIRE: readonly Rows[] = [['.d.', '.b.', 'bwb', 'bwb', '.b.'], ['d..', 'bb.', 'bwb', 'bwb', '.b.']];
const FOX_PAL = { d: '#2f86ff', b: '#4db4ff', w: '#eafcff' };
function foxfire(ctx: Ctx, b: PetBox, now: number, t: number, front: boolean): void {
  for (let i = 0; i < 2; i++) {
    const a = now / 620 + i * Math.PI, s = Math.sin(a);
    if ((s >= 0) !== front) continue;
    const col = b.cols / 2 + Math.cos(a) * 9.5 - 1.5, row = 2.5 + s * 3;
    faded(ctx, (t / 500) * (front ? 1 : 0.75), () => stamp(ctx, b, col, row, FOXFIRE[Math.floor(now / 160 + i) % 2], FOX_PAL));
    glow(b, col + 1.5, row + 2, 8, '110, 190, 255', 0.5 * Math.min(1, t / 500));
  }
}

// ---- 아기 용의 불: 작게 → 크게 → 작게 → 연기 ----
const FLAME_S: Rows = ['.o..', 'oyo.', 'oyo.', '.o..'];
const FLAMES: readonly Rows[] = [
  ['...oo...', '.ooyyo..', 'oyywwyoo', 'oyywwyyo', '.ooyyo..', '...oo...'],
  ['....oo..', '.ooyyyo.', 'oyywwyyo', 'oyywwyoo', '..oyyo..', '...o....'],
];
const FLAME_PAL = { o: '#ff6a2b', y: '#ffc43a', w: '#fff6c8' };
function flame(ctx: Ctx, b: PetBox, now: number, t: number): void {
  if (t < 130 || (t >= 950 && t < 1100)) stamp(ctx, b, 11, 3.5, FLAME_S, FLAME_PAL);
  else if (t < 950) stamp(ctx, b, 11, 2.5, FLAMES[Math.floor(now / 90) % 2], FLAME_PAL);
  else { const q = (t - 1100) / 500; faded(ctx, 0.7 * (1 - q), () => { cell(ctx, b, 12, 3.5 - q * 4, 2, 2, '#9a9aa0'); cell(ctx, b, 14, 2 - q * 5, 1.5, 1.5, '#b6b6bc'); }); }
  if (t < 1100) glow(b, 14, 5.5, 14, '255, 160, 70', 0.6);
}

// ---- 판다의 대나무: 옆으로 물고 한 입씩 줄어든다. 다 먹으면 잠깐 쉬고 새것을 꺼낸다 ----
const BAMBOO_LEN = 11, BAMBOO_BITE_MS = 700, BAMBOO_BITES = 6;
function bamboo(ctx: Ctx, b: PetBox, t: number): void {
  const len = BAMBOO_LEN * (1 - (Math.floor(t / BAMBOO_BITE_MS) % (BAMBOO_BITES + 1)) / BAMBOO_BITES), x0 = 5, y = 6;
  if (len <= 0.1) return;
  cell(ctx, b, x0, y, len, 1.6, '#4f9a32'); cell(ctx, b, x0, y, len, 0.6, '#86cf5a');
  for (let c = 3; c < len; c += 3) cell(ctx, b, x0 + c, y, 0.7, 1.6, '#2c6418');           // 마디
  const e = x0 + len; // 끝의 잎 (다 먹어 갈 때는 잎도 없다: 얼굴을 덮는다)
  if (len > 4) { cell(ctx, b, e - 0.6, y - 1.6, 1.4, 1.6, '#2f8a2a'); cell(ctx, b, e + 0.4, y - 2.4, 1.4, 1.2, '#4fb53c'); cell(ctx, b, e - 0.2, y + 1.6, 1.6, 1, '#2f8a2a'); }
  cell(ctx, b, Math.min(8, x0 + len * 0.5), y + 1.2, 2, 1.8, '#44444f');                    // 받쳐 든 앞발
}
export const bambooChew = (t: number): boolean => t % BAMBOO_BITE_MS < 420 && Math.floor(t / 140) % 2 === 1; // 씹는 동안 머리가 까딱

// ---- 너구리의 물고기: 옆으로 물고 통째로 → 반 → 뼈만 ----
const FISH: readonly Rows[] = [
  ['..dddd...d', '.dbbbbd.dt', 'dbbbbbbdtt', 'dwwwwwbdtt', '.dwwwwd.dt', '..dddd...d'],
  ['...ddd...d', '..dbbbd.dt', '..bbbbbdtt', '...wwwbdtt', '..dwwwd.dt', '...ddd...d'],
  ['.s.s...s', '.s.s..ss', 'ssssssss', '.s.s..ss', '.s.s...s'],
];
const FISH_PAL = { d: '#2b6ea3', b: '#62b8ee', w: '#eaf8ff', t: '#3f8fcb', s: '#f3f6fb' };
function fish(ctx: Ctx, b: PetBox, t: number): void {
  const f = t < 1100 ? 0 : t < 2100 ? 1 : 2;
  stamp(ctx, b, f === 2 ? 9 : 6, f === 2 ? 5 : 4.8, FISH[f], FISH_PAL);
  cell(ctx, b, 6.5, 8.6, 2.4, 1.6, '#55555f'); // 받쳐 든 앞발
}

// ---- 문어의 먹물: 둘레로 번지며 옅어진다 ----
const INK: readonly (readonly [number, number, number, number])[] = [[-1.0, 0.1, 2.6, 0], [1.0, 0.0, 2.8, 60], [-0.6, 0.75, 2.4, 120], [0.65, 0.7, 2.2, 160], [0.0, 1.0, 2.6, 40], [-0.75, -0.55, 1.9, 220], [0.8, -0.6, 1.8, 260]];
function ink(ctx: Ctx, b: PetBox, t: number): void {
  for (const [vx, vy, r0, wait] of INK) {
    const q = (t - wait) / 2100;
    if (q <= 0 || q >= 1) continue;
    const d = 9 * (1 - (1 - q) ** 3), r = r0 * (0.6 + 0.9 * q), cx = b.cols / 2 + vx * d, cy = 6 + vy * d * 0.55;
    faded(ctx, 0.85 * (1 - q), () => { cell(ctx, b, cx - r, cy - r * 0.6, r * 2, r * 1.2, '#241c38'); cell(ctx, b, cx - r * 0.65, cy - r, r * 1.3, r * 2, '#241c38'); });
  }
}

// ---- 반딧불이: 꽁무니의 불이 켜졌다 꺼졌다 한다. 밤에는 둘레를 밝히고, 주인이 가만히 있으면(t) 작은 불빛 친구들이 모여들어 저마다 깜빡인다 ----
const FRIENDS = 6;
function lantern(ctx: Ctx, b: PetBox, now: number, t: number | undefined): void {
  const p = fireflyGlow(now);
  faded(ctx, 0.72 * (1 - p), () => { cell(ctx, b, 3, 7, 6, 2, '#5b5226'); cell(ctx, b, 4, 9, 4, 1, '#5b5226'); }); // 꺼질 때는 어둡게 덮는다
  glow(b, 6, 9, 9 + 5 * p, '206, 255, 92', 0.1 + 0.45 * p);
  if (t === undefined) return;
  for (let i = 0; i < FRIENDS; i++) {
    const q = fireflyGlow(now + (i * FIREFLY_MS) / FRIENDS + i * 137) * Math.min(1, Math.max(0, (t - i * 450) / 700)); // 하나씩 차례로 나타난다
    if (q <= 0.04) continue;
    const a = now / 3100 + (i * Math.PI * 2) / FRIENDS + 0.4 * Math.sin(now / 1700 + i * 1.9); // 둘레를 고르게 돌되 저마다 조금씩 흔들린다
    const col = b.cols / 2 + Math.cos(a) * (12 + (i % 3) * 2.5), row = 3 + Math.sin(a) * (6 + (i % 2) * 2) + Math.sin(now / 900 + i * 2.3);
    faded(ctx, q, () => { cell(ctx, b, col - 0.5, row - 0.5, 1, 1, '#f4ffb0'); });
    glow(b, col, row, 3.4, '222, 255, 130', 0.95 * q);
  }
}

// ---- 두더지의 흙더미: 어두운 구멍과 그 앞의 흙. 파고 들어가거나 튀어나올 때 흙이 튄다. back: 몸보다 먼저 그리는 구멍 ----
const SOIL = ['#d3a270', '#b07c4c', '#7c5230'];
export function drawMound(ctx: Ctx, cx: number, ground: number, k: number, t: number, back: boolean): void {
  const g = Math.min(1, t / 450), R = (x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(Math.round(cx + x * k * g), Math.round(ground + y * k), Math.max(1, Math.round(w * k * g)), Math.max(1, Math.round(h * k))); };
  if (back) { R(-6, -2.6, 12, 1.2, SOIL[2]); R(-7, -1.8, 14, 1.8, SOIL[2]); R(-5.4, -2, 10.8, 2, '#2e1c0e'); return; }
  R(-8, 0, 16, 1.4, SOIL[2]); R(-7.4, -0.8, 14.8, 1.4, SOIL[1]); R(-6, -1.4, 4, 0.9, SOIL[0]); R(-0.6, -1.2, 3, 0.7, SOIL[0]); R(3.4, -1.5, 3, 0.9, SOIL[0]);
  const c = (t - 500) % DIG_CYCLE_MS, q = t < 500 ? (t % 250) / 250 : c >= 4400 && c < 4800 ? (c - 4400) / 400 : -1;
  if (q >= 0) for (let i = 0; i < 6; i++) {
    const vx = (i - 2.5) * 2.6, up = 9 + (i % 3) * 2.5;
    ctx.fillStyle = SOIL[i % 3]; ctx.fillRect(Math.round(cx + vx * q * k), Math.round(ground - (2 + up * q - (up + 2) * q * q) * k), Math.max(1, Math.round(1.3 * k)), Math.max(1, Math.round(1.3 * k)));
  }
}

// ---- 진저브레드의 과자 부스러기 (칸 좌표에 떨어져 있다) ----
export function drawCrumbs(ctx: Ctx, list: readonly Crumb[], tile: number, now: number): void {
  for (const c of list) {
    const q = (now - c.at) / CRUMB_LIFE_MS, j = Math.floor(c.at) % 7;
    if (q < 0 || q >= 1) continue;
    const x = Math.round(c.x * tile + tile / 2 + j - 3), y = Math.round(c.y * tile + tile - 4 - (q < 0.15 ? 2 : 0) + (j % 3));
    faded(ctx, 1 - q, () => { ctx.fillStyle = '#8f5614'; ctx.fillRect(x, y, 2, 2); ctx.fillStyle = '#e2a04a'; ctx.fillRect(x, y, 2, 1); if (j % 2) { ctx.fillStyle = '#cd8021'; ctx.fillRect(x + 3 - j, y - 2, 1, 1); } });
  }
}

// ---- 눈덩이: 구르는 표면 무늬 · 멈춰 녹는 물웅덩이와 물방울 ----
const SNOW_MARKS: readonly (readonly [number, number, number, number])[] = [[-3, -1.5, 2, 1], [-2, -2.5, 1, 1], [1.5, -3, 1, 1], [2, 0.5, 2, 1], [-1, 2, 2, 1], [-3, 1.5, 1, 1]];
export function snowMarks(ctx: Ctx, b: PetBox, turn: number): void {
  const a = (turn * Math.PI) / 4, cos = Math.cos(a), sin = Math.sin(a);
  for (const [x, y, w, h] of SNOW_MARKS) {
    const X = x + w / 2, Y = y + h / 2;
    cell(ctx, b, 6 + X * cos - Y * sin - w / 2, 5 + X * sin + Y * cos - h / 2, w, h, '#b9d5ec');
  }
}
function snowPuddle(ctx: Ctx, b: PetBox, t: number, scale: number): void {
  const cx = b.x + (b.cols / 2) * b.k, gy = b.y + b.rows * b.ky, w = (7 + 4 * Math.min(1, t / 2000)) * scale;
  const R = (x: number, y: number, rw: number, rh: number) => { ctx.fillStyle = '#8fd0f2'; ctx.fillRect(Math.round(cx + x), Math.round(gy + y), Math.max(1, Math.round(rw)), Math.max(1, Math.round(rh))); };
  R(-w / 2, -0.6 * scale, w, scale);
  R(-w / 2 + scale, 0.4 * scale, Math.max(1, w - 2 * scale), 0.6 * scale);
}
function snowDrips(ctx: Ctx, b: PetBox, t: number): void {
  for (const [x, o] of [[-1, 0], [1, 0.5]] as const) {
    const f = (t / 900 + o) % 1;
    cell(ctx, b, 5.6 + x * 5, 5 + f * 5, 0.8, 1.2, '#5db4e6');
  }
}

// ---- 주사위: 눈금만 있는 면과, 두 면이 반씩 걸쳐 보이는 넘어가는 그림 ----
const PIP_AT = [[2, 1], [8, 1], [2, 4], [5, 4], [8, 4], [2, 7], [8, 7]] as const; // 왼쪽 위 · 오른쪽 위 · 왼쪽 · 가운데 · 오른쪽 · 왼쪽 아래 · 오른쪽 아래
const PIPS: readonly (readonly number[])[] = [[3], [0, 6], [0, 3, 6], [0, 1, 5, 6], [0, 1, 3, 5, 6], [0, 1, 2, 4, 5, 6]];
export function diceRows(rows: Rows, face: number): string[] {
  const g = rows.map((r) => [...r].map((c) => (c === 'w' ? 'r' : c)));
  for (const i of PIPS[face - 1]) { const [x, y] = PIP_AT[i]; for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) g[y + dy][x + dx] = 'w'; }
  return g.map((r) => r.join(''));
}
// 면 a 가 cut 칸 밀려 나가고 b 가 따라 들어온다. down: 위아래로 (아니면 옆으로)
export function diceTip(a: Rows, b: Rows, cut: number, down: boolean): string[] {
  if (down) return [...a, ...b].slice(cut, cut + a.length);
  return a.map((r, y) => `.${(r.slice(1, 11) + b[y].slice(1, 11)).slice(cut, cut + 10)}.`);
}

// ---- 돼지 저금통: 머리 위 구멍으로 동전이 떨어진다 (모자보다 먼저 그려 모자 뒤로 들어가게) ----
const COIN_PAL: Pal = { y: '#ffd84d', o: '#c98d12' };
const COIN_ROWS: Rows = ['.yy.', 'yoyy', 'yyoy', '.yy.'];
export function pigCoin(ctx: Ctx, b: PetBox, t: number): void {
  if (t >= 750) return;
  const q = Math.max(0, t) / 750, top = -8 + 10.5 * q * q;
  for (let y = 0; y < COIN_ROWS.length; y++) {
    const ry = top + y, h = Math.min(1, 2.5 - ry);
    if (h <= 0) continue;
    for (let x = 0; x < COIN_ROWS[y].length; x++) {
      const c = COIN_PAL[COIN_ROWS[y][x]];
      if (c) cell(ctx, b, 4 + x, ry, 1, h, c);
    }
  }
}

// ---- 버섯: 비 오는 날 가만히 있으면 작은 버섯 셋이 차례로 돋아난다 ----
const MINI_ROWS: Rows = ['.rrr.', 'rwrwr', '.fff.', '.fff.'];
const MINI_AT: readonly (readonly [number, number, string])[] = [[-6.5, 4.5, '#8d6bd0'], [13, 3, '#e9a92c'], [11.5, 7, '#d8433b']];
function mushrooms(ctx: Ctx, b: PetBox, t: number): void {
  MINI_AT.forEach(([col, row, r], i) => {
    const q = Math.min(1, Math.max(0, (t - i * 450) / 300));
    if (q <= 0) return;
    const pal: Pal = { r, w: '#ffffff', f: '#fbe6c8' }, dy = 4 * (1 - q);
    for (let y = 0; y < MINI_ROWS.length; y++) {
      const ry = row + dy + y, h = Math.min(1, row + 4 - ry);
      if (h <= 0) continue;
      for (let x = 0; x < MINI_ROWS[y].length; x++) {
        const c = pal[MINI_ROWS[y][x]];
        if (c) cell(ctx, b, col + x, ry, 1, h, c);
      }
    }
  });
}

// 몸보다 먼저 그리는 것
export function petBehind(ctx: Ctx, id: string, b: PetBox, now: number, act: number | undefined, scale = 1): void {
  if (act === undefined) return;
  if (id === 'petfox') foxfire(ctx, b, now, act, false);
  else if (id === 'petsnow') snowPuddle(ctx, b, act, scale);
}
// 부엉이의 눈: 밤에는 빛나고 졸 때는 감는다. 몸 바로 다음, 안경보다 먼저 그린다 (안경알 위로 올라오지 않게)
export function owlEyes(ctx: Ctx, b: PetBox, awake: boolean, asleep: boolean, shades: boolean): void {
  if (awake) for (const c of [2, 7]) { cell(ctx, b, c, 2, 3, 3, '#fff27a'); cell(ctx, b, c + 1, 3, 1, 1, '#161616'); if (!shades) glow(b, c + 1.5, 3.5, 6, '255, 226, 90', 0.75); } // 선글라스 뒤의 눈은 빛이 새지 않는다
  else if (asleep) for (const c of [2, 7]) { cell(ctx, b, c - 0.1, 1.9, 3.3, 3.2, '#8f6038'); cell(ctx, b, c, 3, 1, 1, '#33200f'); cell(ctx, b, c + 1, 4, 1, 1, '#33200f'); cell(ctx, b, c + 2, 3, 1, 1, '#33200f'); }
}
// 몸 위에 그리는 것. hat: 모자를 썼다 (로봇의 안테나가 모자에 가린다)
export function petFront(ctx: Ctx, id: string, b: PetBox, now: number, act: number | undefined, hat: boolean): void {
  if (id === 'petrobot' && !hat) {
    // 안테나 불: 평소에는 느리게, 삐빅 하는 동안에는 빨리 깜빡인다
    if (Math.floor(now / (act === undefined ? 900 : 130)) % 2) { cell(ctx, b, 6, 0, 1, 1, '#ff4d42'); glow(b, 6.5, 0.5, 6, '255, 90, 70', 0.55); }
  } else if (id === 'petghost') glow(b, 6, 5, 13, '190, 205, 255', 0.2);
  else if (id === 'petfirefly') lantern(ctx, b, now, act);
  if (act === undefined) return;
  if (id === 'petfox') foxfire(ctx, b, now, act, true);
  else if (id === 'petdragon') flame(ctx, b, now, act);
  else if (id === 'petpanda') bamboo(ctx, b, act);
  else if (id === 'petraccoon') fish(ctx, b, act);
  else if (id === 'petoctopus') ink(ctx, b, act);
  else if (id === 'petfrog') { const r = 1 + Math.abs(Math.sin(act / 190)); cell(ctx, b, 6 - r * 1.6, 6.7, r * 3.2, r * 1.5, '#ffffff'); cell(ctx, b, 6 - r * 1.2, 6.7 + r * 1.5, r * 2.4, 0.7, '#cfe8b0'); } // 턱 밑의 울음주머니
  else if (id === 'petsnow') snowDrips(ctx, b, act);
  else if (id === 'petmushroom') mushrooms(ctx, b, act);
}
