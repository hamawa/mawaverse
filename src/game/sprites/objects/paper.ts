import { PixelBuf } from '../../pixel';
import { FRAME_H, FRAME_W, OUTLINE, type Pose } from '../types';
import type { ObjectDir } from './parts';

// 종이 팔레트: 밝은 흰색~차가운 회색 4단계 + 잉크 + 공책 선/볼
const W0 = '#fdfcf6', W1 = '#e6eaf0', W2 = '#c6cfdb', W3 = '#a3afc0';
const INK = '#3a3f55', RULE = '#a9cdec', MARG = '#ee8f8f', CHEEK = '#f59eb0';
const POSES = new Set<Pose>([
  'morph', 'boat', 'crumple', 'wave', 'jump', 'laugh', 'cry', 'sleep', 'yawn', 'angry', 'heart', 'dance',
]);

type Pt = [number, number];
type FaceMode = 'none' | 'happy' | 'cry' | 'sleep' | 'yawn' | 'angry' | 'dizzy';

function seg(b: PixelBuf, x0: number, y0: number, x1: number, y1: number, c: string): void {
  const dx = x1 - x0, dy = y1 - y0, n = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let i = 0; i <= n; i++) b.px(Math.round(x0 + (dx * i) / n), Math.round(y0 + (dy * i) / n), c);
}

// 대각선 면이 계단지지 않게 직선 다각형으로 접힌 면을 채운다
function poly(b: PixelBuf, pts: Pt[], c: string): void {
  let minY = FRAME_H, maxY = -1;
  for (const [, y] of pts) { if (y < minY) minY = y; if (y > maxY) maxY = y; }
  for (let y = minY; y <= maxY; y++) {
    const sy = y + 0.5, xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 <= sy && y2 > sy) || (y2 <= sy && y1 > sy)) xs.push(x1 + ((sy - y1) * (x2 - x1)) / (y2 - y1));
    }
    xs.sort((a, d) => a - d);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const lx = Math.round(xs[i]), rx = Math.round(xs[i + 1]);
      if (rx >= lx) b.hline(lx, y, rx - lx + 1, c);
    }
  }
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    seg(b, x1, y1, x2, y2, c);
  }
}

function drawFace(b: PixelBuf, dir: ObjectDir, lx: number, rx: number, y: number, mode: FaceMode = 'none'): void {
  if (dir === 3) return;
  const eyeAt = (ex: number, isL: boolean) => {
    if (mode === 'sleep' || mode === 'yawn') b.hline(ex, y + 1, 2, INK);
    else if (mode === 'happy') { b.px(ex, y + 1, INK); b.px(ex + 1, y, INK); b.px(ex + 2, y + 1, INK); }
    else if (mode === 'dizzy') {
      b.px(ex, y, INK); b.px(ex + 2, y, INK); b.px(ex + 1, y + 1, INK); b.px(ex, y + 2, INK); b.px(ex + 2, y + 2, INK);
    } else if (mode === 'angry') {
      b.rect(ex, y, 2, 2, W0); b.px(ex + (isL ? 1 : 0), y + 1, INK);
      b.px(ex + (isL ? 0 : 1), y - 1, '#262626'); b.px(ex + (isL ? 1 : 0), y, '#262626');
    } else {
      b.rect(ex, y, 2, 2, INK);
      if (mode === 'cry') { b.px(ex, y + 2, '#5ab4ff'); b.px(ex, y + 3, '#bce2ff'); }
    }
  };
  eyeAt(lx, true);
  if (rx >= 0) eyeAt(rx, false);
  if (mode !== 'angry') { b.px(lx - 1, y + 2, CHEEK); b.px(rx >= 0 ? rx + 2 : lx + 2, y + 2, CHEEK); }

  const mx = rx >= 0 ? Math.floor((lx + rx + 2) / 2) - 1 : lx + 1, my = y + 3;
  if (mode === 'yawn') {
    b.rect(mx, my - 1, 4, 4, INK); b.hline(mx + 1, my + 1, 2, MARG);
    b.px(mx, my - 1, W0); b.px(mx + 3, my - 1, W0); b.px(mx, my + 2, W0); b.px(mx + 3, my + 2, W0);
  } else if (mode === 'happy') { b.hline(mx, my, 3, INK); b.px(mx + 1, my + 1, MARG); }
  else if (mode === 'cry' || mode === 'angry') {
    const mc = mode === 'angry' ? '#262626' : INK;
    b.px(mx - 1, my + 1, mc); b.hline(mx, my, 2, mc); b.px(mx + 2, my + 1, mc);
  } else if (mode === 'dizzy') { b.hline(mx, my + 1, 2, INK); b.px(mx + 2, my, INK); }
  else if (mode !== 'sleep') b.hline(dir === 1 ? mx - 1 : mx, my, 2, INK);
}

