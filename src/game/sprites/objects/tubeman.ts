import { PixelBuf, shade } from '../../pixel';
import { FRAME_W, FRAME_H, type Pose } from '../types';
import { finish, type ObjectDir } from './parts';

// 개업 바람인형 (송풍기 위에서 흐느적거리는 풍선 인형)
export function drawTubeMan(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const side = dir === 1;
  const back = dir === 3;
  const f = frame & 3;

  const RED = '#ff4d4d';
  const RED_L = '#ff8585';
  const YEL = '#ffd84d';
  const BASE = '#4d6075';
  const BASE_L = '#7c92aa';
  const GRILLE = '#2a3542';
  const EYE = '#222222';

  const stroke2 = (x0: number, y0: number, x1: number, y1: number, col: string) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      b.rect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), 2, 2, col);
    }
  };
  const arm = (sx: number, sy: number, ex: number, ey: number, hx: number, hy: number) => {
    stroke2(sx, sy, ex, ey, RED);
    stroke2(ex, ey, hx, hy, RED);
    b.rect(hx, hy, 2, 2, YEL);
  };
  const drawBase = () => {
    b.rect(8, 29, 8, 5, BASE);
    b.rect(9, 28, 6, 2, BASE_L);
    b.hline(9, 28, 6, shade(BASE_L, 0.18));
    if (!back && !side) { b.rect(10, 30, 4, 2, GRILLE); b.hline(10, 33, 4, GRILLE); }
    else if (side) { b.rect(9, 30, 3, 2, GRILLE); b.px(14, 31, GRILLE); }
    else b.rect(10, 31, 4, 1, GRILLE);
  };

  if (pose === 'sleep') {
    drawBase();
    b.rrect(5, 22, 13, 7, 2, RED);
    b.hline(7, 22, 9, RED_L);
    b.rect(11, 23, 2, 6, YEL);
    b.hline(10, 25, 5, shade(RED, -0.18));
    b.rrect(3, 21, 8, 7, 2, RED);
    b.hline(4, 21, 6, RED_L);
    b.rect(2, 23, 2, 3, YEL);
    b.rect(14, 26, 4, 2, RED);
    b.rect(17, 26, 2, 2, YEL);
    if (!back) {
      if (side) { b.hline(4, 24, 2, shade(EYE, -0.4)); b.hline(4, 26, 2, EYE); }
      else { b.hline(4, 24, 2, shade(EYE, -0.4)); b.hline(8, 24, 2, shade(EYE, -0.4)); b.hline(6, 26, 2, EYE); }
    }
    return finish(b);
  }

  let topY = 4, lean = -1.5, sCurve = 2, stretch = 0;
  if (pose === 'none') {
    if (f === 0) { lean = side ? -2.5 : -1.5; sCurve = 2; }
    else if (f === 1) { lean = side ? -4.5 : -5; sCurve = side ? 2.5 : 3; }
    else if (f === 2) { lean = side ? 2.5 : -2.5; sCurve = side ? -2 : 2.5; }
    else { lean = side ? 4 : 5; sCurve = side ? -2.5 : -3; }
  } else if (pose === 'jump') { topY = 3; lean = 0; sCurve = 0; }
  else if (pose === 'laugh') { topY = 5; lean = 2.5; sCurve = -2; }
  else if (pose === 'cry') { topY = 7; lean = -3; sCurve = 2.5; }
  else if (pose === 'angry') { topY = 5; lean = -1.5; sCurve = 1.5; stretch = 1; }
  else if (pose === 'yawn') { topY = 7; lean = -1.5; sCurve = 2; }
  else if (pose === 'heart') { topY = 5; lean = 1; sCurve = -1.5; }
  else if (pose === 'wave') { topY = 4; lean = -1; sCurve = 1.5; }
  else if (pose === 'dance') {
    if (side) { topY = 5; lean = -4.5; sCurve = 2.5; }
    else { topY = 4; lean = 3.5; sCurve = -2.5; }
  }

  drawBase();

  const botY = 28, baseCx = 11.5;
  const tubeCenter = (t: number) => baseCx + lean * Math.pow(1 - t, 1.2) + sCurve * Math.sin(t * Math.PI * 1.4);
  for (let y = botY; y >= topY; y--) {
    const cx = Math.round(tubeCenter((y - topY) / (botY - topY)));
    let w = 6 + stretch;
    if (y === topY) w = side ? 6 : 8;
    else if (y === topY + 1) w = side ? 8 : 10;
    else if (y < topY + 10) w = (side ? 8 : 10) + stretch;
    else if (y >= botY - 1) w = 6;
    const x0 = Math.round(cx - w / 2);
    b.hline(x0, y, w, y >= topY + 14 && y <= topY + 16 ? YEL : RED);
    if (y === topY) b.hline(x0 + 1, y, w - 2, RED_L);
  }

  const headCx = Math.round(tubeCenter(0));
  const headW = (side ? 8 : 10) + stretch;
  const hx0 = Math.round(headCx - headW / 2);
  if (side) {
    const trailX = hx0 + headW - 1;
    b.rect(Math.min(20, trailX), topY + 1, 3, 2, YEL);
    b.rect(Math.min(21, trailX + 1), topY + 3, 2, 2, RED);
  } else {
    b.rect(Math.max(1, hx0 - 2), topY + 1, 2, 3, YEL);
    b.rect(Math.min(21, hx0 + headW), topY + 1, 2, 3, YEL);
  }

  const shCx = Math.round(tubeCenter(Math.min(1, 11 / (botY - topY))));
  const shY = topY + 11;
  if (side) {
    if (pose === 'dance') {
      arm(shCx - 3, shY + 1, shCx - 6, shY + 2, Math.max(1, shCx - 7), shY + 5);
      arm(shCx + 3, shY, shCx + 6, shY - 3, Math.min(21, shCx + 7), Math.max(topY + 4, shY - 6));
    } else if (pose === 'wave' || pose === 'jump') {
      arm(shCx + 3, shY, shCx + 6, shY - 3, Math.min(21, shCx + 7), Math.max(topY + 3, shY - 6));
    } else if (pose === 'laugh') {
      arm(shCx - 4, shY, shCx - 7, shY - 3, Math.max(1, shCx - 8), Math.max(topY + 4, shY - 5));
    } else if (pose === 'cry') {
      arm(shCx - 2, shY + 1, shCx - 4, shY + 5, Math.max(1, shCx - 4), shY + 9);
    } else if (pose === 'angry') {
      arm(shCx - 4, shY, shCx - 7, shY, Math.max(1, shCx - 7), shY - 3);
    } else if (pose === 'heart') {
      arm(shCx + 3, shY, shCx + 6, shY - 2, Math.min(21, shCx + 7), shY - 4);
    } else if (f === 1) {
      arm(shCx + 3, shY, shCx + 6, shY + 1, Math.min(21, shCx + 8), shY + 3);
    } else if (f === 2) {
      arm(shCx + 3, shY, shCx + 5, shY - 2, Math.min(21, shCx + 7), shY - 4);
    } else if (f === 3) {
      arm(shCx - 3, shY, shCx - 6, shY + 2, Math.max(1, shCx - 7), shY + 5);
    } else {
      arm(shCx + 3, shY, shCx + 6, shY + 3, Math.min(21, shCx + 6), shY + 7);
    }
  } else {
    const lx = shCx - 4, rx = shCx + 2;
    if (pose === 'dance') {
      arm(lx, shY, lx - 4, shY - 2, Math.max(1, lx - 6), Math.max(topY + 4, shY - 5));
      arm(rx, shY, rx + 4, shY + 3, Math.min(21, rx + 5), shY + 7);
    } else if (pose === 'wave') {
      arm(lx, shY, lx - 3, shY + 3, Math.max(1, lx - 3), shY + 7);
      arm(rx, shY, rx + 4, shY - 3, Math.min(21, rx + 6), Math.max(topY + 2, shY - 7));
    } else if (pose === 'none' && f === 1) {
      arm(lx, shY, lx - 2, shY + 4, Math.max(1, lx - 3), shY + 8);
      arm(rx, shY, rx + 4, shY - 2, Math.min(21, rx + 6), Math.max(topY + 4, shY - 5));
    } else if (pose === 'none' && f === 2) {
      arm(lx, shY, lx - 4, shY - 1, Math.max(1, lx - 5), shY - 3);
      arm(rx, shY, rx + 3, shY + 4, Math.min(21, rx + 4), shY + 7);
    } else if (pose === 'none' && f === 3) {
      arm(lx, shY, lx - 4, shY - 2, Math.max(1, lx - 6), Math.max(topY + 4, shY - 5));
      arm(rx, shY, rx + 2, shY + 4, Math.min(21, rx + 3), shY + 8);
    } else if (pose === 'jump' || pose === 'laugh') {
      arm(lx, shY, lx - 4, shY - 2, Math.max(1, lx - 6), Math.max(topY + 4, shY - 5));
      arm(rx, shY, rx + 4, shY - 2, Math.min(21, rx + 6), Math.max(topY + 4, shY - 5));
    } else if (pose === 'cry') {
      arm(lx - 1, shY, lx - 4, shY + 4, Math.max(1, lx - 4), shY + 9);
      arm(rx + 1, shY, rx + 4, shY + 4, Math.min(21, rx + 4), shY + 9);
    } else if (pose === 'angry') {
      arm(lx, shY, lx - 4, shY, Math.max(1, lx - 4), shY - 3);
      arm(rx, shY, rx + 4, shY, Math.min(21, rx + 4), shY - 3);
    } else if (pose === 'heart') {
      arm(lx, shY, lx - 4, shY, Math.max(1, lx - 5), shY - 2);
      arm(rx, shY, rx + 4, shY, Math.min(21, rx + 5), shY - 2);
    } else {
      arm(lx, shY, lx - 3, shY + 3, Math.max(1, lx - 3), shY + 7);
      arm(rx, shY, rx + 3, shY + 4, Math.min(21, rx + 4), shY + 8);
    }
  }

  if (!back) {
    const eyeY = topY + 2;
    const eye = (ex: number) => {
      if (pose === 'yawn') { b.hline(ex, eyeY + 1, 3, EYE); return; }
      b.rect(ex, eyeY, 3, 3, '#ffffff');
      b.px(ex + 1, eyeY + 1, EYE);
      if (pose === 'angry') {
        const l = ex < headCx;
        b.px(l ? ex + 2 : ex, eyeY, EYE);
        b.px(l ? ex : ex + 2, eyeY - 1, EYE);
      }
      if (pose === 'cry') { b.px(ex + 1, eyeY + 3, '#7cc4f0'); b.px(ex + 1, eyeY + 4, '#7cc4f0'); }
    };
    eye(hx0 + 1);
    if (!side) eye(hx0 + headW - 4);

    const my = topY + 6;
    if (pose === 'yawn') {
      const mx = side ? hx0 + 1 : headCx - 1;
      b.rect(mx, my, 2, 3, EYE);
      b.px(mx, my + 1, '#ff8aa1');
    } else if (pose === 'cry' || pose === 'angry') {
      const mx = side ? hx0 + 1 : headCx - 2;
      b.px(mx, my + 1, EYE); b.hline(mx + 1, my, 2, EYE); b.px(mx + 3, my + 1, EYE);
    } else if (side) {
      b.rect(hx0 + 1, my, 4, 2, EYE); b.hline(hx0 + 1, my + 1, 3, '#ff7b9c');
    } else {
      b.rect(headCx - 3, my, 6, 2, EYE); b.hline(headCx - 2, my + 1, 4, '#ff7b9c');
    }

    if (pose === 'heart') {
      if (side) b.px(hx0 + 1, eyeY + 3, '#ffb3c1');
      else { b.px(hx0, eyeY + 3, '#ffb3c1'); b.px(hx0 + headW - 1, eyeY + 3, '#ffb3c1'); }
      b.px(shCx - 1, topY + 12, '#fff0f3'); b.px(shCx + 1, topY + 12, '#fff0f3');
      b.rect(shCx - 1, topY + 13, 3, 1, '#fff0f3'); b.px(shCx, topY + 14, '#fff0f3');
    }
  } else {
    b.vline(headCx, topY + 11, 4, shade(RED, -0.14));
  }

  return finish(b);
}
