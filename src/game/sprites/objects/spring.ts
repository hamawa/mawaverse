import { mix, PixelBuf, shade } from '../../pixel';
import { FRAME_H, FRAME_W, type Pose } from '../types';
import { finish, type ObjectDir } from './parts';

const RAINBOW = ['#ff3b4e', '#ff8a1f', '#ffd92e', '#35cf62', '#2f95ff', '#9a55f5'];
const HOT = ['#ff2a2a', '#ff6a1f', '#ffa02a', '#ff5a1f', '#e01f2f'];
const PINK = ['#ff4f7d', '#ff9dba', '#ff5f8c', '#ff9dba', '#ff4f7d'];
const CORE = '#2a2140', INK = '#20192b', WHITE = '#ffffff', TEAR = '#6ccfff', TONGUE = '#ff7a96';

type Knot = readonly [x: number, y: number, r: number]; // 몸의 중심선 위의 점과 고리의 반지름. 머리에서 꼬리 순서

const tint = (pal: readonly string[], t: number): string => {
  const k = Math.min(0.9999, Math.max(0, t)) * (pal.length - 1), i = Math.floor(k);
  return mix(pal[i], pal[i + 1], k - i);
};

// 중심선을 부드럽게 잇고(Catmull-Rom) 거기에 직각으로 고리 n 개를 감는다
function coil(b: PixelBuf, knots: readonly Knot[], n: number, pal: readonly string[] = RAINBOW, ry = 1.8, jiggle = 0): void {
  const at = (t: number): Knot => {
    const k = Math.min(0.9999, Math.max(0, t)) * (knots.length - 1), i = Math.floor(k), u = k - i;
    const p = [i - 1, i, i + 1, i + 2].map((j) => knots[Math.min(knots.length - 1, Math.max(0, j))]);
    const mixAt = (c: 0 | 1 | 2): number => 0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * u + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * u * u + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * u * u * u);
    return [mixAt(0), mixAt(1), mixAt(2)];
  };
  const ring = (t: number, wob: number, paint: (px: (lx: number, ly: number, c: string) => void, r: number) => void): void => {
    const [x, y, r] = at(t), [x0, y0] = at(t - 0.02), [x1, y1] = at(t + 0.02);
    const a = Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
    paint((lx, ly, c) => b.px(x + wob + lx * ca - ly * sa, y + lx * sa + ly * ca, c), r);
  };
  // 고리 사이는 같은 빛깔의 어두운 색으로 먼저 채운다: 비워 두면 외곽선이 끼어들어 지저분하다
  for (let i = 0; i <= 90; i++) ring(i / 90, 0, (px, r) => {
    const c = mix(tint(pal, i / 90), CORE, 0.6);
    for (let u = -r; u <= r; u += 0.5) for (let v = -1; v <= 1; v += 0.5) px(u, v * ry * Math.sqrt(1 - (u / r) ** 2), c);
  });
  for (let j = n - 1; j >= 0; j--) ring(j / (n - 1), jiggle * (j % 2 ? 1 : -1), (px, r) => {
    const c = tint(pal, j / (n - 1)), back = mix(c, CORE, 0.35);
    for (let k = 0; k <= 40; k++) { const w = (k / 40) * Math.PI; px(r * Math.cos(w), -ry * Math.sin(w), back); }
    for (let k = 0; k <= 40; k++) { const w = (k / 40) * Math.PI; px(r * Math.cos(w), ry * Math.sin(w), w > 1.9 && w < 2.5 ? shade(c, 0.55) : c); }
  });
  if (at(0.02)[1] > at(0)[1]) ring(0, 0, (px, r) => { for (let u = 2 - r; u <= r - 2; u += 0.5) px(u, 0, CORE); }); // 머리가 위면 고리의 구멍이 보인다
}