function drawLines(b: PixelBuf, x0: number, x1: number, margX: number, ys: number[], skipY0 = 99, skipY1 = -1): void {
  for (const y of ys) {
    if (y >= skipY0 && y <= skipY1) continue;
    for (let x = x0; x <= x1; x++) if (b.get(x, y) === W0 || b.get(x, y) === W1) b.px(x, y, RULE);
  }
  for (let y = 10; y <= 30; y++) {
    if (y >= skipY0 && y <= skipY1) continue;
    if (b.get(margX, y) === W0 || b.get(margX, y) === W1) b.px(margX, y, MARG);
  }
}

function drawFeet(b: PixelBuf, lx: number, rx: number): void {
  poly(b, [[lx, 31], [lx + 2, 31], [lx + 1, 33], [lx, 33]], W1);
  poly(b, [[rx, 31], [rx + 2, 31], [rx + 2, 33], [rx + 1, 33]], W2);
}

function drawStanding(b: PixelBuf, dir: ObjectDir): void {
  if (dir === 1) {
    // 비스듬히 꺾여 보이는 공책: 넓은 앞면(W0) + 기울어진 뒷접힘(W2)으로 막대처럼 보이지 않게
    poly(b, [[6, 9], [14, 9], [17, 12], [17, 21], [16, 31], [6, 31], [5, 20]], W0);
    poly(b, [[13, 9], [17, 12], [17, 21], [16, 31], [13, 31], [14, 21]], W2);
    poly(b, [[12, 9], [15, 12], [12, 12]], W1); seg(b, 12, 9, 15, 12, W3);
    drawLines(b, 6, 12, 7, [12, 16, 24, 28], 17, 22);
    drawFeet(b, 7, 12); drawFace(b, 1, 7, 11, 18);
    return;
  }
  poly(b, [[4, 9], [15, 9], [19, 13], [19, 21], [18, 27], [19, 31], [4, 31], [3, 25], [4, 17]], W0);
  poly(b, [[17, 13], [19, 13], [19, 21], [18, 27], [19, 31], [16, 31], [16, 25], [17, 17]], W1);
  poly(b, [[4, 29], [19, 29], [19, 31], [4, 31]], W1);
  poly(b, [[15, 9], [19, 13], [15, 13]], W2); seg(b, 15, 9, 19, 13, W3);
  drawLines(b, 5, 17, 6, [12, 16, 24, 28], dir === 0 ? 17 : 99, dir === 0 ? 22 : -1);
  drawFeet(b, 6, 15);
  if (dir === 0) drawFace(b, 0, 9, 14, 18);
  else b.data = b.mirrorX().data;
}

function drawMorph(b: PixelBuf, dir: ObjectDir): void {
  if (dir === 1) {
    poly(b, [[9, 4], [15, 15], [15, 31], [6, 31], [6, 15]], W0);
    poly(b, [[9, 4], [15, 15], [15, 31], [12, 31], [12, 15]], W2);
    poly(b, [[9, 4], [6, 15], [11, 15]], W1); seg(b, 6, 15, 15, 15, W2); seg(b, 9, 4, 11, 15, W3);
    drawLines(b, 7, 11, 7, [18, 26, 29]); drawFeet(b, 7, 12); drawFace(b, 1, 7, 11, 20);
    return;
  }
  poly(b, [[4, 15], [19, 15], [19, 31], [4, 31]], W1); poly(b, [[4, 16], [17, 16], [17, 30], [4, 30]], W0);
  poly(b, [[11, 4], [4, 15], [11, 15]], W0); poly(b, [[12, 4], [19, 15], [12, 15]], W1);
  seg(b, 4, 15, 19, 15, W2); seg(b, 11, 4, 11, 15, W3);
  drawLines(b, 5, 18, 6, [18, 26, 29], dir === 0 ? 19 : 99, dir === 0 ? 24 : -1); drawFeet(b, 6, 15);
  if (dir === 0) drawFace(b, 0, 9, 14, 20);
  else { poly(b, [[11, 4], [4, 15], [19, 15], [12, 4]], W1); seg(b, 11, 4, 11, 15, W2); }
}

