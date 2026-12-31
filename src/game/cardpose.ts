// 프로필 카드의 포즈 그리기 (2026-12-14, v92. 목록·이름·값은 shared/card.ts CARD_POSES).
// 포즈 하나는 세 가지로 이루어진다:
//  ① 몸: 캐릭터 그림(방향·걸음·표정)에 움직임(기울이기·띄우기·눕히기·납작하게)을 준다.
//     사람 캐릭터는 팔·다리를 포즈마다 따로 그린다 (sprites/human.ts 의 p… 포즈).
//  ② 몸에 붙는 소품 (하트·낚싯대): 몸과 같이 움직인다.
//  ③ 둘레의 효과 (음표·반짝임·Zzz·눈물·방석·먼지): 몸의 움직임과 무관하게 제자리에 그린다.
// 사람이 아닌 캐릭터(동물·음식·직접 그린 것)는 종마다 몸이 달라 팔을 따로 그리지 않는다. 손이 필요한 포즈에는 몸 빛깔의 둥근 손을 옆에 띄운다.
// 좌표는 전부 캐릭터 틀(24×36칸) 기준이고 틀 밖으로 PAD 칸까지 나갈 수 있다. 소품·효과는 캐릭터처럼 어두운 외곽선을 두른다(어느 배경에서나 보이게).
import { PixelBuf } from './pixel';
import { getSprite, presetById, FRAME_W, FRAME_H, type Pose } from './sprites';
import { OUTLINE } from './sprites/types';
import { isObjectId } from './sprites/objects';
import { drawHat, hatBehind, hatAbove } from './cosmetics';
import { spriteTop } from './render';
import type { Dir } from '../shared/types';

const PAD = 16;
const BW = FRAME_W + PAD * 2, BH = FRAME_H + PAD * 2;
const LIE_UP = 9; // 누운 몸의 가운데가 바닥에서 떨어진 칸 수

interface Who { human: boolean; hand: string } // hand: 옆에 띄우는 손의 빛깔 (동물·음식은 몸 빛깔)
type Paint = (b: PixelBuf, w: Who) => void;
interface PoseDef {
  human: Pose; other: Pose;   // 캐릭터 그림에 넘기는 포즈: 사람은 팔·다리까지, 그 밖은 표정
  dir?: Dir; frame?: number;
  drop?: number;              // 사람 그림에서 머리가 내려가는 칸 수 (모자 자리를 맞춘다)
  rot?: number;               // 기울기 (도. 발을 축으로)
  lift?: number;              // 위로 띄우는 칸 수
  sx?: number; sy?: number;   // 납작하게·길게
  lie?: boolean;              // 왼쪽으로 눕는다
  shadow?: number;            // 그림자 크기 배수
  under?: Paint; body?: Paint; air?: Paint;
  o?: Partial<PoseDef>;       // 사람이 아닌 캐릭터에만 덮어쓰는 값
}