// 튀어나온 장난감 눈. (x, y) 는 두 눈 사이의 가운데(옆모습은 눈 하나의 가운데)
function face(b: PixelBuf, dir: ObjectDir, x: number, y: number, p: Pose): void {
  if (dir === 3) return;
  for (const [ex, left] of dir === 1 ? [[x - 2, true]] as [number, boolean][] : [[x - 5, true], [x + 1, false]] as [number, boolean][]) {
    b.rect(ex + 1, y - 2, 2, 4, WHITE); b.rect(ex, y - 1, 4, 2, WHITE);
    if (p === 'sleep' || p === 'yawn') b.hline(ex, y, 4, INK);
    else if (p === 'laugh' || p === 'heart' || p === 'jump') { b.px(ex, y, INK); b.hline(ex + 1, y - 1, 2, INK); b.px(ex + 3, y, INK); }
    else if (p === 'crumple') { b.px(ex + 1, y - 1, INK); b.px(ex + 2, y, INK); b.px(ex, y - 2, INK); b.px(ex + 3, y + 1, INK); b.px(ex + 3, y - 2, INK); b.px(ex, y + 1, INK); }
    else if (p === 'angry') { b.rect(ex + 1, y, 2, 1, INK); b.px(left ? ex : ex + 3, y - 2, INK); b.hline(left ? ex + 1 : ex, y - 1, 3, INK); }
    else b.rect(ex + 1, y - 1, 2, 2, INK);
    if (p === 'cry') b.vline(ex + 1, y + 2, 6, TEAR);
  }
  const mx = dir === 1 ? x - 1 : x - 2, my = y + 3;
  if (p === 'laugh' || p === 'jump' || p === 'heart' || p === 'dance') { b.hline(mx, my, 4, INK); b.hline(mx + 1, my + 1, 2, TONGUE); }
  else if (p === 'angry') { b.hline(mx + 1, my, 2, INK); b.px(mx, my + 1, INK); b.px(mx + 3, my + 1, INK); }
  else if (p === 'none' || p === 'wave') { b.px(mx, my - 1, INK); b.hline(mx + 1, my, 2, INK); b.px(mx + 3, my - 1, INK); }
}

// 삐져나온 철사 끝
function wire(b: PixelBuf, pts: readonly (readonly [number, number])[], c: string): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let k = 0; k <= n; k++) b.px(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, c);
  }
}

// 걷기: 1자로 섰다가 앞으로 휘어(걸음 1) 활이 되고(2) 뒤가 넘어와(3) 다시 1자가 된다. 그래서 한 번 넘으면 위아래가 바뀐다(포즈 flip).
// 양 끝은 포갠 고리 뭉치, 가운데는 부채처럼 벌어져 사이가 비쳐 보이는 철사다
function walk(dir: ObjectDir, f: number, pal: readonly string[]): PixelBuf {
  const FAN = 12, top = f === 2 ? 9 : 6;
  // 내려놓는 쪽 · 넘어오는 쪽이 떠 있는 높이. 앞뒤에서 본 활은 먼 쪽을 조금 올려 깊이를 낸다
  const up = f === 1 ? [11, 0] : f === 3 ? [0, 11] : [dir === 3 ? 3 : 0, dir === 0 ? 3 : 0];
  const ends = new PixelBuf(FRAME_W, FRAME_H), wires = new PixelBuf(FRAME_W, FRAME_H), whole = new PixelBuf(FRAME_W, FRAME_H);
  const end = (x: number, lift: number, c: readonly string[]): void => coil(ends, [[x, (lift > 9 ? 30 : 32) - lift, 4], [x, 26 - lift, 4]], lift > 9 ? 3 : 4, c, 1.3);
  end(18, up[1], pal.slice(4).reverse()); end(5, up[0], pal.slice(0, 2));
  const at = (t: number, out: number): [number, number] => {
    const a = Math.PI * (1 - t), base = 26 - up[0] + (up[0] - up[1]) * t;
    return [11.5 + Math.cos(a) * (2.5 + 8 * out), base - Math.sin(a) * (3 + (base - top - 3) * out)];
  };
  const line = (b: PixelBuf, t0: number, t1: number, c: string): void => {
    const [x0, y0] = at(t0, 0), [x1, y1] = at(t1, 1);
    for (let k = 0; k <= 40; k++) b.px(x0 + ((x1 - x0) * k) / 40, y0 + ((y1 - y0) * k) / 40, c);
  };
  for (let k = 0; k <= 240; k++) line(whole, k / 240, k / 240, CORE);
  for (let k = 0; k < FAN; k++) line(wires, (k + 0.5) / FAN, (k + 1) / FAN, mix(tint(pal, (k + 0.5) / FAN), CORE, 0.45));
  for (let k = 0; k <= FAN; k++) line(wires, k / FAN, k / FAN, tint(pal, k / FAN));
  whole.blit(ends, 0, 0);
  const b = finish(whole);
  whole.data.forEach((c, i) => { if (c) b.data[i] = ends.data[i] ?? wires.data[i]; });
  face(b, dir, dir === 1 ? 7 : 12, f === 2 ? 15 : 14, 'none');
  return b;
}