function drawPlane(b: PixelBuf, dir: ObjectDir, f: number): void {
  const bob = f === 1 ? -1 : f === 3 ? 1 : 0;
  if (dir === 1) {
    const pitch = f === 1 ? -1 : f === 3 ? 1 : 0;
    poly(b, [[1, 16 + bob + pitch], [22, 10 + bob], [20, 16 + bob]], W0);
    poly(b, [[1, 16 + bob + pitch], [20, 16 + bob], [21, 19 + bob - pitch]], W1);
    poly(b, [[6, 17 + bob], [20, 17 + bob], [19, 24 + bob]], W2);
    seg(b, 2, 16 + bob + pitch, 20, 16 + bob, W3);
    seg(b, 10, 13 + bob, 19, 13 + bob, RULE); seg(b, 9, 14 + bob, 19, 14 + bob, MARG);
    b.rect(5, 14 + bob, 2, 2, INK); b.px(4, 16 + bob, CHEEK);
    return;
  }
  const lBank = f === 1 ? 2 : f === 3 ? -2 : 0, rBank = -lBank;
  if (dir === 0) {
    poly(b, [[11, 10 + bob], [1, 15 + bob + lBank], [9, 17 + bob]], W0);
    poly(b, [[12, 10 + bob], [22, 15 + bob + rBank], [14, 17 + bob]], W1);
    poly(b, [[8, 12 + bob], [15, 12 + bob], [12, 19 + bob], [11, 19 + bob]], W0);
    poly(b, [[10, 17 + bob], [13, 17 + bob], [11, 24 + bob]], W2);
    seg(b, 3, 14 + bob + Math.round(lBank * 0.6), 9, 13 + bob, RULE);
    drawFace(b, 0, 9, 13, 14 + bob);
    return;
  }
  // 뒷면: 날개 뒷면과 V자로 벌어진 중앙 골 + 뾰족한 용골
  poly(b, [[1, 14 + bob + lBank], [10, 10 + bob], [9, 18 + bob]], W0);
  poly(b, [[22, 14 + bob + rBank], [13, 10 + bob], [14, 18 + bob]], W1);
  poly(b, [[9, 11 + bob], [14, 11 + bob], [12, 19 + bob], [11, 19 + bob]], W3);
  poly(b, [[8, 11 + bob], [10, 11 + bob], [11, 19 + bob], [9, 17 + bob]], W0);
  poly(b, [[13, 11 + bob], [15, 11 + bob], [14, 17 + bob], [12, 19 + bob]], W2);
  poly(b, [[10, 17 + bob], [13, 17 + bob], [11, 24 + bob]], W3);
}

