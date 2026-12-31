// 기계식 키보드 키캡: 걸을 때 스위치를 눌렀다 떼고, 이모트마다 각인이 바뀐다
import { PixelBuf } from '../../pixel';
import { FRAME_W, FRAME_H, type Pose } from '../types';
import { finish, type ObjectDir } from './parts';

export function drawKeycap(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const front = dir === 0, side = dir === 1;
  frame = frame & 3;
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const jump = pose === 'jump';
  const pressed = pose === 'none' && step !== 0;
  const poseDy = !front ? (pose === 'sleep' ? 2 : pose === 'yawn' ? 1 : pose === 'wave' || pose === 'laugh' || pose === 'dance' ? -1 : 0) : 0;
  const keyDy = (pressed ? 3 : 0) - (jump ? 3 : 0) + poseDy;
  const swDy = jump ? -3 : 0;

  const topC = pose === 'angry' ? '#ffe0e0' : '#f7f2e4';
  const topHi = '#fffdf7';
  const topShadow = pose === 'angry' ? '#ebbaba' : '#e0d6c1';
  const frontSkirt = pose === 'angry' ? '#ebbfbf' : '#dfd5bf';
  const sideSlope = pose === 'angry' ? '#d4a1a1' : '#c7baa0';
  const bevelCrease = pose === 'angry' ? '#b88484' : '#ab9e84';
  const skirtD = pose === 'angry' ? '#a67474' : '#9e9177';
  const stemC = '#3ba8e6', stemHi = '#73ccff';
  const housingC = '#3d4452', housingHi = '#596375', housingD = '#2d323d';
  const footC = '#353b47', ink = '#282d38';

  const lift = (s: boolean) => (jump ? 3 : s ? 2 : 0);
  const ly = 31;
  if (!side) {
    b.rect(7, ly - lift(step === 1), 3, 3, footC);
    b.rect(14, ly - lift(step === -1), 3, 3, footC);
  } else {
    b.rect(step === 1 ? 6 : 7, ly - (jump ? 3 : 0), 3, 3, footC);
    b.rect(step === -1 ? 15 : 13, ly - (jump ? 3 : 0), 3, 3, footC);
  }

  const ledC = pose === 'wave' ? '#5effb3'
    : pose === 'angry' ? '#ff3b3b'
    : pose === 'cry' ? '#3b82f6'
    : pose === 'heart' ? '#ff5c93'
    : pose === 'laugh' ? '#ffe055'
    : pose === 'yawn' ? '#d99b43'
    : pose === 'sleep' ? '#252930'
    : pressed ? '#78e6ff' : '#4d6578';

  if (!side) {
    b.rect(6, 27 + swDy, 12, 4, housingC);
    b.hline(6, 27 + swDy, 12, housingHi);
    b.hline(6, 30 + swDy, 12, housingD);
    if (!front) {
      const pinC = pose === 'sleep' ? '#8a733b' : '#e6b84c';
      b.px(9, 29 + swDy, pinC);
      b.px(14, 29 + swDy, pinC);
    } else {
      b.hline(10, 28 + swDy, 4, pose === 'wave' ? '#5effb3' : pressed ? '#78e6ff' : '#4d6578');
      if (pose === 'dance') {
        b.px(10, 28 + swDy, '#ff5c93'); b.px(11, 28 + swDy, '#ffe055');
        b.px(12, 28 + swDy, '#5effb3'); b.px(13, 28 + swDy, '#5cc2ff');
      }
    }
  } else {
    b.rect(7, 27 + swDy, 10, 4, housingC);
    b.hline(7, 27 + swDy, 10, housingHi);
    b.hline(7, 30 + swDy, 10, housingD);
    b.px(8, 28 + swDy, pose === 'dance' ? '#ff5c93' : ledC);
  }

  if (!pressed) {
    const stemTop = 24 + swDy + (poseDy < 0 ? poseDy : 0);
    const stemH = 3 - (poseDy < 0 ? poseDy : 0);
    if (!side) {
      b.rect(9, stemTop, 6, stemH, stemC);
      b.vline(10, stemTop, stemH, stemHi);
      b.px(12, 25 + swDy, '#226c99');
    } else {
      b.rect(9, stemTop, 5, stemH, stemC);
      b.vline(10, stemTop, stemH, stemHi);
    }
    // Underglow beside switch stem on side/back emotes
    if (!front) {
      if (pose === 'dance') {
        b.rect(7, 24 + swDy, 2, 2, '#ff5c93'); b.px(8, 24 + swDy, '#ffe055');
        b.rect(15, 24 + swDy, 2, 2, '#5effb3'); b.px(16, 25 + swDy, '#5cc2ff');
      } else if (pose === 'wave' || pose === 'laugh' || pose === 'heart' || pose === 'angry' || pose === 'cry' || pose === 'yawn') {
        b.rect(7, 24 + swDy, 2, 2, ledC);
        b.rect(side ? 14 : 15, 24 + swDy, 2, 2, ledC);
      }
    }
  }

  if (front) {
    b.rect(4, 9 + keyDy, 16, 4, sideSlope);
    b.rect(3, 13 + keyDy, 18, 5, sideSlope);
    b.rect(2, 18 + keyDy, 20, 6, sideSlope);
    b.rect(4, 18 + keyDy, 16, 6, frontSkirt);
    b.vline(3, 19 + keyDy, 5, frontSkirt);
    b.vline(20, 19 + keyDy, 5, frontSkirt);
    b.px(4, 18 + keyDy, bevelCrease); b.px(19, 18 + keyDy, bevelCrease);
    b.px(3, 20 + keyDy, bevelCrease); b.px(20, 20 + keyDy, bevelCrease);
    b.px(2, 22 + keyDy, bevelCrease); b.px(21, 22 + keyDy, bevelCrease);
    b.hline(2, 23 + keyDy, 20, skirtD);

    b.rect(5, 9 + keyDy, 14, 9, topC);
    b.hline(5, 9 + keyDy, 14, topHi);
    b.hline(5, 17 + keyDy, 14, topShadow);
    b.px(4, 10 + keyDy, frontSkirt);
    b.px(19, 10 + keyDy, frontSkirt);

    const oy = keyDy;
    if (pose === 'wave') {
      // Bold '^^' greeting legend + rosy cheeks
      for (const cx of [8, 15]) {
        b.px(cx, 11 + oy, ink);
        b.hline(cx - 1, 12 + oy, 3, ink);
        b.hline(cx - 2, 13 + oy, 2, ink);
        b.hline(cx + 1, 13 + oy, 2, ink);
        b.px(cx - 2, 14 + oy, ink);
        b.px(cx + 2, 14 + oy, ink);
      }
      b.px(6, 16 + oy, '#f79cb0');
      b.px(17, 16 + oy, '#f79cb0');
    } else if (pose === 'laugh') {
      for (const x of [6, 13]) {
        b.hline(x, 11 + oy, 5, ink);
        b.px(x + 4, 12 + oy, ink);
        b.hline(x, 13 + oy, 5, ink);
        b.vline(x + 4, 14 + oy, 2, ink);
      }
      b.px(5, 15 + oy, '#f79cb0'); b.px(18, 15 + oy, '#f79cb0');
    } else if (pose === 'cry') {
      for (const kx of [6, 13]) {
        b.hline(kx, 11 + oy, 5, ink);
        b.vline(kx + 1, 12 + oy, 3, ink);
        b.vline(kx + 3, 12 + oy, 3, ink);
      }
      b.rect(7, 16 + oy, 2, 2, '#5cc2ff'); b.rect(14, 16 + oy, 2, 2, '#5cc2ff');
      b.vline(8, 18 + oy, 3, '#5cc2ff'); b.vline(15, 18 + oy, 4, '#5cc2ff');
    } else if (pose === 'sleep') {
      const slp = '#546175';
      b.hline(6, 10 + oy, 5, slp); b.px(9, 11 + oy, slp); b.px(8, 12 + oy, slp); b.px(7, 13 + oy, slp); b.hline(6, 14 + oy, 5, slp);
      b.hline(13, 13 + oy, 4, slp); b.px(15, 14 + oy, slp); b.px(14, 15 + oy, slp); b.hline(13, 16 + oy, 4, slp);
    } else if (pose === 'angry') {
      const ang = '#d92626';
      for (const bx of [8, 14]) { b.rect(bx, 10 + oy, 2, 4, ang); b.rect(bx, 15 + oy, 2, 2, ang); }
      b.px(6, 10 + oy, ang); b.px(17, 10 + oy, ang);
    } else if (pose === 'heart') {
      const hc = '#e62c5e';
      b.hline(9, 10 + oy, 2, hc); b.hline(13, 10 + oy, 2, hc);
      b.hline(8, 11 + oy, 8, hc); b.hline(8, 12 + oy, 8, hc);
      b.hline(9, 13 + oy, 6, hc); b.hline(10, 14 + oy, 4, hc); b.hline(11, 15 + oy, 2, hc);
      b.px(9, 11 + oy, '#ff9cb5');
    } else if (pose === 'yawn') {
      b.hline(10, 11 + oy, 4, ink); b.hline(10, 16 + oy, 4, ink);
      b.vline(9, 12 + oy, 4, ink); b.vline(14, 12 + oy, 4, ink);
      b.px(10, 12 + oy, '#858078'); b.px(13, 12 + oy, '#858078');
      b.px(10, 15 + oy, '#858078'); b.px(13, 15 + oy, '#858078');
    } else if (pose === 'dance') {
      // Bright magenta two-note '♫' legend
      const mc = '#c92884';
      b.hline(9, 11 + oy, 3, mc); b.hline(12, 10 + oy, 3, mc);
      b.vline(9, 12 + oy, 4, mc); b.rect(7, 15 + oy, 3, 2, mc);
      b.vline(14, 11 + oy, 4, mc); b.rect(12, 14 + oy, 3, 2, mc);
      b.px(6, 11 + oy, '#3ba8e6'); b.px(16, 15 + oy, '#f5a623');
    } else {
      b.hline(9, 11 + oy, 5, ink); b.px(13, 12 + oy, ink); b.hline(9, 13 + oy, 5, ink); b.vline(13, 14 + oy, 2, ink);
      b.vline(6, 13 + oy, 2, ink); b.vline(17, 13 + oy, 2, ink);
      b.px(6, 15 + oy, '#f7a1a1'); b.px(17, 15 + oy, '#f7a1a1');
    }
  } else if (side) {
    b.rect(4, 13 + keyDy, 15, 11, sideSlope);
    b.rect(6, 11 + keyDy, 13, 3, sideSlope);
    b.rect(10, 9 + keyDy, 8, 3, sideSlope);
    b.rect(14, 8 + keyDy, 4, 2, sideSlope);
    b.vline(3, 18 + keyDy, 6, frontSkirt);

    b.rect(4, 13 + keyDy, 2, 10, frontSkirt);
    b.px(5, 11 + keyDy, frontSkirt); b.px(5, 12 + keyDy, frontSkirt);
    b.vline(6, 12 + keyDy, 11, bevelCrease);

    b.hline(14, 8 + keyDy, 4, topHi); b.hline(10, 9 + keyDy, 5, topHi);
    b.hline(6, 10 + keyDy, 5, topC); b.px(5, 11 + keyDy, topC);
    b.hline(3, 23 + keyDy, 16, skirtD);
    b.vline(18, 9 + keyDy, 14, bevelCrease);

    if (pose === 'cry') {
      b.hline(8, 15 + keyDy, 2, ink);
      b.vline(8, 16 + keyDy, 3, '#5cc2ff');
    } else if (pose === 'angry') {
      b.rect(8, 14 + keyDy, 2, 3, '#d92626');
      b.rect(8, 18 + keyDy, 2, 2, '#d92626');
    } else if (pose === 'sleep') {
      b.hline(8, 16 + keyDy, 2, '#546175');
    } else if (pose === 'wave') {
      b.px(8, 15 + keyDy, ink); b.px(9, 14 + keyDy, ink);
      b.px(8, 17 + keyDy, '#f79cb0');
    } else if (pose === 'laugh') {
      b.px(8, 15 + keyDy, ink); b.px(9, 14 + keyDy, ink);
      b.px(8, 17 + keyDy, ink); b.px(9, 17 + keyDy, '#f79cb0');
    } else if (pose === 'heart') {
      b.rect(8, 15 + keyDy, 2, 2, '#e62c5e');
      b.px(8, 18 + keyDy, '#f79cb0');
    } else if (pose === 'yawn') {
      b.rect(8, 15 + keyDy, 2, 3, ink);
    } else if (pose === 'dance') {
      const mc = '#c92884';
      b.vline(9, 14 + keyDy, 4, mc);
      b.px(10, 15 + keyDy, mc);
      b.rect(8, 17 + keyDy, 2, 2, mc);
    } else {
      b.vline(8, 15 + keyDy, 2, ink);
      b.px(8, 17 + keyDy, '#f7a1a1');
    }
  } else {
    b.rect(4, 9 + keyDy, 16, 4, sideSlope);
    b.rect(3, 13 + keyDy, 18, 5, sideSlope);
    b.rect(2, 18 + keyDy, 20, 6, sideSlope);
    b.hline(5, 9 + keyDy, 14, topHi);
    b.hline(4, 10 + keyDy, 16, topC);
    b.hline(4, 11 + keyDy, 16, bevelCrease);
    b.vline(3, 13 + keyDy, 5, bevelCrease); b.vline(20, 13 + keyDy, 5, bevelCrease);
    b.vline(2, 18 + keyDy, 5, bevelCrease); b.vline(21, 18 + keyDy, 5, bevelCrease);
    b.hline(2, 23 + keyDy, 20, skirtD);
    if (pose === 'cry') {
      b.vline(8, 19 + keyDy, 3, '#5cc2ff');
      b.vline(15, 20 + keyDy, 3, '#5cc2ff');
    }
  }

  return finish(b);
}