// ---- 작은 그림들 ----
type Rows = readonly string[];
function art(b: PixelBuf, x: number, y: number, rows: Rows, pal: Readonly<Record<string, string>>): void {
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) { const col = pal[rows[r][c]]; if (col) b.px(PAD + x + c, PAD + y + r, col); }
}
const dot = (b: PixelBuf, x: number, y: number, c: string): void => b.px(PAD + x, PAD + y, c);
const box = (b: PixelBuf, x: number, y: number, w: number, h: number, c: string): void => b.rect(PAD + x, PAD + y, w, h, c);
const ball = (b: PixelBuf, x: number, y: number, r: number, c: string): void => b.circle(PAD + x, PAD + y, r, c);
function line(b: PixelBuf, x1: number, y1: number, x2: number, y2: number, c: string): void {
  const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
  for (let i = 0; i <= n; i++) dot(b, Math.round(x1 + ((x2 - x1) * i) / (n || 1)), Math.round(y1 + ((y2 - y1) * i) / (n || 1)), c);
}
const RED = { r: '#c2183c', R: '#ff4d6d', w: '#ffd0da' };
const HEART: Rows = ['.rr...rr.', 'rRRr.rRRr', 'rRwRrRRRr', 'rRRRRRRRr', '.rRRRRRr.', '..rRRRr..', '...rRr...', '....r....'];
const HEART_S: Rows = ['.R.R.', 'RRRRR', 'RRRRR', '.RRR.', '..R..'];
const HEART_T: Rows = ['R.R', 'RRR', '.R.'];
const NOTE1: Rows = ['..nn.', '..n.n', '..n..', '..n..', 'nnn..', 'nnn..'];
const NOTE2: Rows = ['..nnnnn', '..n...n', '..n...n', '..n...n', 'nnn.nnn', 'nnn.nnn'];
const SPARK: Rows = ['..y..', '..y..', 'yywyy', '..y..', '..y..'];
const SPARK_S: Rows = ['.y.', 'ywy', '.y.'];
const GOLD = { y: '#ffe066', w: '#ffffff' };
const Z5: Rows = ['zzzzz', '...z.', '..z..', '.z...', 'zzzzz'];
const Z4: Rows = ['zzzz', '..z.', '.z..', 'zzzz'];
const Z3: Rows = ['zzz', '.z.', 'zzz'];
const TEAR: Rows = ['.t', 'tt', 'tt'];
const BLUE = '#7cc4f0';
const ANGER: Rows = ['rr.rr', 'r...r', '.....', 'r...r', 'rr.rr'];
const HAND: Rows = ['.hhh.', 'hhhhh', 'hhhhh', 'hhhhh', '.hhh.'];            // 편 손 (사람이 아닌 캐릭터)
const HAND_S: Rows = ['.hh.', 'hhhh', 'hhhh', '.hh.'];
const HAND_V: Rows = ['h...h', 'h...h', '.h.h.', '.hhh.', 'hhhhh', 'hhhhh', '.hhh.']; // 브이
const FISH: Rows = ['.bbbb.b', 'bbkbbbb', 'bbbbbbb', '.bbbb.b'];
const CUSHION: Rows = ['..RRRRRRRRRRRRRRRR..', '.RRRRRRRRRRRRRRRRRR.', '.rRRRRRRRRRRRRRRRRr.', '..rrrrrrrrrrrrrrrr..'];
const WHITE = '#ffffff', PUFF = '#f1efe6';

