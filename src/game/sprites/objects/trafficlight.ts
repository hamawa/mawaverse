// 걸어다니는 신호등: 멈추면 빨간불, 걸으면 초록불, 잠·하품은 노란불
import { PixelBuf } from '../../pixel';
import { drawEyes } from '../face';
import { FRAME_W, FRAME_H, type Pose } from '../types';
import { finish, feet, mouth, type ObjectDir } from './parts';

type Lamp = 'red' | 'yellow' | 'green' | 'blazing' | 'heart';

const LAMP_COLORS = {
  red: { on: '#ff3b30', core: '#ffa399', off: '#5c2624' },
  yellow: { on: '#ffd426', core: '#fff6b3', off: '#5e5020' },
  green: { on: '#2ce65b', core: '#b3ffc7', off: '#204a30' },
} as const;

export function drawTrafficLight(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const front = dir === 0, side = dir === 1, back = dir === 3;
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const jump = pose === 'jump', wave = pose === 'wave';
  const bob = pose === 'dance' ? 0 : step !== 0 ? -1 : 0;
  const topY = 5 + bob;

  const body = '#ebb434', bodyHi = '#ffdf78', bodyLo = '#c98c1a';
  const pod = '#353a42', hood = '#434a57', hoodHi = '#646e80';
  const foot = '#454a54', mouthCol = '#6b4208';

  let lit: Lamp = frame === 0 ? 'red' : 'green';
  if (pose === 'sleep' || pose === 'yawn') lit = 'yellow';
  else if (pose === 'angry') lit = 'blazing';
  else if (pose === 'heart') lit = 'heart';
  else if (pose === 'wave') lit = 'green';
  else if (pose === 'dance') lit = dir === 0 ? 'yellow' : dir === 1 ? 'green' : 'red';

  feet(b, foot, frame, jump, side, bob);
  const lampY = [topY + 2, topY + 7, topY + 12];

  const drawFace = (lx: number, rx: number, my: number, isSide: boolean) => {
    const eyePose = pose === 'dance' ? 'laugh' : pose;
    if (wave) {
      if (isSide) {
        b.hline(lx, topY + 20, 2, '#111111');
      } else {
        drawEyes(b, lx, topY + 19, -1, '#222222', 'none', false, '#ffffff');
        b.hline(rx, topY + 20, 2, '#111111');
      }
      mouth(b, isSide ? 10 : 11, my, 'laugh', mouthCol, isSide);
    } else {
      drawEyes(b, lx, topY + 19, rx, '#222222', eyePose, false, '#ffffff');
      mouth(b, isSide ? 10 : 11, my, pose, mouthCol, isSide);
    }
    if (pose === 'heart' || pose === 'laugh' || pose === 'dance' || wave) {
      if (isSide) b.px(12, topY + 21, '#f57882');
      else { b.px(6, topY + 21, '#f57882'); b.px(17, topY + 21, '#f57882'); }
    }
  };

  if (!side) {
    b.rrect(4, topY, 16, 26, 2, body);
    b.hline(6, topY, 12, bodyHi);
    b.hline(5, topY + 25, 14, bodyLo);

    for (let i = 0; i < 3; i++) {
      const ly = lampY[i];
      b.rect(2, ly, 2, 3, hood);
      b.px(2, ly, hoodHi);
      const ry = wave && i === 0 ? ly - 2 : ly;
      b.rect(20, ry, 2, 3, hood);
      b.px(21, ry, hoodHi);
    }

    if (front) {
      b.rrect(8, topY + 1, 8, 16, 1, pod);
      for (let idx = 0; idx < 3; idx++) {
        const ly = lampY[idx];
        b.hline(9, ly - 1, 6, hoodHi);
        b.px(8, ly, hood);
        b.px(15, ly, hood);

        if (lit === 'heart' && idx === 0) {
          const hy = ly - 1, hc = '#ff3d77';
          b.rect(9, hy, 2, 1, hc); b.rect(13, hy, 2, 1, hc);
          b.hline(9, hy + 1, 6, hc); b.hline(9, hy + 2, 6, hc);
          b.hline(10, hy + 3, 4, hc); b.hline(11, hy + 4, 2, hc);
          b.px(10, hy + 1, '#ffc4d6');
          continue;
        }

        const isBlazing = lit === 'blazing' && idx === 0;
        const slotName = idx === 0 ? 'red' : idx === 1 ? 'yellow' : 'green';
        const isOn = isBlazing || lit === slotName;
        const c = LAMP_COLORS[slotName];
        const fill = isBlazing ? '#ff1e1a' : isOn ? c.on : c.off;
        b.hline(10, ly, 4, fill);
        b.rect(9, ly + 1, 6, 2, fill);
        b.hline(10, ly + 3, 4, fill);

        if (isBlazing) {
          b.rect(10, ly + 1, 4, 2, '#ff7a38');
          b.rect(11, ly + 1, 2, 2, '#fff5b8');
          b.hline(8, ly - 1, 8, '#ff522e');
          b.px(7, ly, '#ff522e'); b.px(16, ly, '#ff522e');
          b.rect(2, ly, 2, 2, '#ff4526'); b.rect(20, ly, 2, 2, '#ff4526');
        } else if (isOn) {
          b.px(10, ly + 1, c.core); b.px(11, ly + 1, c.core);
        }
      }
      drawFace(8, 14, topY + 23, false);
    } else if (back) {
      b.rrect(8, topY + 1, 8, 16, 1, bodyLo);
      for (const ly of lampY) {
        b.rrect(9, ly, 6, 4, 1, pod);
        b.hline(10, ly, 4, hoodHi);
        b.hline(10, ly + 2, 4, '#252930');
      }
      b.rect(11, topY + 18, 2, 6, hood);
      b.px(7, topY + 21, hoodHi);
      b.px(16, topY + 21, hoodHi);

      // 뒷모습에서도 켜진 불빛이 차양 양옆으로 새어 나온다
      if (lit === 'blazing') {
        b.rect(2, lampY[0], 2, 2, '#ff4526'); b.rect(20, lampY[0], 2, 2, '#ff4526');
        b.hline(10, lampY[0], 4, '#ff522e');
      } else if (lit === 'heart') {
        b.rect(2, lampY[0], 2, 2, '#ff3d77'); b.rect(20, lampY[0], 2, 2, '#ff3d77');
      } else if (pose === 'sleep' || pose === 'yawn') {
        b.rect(2, lampY[1], 2, 2, '#ffd426'); b.rect(20, lampY[1], 2, 2, '#ffd426');
      } else if (pose === 'dance') {
        b.rect(2, lampY[0], 2, 2, '#ff3b30'); b.rect(20, lampY[0], 2, 2, '#ff3b30');
      } else if (wave) {
        b.rect(2, lampY[2], 2, 2, '#2ce65b'); b.rect(20, lampY[2], 2, 2, '#2ce65b');
      }
    }
  } else {
    b.rrect(8, topY, 10, 26, 2, body);
    b.hline(9, topY, 8, bodyHi);
    b.hline(9, topY + 25, 8, bodyLo);
    b.rect(17, topY + 3, 2, 17, hood);

    for (let i = 0; i < 3; i++) {
      const ly = lampY[i];
      const slotName = i === 0 ? 'red' : i === 1 ? 'yellow' : 'green';
      const isHeart = lit === 'heart' && i === 0;
      const isBlazing = lit === 'blazing' && i === 0;
      const isOn = isHeart || isBlazing || lit === slotName;

      const hy = wave && i === 0 ? ly - 2 : ly - 1;
      b.hline(4, hy, 5, hoodHi);
      b.hline(4, hy + 1, 4, hood);
      b.rect(6, ly + 1, 2, 3, pod);

      const c = LAMP_COLORS[slotName];
      const lens = isHeart ? '#ff3d77' : isBlazing ? '#ff1e1a' : isOn ? c.on : c.off;
      b.rect(6, ly + 1, 2, 3, lens);
      if (isBlazing) {
        b.px(5, ly + 1, '#ff7a38'); b.px(6, ly + 2, '#fff5b8'); b.hline(4, ly - 1, 4, '#ff522e');
      } else if (isOn) {
        b.px(6, ly + 1, isHeart ? '#ffc4d6' : c.core);
      }
    }
    drawFace(9, -1, topY + 23, true);
  }

  return finish(b);
}
