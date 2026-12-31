import { PixelBuf } from '../../pixel';
import { drawEyes } from '../face';
import { FRAME_W, FRAME_H, type Pose } from '../types';
import { finish, type ObjectDir } from './parts';

// 먹구름 (비·번개·해·무지개 감정이 드러나는 구름)
export function drawRainCloud(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const side = dir === 1;
  const back = dir === 3;
  const f = frame & 3;
  const walk = pose === 'none' && f !== 0;

  let C1 = '#8e9fb3', C_HI = '#c4d5e8', C_LO = '#6b7c91';
  if (pose === 'angry') { C1 = '#4b5568'; C_HI = '#69758c'; C_LO = '#333b4a'; }
  else if (pose === 'laugh') { C1 = '#f4f7fc'; C_HI = '#ffffff'; C_LO = '#d7e2f0'; }
  else if (pose === 'heart') { C1 = '#f7adc4'; C_HI = '#ffd9e6'; C_LO = '#de85a2'; }
  else if (pose === 'cry') { C1 = '#73859c'; C_HI = '#9cb0c7'; C_LO = '#55657a'; }

  const EYE = '#222222', RAIN = '#4fb3ff', RAIN_L = '#a8dcff';

  if (pose === 'sleep') {
    b.rect(3, 25, 18, 4, C1);
    b.circle(6, 25, 3, C1); b.circle(11, 24, 3.5, C1); b.circle(16, 25, 3, C1); b.circle(19, 26, 2.5, C1);
    b.hline(9, 21, 4, C_HI); b.hline(5, 22, 2, C_HI); b.hline(15, 22, 2, C_HI); b.hline(4, 28, 16, C_LO);
    if (!back) {
      if (side) { drawEyes(b, 6, 25, -1, EYE, 'sleep', false, '#fff'); b.hline(5, 27, 2, EYE); }
      else { drawEyes(b, 8, 25, 14, EYE, 'sleep', false, '#fff'); b.hline(11, 27, 2, EYE); }
    }
    return finish(b);
  }

  const bob = walk || pose === 'dance' ? -1 : pose === 'jump' ? -3 : 0;
  const sx = pose === 'dance' ? (side ? -1 : 1) : pose === 'laugh' ? -1 : pose === 'wave' ? (side ? 1 : -1) : 0;
  const cy = (pose === 'laugh' ? 21 : 23) + bob;

  if (pose === 'laugh') {
    const ux = 17, uy = 16;
    b.circle(ux, uy, 3.5, '#ffd93d');
    b.circle(ux, uy, 2, '#fff394');
    b.rect(ux + 3, uy - 1, 2, 2, '#ffae00');
    b.rect(ux + 2, uy - 4, 2, 2, '#ffae00');
    b.rect(ux - 2, uy - 4, 2, 2, '#ffae00');
    b.rect(ux + 2, uy + 2, 2, 2, '#ffae00');
  }

  // 4-lobe wider-than-tall cumulus cloud (jump stretches belly slightly taller)
  b.rect(4 + sx, pose === 'jump' ? cy - 1 : cy, 15, pose === 'jump' ? 4 : 3, C1);
  b.hline(4 + sx, cy + 3, 4, C1);
  b.hline(10 + sx, cy + 3, 4, C1);
  b.hline(16 + sx, cy + 3, 3, C1);
  b.circle(5 + sx, cy - 2, 3, C1);
  b.circle(10 + sx, cy - 4, 4.2, C1);
  b.circle(15 + sx, cy - 3, 3.3, C1);
  b.circle(19 + sx, cy - 1, 2.5, C1);
  b.hline(8 + sx, cy - 8, 4, C_HI);
  b.hline(4 + sx, cy - 5, 2, C_HI);
  b.hline(14 + sx, cy - 6, 3, C_HI);
  b.hline(18 + sx, cy - 3, 2, C_HI);
  b.hline(3 + sx, cy + 2, 17, C_LO);
  b.hline(4 + sx, cy + 3, 4, C_LO);
  b.hline(10 + sx, cy + 3, 4, C_LO);
  b.hline(16 + sx, cy + 3, 3, C_LO);

  if (pose === 'wave') {
    // 인사하는 작은 솜털 손 (구름 꼭대기보다 아래쪽)
    const wx = side ? 3 : 20;
    b.circle(wx, cy - 5, 1.5, C1);
    b.px(wx, cy - 6, C_HI);
  }

  if (pose === 'heart') {
    const hx = side ? 14 : 15, hy = cy - 4;
    b.px(hx, hy, '#d90429'); b.px(hx + 2, hy, '#d90429');
    b.rect(hx - 1, hy + 1, 5, 1, '#d90429');
    b.rect(hx, hy + 2, 3, 1, '#d90429');
    b.px(hx + 1, hy + 3, '#d90429');
    b.px(hx, hy + 1, '#ffffff');
  }

  if (pose === 'cry') {
    [4, 7, 10, 13, 16, 19].forEach((rx, i) => {
      const y0 = 28 + (i % 2);
      b.vline(rx, y0, 4, RAIN);
      b.px(rx, y0, RAIN_L);
    });
  } else if (pose === 'angry') {
    b.rect(10, 25, 4, 2, '#fff176');
    b.rect(9, 27, 4, 2, '#ffe135');
    b.rect(11, 29, 4, 2, '#ffe135');
    b.rect(10, 31, 3, 2, '#ffaa00');
    b.px(10, 33, '#ffe135');
  } else if (pose === 'jump') {
    b.vline(6, 26, 2, RAIN_L);
    b.vline(10, 27, 2, RAIN);
    b.vline(14, 27, 2, RAIN);
    b.vline(18, 26, 2, RAIN_L);
  } else if (walk) {
    if (side) {
      b.vline(f === 1 ? 6 : f === 2 ? 7 : 9, 29, 2, RAIN);
      b.vline(f === 1 ? 14 : f === 2 ? 12 : 16, 30, 2, RAIN_L);
    } else if (f === 1) {
      b.vline(6, 29, 2, RAIN); b.vline(13, 30, 2, RAIN_L);
    } else if (f === 2) {
      b.vline(8, 29, 2, RAIN_L); b.vline(15, 30, 2, RAIN);
    } else {
      b.vline(9, 30, 2, RAIN_L); b.vline(16, 29, 2, RAIN);
    }
  } else if (pose === 'dance') {
    const off = side ? 1 : 0;
    b.vline(7 + off, 29, 2, RAIN_L);
    b.vline(16 - off, 29, 2, RAIN);
  }

  if (!back) {
    const eyeY = cy - 3;
    const eyePose = pose === 'dance' ? 'laugh' : pose;
    if (pose === 'wave') {
      if (side) drawEyes(b, 5 + sx, eyeY, -1, EYE, 'laugh', false, '#ffffff');
      else {
        b.px(7 + sx, eyeY + 1, EYE); b.px(8 + sx, eyeY, EYE);
        drawEyes(b, 13 + sx, eyeY, -1, EYE, 'none', false, '#ffffff');
      }
    } else if (side) {
      drawEyes(b, 5 + sx, eyeY, -1, EYE, eyePose, false, '#ffffff');
    } else {
      drawEyes(b, 7 + sx, eyeY, 13 + sx, EYE, eyePose, false, '#ffffff');
    }

    const mx = (side ? 5 : 10) + sx, my = cy + 1;
    if (pose === 'laugh' || pose === 'dance' || pose === 'wave') {
      b.rect(mx, my, 3, 2, EYE);
      b.px(mx + 1, my + 1, '#f28b8b');
    } else if (pose === 'yawn' || pose === 'jump') {
      b.rect(mx, my, 2, pose === 'yawn' ? 3 : 2, EYE);
    } else if (pose === 'angry' || pose === 'cry') {
      b.px(mx - 1, my + 1, EYE); b.px(mx, my, EYE); b.px(mx + 1, my, EYE); b.px(mx + 2, my + 1, EYE);
    } else {
      b.hline(mx, my, 2, EYE);
    }

    if (pose === 'heart' || pose === 'none' || pose === 'laugh' || pose === 'wave') {
      const blushCol = pose === 'heart' ? '#ff6f9c' : '#f7a1a1';
      if (side) b.px(4 + sx, cy, blushCol);
      else { b.px(5 + sx, cy, blushCol); b.px(16 + sx, cy, blushCol); }
    }
  }

  return finish(b);
}