// ---- 포즈 ----
const POSES: Readonly<Record<string, PoseDef>> = {
  none: { human: 'none', other: 'none' },
  wave: {
    human: 'pwave', other: 'none', o: { rot: 6 },
    air: (b, w) => {
      if (!w.human) art(b, 21, 4, HAND, { h: w.hand });
      const x = w.human ? 24 : 27;
      for (const [dx, dy] of [[0, 1], [1, 2], [1, 3], [1, 4], [0, 5]]) dot(b, x + dx, 2 + dy, WHITE);
      for (const [dx, dy] of [[0, 0], [1, 1], [2, 2], [2, 3], [2, 4], [1, 5], [0, 6]]) dot(b, x + 2 + dx, 1 + dy, WHITE);
    },
  },
  laugh: {
    human: 'plaugh', other: 'laugh', rot: -5, lift: 1,
    air: (b) => {
      for (const s of [[[2, 4], [1, 3], [0, 2]], [[1, 8], [0, 8], [-1, 8]], [[2, 12], [1, 13], [0, 14]]]) for (const [x, y] of s) { dot(b, x - 2, y, GOLD.y); dot(b, FRAME_W - 1 - x + 2, y, GOLD.y); }
    },
  },
  heart: {
    human: 'pheart', other: 'heart',
    body: (b, w) => art(b, 8, w.human ? 17 : 20, HEART, RED),
    air: (b) => { art(b, 22, 2, HEART_S, RED); art(b, -3, 6, HEART_T, RED); art(b, 26, 10, HEART_T, RED); },
  },
  yawn: {
    human: 'pyawn', other: 'yawn',
    air: (b) => { ball(b, 3, 13, 1, PUFF); ball(b, -1, 12, 1.5, PUFF); }, // 입김은 입 옆에 작게 둘만: 위로 길게 이으면 생각 풍선처럼 보인다
  },
  sleep: {
    human: 'psleep', other: 'sleep', lie: true, shadow: 1.7,
    air: (b) => { art(b, -2, 12, Z3, { z: WHITE }); art(b, 3, 6, Z4, { z: WHITE }); art(b, 9, -1, Z5, { z: WHITE }); },
  },
  cry: {
    human: 'pcry', other: 'cry',
    under: (b) => { box(b, 3, 34, 18, 1, BLUE); box(b, 5, 35, 14, 1, BLUE); },
    air: (b) => { for (const [x, y] of [[2, 11], [0, 15], [3, 19]]) { art(b, x - 2, y, TEAR, { t: BLUE }); art(b, FRAME_W - 2 - x + 2, y, TEAR, { t: BLUE }); } },
  },
  angry: {
    human: 'phips', other: 'angry',
    air: (b) => {
      art(b, 20, 1, ANGER, { r: '#ff3b3b' });
      for (let i = 0; i < 5; i++) { dot(b, -2 - (i % 2), 14 + i * 2, WHITE); dot(b, -2 - (i % 2), 15 + i * 2, WHITE); dot(b, FRAME_W + 1 + (i % 2), 14 + i * 2, WHITE); dot(b, FRAME_W + 1 + (i % 2), 15 + i * 2, WHITE); } // 부들부들 떠는 금
    },
  },
  dance: {
    human: 'pdance', other: 'laugh', rot: 6, o: { rot: 11, lift: 1 },
    air: (b) => { art(b, 23, 0, NOTE2, { n: WHITE }); art(b, -7, 6, NOTE1, { n: GOLD.y }); art(b, 27, 12, SPARK_S, GOLD); },
  },
  jump: {
    human: 'pjump', other: 'jump', lift: 8, shadow: 0.55,
    under: (b) => { box(b, 7, 29, 1, 5, WHITE); box(b, 12, 27, 1, 7, WHITE); box(b, 16, 29, 1, 5, WHITE); },
  },
  cheer: {
    human: 'pcheer', other: 'laugh', lift: 3, shadow: 0.8,
    air: (b, w) => {
      if (!w.human) { art(b, -3, 3, HAND_S, { h: w.hand }); art(b, 23, 3, HAND_S, { h: w.hand }); }
      art(b, -7, -2, SPARK, GOLD); art(b, 26, -2, SPARK, GOLD); art(b, -5, 9, SPARK_S, GOLD); art(b, 26, 10, SPARK_S, GOLD);
    },
  },
  vsign: {
    human: 'pv', other: 'laugh', o: { rot: -4 },
    air: (b, w) => { if (!w.human) art(b, 21, 5, HAND_V, { h: w.hand }); art(b, 25, w.human ? 3 : 0, SPARK_S, GOLD); },
  },
  fish: {
    human: 'pfish', other: 'none', dir: 1,
    body: (b, w) => {
      const hy = w.human ? 20 : 23;
      line(b, 4, hy, -7, hy - 14, '#8a5a2b'); line(b, 5, hy, -6, hy - 14, '#c08a4e');
      line(b, -7, hy - 14, -7, hy - 2, '#e8e8e8');
      art(b, -11, hy - 1, FISH, { b: '#5fb4ff', k: '#1b1b1b' });
    },
  },
  sit: {
    human: 'psit', other: 'none', drop: 5, o: { sx: 1.06, sy: 0.88 },
    under: (b) => art(b, 2, 31, CUSHION, { R: '#e0605c', r: '#b23b3b' }),
  },
  back: { human: 'pback', other: 'none', dir: 3 },
  run: {
    human: 'prun', other: 'none', dir: 1, frame: 1, rot: -8,
    under: (b) => { ball(b, 22, 32, 2, PUFF); ball(b, 26, 30, 1.5, PUFF); ball(b, 29, 33, 1, PUFF); },
    air: (b) => { box(b, 23, 12, 6, 1, WHITE); box(b, 25, 17, 7, 1, WHITE); box(b, 23, 22, 5, 1, WHITE); },
  },
};
export const POSE_IDS: readonly string[] = Object.keys(POSES);

