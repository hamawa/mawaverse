import { PixelBuf } from '../pixel';
import { FRAME_W, FRAME_H, type CustomId, type Pose } from './types';
import type { Dir } from '../../shared/types';
import { drawSheet, isSheetId } from './sheets';
import { drawObject, isObjectId } from './objects';

const INK = '#262626';

type Pt = readonly [number, number];

function r(b: PixelBuf, c: string, x: number, y: number, w = 1, h = 1): void {
  b.rect(x, y, w, h, c);
}

// 시안 HTML 과 동일한 스캔라인 폴리곤 래스터라이저
function poly(b: PixelBuf, c: string, points: ReadonlyArray<Pt>, dx = 0, dy = 0): void {
  const ys = points.map((p) => p[1] + dy);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  for (let y = minY; y < maxY; y++) {
    const sy = y + 0.5;
    const cuts: number[] = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [x0, y0] = [points[j][0] + dx, points[j][1] + dy];
      const [x1, y1] = [points[i][0] + dx, points[i][1] + dy];
      if ((y0 <= sy && sy < y1) || (y1 <= sy && sy < y0)) {
        cuts.push(x0 + ((sy - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    cuts.sort((a, b2) => a - b2);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const start = Math.ceil(cuts[i] - 0.5);
      const end = Math.ceil(cuts[i + 1] - 0.5);
      if (end > start) b.hline(start, y, end - start, c);
    }
  }
}

export function drawCustom(id: CustomId, dir: Dir, frame: number, pose: Pose): PixelBuf {
  const d: Dir = dir === 2 ? 1 : dir;
  if (isSheetId(id)) return drawSheet(id, d, frame, pose); // 시트로 받은 캐릭터 (sheets.ts)
  if (isObjectId(id)) return drawObject(id, d, frame & 3, pose);
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const side = d === 1, back = d === 3;
  frame = frame & 3;
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const bob = step !== 0 ? -1 : 0;
  const jump = pose === 'jump';
  const liftL = jump ? 2 : step === 1 ? 2 : 0;
  const liftR = jump ? 2 : step === -1 ? 2 : 0;
  const dxF = jump ? 0 : step === 1 ? -1 : step === -1 ? 1 : 0;
  const dyF = jump ? -2 : step === 1 ? -1 : 0;
  const dxB = jump ? 0 : step === 1 ? 1 : step === -1 ? -1 : 0;
  const dyB = jump ? -2 : step === -1 ? -1 : 0;

  switch (id) {
    case 'armor':
      drawArmor(b, side, back, bob, step, jump, liftL, liftR, dxF, dyF, dxB, dyB, pose);
      break;
    case 'diver':
      drawDiver(b, side, back, bob, step, jump, liftL, liftR, dxF, dyF, dxB, dyB, pose);
      break;
    case 'post':
      drawPost(b, side, back, bob, step, jump, liftL, liftR, dxF, dyF, dxB, dyB, pose);
      break;
    case 'fox':
      drawFox(b, side, back, bob, step, jump, liftL, liftR, dxF, dyF, dxB, dyB, pose);
      break;
    case 'keeper':
      drawKeeper(b, side, back, bob, step, jump, liftL, liftR, dxF, dyF, dxB, dyB, pose);
      break;
    case 'croc':
      drawCroc(b, side, back, bob, step, jump, liftL, liftR, dxF, dyF, dxB, dyB, pose);
      break;
  }
  return b;
}

function drawArmor(
  b: PixelBuf, side: boolean, back: boolean, bob: number, step: number, jump: boolean,
  liftL: number, liftR: number, dxF: number, dyF: number, dxB: number, dyB: number, pose: Pose,
): void {
  const [, dark, shade, metal, light, shine, cyan, orange] =
    [INK, '#29313f', '#48586a', '#8399ad', '#c6d9df', '#f0f7ec', '#63f7e8', '#ee9e55'];
  const visor = pose === 'sleep' ? shade : cyan;

  if (side) {
    if (step === 0 && !jump) {
      poly(b, INK, [[7, 16], [16, 15], [20, 19], [20, 26], [17, 27], [17, 33], [19, 34], [19, 36], [7, 36], [6, 34], [8, 31], [8, 26], [6, 24]]);
      poly(b, dark, [[8, 16], [16, 16], [19, 20], [18, 25], [15, 25], [16, 34], [17, 35], [8, 35], [9, 30], [10, 25], [7, 24]]);
      poly(b, metal, [[9, 28], [14, 27], [14, 31], [11, 34], [8, 34]]);
      poly(b, light, [[9, 29], [14, 27], [13, 30], [9, 32]]);
      r(b, shade, 8, 34, 8, 1);
    } else {
      poly(b, INK, [[13, 26], [18, 26], [18, 33], [19, 34], [19, 36], [13, 36]], dxB, dyB);
      poly(b, dark, [[14, 27], [17, 27], [17, 34], [18, 35], [14, 35]], dxB, dyB);
      r(b, shade, 14 + dxB, 34 + dyB, 4, 1);
      poly(b, INK, [[7, 26], [15, 26], [15, 34], [16, 36], [7, 36], [6, 34], [8, 31]], dxF, dyF);
      poly(b, dark, [[8, 27], [14, 27], [14, 34], [8, 35], [9, 30]], dxF, dyF);
      poly(b, metal, [[9, 28], [14, 27], [14, 31], [11, 34], [8, 34]], dxF, dyF);
      poly(b, light, [[9, 29], [14, 27], [13, 30], [9, 32]], dxF, dyF);
      r(b, shade, 8 + dxF, 34 + dyF, 7, 1);
      poly(b, INK, [[7, 16], [16, 15], [20, 19], [20, 26], [17, 28], [7, 28], [6, 24]], 0, bob);
      poly(b, dark, [[8, 16], [16, 16], [19, 20], [18, 26], [8, 26], [7, 24]], 0, bob);
    }
    poly(b, metal, [[8, 17], [13, 16], [14, 19], [11, 22], [8, 22]], 0, bob);
    poly(b, light, [[8, 17], [12, 16], [12, 18], [8, 19]], 0, bob);
    r(b, cyan, 7, 20 + bob, 2, 1);
    poly(b, metal, [[13, 19], [18, 18], [19, 20], [16, 23], [13, 23]], 0, bob);
    poly(b, light, [[14, 19], [17, 18], [18, 19], [16, 21], [13, 21]], 0, bob);
    r(b, orange, 16, 19 + bob, 2, 1);
    poly(b, metal, [[15, 24], [19, 23], [19, 26], [17, 29], [15, 28]], 0, bob);
    r(b, dark, 15, 28 + bob, 3, 2);
    poly(b, INK, [[4, 7], [8, 4], [16, 3], [19, 5], [20, 10], [18, 13], [15, 14], [13, 16], [8, 16], [5, 14], [4, 12], [3, 11]], 0, bob);
    poly(b, shade, [[5, 7], [9, 5], [16, 4], [18, 6], [19, 10], [17, 12], [14, 13], [12, 15], [8, 15], [5, 12]], 0, bob);
    poly(b, light, [[5, 7], [9, 5], [16, 4], [18, 6], [13, 6], [9, 8], [5, 9]], 0, bob);
    poly(b, metal, [[5, 11], [10, 11], [14, 9], [17, 9], [16, 12], [12, 13], [10, 15], [7, 14]], 0, bob);
    poly(b, dark, [[4, 9], [12, 8], [14, 8], [11, 11], [5, 12]], 0, bob);
    r(b, visor, 5, 9 + bob, 6, 1);
    r(b, visor, 5, 10 + bob, 4, 1);
    r(b, dark, 15, 8 + bob, 2, 2);
    r(b, orange, 15, 8 + bob, 1, 1);
    return;
  }

  const drawLeg = (flip: boolean, lift: number) => {
    const leg = new PixelBuf(FRAME_W, FRAME_H);
    poly(leg, INK, [[6, 27], [12, 27], [11, 29], [11, 36], [4, 36], [4, 34], [5, 33], [6, 30]], 0, -lift);
    poly(leg, dark, [[7, 27], [11, 27], [10, 29], [10, 35], [5, 35], [6, 34], [7, 28]], 0, -lift);
    poly(leg, metal, [[7, 27], [11, 26], [10, 29], [8, 31], [8, 33], [6, 34], [6, 30]], 0, -lift);
    poly(leg, light, [[7, 30], [10, 28], [9, 31], [6, 33]], 0, -lift);
    r(leg, metal, 5, 34 - lift, 5, 1);
    b.blit(flip ? leg.mirrorX() : leg, 0, 0);
  };

  if (step === 0 && !jump) {
    poly(b, INK, [[3, 17], [8, 15], [16, 15], [21, 17], [23, 21], [21, 29], [18, 30], [19, 33], [20, 34], [20, 36], [13, 36], [12, 29], [11, 29], [11, 36], [4, 36], [4, 34], [5, 33], [6, 30], [3, 29], [1, 21]]);
    poly(b, dark, [[4, 18], [8, 16], [16, 16], [20, 18], [22, 21], [20, 28], [17, 28], [18, 34], [19, 35], [14, 35], [12, 27], [10, 29], [10, 35], [5, 35], [6, 34], [7, 28], [4, 28], [2, 21]]);
    for (const flip of [false, true]) {
      const part = new PixelBuf(FRAME_W, FRAME_H);
      poly(part, INK, [[0, 20], [2, 16], [7, 15], [9, 17], [7, 21], [2, 22]]);
      poly(part, metal, [[1, 20], [3, 17], [7, 16], [8, 17], [6, 20], [2, 21]]);
      poly(part, light, [[2, 18], [4, 17], [7, 16], [7, 17], [5, 19], [2, 20]]);
      poly(part, metal, [[3, 24], [5, 22], [7, 24], [6, 28], [4, 28]]);
      r(part, light, 4, 24, 2, 2);
      r(part, shade, 4, 28, 2, 1);
      poly(part, metal, [[7, 27], [11, 26], [10, 29], [8, 31], [8, 33], [6, 34], [6, 30]]);
      poly(part, light, [[7, 30], [10, 28], [9, 31], [6, 33]]);
      r(part, metal, 5, 34, 5, 1);
      b.blit(flip ? part.mirrorX() : part, 0, 0);
    }
  } else {
    drawLeg(false, liftL);
    drawLeg(true, liftR);
    poly(b, INK, [[3, 17], [8, 15], [16, 15], [21, 17], [23, 21], [21, 29], [18, 30], [6, 30], [3, 29], [1, 21]], 0, bob);
    poly(b, dark, [[4, 18], [8, 16], [16, 16], [20, 18], [22, 21], [20, 28], [17, 28], [12, 27], [7, 28], [4, 28], [2, 21]], 0, bob);
    for (const flip of [false, true]) {
      const part = new PixelBuf(FRAME_W, FRAME_H);
      poly(part, INK, [[0, 20], [2, 16], [7, 15], [9, 17], [7, 21], [2, 22]], 0, bob);
      poly(part, metal, [[1, 20], [3, 17], [7, 16], [8, 17], [6, 20], [2, 21]], 0, bob);
      poly(part, light, [[2, 18], [4, 17], [7, 16], [7, 17], [5, 19], [2, 20]], 0, bob);
      poly(part, metal, [[3, 24], [5, 22], [7, 24], [6, 28], [4, 28]], 0, bob);
      r(part, light, 4, 24 + bob, 2, 2);
      r(part, shade, 4, 28 + bob, 2, 1);
      b.blit(flip ? part.mirrorX() : part, 0, 0);
    }
  }

  r(b, orange, 18, 17 + bob, 2, 1);
  r(b, orange, 19, 18 + bob, 2, 1);
  if (back) {
    poly(b, shade, [[8, 17], [16, 17], [16, 24], [12, 27], [8, 24]], 0, bob);
    poly(b, metal, [[9, 21], [12, 23], [15, 21], [15, 24], [12, 26], [9, 24]], 0, bob);
    for (const x of [7, 14]) {
      r(b, INK, x, 16 + bob, 3, 7);
      r(b, metal, x, 17 + bob, 3, 5);
      r(b, dark, x + 1, 18 + bob, 1, 4);
      r(b, cyan, x + 1, 18 + bob, 1, 3);
    }
  } else {
    poly(b, metal, [[6, 18], [18, 18], [17, 22], [14, 24], [10, 24], [7, 22]], 0, bob);
    r(b, light, 7, 18 + bob, 10, 2);
    r(b, dark, 9, 21 + bob, 6, 2);
    r(b, cyan, 10, 21 + bob, 4, 1);
    r(b, cyan, 11, 22 + bob, 2, 1);
    poly(b, metal, [[9, 23], [12, 24], [15, 23], [14, 26], [12, 28], [10, 26]], 0, bob);
  }
  poly(b, INK, [[3, 7], [7, 3], [17, 3], [21, 7], [21, 12], [18, 16], [15, 17], [9, 17], [6, 16], [3, 12]], 0, bob);
  poly(b, shade, [[4, 7], [7, 4], [17, 4], [20, 7], [20, 12], [17, 15], [14, 16], [10, 16], [7, 15], [4, 12]], 0, bob);
  poly(b, metal, [[4, 8], [8, 4], [16, 4], [20, 8], [18, 12], [15, 15], [9, 15], [6, 12]], 0, bob);
  poly(b, light, [[5, 7], [8, 4], [16, 4], [19, 7], [16, 8], [8, 8]], 0, bob);
  r(b, shine, 8, 4 + bob, 5, 1);
  r(b, orange, 5, 12 + bob, 2, 2);
  r(b, orange, 17, 12 + bob, 2, 2);
  if (!back) {
    poly(b, dark, [[4, 8], [20, 8], [18, 12], [15, 13], [9, 13], [6, 12]], 0, bob);
    r(b, visor, 5, 9 + bob, 14, 1);
    r(b, visor, 7, 10 + bob, 10, 1);
    r(b, light, 8, 14 + bob, 8, 1);
    r(b, light, 10, 15 + bob, 4, 1);
  } else {
    r(b, dark, 10, 7 + bob, 4, 7);
    r(b, shade, 11, 8 + bob, 2, 3);
    r(b, cyan, 11, 12 + bob, 2, 1);
  }
}

function drawDiver(
  b: PixelBuf, side: boolean, back: boolean, bob: number, step: number, jump: boolean,
  liftL: number, liftR: number, dxF: number, dyF: number, dxB: number, dyB: number, pose: Pose,
): void {
  const brass = '#b87a43', gold = '#e8b766', bronze = '#78482e', bottle = '#88613f', glass = '#4caca2', rubber = '#3c484b';

  if (side) {
    r(b, INK, 15, 14 + bob, 7, 16);
    r(b, bottle, 16, 15 + bob, 5, 14);
    r(b, brass, 17, 16 + bob, 3, 11);
    r(b, gold, 17, 17 + bob, 1, 8);
    r(b, INK, 16, 18 + bob, 5, 2);
    r(b, INK, 16, 25 + bob, 5, 1);
    r(b, INK, 17, 10 + bob, 3, 6);
    r(b, bronze, 18, 11 + bob, 1, 5);
    if (step === 0 && !jump) {
      poly(b, INK, [[6, 16], [15, 15], [19, 20], [18, 28], [17, 32], [18, 36], [5, 36], [4, 33], [7, 30], [6, 26], [4, 23]]);
      r(b, rubber, 7, 17, 10, 15);
      r(b, bottle, 7, 19, 10, 7);
      r(b, brass, 9, 20, 6, 5);
      r(b, gold, 10, 21, 4, 1);
      r(b, bronze, 6, 26, 12, 2);
      r(b, gold, 8, 26, 2, 2);
      r(b, rubber, 13, 21, 4, 4);
      r(b, brass, 13, 23, 4, 2);
      r(b, rubber, 5, 33, 6, 2);
      r(b, rubber, 11, 33, 6, 2);
      r(b, brass, 6, 32, 4, 1);
      r(b, brass, 13, 32, 4, 1);
    } else {
      r(b, INK, 11 + dxB, 28 + dyB, 7, 8);
      r(b, rubber, 12 + dxB, 28 + dyB, 5, 5);
      r(b, rubber, 11 + dxB, 33 + dyB, 6, 2);
      r(b, brass, 13 + dxB, 32 + dyB, 4, 1);
      poly(b, INK, [[6, 28], [12, 28], [12, 36], [4, 36], [4, 33], [6, 31]], dxF, dyF);
      r(b, rubber, 7 + dxF, 28 + dyF, 4, 5);
      r(b, rubber, 5 + dxF, 33 + dyF, 6, 2);
      r(b, brass, 6 + dxF, 32 + dyF, 4, 1);
      poly(b, INK, [[6, 16], [15, 15], [19, 20], [18, 28], [6, 28], [4, 23]], 0, bob);
      r(b, rubber, 7, 17 + bob, 10, 10);
      r(b, bottle, 7, 19 + bob, 10, 7);
      r(b, brass, 9, 20 + bob, 6, 5);
      r(b, gold, 10, 21 + bob, 4, 1);
      r(b, bronze, 6, 26 + bob, 12, 2);
      r(b, gold, 8, 26 + bob, 2, 2);
      r(b, rubber, 13, 21 + bob, 4, 4);
      r(b, brass, 13, 23 + bob, 4, 2);
    }
    poly(b, INK, [[1, 8], [4, 5], [9, 3], [15, 4], [19, 8], [19, 14], [15, 18], [6, 18], [3, 16], [1, 14]], 0, bob);
    poly(b, brass, [[2, 8], [8, 4], [15, 5], [18, 8], [18, 14], [14, 17], [6, 17], [2, 14]], 0, bob);
    r(b, gold, 7, 4 + bob, 7, 1);
    r(b, bronze, 6, 16 + bob, 10, 1);
    r(b, INK, 1, 8 + bob, 9, 7);
    r(b, gold, 2, 9 + bob, 7, 5);
    r(b, '#245157', 3, 10 + bob, 5, 3);
    if (pose !== 'sleep') {
      r(b, glass, 3, 10 + bob, 4, 2);
      r(b, '#a4ead5', 4, 10 + bob, 2, 1);
    }
    r(b, gold, 15, 9 + bob, 1, 3);
    return;
  }

  if (step === 0 && !jump) {
    poly(b, INK, [[5, 15], [19, 15], [22, 20], [21, 26], [18, 27], [18, 31], [20, 33], [20, 36], [13, 36], [12, 30], [11, 36], [4, 36], [4, 33], [6, 31], [6, 27], [3, 26], [2, 20]]);
    r(b, rubber, 7, 17, 10, 15);
    r(b, rubber, 5, 33, 6, 2);
    r(b, rubber, 13, 33, 6, 2);
    r(b, brass, 6, 32, 4, 1);
    r(b, brass, 13, 32, 4, 1);
  } else {
    poly(b, INK, [[6, 27], [12, 27], [12, 30], [11, 36], [4, 36], [4, 33], [6, 31]], 0, -liftL);
    r(b, rubber, 7, 27 - liftL, 4, 6);
    r(b, rubber, 5, 33 - liftL, 6, 2);
    r(b, brass, 6, 32 - liftL, 4, 1);
    poly(b, INK, [[12, 27], [18, 27], [18, 31], [20, 33], [20, 36], [13, 36], [12, 30]], 0, -liftR);
    r(b, rubber, 13, 27 - liftR, 4, 6);
    r(b, rubber, 13, 33 - liftR, 6, 2);
    r(b, brass, 13, 32 - liftR, 4, 1);
    poly(b, INK, [[5, 15], [19, 15], [22, 20], [21, 26], [18, 28], [6, 28], [3, 26], [2, 20]], 0, bob);
    r(b, rubber, 7, 17 + bob, 10, 10);
  }

  if (!back) {
    r(b, bottle, 7, 19 + bob, 10, 7);
    r(b, brass, 9, 20 + bob, 6, 5);
    r(b, gold, 10, 21 + bob, 4, 1);
    r(b, bronze, 6, 26 + bob, 12, 2);
    r(b, gold, 11, 26 + bob, 2, 2);
  } else {
    r(b, bronze, 6, 26 + bob, 12, 2);
    r(b, INK, 8, 16 + bob, 8, 12);
    r(b, bottle, 9, 17 + bob, 6, 10);
    r(b, brass, 10, 17 + bob, 4, 9);
    r(b, gold, 10, 18 + bob, 1, 6);
    r(b, INK, 9, 20 + bob, 6, 1);
    r(b, INK, 9, 24 + bob, 6, 1);
  }
  r(b, rubber, 3, 21 + bob, 4, 4);
  r(b, brass, 3, 23 + bob, 4, 2);
  r(b, rubber, 17, 21 + bob, 4, 4);
  r(b, brass, 17, 23 + bob, 4, 2);

  poly(b, INK, [[2, 8], [5, 4], [8, 2], [16, 2], [19, 4], [22, 8], [22, 14], [18, 18], [6, 18], [2, 14]], 0, bob);
  poly(b, brass, [[3, 8], [6, 5], [9, 3], [15, 3], [18, 5], [21, 8], [21, 14], [17, 17], [7, 17], [3, 14]], 0, bob);
  r(b, gold, 8, 4 + bob, 7, 1);
  r(b, bronze, 7, 16 + bob, 10, 1);
  if (!back) {
    r(b, INK, 6, 8 + bob, 12, 7);
    r(b, gold, 7, 9 + bob, 10, 5);
    r(b, '#245157', 8, 10 + bob, 8, 3);
    if (pose !== 'sleep') {
      r(b, glass, 8, 10 + bob, 7, 2);
      r(b, '#a4ead5', 9, 10 + bob, 2, 1);
    }
    r(b, gold, 20, 9 + bob, 1, 3);
  } else {
    r(b, gold, 3, 9 + bob, 1, 3);
    r(b, gold, 20, 9 + bob, 1, 3);
    r(b, INK, 10, 13 + bob, 4, 4);
    r(b, bronze, 11, 14 + bob, 2, 3);
    r(b, bronze, 10, 8 + bob, 4, 2);
    r(b, gold, 11, 8 + bob, 2, 1);
  }
}

function drawPost(
  b: PixelBuf, side: boolean, back: boolean, bob: number, step: number, jump: boolean,
  liftL: number, liftR: number, dxF: number, dyF: number, dxB: number, dyB: number, pose: Pose,
): void {
  const green = '#629158', deep = '#385940', cloth = '#9fbb75', skin = '#edbd87', brown = '#72472e', cap = '#a46c39', red = '#b6493d';

  if (side) {
    if (step === 0 && !jump) {
      r(b, INK, 7, 26, 10, 8);
      r(b, brown, 8, 27, 8, 6);
      r(b, INK, 6, 33, 6, 3);
      r(b, INK, 12, 33, 6, 3);
      r(b, cap, 6, 33, 4, 1);
      r(b, cap, 12, 33, 4, 1);
    } else {
      r(b, INK, 11 + dxB, 27 + dyB, 6, 7);
      r(b, brown, 12 + dxB, 27 + dyB, 4, 6);
      r(b, INK, 12 + dxB, 33 + dyB, 6, 3);
      r(b, cap, 12 + dxB, 33 + dyB, 4, 1);
      r(b, INK, 7 + dxF, 27 + dyF, 5, 7);
      r(b, brown, 8 + dxF, 27 + dyF, 3, 6);
      r(b, INK, 6 + dxF, 33 + dyF, 6, 3);
      r(b, cap, 6 + dxF, 33 + dyF, 4, 1);
    }
  } else {
    r(b, INK, 7, 26 - liftL, 5, 8);
    r(b, brown, 8, 27 - liftL, 4, 6);
    r(b, INK, 5, 33 - liftL, 6, 3);
    r(b, cap, 5, 33 - liftL, 4, 1);
    r(b, INK, 12, 26 - liftR, 5, 8);
    r(b, brown, 12, 27 - liftR, 4, 6);
    r(b, INK, 13, 33 - liftR, 6, 3);
    r(b, cap, 13, 33 - liftR, 4, 1);
  }

  poly(b, INK, [[5, 17], [18, 17], [21, 24], [18, 29], [6, 29], [3, 24]], 0, bob);
  poly(b, green, [[6, 18], [17, 18], [20, 24], [17, 28], [7, 28], [4, 24]], 0, bob);
  r(b, cloth, 7, 20 + bob, 10, 1);
  r(b, deep, 7, 27 + bob, 10, 1);

  const face = side ? 4 : 6;
  poly(b, INK, [[4, 9], [19, 9], [20, 16], [17, 19], [7, 19], [4, 16]], 0, bob);
  if (back) {
    r(b, brown, 6, 11 + bob, 12, 6);
    r(b, skin, 9, 17 + bob, 6, 1);
    r(b, skin, 5, 13 + bob, 1, 2);
    r(b, skin, 18, 13 + bob, 1, 2);
  } else {
    r(b, skin, face + 1, 11 + bob, side ? 11 : 12, 6);
    r(b, skin, face + 3, 17 + bob, 8, 1);
    const eyeY = 14 + bob;
    const eyeC = pose === 'angry' ? '#3d2215' : brown;
    r(b, eyeC, side ? 7 : 9, eyeY, 1, 1);
    if (!side) r(b, eyeC, 14, eyeY, 1, 1);
    if (pose === 'cry') {
      r(b, '#7cc4f0', side ? 7 : 9, eyeY + 1, 1, 1);
      if (!side) r(b, '#7cc4f0', 14, eyeY + 1, 1, 1);
    }
    const cheekC = pose === 'heart' ? '#ef7f7f' : '#d88669';
    r(b, cheekC, side ? 5 : 7, 16 + bob, 2, 1);
    if (!side) r(b, cheekC, 15, 16 + bob, 2, 1);
  }

  // 모자 꼭지(y=0) 는 걸음 bob=-1 일 때도 프레임 위로 잘리지 않게 0 에 맞춘다
  const stemY = Math.max(0, bob);
  poly(b, INK, [[1, 9], [3, 6], [6, 4], [10, 3], [10, stemY - bob], [14, stemY - bob], [14, 3], [19, 4], [22, 7], [23, 10], [20, 12], [4, 12]], 0, bob);
  poly(b, cap, [[2, 9], [4, 7], [7, 5], [11, 4], [11, Math.max(1, 1 + bob) - bob], [13, Math.max(1, 1 + bob) - bob], [13, 4], [19, 5], [21, 7], [22, 10], [19, 11], [5, 11]], 0, bob);
  r(b, brown, 4, 9 + bob, 16, 2);
  r(b, '#d79955', 6, 6 + bob, 10, 1);
  if (!back) r(b, '#d79955', 4, 8 + bob, 14, 1);

  if (back) {
    r(b, brown, 8, 19 + bob, 2, 2);
    r(b, brown, 10, 21 + bob, 2, 2);
    r(b, brown, 12, 23 + bob, 2, 2);
    r(b, INK, 12, 24 + bob, 9, 8);
    r(b, red, 13, 25 + bob, 7, 6);
    r(b, '#eb7052', 13, 25 + bob, 7, 2);
    r(b, '#ffdb89', 16, 27 + bob, 2, 2);
  } else {
    r(b, brown, side ? 14 : 8, 20 + bob, 2, 7);
    if (!side) r(b, brown, 10, 22 + bob, 2, 3);
    const x = side ? 14 : 11;
    r(b, INK, x, 24 + bob, 9, 8);
    r(b, red, x + 1, 25 + bob, 7, 6);
    r(b, '#eb7052', x + 1, 25 + bob, 7, 2);
    r(b, '#ffdb89', x + 4, 27 + bob, 2, 2);
  }
}

function drawFox(
  b: PixelBuf, side: boolean, back: boolean, bob: number, step: number, jump: boolean,
  liftL: number, liftR: number, dxF: number, dyF: number, dxB: number, dyB: number, pose: Pose,
): void {
  const paper = '#fff2d6', ivory = '#e7cf9f', fold = '#b89768', rust = '#c96542', line = '#4a392d';
  const tailDy = bob + (step === 1 ? -1 : 0);

  if (back) {
    if (step === 0 && !jump) {
      poly(b, INK, [[7, 17], [17, 17], [20, 26], [16, 32], [18, 35], [12, 36], [10, 34], [5, 36], [4, 34], [7, 30], [4, 25]]);
      poly(b, ivory, [[8, 18], [16, 18], [19, 26], [15, 32], [16, 35], [12, 35], [10, 33], [6, 35], [8, 30], [5, 25]]);
      poly(b, fold, [[12, 19], [18, 24], [19, 26], [15, 32], [12, 35], [10, 33]]);
    } else {
      poly(b, INK, [[7, 28], [12, 28], [10, 34], [5, 36], [4, 34]], 0, -liftL);
      poly(b, ivory, [[8, 29], [11, 29], [10, 33], [6, 35]], 0, -liftL);
      poly(b, INK, [[11, 28], [18, 28], [16, 32], [18, 35], [12, 36], [10, 34]], 0, -liftR);
      poly(b, ivory, [[11, 29], [17, 29], [15, 32], [16, 35], [12, 35], [10, 33]], 0, -liftR);
      poly(b, fold, [[12, 29], [17, 29], [15, 32], [12, 35], [10, 33]], 0, -liftR);
      poly(b, INK, [[7, 17], [17, 17], [20, 26], [17, 31], [6, 31], [4, 25]], 0, bob);
      poly(b, ivory, [[8, 18], [16, 18], [19, 26], [16, 30], [7, 30], [5, 25]], 0, bob);
      poly(b, fold, [[12, 19], [18, 24], [19, 26], [16, 30], [11, 30]], 0, bob);
    }
    poly(b, INK, [[2, 2], [9, 7], [15, 7], [22, 2], [21, 12], [24, 15], [12, 23], [0, 15], [3, 12]], 0, bob);
    poly(b, ivory, [[3, 4], [9, 8], [15, 8], [21, 4], [20, 12], [22, 15], [12, 22], [2, 15], [4, 12]], 0, bob);
    poly(b, paper, [[3, 4], [12, 11], [12, 22], [2, 15], [4, 12]], 0, bob);
    poly(b, fold, [[21, 4], [20, 12], [22, 15], [12, 22], [12, 11]], 0, bob);
    poly(b, INK, [[8, 34], [10, 29], [17, 25], [21, 20], [24, 23], [22, 29], [15, 35], [10, 36]], 0, tailDy);
    poly(b, paper, [[9, 34], [11, 30], [18, 26], [21, 22], [23, 23], [20, 29], [14, 34], [10, 35]], 0, tailDy);
    poly(b, fold, [[11, 32], [20, 27], [20, 29], [14, 34], [10, 35]], 0, tailDy);
    poly(b, rust, [[18, 26], [21, 22], [23, 23], [20, 27]], 0, tailDy);
    return;
  }

  poly(b, INK, [[12, 27], [17, 23], [17, 19], [23, 22], [24, 25], [19, 32], [14, 34], [11, 32]], 0, tailDy);
  poly(b, ivory, [[13, 28], [18, 24], [18, 21], [22, 23], [23, 25], [18, 31], [14, 33], [12, 31]], 0, tailDy);
  poly(b, paper, [[18, 21], [22, 23], [23, 25], [18, 30], [19, 25]], 0, tailDy);
  poly(b, rust, [[18, 21], [22, 23], [23, 25], [19, 25]], 0, tailDy);
  poly(b, fold, [[14, 28], [19, 25], [18, 30], [14, 33], [12, 31]], 0, tailDy);

  if (step === 0 && !jump) {
    poly(b, INK, side ? [[8, 17], [15, 17], [20, 26], [14, 30], [17, 34], [11, 36], [4, 35], [5, 31], [3, 27]] : [[7, 17], [17, 17], [20, 27], [15, 32], [17, 35], [12, 36], [10, 34], [6, 36], [3, 34], [7, 30], [4, 25]]);
    poly(b, ivory, side ? [[8, 19], [14, 18], [19, 26], [13, 30], [15, 34], [11, 35], [5, 34], [6, 31], [4, 27]] : [[8, 18], [16, 18], [19, 27], [14, 32], [15, 35], [12, 35], [10, 33], [6, 35], [5, 34], [8, 30], [5, 25]]);
    poly(b, paper, side ? [[8, 19], [13, 22], [5, 28], [5, 25]] : [[8, 18], [12, 22], [17, 19], [12, 29], [6, 25]]);
    poly(b, fold, side ? [[13, 22], [19, 26], [13, 30], [5, 34], [7, 29]] : [[12, 22], [18, 24], [19, 27], [14, 32], [12, 35], [10, 33], [12, 29]]);
  } else if (side) {
    poly(b, INK, [[10, 28], [16, 28], [17, 34], [11, 35], [9, 31]], dxB, dyB);
    poly(b, fold, [[11, 29], [15, 29], [15, 34], [11, 34]], dxB, dyB);
    poly(b, INK, [[5, 28], [12, 28], [11, 35], [4, 35], [5, 31]], dxF, dyF);
    poly(b, ivory, [[6, 29], [11, 29], [10, 34], [5, 34]], dxF, dyF);
    poly(b, INK, [[8, 17], [15, 17], [20, 26], [15, 30], [5, 30], [3, 27]], 0, bob);
    poly(b, ivory, [[8, 19], [14, 18], [19, 26], [14, 29], [6, 29], [4, 27]], 0, bob);
    poly(b, paper, [[8, 19], [13, 22], [5, 28], [5, 25]], 0, bob);
    poly(b, fold, [[13, 22], [19, 26], [13, 29], [7, 29]], 0, bob);
  } else {
    poly(b, INK, [[6, 28], [12, 28], [10, 34], [6, 36], [3, 34]], 0, -liftL);
    poly(b, ivory, [[7, 29], [11, 29], [10, 33], [6, 35], [5, 34]], 0, -liftL);
    poly(b, INK, [[11, 28], [18, 28], [15, 32], [17, 35], [12, 36], [10, 34]], 0, -liftR);
    poly(b, fold, [[11, 29], [17, 29], [14, 32], [15, 35], [12, 35], [10, 33]], 0, -liftR);
    poly(b, INK, [[7, 17], [17, 17], [20, 27], [17, 31], [6, 31], [4, 25]], 0, bob);
    poly(b, ivory, [[8, 18], [16, 18], [19, 27], [16, 30], [7, 30], [5, 25]], 0, bob);
    poly(b, paper, [[8, 18], [12, 22], [17, 19], [12, 29], [6, 25]], 0, bob);
    poly(b, fold, [[12, 22], [18, 24], [19, 27], [15, 30], [11, 30], [12, 29]], 0, bob);
  }

  if (side) {
    poly(b, INK, [[0, 16], [7, 12], [8, 2], [14, 7], [18, 5], [20, 13], [17, 17], [10, 21], [4, 19]], 0, bob);
    poly(b, ivory, [[2, 16], [8, 13], [9, 4], [14, 8], [17, 7], [19, 13], [16, 17], [10, 20], [5, 18]], 0, bob);
    poly(b, rust, [[9, 4], [14, 8], [9, 12]], 0, bob);
    poly(b, fold, [[14, 8], [17, 7], [19, 13], [16, 17], [12, 15]], 0, bob);
    poly(b, paper, [[2, 16], [10, 13], [16, 17], [10, 20]], 0, bob);
    poly(b, ivory, [[4, 17], [10, 16], [16, 17], [10, 20]], 0, bob);
    r(b, line, 9, 13 + bob, 2, 1);
    r(b, line, 1, 16 + bob, 2, 1);
    if (pose === 'heart') r(b, '#f7a1a1', 7, 15 + bob, 2, 1);
  } else {
    poly(b, INK, [[2, 2], [9, 7], [15, 7], [22, 2], [21, 12], [24, 15], [12, 23], [0, 15], [3, 12]], 0, bob);
    poly(b, ivory, [[3, 4], [9, 8], [15, 8], [21, 4], [20, 12], [22, 15], [12, 22], [2, 15], [4, 12]], 0, bob);
    poly(b, rust, [[3, 4], [9, 8], [4, 12]], 0, bob);
    poly(b, rust, [[21, 4], [15, 8], [20, 12]], 0, bob);
    poly(b, paper, [[9, 8], [15, 8], [12, 17], [2, 15]], 0, bob);
    poly(b, fold, [[15, 8], [22, 15], [12, 17]], 0, bob);
    poly(b, ivory, [[2, 15], [12, 17], [12, 22]], 0, bob);
    poly(b, paper, [[12, 17], [22, 15], [12, 22]], 0, bob);
    r(b, line, 6, 13 + bob, 2, 1);
    r(b, line, 16, 13 + bob, 2, 1);
    r(b, line, 11, 18 + bob, 2, 1);
    if (pose === 'heart') { r(b, '#f7a1a1', 5, 15 + bob, 2, 1); r(b, '#f7a1a1', 17, 15 + bob, 2, 1); }
  }
}

function drawKeeper(
  b: PixelBuf, side: boolean, back: boolean, bob: number, step: number, jump: boolean,
  liftL: number, liftR: number, dxF: number, dyF: number, dxB: number, dyB: number, pose: Pose,
): void {
  const deep = '#25324d', blue = '#3a5274', seam = '#5d7b9b', warm = '#ee983e', glow = '#ffe29b';

  if (side) {
    if (step === 0 && !jump) {
      r(b, INK, 5, 32, 6, 4);
      r(b, INK, 10, 32, 6, 4);
      r(b, '#625044', 5, 34, 5, 1);
      r(b, '#625044', 11, 34, 4, 1);
    } else {
      r(b, INK, 10 + dxB, 32 + dyB, 6, 4);
      r(b, '#625044', 11 + dxB, 34 + dyB, 4, 1);
      r(b, INK, 5 + dxF, 32 + dyF, 6, 4);
      r(b, '#625044', 5 + dxF, 34 + dyF, 5, 1);
    }
  } else {
    r(b, INK, 5, 32 - liftL, 6, 4);
    r(b, '#625044', 5, 34 - liftL, 5, 1);
    r(b, INK, 13, 32 - liftR, 6, 4);
    r(b, '#625044', 14, 34 - liftR, 4, 1);
  }

  poly(b, INK, side ? [[6, 14], [15, 13], [18, 18], [22, 26], [23, 32], [19, 34], [4, 33], [5, 28], [3, 24]] : [[6, 14], [18, 14], [20, 20], [23, 25], [24, 32], [20, 34], [14, 33], [10, 34], [4, 33], [0, 32], [1, 25]], 0, bob);
  poly(b, deep, side ? [[7, 15], [14, 14], [17, 19], [21, 26], [22, 32], [18, 33], [5, 32], [6, 28], [4, 24]] : [[7, 15], [17, 15], [19, 20], [22, 25], [23, 31], [20, 33], [14, 32], [10, 33], [4, 32], [1, 31], [2, 25]], 0, bob);
  if (back) {
    poly(b, blue, [[7, 17], [17, 17], [19, 25], [17, 31], [7, 31], [5, 25]], 0, bob);
    poly(b, seam, [[11, 18], [13, 18], [14, 26], [12, 31], [10, 31], [10, 25]], 0, bob);
  } else {
    poly(b, blue, side ? [[9, 17], [15, 17], [16, 23], [20, 31], [16, 31], [12, 27]] : [[6, 18], [13, 18], [11, 25], [7, 31], [3, 31], [4, 25]], 0, bob);
    poly(b, seam, [[9, 20], [11, 20], [10, 26], [7, 31], [6, 31], [8, 27]], 0, bob);
    r(b, warm, side ? 7 : 11, 19 + bob, 2, 2);
  }

  poly(b, INK, side ? [[3, 7], [9, 3], [15, 3], [19, 6], [20, 10], [18, 15], [14, 18], [3, 17], [1, 14]] : [[3, 7], [8, 3], [16, 3], [21, 7], [22, 12], [20, 16], [15, 19], [9, 19], [4, 16], [2, 12]], 0, bob);
  poly(b, blue, side ? [[4, 7], [10, 4], [15, 4], [18, 7], [19, 10], [16, 15], [13, 17], [4, 16], [2, 14]] : [[4, 7], [8, 4], [16, 4], [20, 7], [21, 12], [19, 16], [14, 18], [10, 18], [5, 16], [3, 12]], 0, bob);
  r(b, seam, 8, 5 + bob, 7, 1);
  r(b, seam, 5, 7 + bob, 3, 1);

  if (back) {
    poly(b, deep, [[5, 14], [19, 14], [18, 17], [14, 18], [10, 18], [6, 17]], 0, bob);
    r(b, seam, 11, 6 + bob, 2, 8);
  } else {
    const x = side ? 3 : 7;
    r(b, INK, x, 8 + bob, 10, 8);
    r(b, '#91562d', x + 1, 9 + bob, 8, 6);
    r(b, warm, x + 2, 10 + bob, 6, 4);
    if (pose !== 'sleep') {
      r(b, glow, x + 3, 10 + bob, 4, 3);
      r(b, '#fff4c8', x + 4, 10 + bob, 2, 2);
    }
    r(b, warm, x + 4, 14 + bob, 2, 1);
  }
}

function drawCroc(
  b: PixelBuf, side: boolean, back: boolean, bob: number, step: number, jump: boolean,
  liftL: number, liftR: number, dxF: number, dyF: number, dxB: number, dyB: number, pose: Pose,
): void {
  const moss = '#5c9c51', dark = '#367248', leaf = '#89bc58', belly = '#e8d28c', tooth = '#fff3d2';
  const tailDy = bob + (step === 1 ? -1 : 0);

  if (side || back) {
    poly(b, INK, [[12, 27], [18, 27], [23, 24], [24, 27], [21, 32], [15, 34], [11, 32]], 0, tailDy);
    poly(b, dark, [[13, 28], [18, 28], [23, 25], [23, 27], [20, 31], [15, 33], [12, 31]], 0, tailDy);
    r(b, leaf, 17, 28 + tailDy, 2, 1);
    r(b, leaf, 20, 27 + tailDy, 2, 1);
  }

  if (step === 0 && !jump) {
    poly(b, INK, [[6, 17], [17, 17], [20, 22], [21, 27], [18, 30], [19, 35], [13, 35], [12, 31], [11, 35], [5, 35], [5, 30], [2, 27], [3, 22]]);
    poly(b, moss, [[7, 18], [16, 18], [19, 22], [20, 26], [17, 29], [18, 34], [14, 34], [12, 29], [10, 34], [6, 34], [6, 29], [3, 26], [4, 23]]);
  } else {
    const ldx = side ? dxF : 0, ldy = side ? dyF : -liftL;
    const rdx = side ? dxB : 0, rdy = side ? dyB : -liftR;
    poly(b, INK, [[5, 29], [12, 29], [11, 35], [5, 35]], ldx, ldy);
    poly(b, moss, [[6, 29], [11, 29], [10, 34], [6, 34]], ldx, ldy);
    poly(b, INK, [[12, 29], [19, 29], [19, 35], [13, 35]], rdx, rdy);
    poly(b, moss, [[12, 29], [18, 29], [18, 34], [14, 34]], rdx, rdy);
    poly(b, INK, [[6, 17], [17, 17], [20, 22], [21, 27], [18, 30], [5, 30], [2, 27], [3, 22]], 0, bob);
    poly(b, moss, [[7, 18], [16, 18], [19, 22], [20, 26], [17, 29], [6, 29], [3, 26], [4, 23]], 0, bob);
  }

  if (back) {
    r(b, dark, 10, 19 + bob, 4, 11);
    r(b, leaf, 11, 20 + bob, 2, 2);
    r(b, leaf, 11, 24 + bob, 2, 2);
    r(b, leaf, 11, 28 + bob, 2, 2);
  } else {
    const x = side ? 6 : 8;
    r(b, belly, x, 20 + bob, 7, 9);
    r(b, '#beaa69', x, 23 + bob, 7, 1);
    r(b, '#beaa69', x, 26 + bob, 7, 1);
  }

  if (side) {
    poly(b, INK, [[0, 12], [3, 10], [8, 10], [9, 6], [15, 5], [19, 7], [21, 11], [20, 16], [17, 19], [7, 20], [1, 18]], 0, bob);
    poly(b, moss, [[1, 12], [4, 11], [9, 11], [10, 7], [15, 6], [18, 8], [20, 11], [19, 16], [16, 18], [7, 19], [2, 17]], 0, bob);
    r(b, leaf, 4, 11 + bob, 9, 2);
    r(b, tooth, 11, 8 + bob, 4, 3);
    if (pose === 'sleep' || pose === 'yawn') r(b, INK, 11, 10 + bob, 4, 1);
    else if (pose === 'laugh') r(b, INK, 12, 9 + bob, 2, 1);
    else r(b, INK, 12, 9 + bob, 1, 2);
    if (pose === 'cry') r(b, '#7cc4f0', 12, 11 + bob, 1, 2);
    r(b, dark, 2, 13 + bob, 2, 1);
    r(b, INK, 2, 16 + bob, 11, 1);
    r(b, belly, 4, 17 + bob, 8, 1);
    r(b, tooth, 4, 16 + bob, 1, 1);
    r(b, tooth, 9, 16 + bob, 1, 1);
    if (pose === 'heart') r(b, '#f7a1a1', 10, 14 + bob, 2, 1);
  } else {
    poly(b, INK, [[2, 11], [4, 7], [8, 5], [11, 7], [13, 7], [16, 5], [20, 7], [22, 11], [23, 16], [20, 19], [4, 19], [1, 16]], 0, bob);
    poly(b, moss, [[3, 11], [5, 8], [8, 6], [11, 8], [13, 8], [16, 6], [19, 8], [21, 11], [22, 16], [19, 18], [5, 18], [2, 16]], 0, bob);
    if (!back) {
      r(b, tooth, 5, 8 + bob, 4, 3);
      r(b, tooth, 15, 8 + bob, 4, 3);
      if (pose === 'sleep' || pose === 'yawn') {
        r(b, INK, 5, 10 + bob, 4, 1);
        r(b, INK, 15, 10 + bob, 4, 1);
      } else if (pose === 'laugh') {
        r(b, INK, 6, 9 + bob, 2, 1);
        r(b, INK, 16, 9 + bob, 2, 1);
      } else {
        r(b, INK, 7, 9 + bob, 1, 2);
        r(b, INK, 16, 9 + bob, 1, 2);
      }
      if (pose === 'cry') { r(b, '#7cc4f0', 7, 11 + bob, 1, 2); r(b, '#7cc4f0', 16, 11 + bob, 1, 2); }
      r(b, leaf, 4, 12 + bob, 16, 3);
      r(b, dark, 6, 13 + bob, 2, 1);
      r(b, dark, 16, 13 + bob, 2, 1);
      r(b, INK, 4, 16 + bob, 16, 1);
      r(b, belly, 6, 17 + bob, 12, 1);
      r(b, tooth, 6, 16 + bob, 1, 1);
      r(b, tooth, 17, 16 + bob, 1, 1);
      if (pose === 'heart') { r(b, '#f7a1a1', 4, 14 + bob, 2, 1); r(b, '#f7a1a1', 18, 14 + bob, 2, 1); }
    } else {
      r(b, leaf, 6, 8 + bob, 3, 2);
      r(b, leaf, 15, 8 + bob, 3, 2);
      r(b, dark, 5, 13 + bob, 14, 4);
      r(b, moss, 7, 13 + bob, 10, 2);
    }
  }
}