function drawBoat(b: PixelBuf, dir: ObjectDir, f: number): void {
  // 물 위 12줄(외곽선 포함 y=20..31) 안에 선체와 얼굴이 들어가도록 y=21..33에 배치
  const dy = f === 2 ? -1 : 0, lt = f === 1 ? 1 : f === 3 ? -1 : 0, rt = -lt, px = f === 1 ? -1 : f === 3 ? 1 : 0;
  if (dir === 1) {
    poly(b, [[11 + px, 21 + dy], [7 + px, 26 + dy], [16 + px, 26 + dy]], W0);
    poly(b, [[11 + px, 21 + dy], [16 + px, 26 + dy], [12 + px, 26 + dy]], W1);
    poly(b, [[1, 25 + dy + lt], [6, 26 + dy], [17, 26 + dy], [22, 25 + dy + rt], [18, 33 + dy], [5, 33 + dy]], W0);
    poly(b, [[3, 29 + dy + lt], [20, 29 + dy + rt], [18, 33 + dy], [5, 33 + dy]], W2);
    seg(b, 7 + px, 26 + dy, 16 + px, 26 + dy, W3); seg(b, 4, 28 + dy, 19, 28 + dy, RULE);
    drawFace(b, 1, 6, 10, 27 + dy, 'happy');
    return;
  }
  // 앞뒤에서도 넓은 모습으로 그린다: 뱃머리 쪽에서 본 종이배는 별처럼 보인다
  poly(b, [[11 + px, 21 + dy], [12 + px, 21 + dy], [16 + px, 26 + dy], [7 + px, 26 + dy]], W0);
  poly(b, [[12 + px, 21 + dy], [16 + px, 26 + dy], [12 + px, 26 + dy]], W1);
  poly(b, [[1, 24 + dy + lt], [6, 26 + dy], [17, 26 + dy], [22, 24 + dy + rt], [18, 33 + dy], [5, 33 + dy]], W0);
  poly(b, [[12, 26 + dy], [17, 26 + dy], [22, 24 + dy + rt], [18, 33 + dy], [12, 33 + dy]], W1);
  poly(b, [[4, 31 + dy], [19, 31 + dy], [18, 33 + dy], [5, 33 + dy]], W2); seg(b, 6, 26 + dy, 17, 26 + dy, W3);
  if (dir === 0) drawFace(b, 0, 8, 13, 27 + dy, 'happy');
  else poly(b, [[8, 27 + dy], [15, 27 + dy], [12, 31 + dy], [11, 31 + dy]], W2);
}

function drawCrumple(b: PixelBuf, dir: ObjectDir, f: number): void {
  // 들쭉날쭉한 모서리 열둘을 걸음마다 20도씩 돌리고, 왼쪽 위에서 빛을 받은 면일수록 밝다
  const bumps = [8.4, 7.4, 8, 6.6, 8.8, 8, 6.8, 8.4, 7.8, 6.4, 8.6, 7];
  const at = (i: number): Pt => { const a = ((i * 30 + f * 20) * Math.PI) / 180, r = bumps[i % 12]; return [Math.round(11.5 + Math.cos(a) * r), Math.min(33, Math.round(26 + Math.sin(a) * r * 0.9))]; };
  for (let i = 0; i < 12; i++) {
    const m = ((i * 30 + 15 + f * 20) * Math.PI) / 180, lit = -(Math.cos(m) + Math.sin(m));
    poly(b, [at(i), at(i + 1), [11, 26]], [W0, W1, W2, W3][Math.min(3, (lit > 0.6 ? 0 : lit > -0.6 ? 1 : 2) + (i % 2))]);
  }
  seg(b, 14, 20 + f % 2, 17, 21 + f % 2, RULE);
  if (dir === 3) return;
  const x = dir ? 6 : 7;
  poly(b, [[x, 22], [x + 8, 22], [x + 9, 26], [x + 6, 29], [x + 2, 29], [x - 1, 26]], W0); // 얼굴 자리는 주름을 비운다
  drawFace(b, dir, x, x + 6, 23, 'dizzy');
}

