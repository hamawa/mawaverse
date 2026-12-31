// 통통한 비행접시 (외곽선 없는 불빛을 몸체 뒤에 빈칸에만 얹는다)
import { PixelBuf, mix } from '../../pixel';
import { drawEyes } from '../face';
import { FRAME_H, FRAME_W, OUTLINE, type Pose } from '../types';
import { finish, mouth, type ObjectDir } from './parts';

const RIM_COLS = ['#ff4d5e', '#ffd43b', '#3ce87a', '#4be3ff'];
const WAVE_COLS = ['#ff6b8b', '#ffd93d', '#5ce898', '#6ee7ff'];

export function drawUfo(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const front = dir === 0;
  const side = dir === 1;
  const f = frame & 3;
  const jump = pose === 'jump';
  const sleep = pose === 'sleep';
  const cry = pose === 'cry';
  const angry = pose === 'angry';
  const laugh = pose === 'laugh';
  const heart = pose === 'heart';
  const yawn = pose === 'yawn';
  const dance = pose === 'dance';
  const wave = pose === 'wave';

  const domeCol = sleep ? '#5ea6bd' : cry ? '#77b3c7' : angry ? '#8cd8ed' : '#80e2fa';
  const domeHi = sleep ? '#92cbe0' : '#ccf6ff';
  const domeLo = sleep ? '#427c91' : '#4ab5d4';
  const hull = '#c5d1de';
  const hullHi = '#eef4fa';
  const hullLo = '#7c8b9c';
  const hullDark = '#4a5462';
  const mouthCol = '#1d4d63';

  let baseY = 8;
  if (jump) baseY = 2;
  else if (sleep) baseY = 11;
  else if (cry) baseY = 15;
  else if (yawn) baseY = 9;
  else if (laugh || wave) baseY = 6;
  else if (dance) baseY = front ? 7 : 8;
  else if (pose === 'none' && f !== 0) baseY = f === 2 ? 7 : 8;

  let tilt = 0;
  if (cry) tilt = 2;
  else if (wave) tilt = side ? 1 : -1;
  else if (pose === 'none') tilt = f === 1 ? -1 : f === 3 ? 1 : 0;
  else if (dance) tilt = side ? -1 : 1;

  const rimLight = (idx: number): string => {
    if (sleep) return '#3a424d';
    if (cry) {
      const broken = side ? 2 : 3;
      return idx === broken ? '#272c33' : idx === 0 ? '#d97a36' : '#525b68';
    }
    if (angry) return idx % 2 === 0 ? '#ff2424' : '#ff6a33';
    if (heart) return idx % 2 === 0 ? '#ff4f93' : '#ffa6cb';
    if (yawn) return idx % 2 === 0 ? '#ffd05c' : '#8e7840';
    if (laugh) return '#fff299';
    if (wave) return WAVE_COLS[(idx + (side ? 1 : 0)) & 3];
    if (dance) return RIM_COLS[(idx + (front ? 1 : 2)) & 3];
    if (pose === 'none') return RIM_COLS[(idx + f) & 3];
    return RIM_COLS[idx & 3];
  };

  const bellyY = baseY + 17;
  if (sleep) {
    const lx1 = 6;
    const lx2 = side ? 14 : 16;
    b.rect(lx1, bellyY + 1, 2, 4, hullDark);
    b.hline(lx1 - 1, 33, 4, hullLo);
    b.rect(lx2, bellyY + 1, 2, 4, hullDark);
    b.hline(lx2 - 1, 33, 4, hullLo);
  } else if (cry) {
    const sx = side ? 18 : 19;
    const sy = baseY + 12;
    b.circle(sx, sy - 1, 2, '#7d8896');
    b.circle(sx, sy - 4, 2, '#a3aebd');
    b.circle(sx - 1, sy - 7, 2, '#c8d2de');
    b.rect(sx - 2, sy - 11, 3, 2, '#e3eaf2');
    b.px(sx, sy + 1, '#ff9436');
  }

  const discSlice = (x0: number, w: number, row: number, col: string) => {
    const discY = baseY + 10;
    for (let i = 0; i < w; i++) {
      const x = x0 + i;
      const ty = tilt === -1 ? (x < 9 ? 1 : x > 14 ? -1 : 0)
        : tilt === 1 ? (x < 9 ? -1 : x > 14 ? 1 : 0)
        : tilt === 2 ? Math.round((x - 11.5) * 0.28)
        : 0;
      b.px(x, discY + row + ty, col);
    }
  };

  const drawLights = (xs: number[], brokenIdx: number) => {
    const discY = baseY + 10;
    xs.forEach((lx, idx) => {
      const ty = tilt === -1 ? (lx < 9 ? 1 : lx > 14 ? -1 : 0)
        : tilt === 1 ? (lx < 9 ? -1 : lx > 14 ? 1 : 0)
        : tilt === 2 ? Math.round((lx - 11.5) * 0.28)
        : 0;
      const lc = rimLight(idx);
      b.rect(lx, discY + 2 + ty, 2, 2, lc);
      if (!sleep && !(cry && idx === brokenIdx)) b.px(lx, discY + 2 + ty, mix(lc, '#ffffff', 0.55));
    });
  };

  if (!side) {
    const domeRows: [number, number][] = [
      [9, 6], [7, 10], [6, 12], [6, 12], [5, 14],
      [5, 14], [5, 14], [5, 14], [5, 14], [6, 12],
    ];
    domeRows.forEach(([x0, w], i) => {
      const dx = tilt === 2 ? Math.floor((i - 4) * 0.25) : 0;
      b.hline(x0 + dx, baseY + i, w, domeCol);
    });
    b.hline(8, baseY + 1, 4, domeHi);
    b.rect(7, baseY + 2, 2, 3, domeHi);
    b.px(6, baseY + 4, domeHi);
    b.hline(6, baseY + 9, 12, domeLo);

    discSlice(3, 18, 0, hullHi);
    discSlice(2, 20, 1, hull);
    discSlice(1, 22, 2, hull);
    discSlice(1, 22, 3, hull);
    discSlice(2, 20, 4, hullLo);
    discSlice(4, 16, 5, hullDark);
    discSlice(7, 10, 6, hullLo);
    discSlice(8, 8, 7, hullDark);
    drawLights([3, 8, 13, 18], 3);

    if (front) {
      const fy = tilt === 2 ? 1 : 0;
      if (wave) {
        drawEyes(b, 8, baseY + 4, -1, '#1b2638', 'none', false, '#ffffff');
        drawEyes(b, 14, baseY + 4, -1, '#1b2638', 'laugh', false, '#ffffff');
      } else {
        drawEyes(b, 8, baseY + 4 + fy, 14, '#1b2638', dance ? 'laugh' : pose, false, '#ffffff');
      }
      mouth(b, 11, baseY + 8 + fy, heart || wave ? 'laugh' : pose, mouthCol, false);
      if (heart || laugh || dance || wave) {
        b.px(6, baseY + 6, '#ff85a1');
        b.px(17, baseY + 6, '#ff85a1');
      }
    } else {
      const discY = baseY + 10;
      b.hline(9, baseY + 5, 6, domeLo);
      b.vline(11, baseY + 2, 3, domeLo);
      b.vline(12, baseY + 2, 3, domeLo);
      b.rect(9, discY + 4, 6, 2, hullDark);
      b.px(10, discY + 4, '#5ce1ff');
      b.px(13, discY + 4, '#5ce1ff');
    }
  } else {
    const domeRows: [number, number][] = [
      [7, 6], [5, 10], [4, 12], [4, 12], [4, 13],
      [4, 13], [4, 13], [4, 13], [4, 13], [5, 12],
    ];
    domeRows.forEach(([x0, w], i) => {
      const dx = tilt === 2 ? Math.floor((i - 4) * 0.25) : 0;
      b.hline(x0 + dx, baseY + i, w, domeCol);
    });
    const dOff = tilt === 2 ? -1 : 0;
    b.hline(6 + dOff, baseY + 1, 3, domeHi);
    b.rect(5 + dOff, baseY + 2, 2, 3, domeHi);
    b.hline(5, baseY + 9, 12, domeLo);
    b.rect(14, baseY + 4, 3, 4, domeLo);
    b.px(15, baseY + 5, hullHi);

    const discY = baseY + 10;
    discSlice(2, 18, 0, hullHi);
    discSlice(1, 20, 1, hull);
    discSlice(1, 21, 2, hull);
    discSlice(1, 21, 3, hull);
    discSlice(2, 19, 4, hullLo);
    discSlice(4, 16, 5, hullDark);
    discSlice(7, 10, 6, hullLo);
    discSlice(8, 8, 7, hullDark);

    const finY = discY + (cry ? 2 : 0);
    b.rect(18, finY, 4, 3, hullDark);
    b.hline(19, finY, 2, hullLo);
    b.px(21, finY + 1, '#ff7744');
    drawLights([2, 7, 12], 2);

    const fy = tilt === 2 ? 1 : 0;
    drawEyes(b, 6, baseY + 4 + fy, -1, '#1b2638', dance || wave ? 'laugh' : pose, false, '#ffffff');
    mouth(b, 6, baseY + 8 + fy, heart || wave ? 'laugh' : pose, mouthCol, true);
    if (heart || laugh || dance || wave) b.px(9, baseY + 6, '#ff85a1');
  }

  const out = finish(b);
  const lpx = (x: number, y: number, c: string) => {
    if (x >= 1 && x <= 22 && y >= 1 && y <= 33 && !out.get(x, y)) out.px(x, y, c);
  };

  if (jump) {
    for (let y = bellyY; y <= 33; y++) {
      const t = (y - bellyY) / (33 - bellyY);
      const half = Math.round(4 + t * 4);
      for (let x = 12 - half; x < 12 + half; x++) {
        const dist = Math.abs(x - 11.5);
        if (dist >= half - 1.2) { if ((x + y) % 2 === 0) lpx(x, y, '#bff7ff'); }
        else if (dist >= half - 3) lpx(x, y, '#96eeff');
        else lpx(x, y, '#e3fdff');
      }
    }
    for (let x = 5; x <= 18; x++) {
      if (x >= 7 && x <= 16) lpx(x, 33, '#fff9c9');
      else if (x % 2 === 0) lpx(x, 33, '#ccf8ff');
    }
    const cow = new PixelBuf(FRAME_W, FRAME_H);
    cow.rect(9, 24, 7, 4, '#ffffff');
    cow.rect(7, 23, 3, 3, '#ffffff');
    cow.px(7, 22, '#e6d2aa');
    cow.px(9, 22, '#242730');
    cow.px(8, 24, '#1b1d24');
    cow.rect(6, 25, 2, 2, '#f598af');
    cow.rect(11, 24, 2, 2, '#242730');
    cow.rect(14, 25, 2, 2, '#242730');
    cow.rect(9, 28, 1, 2, '#ffffff');
    cow.px(9, 29, '#242730');
    cow.px(11, 28, '#242730');
    cow.px(13, 28, '#242730');
    cow.rect(15, 28, 1, 2, '#ffffff');
    cow.px(15, 29, '#242730');
    cow.px(16, 25, '#ffffff');
    cow.px(17, 26, '#242730');
    out.blit(cow.outline(OUTLINE), 0, 0);
  } else if (angry) {
    for (let y = bellyY; y <= 32; y++) {
      lpx(10, y, '#ff3326');
      lpx(11, y, '#fff39e');
      lpx(12, y, '#fff39e');
      lpx(13, y, '#ff3326');
      if (y % 2 === 0) { lpx(9, y, '#ff7847'); lpx(14, y, '#ff7847'); }
    }
    for (let x = 6; x <= 17; x++) {
      const core = x >= 10 && x <= 13;
      lpx(x, 33, core ? '#fff9c4' : x >= 8 && x <= 15 ? '#ff5526' : '#ff9947');
      if (x >= 8 && x <= 15) lpx(x, 32, core ? '#fff9c4' : '#ff3d24');
    }
  } else if (laugh) {
    for (let y = bellyY; y <= 33; y++) {
      const t = (y - bellyY) / (33 - bellyY);
      const half = Math.round(4 + t * 3);
      for (let x = 12 - half; x < 12 + half; x++) {
        const dist = Math.abs(x - 11.5);
        if (dist >= half - 1) { if ((x + y) % 2 === 0) lpx(x, y, '#b5f5ff'); }
        else if (dist >= half - 2.5) lpx(x, y, '#96f0ff');
        else lpx(x, y, '#fff29e');
      }
    }
    out.px(9, 26, '#ffffff');
    out.px(15, 28, '#ffffff');
    out.hline(10, 30, 3, '#ffffff');
    out.vline(11, 29, 3, '#ffffff');
    out.px(14, 32, '#ffffff');
  } else if (heart) {
    for (let y = bellyY; y <= 33; y++) {
      const t = (y - bellyY) / (33 - bellyY);
      const half = Math.round(3.5 + t * 3.5);
      for (let x = 12 - half; x < 12 + half; x++) {
        const dist = Math.abs(x - 11.5);
        if (dist >= half - 1) { if ((x + y) % 2 === 0) lpx(x, y, '#ffc2e0'); }
        else if (dist >= half - 2.2) lpx(x, y, '#ff9ed0');
        else lpx(x, y, '#ffe6f3');
      }
    }
    const hx = 9, hy = 27, hc = '#ff1c64';
    out.px(hx + 1, hy, hc);
    out.px(hx + 3, hy, hc);
    out.hline(hx, hy + 1, 5, hc);
    out.hline(hx, hy + 2, 5, hc);
    out.hline(hx + 1, hy + 3, 3, hc);
    out.px(hx + 2, hy + 4, hc);
    out.px(hx + 1, hy + 1, '#ff9ec2');
  } else if (yawn) {
    for (let y = bellyY; y <= 33; y++) {
      const t = (y - bellyY) / (33 - bellyY);
      const half = Math.round(2.5 + t * 3);
      for (let x = 12 - half; x < 12 + half; x++) {
        const dist = Math.abs(x - 11.5);
        if (y === 33) { if (x % 2 === 0 && dist < half - 1) lpx(x, y, '#dcebd0'); }
        else if (dist < 1.5 && y <= bellyY + 2) lpx(x, y, '#d5f0e8');
        else if ((x + y) % 2 === 0) lpx(x, y, '#c4e6d8');
      }
    }
  } else if (!sleep && !cry) {
    const shift = tilt === -1 ? -1 : tilt === 1 ? 1 : 0;
    const pinkDance = dance && side;
    const cCore = wave ? '#fff7d4' : pinkDance ? '#ffe8f8' : '#e6fdff';
    const cMid = wave ? '#ffe8a8' : pinkDance ? '#ffc7ef' : '#bdf4ff';
    const cFade = wave ? '#e0f7d4' : pinkDance ? '#ffd9f2' : '#c9f5e6';
    const cPool = wave ? '#fff5c2' : pinkDance ? '#ffe0f5' : '#e8fad4';

    for (let y = bellyY; y <= 33; y++) {
      const t = (y - bellyY) / Math.max(1, 33 - bellyY);
      const half = Math.round(2.5 + t * (dance || wave ? 4 : 3.5));
      const cx = 12 + Math.round(shift * t);
      for (let x = cx - half; x < cx + half; x++) {
        const dist = Math.abs(x - (cx - 0.5));
        if (y === 33) {
          if (dist < half - 1 && x % 2 === 0) lpx(x, y, cPool);
          else if (dist < 2) lpx(x, y, cFade);
        } else if (y === 32) {
          if (dist < 2 || (x + y) % 2 === 0) lpx(x, y, dist < 2 ? cMid : cFade);
        } else if (dist < half - 2.2 && y <= bellyY + 3) lpx(x, y, cCore);
        else if (dist < half - 1.2 && (y <= bellyY + 4 || (x + y) % 2 === 0)) lpx(x, y, cMid);
        else if ((x + y) % 2 === 0) lpx(x, y, cFade);
      }
    }
  }

  return out;
}