export function drawSpring(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const over = pose === 'flip', pal = over ? RAINBOW.slice().reverse() : RAINBOW;
  if (pose !== 'crumple' && (frame & 3) !== 0) { const w = walk(dir, frame & 3, pal); return over && dir !== 1 ? w.mirrorX() : w; } // 앞뒤로 걸을 때는 좌우로 번갈아 넘는다
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const side = dir === 1, flip = (x: number): number => (side ? 23 - x : x);
  if (pose === 'crumple') {
    coil(b, [[4.5, 25, 2.6], [7, 19, 2.8], [14, 18, 2.8], [19, 22, 2.8], [16, 29, 2.8], [8, 30.5, 2.6], [5, 26, 2.6], [11, 23.5, 2.8], [18.5, 30, 2.6]], 30, RAINBOW, 1.2);
    wire(b, [[16, 17], [19, 15], [21, 17]], RAINBOW[0]); wire(b, [[4, 22], [2, 20], [2, 18]], RAINBOW[4]);
    face(b, dir, side ? 8 : 12, 23, 'crumple');
  } else if (pose === 'wave') {
    coil(b, [[flip(8), 11.5, 5.6], [flip(10), 20, 5.8], [flip(11.5), 31, 6.4]], 11);
    wire(b, [[flip(15), 21], [flip(18), 20], [flip(20), 17], [flip(20), 13]], RAINBOW[2]); // 풀린 끝을 손처럼 흔든다
    wire(b, [[flip(20), 13], [flip(18), 11], [flip(19), 9], [flip(21), 9], [flip(22), 11], [flip(20), 13]], RAINBOW[1]);
    face(b, dir, side ? 11 : 8, 15, pose);
  } else if (pose === 'jump') { coil(b, [[11.5, 4.5, 5.2], [11.5, 26, 5.6]], 7, RAINBOW, 1.6); face(b, dir, side ? 8 : 12, 8, pose); }
  else if (pose === 'laugh') { coil(b, [[11.5, 18, 6.6], [11.5, 25, 7.6], [11.5, 31, 7]], 7, RAINBOW, 1.8, 1.4); face(b, dir, side ? 6 : 12, 22, pose); }
  else if (pose === 'cry') {
    coil(b, [[6, 23, 3.6], [6.5, 16, 4], [11.5, 12, 4.4], [16, 17, 4.8], [16, 31, 5.6]], 12, RAINBOW, 1.4); // 제 무게를 못 이기고 고개를 떨군다
    face(b, dir, side ? 4 : 6, 21, pose);
  } else if (pose === 'sleep') { coil(b, [[11.5, 25, 7.8], [11.5, 31.5, 8]], 5, RAINBOW, 2); face(b, dir, side ? 6 : 12, 27, pose); }
  else if (pose === 'yawn') {
    const lean = side ? 2 : 0;
    coil(b, [[11.5 + lean, 17, 5.6], [11.5, 31, 6.4]], 8, RAINBOW.slice(1));
    b.rect(8 + lean, 11, 8, 6, CORE); b.rect(10 + lean, 14, 4, 2, TONGUE); // 고리 사이가 벌어진 큰 입
    coil(b, [[11.5 + lean, 5, 5.8], [11.5 + lean, 9, 5.8]], 3, RAINBOW.slice(0, 2));
    face(b, dir, side ? 9 : 12, 8, pose);
  } else if (pose === 'angry') {
    coil(b, [[11.5, 18, 6.2], [11.5, 31, 6.8]], 8, HOT);
    wire(b, [[17, 24], [20, 23], [20, 20], [22, 18]], HOT[1]); wire(b, [[6, 27], [3, 26], [3, 23], [1, 21]], HOT[1]); // 튕겨 나온 철사
    face(b, dir, side ? 7 : 12, 22, pose);
  } else if (pose === 'heart') {
    b.ellipse(11.5, 19, 7, 5, '#ffd3df'); b.rect(8, 22, 8, 5, '#ffd3df');
    coil(b, [[11.5, 30.5, 1.8], [5.5, 24, 2.4], [4, 17, 2.4], [7.5, 12.5, 2.4], [11.5, 16, 2.2], [15.5, 12.5, 2.4], [19, 17, 2.4], [17.5, 24, 2.4], [11.5, 30.5, 1.8]], 34, PINK, 1);
    face(b, dir, side ? 9 : 12, 20, pose);
  } else if (pose === 'dance') { coil(b, [[flip(14.5), 10, 5.2], [flip(9), 17, 5.4], [flip(14), 24, 5.6], [flip(11), 30.5, 6]], 12); face(b, dir, side ? 6 : 14, 13, pose); }
  else { coil(b, [[11.5, 13, 6], [11.5, 31, 6.4]], 10, pal); face(b, dir, side ? 7 : 12, 17, 'none'); }
  return finish(b);
}