function drawEmote(b: PixelBuf, dir: ObjectDir, pose: Pose): void {
  const side = dir === 1;
  if (pose === 'wave') {
    if (side) {
      poly(b, [[13, 28], [21, 14], [22, 14], [17, 27]], W2); poly(b, [[10, 28], [3, 14], [5, 13], [13, 26]], W0);
      poly(b, [[1, 18], [3, 13], [5, 13], [5, 15]], W0);
      poly(b, [[7, 25], [17, 25], [12, 33], [11, 33]], W1); poly(b, [[12, 25], [17, 25], [12, 33]], W2);
      poly(b, [[8, 26], [12, 7], [13, 7], [17, 25]], W0); poly(b, [[13, 7], [17, 25], [13, 26]], W1);
      b.px(4, 15, INK); b.px(4, 17, CHEEK); return;
    }
    poly(b, [[13, 20], [22, 8], [19, 19], [14, 24]], W0); poly(b, [[9, 20], [1, 25], [6, 27], [10, 24]], W2);
    poly(b, [[9, 19], [14, 19], [14, 29], [12, 33], [10, 33], [9, 29]], W1);
    poly(b, [[10, 19], [9, 10], [11, 10], [12, 19]], W0); poly(b, [[4, 11], [9, 9], [11, 12]], W0);
    if (dir === 0) drawFace(b, 0, 9, 13, 21, 'happy'); else b.data = b.mirrorX().data;
    return;
  }
  if (pose === 'jump') {
    const G0 = '#c3efb0', G1 = '#98d989', G2 = '#6fbb66', G3 = '#4f9a4d';
    if (side) {
      poly(b, [[12, 15], [19, 18], [16, 21], [22, 26], [18, 27], [11, 21]], G2);
      poly(b, [[1, 15], [5, 10], [7, 8], [10, 10], [16, 14], [14, 20], [5, 20]], G0); poly(b, [[10, 10], [16, 14], [14, 20], [10, 17]], G1);
      poly(b, [[5, 19], [8, 19], [4, 25], [2, 24]], G1);
      b.rect(6, 10, 2, 2, INK); seg(b, 1, 16, 6, 17, INK); b.px(7, 14, CHEEK); return;
    }
    poly(b, [[5, 18], [1, 22], [2, 27], [6, 27], [4, 23], [8, 22]], G2); poly(b, [[18, 18], [22, 22], [21, 27], [17, 27], [19, 23], [15, 22]], G3);
    poly(b, [[5, 12], [7, 9], [10, 9], [11, 11], [12, 11], [13, 9], [16, 9], [18, 12], [19, 17], [15, 23], [8, 23], [4, 17]], G0);
    poly(b, [[12, 11], [13, 9], [16, 9], [18, 12], [19, 17], [15, 23], [12, 23]], G1);
    if (dir === 3) { seg(b, 11, 11, 11, 23, G2); return; }
    poly(b, [[8, 19], [15, 19], [12, 23], [11, 23]], W0);
    for (const x of [7, 15]) b.rect(x, 10, 2, 2, INK);
    b.hline(8, 16, 8, INK); b.px(7, 15, INK); b.px(16, 15, INK); b.px(6, 14, CHEEK); b.px(17, 14, CHEEK);
    return;
  }
  if (pose === 'laugh') {
    if (side) {
      poly(b, [[3, 17], [14, 8], [20, 17], [15, 20]], W0); poly(b, [[14, 8], [20, 17], [15, 20]], W1);
      poly(b, [[3, 24], [15, 21], [20, 24], [14, 33]], W1);
      poly(b, [[5, 17], [16, 18], [16, 21]], '#ee6b6b'); poly(b, [[5, 24], [16, 21], [16, 24]], '#f2cb4b');
      poly(b, [[12, 19], [17, 19], [17, 23], [12, 22]], '#63a9e8');
      drawFace(b, 1, 9, -1, 13, 'happy'); return;
    }
    // 위에서 본 동서남북: 주머니 넷이 벌어진 가운데가 웃는 입이다
    b.rect(2, 11, 20, 23, W3);
    const flaps: [Pt[], string, Pt[], string][] = [
      [[[2, 11], [11, 11], [11, 15], [5, 21], [2, 21]], W0, [[2, 11], [6, 11], [2, 15]], '#ee6b6b'],
      [[[12, 11], [21, 11], [21, 21], [18, 21], [12, 15]], W1, [[17, 11], [21, 11], [21, 15]], '#63a9e8'],
      [[[2, 24], [5, 24], [11, 30], [11, 33], [2, 33]], W1, [[2, 29], [6, 33], [2, 33]], '#f2cb4b'],
      [[[18, 24], [21, 24], [21, 33], [12, 33], [12, 30]], W2, [[21, 29], [21, 33], [17, 33]], '#6bc47d'],
    ];
    for (const [shape, c, corner, cc] of flaps) { poly(b, shape, c); poly(b, corner, cc); }
    if (dir === 3) { seg(b, 11, 16, 11, 29, W2); return; }
    poly(b, [[11, 16], [12, 16], [18, 22], [12, 29], [11, 29], [5, 22]], INK); poly(b, [[8, 25], [15, 25], [12, 28], [11, 28]], MARG);
    for (const x of [6, 15]) { b.px(x, 15, INK); b.px(x + 1, 14, INK); b.px(x + 2, 15, INK); }
    b.px(4, 17, CHEEK); b.px(19, 17, CHEEK);
    return;
  }
  if (pose === 'cry') {
    poly(b, [[4, 32], [19, 32], [17, 33], [6, 33]], '#7cbbe8');
    if (side) {
      poly(b, [[4, 16], [11, 14], [16, 18], [15, 31], [8, 31], [9, 22], [5, 20]], W1);
      poly(b, [[9, 22], [15, 23], [15, 31], [8, 31]], W2); poly(b, [[10, 26], [14, 27], [14, 31], [9, 31]], '#8ab9e6');
      drawFace(b, 1, 6, -1, 17, 'cry'); return;
    }
    poly(b, [[4, 17], [12, 14], [19, 16], [18, 31], [5, 31]], W1);
    poly(b, [[4, 17], [12, 14], [19, 16], [16, 20], [5, 21]], W0); seg(b, 5, 21, 16, 20, W3);
    poly(b, [[6, 26], [11, 28], [17, 26], [17, 31], [6, 31]], '#8ab9e6');
    poly(b, [[14, 16], [18, 16], [17, 19]], '#9ec4eb');
    b.rect(7, 31, 2, 2, W2); b.rect(14, 31, 2, 2, W2); drawFace(b, dir, 8, 14, 21, 'cry');
    return;
  }
  if (pose === 'sleep') {
    if (side) {
      // 말린 끝이 정면으로 보인다
      poly(b, [[11, 31], [21, 32], [21, 33], [11, 33]], W1);
      b.circle(11, 27, 6, W0); b.circle(12, 27, 4, W2); b.circle(12, 27, 3, W0); b.circle(13, 27, 1.5, W3);
      b.rect(5, 25, 4, 4, W0); drawFace(b, 1, 6, -1, 25, 'sleep'); return;
    }
    poly(b, [[5, 23], [20, 23], [21, 28], [20, 33], [5, 33]], W0); poly(b, [[5, 31], [21, 31], [20, 33], [5, 33]], W1);
    drawLines(b, 8, 20, 10, [25, 30], 26, 29);
    b.ellipse(5, 28, 3, 5, W2); b.ellipse(5, 28, 1.6, 3, W0); b.vline(5, 27, 3, W3);
    if (dir === 0) drawFace(b, 0, 12, 17, 26, 'sleep'); else b.data = b.mirrorX().data;
    return;
  }
  if (pose === 'yawn') {
    if (side) {
      poly(b, [[7, 2], [11, 7], [14, 4], [15, 16], [14, 31], [8, 31], [8, 16]], W0);
      poly(b, [[12, 6], [15, 16], [14, 31], [12, 31]], W2); drawFeet(b, 8, 12); drawFace(b, 1, 10, -1, 13, 'yawn');
      return;
    }
    poly(b, [[4, 2], [9, 8], [14, 8], [19, 2], [15, 18], [16, 31], [7, 31], [8, 18]], W0);
    poly(b, [[14, 8], [19, 2], [15, 18], [16, 31], [14, 31]], W1);
    drawLines(b, 8, 15, 8, [10, 24, 28]); drawFeet(b, 7, 14); drawFace(b, dir, 9, 13, 13, 'yawn');
    return;
  }
  if (pose === 'angry') {
    const R0 = '#ff7d7d', R1 = '#e84848', R2 = '#c22b2b', R3 = '#941c1c';
    if (side) {
      poly(b, [[10, 13], [16, 23], [10, 33], [5, 23]], R1);
      poly(b, [[11, 13], [18, 23], [12, 33], [10, 33], [16, 23]], R3);
      seg(b, 12, 14, 17, 23, W1); seg(b, 17, 23, 12, 32, W1);
      poly(b, [[10, 13], [5, 23], [10, 23]], R0); poly(b, [[5, 23], [10, 33], [10, 23]], R2);
      seg(b, 7, 18, 13, 28, R3); seg(b, 7, 28, 13, 18, R3); drawFace(b, 1, 7, 11, 21, 'angry');
      return;
    }
    poly(b, [[11, 13], [21, 23], [12, 33], [2, 23]], R1);
    poly(b, [[11, 13], [16, 18], [11, 23], [6, 18]], R0); poly(b, [[11, 23], [16, 28], [12, 33], [7, 28]], R2);
    if (dir === 3) poly(b, [[11, 13], [21, 23], [12, 33], [11, 23]], R2);
    seg(b, 6, 18, 16, 28, R3); seg(b, 16, 18, 6, 28, R3);
    if (dir === 0) drawFace(b, 0, 8, 13, 21, 'angry');
    return;
  }
  if (pose === 'heart') {
    const P0 = '#ffc2d4', P1 = '#ff85ab', P2 = '#e05884', P3 = '#b83964';
    if (side) {
      poly(b, [[6, 13], [10, 13], [12, 16], [15, 13], [18, 14], [19, 19], [11, 33], [4, 19]], P1);
      poly(b, [[12, 16], [15, 13], [18, 14], [19, 19], [11, 33]], P2);
      poly(b, [[6, 13], [10, 13], [12, 17], [4, 19]], P0); seg(b, 11, 15, 11, 32, P3);
      drawFace(b, 1, 7, -1, 19, 'happy'); return;
    }
    poly(b, [[5, 13], [9, 13], [11, 16], [14, 13], [18, 13], [21, 18], [12, 33], [11, 33], [2, 18]], P1);
    poly(b, [[5, 13], [9, 13], [11, 17], [2, 18]], P0); poly(b, [[12, 16], [21, 18], [12, 33]], P2);
    seg(b, 11, 16, 11, 32, P3); seg(b, 4, 18, 11, 24, P2);
    if (dir === 3) poly(b, [[8, 18], [15, 18], [12, 25], [11, 25]], P3);
    else drawFace(b, 0, 8, 14, 20, 'happy');
    return;
  }

  // dance: 바람개비 (앞면과 옆면의 회전 각도가 달라 번갈아 보면 돌아간다)
  const BLADES: [string, string][] = [['#f05c5c', '#c93c3c'], ['#f7cf4c', '#d1a428'], ['#5da8eb', '#3b80bf'], ['#64c478', '#429954']];
  const PLUS: [Pt[], Pt[]][] = [
    [[[11, 12], [11, 4], [17, 6]], [[11, 12], [17, 6], [14, 11]]], [[[14, 13], [21, 13], [19, 19]], [[14, 13], [19, 19], [14, 16]]],
    [[[12, 16], [12, 24], [6, 22]], [[12, 16], [6, 22], [9, 16]]], [[[9, 14], [2, 14], [4, 8]], [[9, 14], [4, 8], [9, 11]]],
  ];
  const XROT: [Pt[], Pt[]][] = [
    [[[10, 12], [4, 6], [10, 4]], [[10, 12], [10, 4], [12, 10]]], [[[13, 12], [19, 6], [21, 12]], [[13, 12], [21, 12], [15, 14]]],
    [[[13, 16], [19, 22], [13, 24]], [[13, 16], [13, 24], [11, 18]]], [[[10, 15], [4, 21], [2, 15]], [[10, 15], [2, 15], [8, 13]]],
  ];
  const drawStick = () => { b.rect(11, 17, 2, 17, '#c9a679'); b.vline(12, 17, 17, '#9e7b52'); };
  const drawBlades = (set: [Pt[], Pt[]][]) => set.forEach(([a, c], i) => { poly(b, a, BLADES[i][0]); poly(b, c, BLADES[i][1]); });
  if (dir === 3) { drawBlades(XROT); drawStick(); b.rect(10, 12, 4, 4, W1); return; }
  drawStick(); drawBlades(dir === 0 ? PLUS : XROT); b.rrect(9, 11, 6, 6, 1, W0);
  drawFace(b, dir, 9, dir === 1 ? -1 : 13, 12, 'happy');
}

export function drawPaper(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const f = frame & 3;
  const p: Pose = POSES.has(pose) ? pose : 'none';

  if (p === 'boat') drawBoat(b, dir, f);
  else if (p === 'crumple') drawCrumple(b, dir, f);
  else if (f !== 0) drawPlane(b, dir, f);
  else if (p === 'morph') drawMorph(b, dir);
  else if (p === 'none') drawStanding(b, dir);
  else drawEmote(b, dir, p);

  return b.outline(OUTLINE);
}