// 무대에 캐릭터 한 명을 포즈대로 그린다 (그림자 포함).
//  a: 캐릭터 id, wear: 쓴 것들(날개·모자·머리핀·손에 든 것. 그리는 순서대로), cx: 가운데, feet: 캐릭터 틀의 아랫변, zoom: 한 칸의 크기
// 돌려주는 값: 머리 위 이름표를 놓을 화면 y (모자 위)
export function drawPosed(ctx: CanvasRenderingContext2D, a: string, wear: readonly string[], poseId: string, cx: number, feet: number, zoom: number): number {
  const preset = presetById(a), human = preset.params.kind === 'human';
  const d0 = POSES[poseId] ?? POSES.none, def: PoseDef = human || !d0.o ? d0 : { ...d0, ...d0.o };
  const dir = def.dir ?? 0, frame = def.frame ?? 0, lift = def.lift ?? 0;
  const who: Who = { human, hand: preset.params.kind === 'creature' ? preset.params.c1 : '#f4f1ea' };
  const spr = getSprite(a, dir, frame, human ? def.human : def.other);
  // 사물 캐릭터는 이모트마다 몸이 바뀐다: 모자는 그리는 그림의 꼭대기에 놓고, 자는 그림이 따로 있어 눕히지 않는다
  const obj = preset.params.kind === 'custom' && isObjectId(preset.params.id), lie = def.lie && !obj;
  const top = obj ? spriteTop(spr) : spriteTop(getSprite(a, dir, 0, 'none')) + (human ? def.drop ?? 0 : 0);
  const layer = (f?: Paint): HTMLCanvasElement | null => { if (!f) return null; const b = new PixelBuf(BW, BH); f(b, who); return b.outline(OUTLINE).toCanvas(); };
  const flat = (cv: HTMLCanvasElement | null): void => {
    if (!cv) return;
    ctx.save(); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cv, 0, 0, BW, BH, Math.round(cx - (FRAME_W / 2 + PAD) * zoom), feet - (FRAME_H + PAD) * zoom, BW * zoom, BH * zoom);
    ctx.restore();
  };
  const sh = def.shadow ?? 1;
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(cx, feet - zoom, 8 * zoom * sh, 2.6 * zoom * Math.min(1, sh), 0, 0, Math.PI * 2); ctx.fill();
  flat(layer(def.under));
  // 몸: 작은 판에 한 장으로 그린 뒤(몸 뒤의 날개 → 몸 → 모자·머리핀·손에 든 것 → 몸에 붙는 소품) 움직임을 주어 옮긴다
  const off = document.createElement('canvas'); off.width = BW; off.height = BH;
  const o = off.getContext('2d');
  if (o) {
    o.imageSmoothingEnabled = false; o.translate(PAD, PAD);
    for (const id of wear) if (hatBehind(id)) drawHat(o, id, 0, 0, top, dir);
    o.drawImage(spr, 0, 0);
    for (const id of wear) if (!hatBehind(id)) drawHat(o, id, 0, 0, top, dir);
    const body = layer(def.body);
    if (body) o.drawImage(body, -PAD, -PAD);
  }
  ctx.save(); ctx.imageSmoothingEnabled = false;
  if (lie) { ctx.translate(cx, feet - LIE_UP * zoom); ctx.rotate(-Math.PI / 2); ctx.scale(zoom, zoom); ctx.drawImage(off, -(PAD + FRAME_W / 2), -(PAD + FRAME_H / 2)); }
  else { ctx.translate(cx, feet - lift * zoom); ctx.rotate(((def.rot ?? 0) * Math.PI) / 180); ctx.scale(zoom * (def.sx ?? 1), zoom * (def.sy ?? 1)); ctx.drawImage(off, -(PAD + FRAME_W / 2), -(PAD + FRAME_H)); }
  ctx.restore();
  flat(layer(def.air));
  if (lie) return feet - (LIE_UP + 9) * zoom;
  const above = wear.length ? Math.max(0, ...wear.map(hatAbove)) : 0;
  return feet - lift * zoom - (FRAME_H - top + above) * zoom * (def.sy ?? 1);
}
