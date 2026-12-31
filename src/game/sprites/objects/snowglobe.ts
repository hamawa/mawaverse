// 유리구슬 안에 집과 나무가 들어 있는 스노볼
import { PixelBuf, mix } from '../../pixel';
import { drawEyes } from '../face';
import { FRAME_H, FRAME_W, type Pose } from '../types';
import { feet, finish, mouth, type ObjectDir } from './parts';

const GLOBE_ROWS: [number, number][] = [
  [8, 8], [6, 12], [5, 14], [4, 16], [3, 18], [3, 18], [3, 18], [3, 18],
  [3, 18], [3, 18], [3, 18], [3, 18], [4, 16], [4, 16], [5, 14], [6, 12], [7, 10],
];

const WALK_FLAKES: Record<number, [number, number][]> = {
  1: [[5, 3], [6, 3], [5, 4], [6, 4], [11, 2], [12, 2], [12, 3], [15, 4], [16, 4], [16, 5], [8, 6], [9, 6], [8, 7], [9, 7], [14, 7], [15, 7], [5, 8], [6, 8], [17, 6]],
  2: [[8, 2], [9, 2], [8, 3], [9, 3], [14, 3], [15, 3], [14, 4], [15, 4], [5, 5], [6, 5], [6, 6], [11, 5], [12, 5], [12, 6], [16, 6], [17, 6], [17, 7], [7, 8], [8, 8], [14, 8]],
  3: [[6, 2], [7, 2], [7, 3], [11, 3], [12, 3], [11, 4], [12, 4], [16, 2], [17, 3], [16, 3], [5, 6], [6, 6], [6, 7], [14, 5], [15, 5], [14, 6], [15, 6], [9, 7], [10, 7], [9, 8]],
};

export function drawSnowGlobe(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const front = dir === 0;
  const side = dir === 1;
  const back = dir === 3;
  const f = frame & 3;
  const step = f === 1 ? 1 : f === 3 ? -1 : 0;
  const jump = pose === 'jump';
  const sleep = pose === 'sleep';
  const cry = pose === 'cry';
  const angry = pose === 'angry';
  const laugh = pose === 'laugh';
  const heart = pose === 'heart';
  const yawn = pose === 'yawn';
  const dance = pose === 'dance';
  const wave = pose === 'wave';

  const walkBob = dance ? 0 : step !== 0 ? -1 : 0;
  const bob = jump ? -3 : walkBob;

  const baseMain = '#e64e42';
  const baseHi = '#f77d72';
  const baseLo = '#b02920';
  const gold = '#f2c14e';
  const goldHi = '#ffe89c';
  const mouthCol = '#360908';
  const tongueCol = '#ffd1d6';

  feet(b, '#3b2520', f, jump, side, walkBob);

  const gy = 5 + bob;
  let sky = '#8fd1f7';
  let skyTop = '#b0e1fc';
  if (laugh) { sky = '#5ec8ff'; skyTop = '#87dbff'; }
  else if (cry) { sky = '#7d98b3'; skyTop = '#61778f'; }
  else if (angry) { sky = '#292e40'; skyTop = '#1a1d2b'; }
  else if (sleep) { sky = '#192145'; skyTop = '#101633'; }
  else if (heart) { sky = '#ffafd0'; skyTop = '#ffd4e6'; }
  else if (yawn) { sky = '#e6a5bd'; skyTop = '#f7c59c'; }
  else if (wave) { sky = '#7fd4ff'; skyTop = '#a6e3ff'; }
  else if (dance) {
    sky = front ? '#79d0f7' : '#7ae3d8';
    skyTop = front ? '#a8e4ff' : '#a8f2ea';
  }

  GLOBE_ROWS.forEach(([x0, w], i) => b.hline(x0, gy + i, w, i < 5 ? skyTop : sky));

  const gpx = (x: number, y: number, c: string) => {
    const i = y - gy;
    if (i < 0 || i >= GLOBE_ROWS.length) return;
    const [x0, w] = GLOBE_ROWS[i];
    if (x >= x0 && x < x0 + w) b.px(x, y, c);
  };

  if (!jump) {
    const groundCol = laugh ? '#4cd463' : '#ffffff';
    const groundHi = laugh ? '#80f08e' : '#e6f6ff';
    for (let i = 13; i <= 16; i++) {
      const [x0, w] = GLOBE_ROWS[i];
      b.hline(x0, gy + i, w, i === 13 ? groundHi : groundCol);
    }
    if (laugh) { gpx(6, gy + 13, '#ff6b93'); gpx(17, gy + 13, '#ffe052'); }
  } else {
    for (let i = 14; i <= 16; i++) {
      const [x0, w] = GLOBE_ROWS[i];
      b.hline(x0, gy + i, w, '#87796e');
    }
    for (let i = 0; i <= 4; i++) {
      const [x0, w] = GLOBE_ROWS[i];
      b.hline(x0, gy + i, w, i >= 3 ? '#e6f6ff' : '#ffffff');
    }
    for (const [sx, sy] of [[6, 5], [7, 6], [10, 5], [13, 6], [16, 5], [17, 7], [8, 8], [11, 7], [15, 8]]) {
      gpx(sx, gy + sy, '#ffffff');
    }
  }

  // 집과 나무 (인사 포즈면 가운데에서 작은 눈사람이 손을 흔든다)
  const hx = wave ? (side ? 14 : 4) : (side ? 12 : 6);
  const tx = wave ? (side ? 5 : 15) : (side ? 6 : 13);
  const pine = laugh ? '#2ea355' : '#267d4e';
  const pineCap = laugh ? '#48c771' : '#ffffff';
  b.hline(tx + 1, gy + 7, 2, pineCap);
  b.hline(tx, gy + 8, 4, pine);
  b.hline(tx, gy + 9, 4, pineCap);
  b.hline(tx - 1, gy + 10, 6, pine);
  b.hline(tx - 1, gy + 11, 6, pine);
  b.rect(tx + 1, gy + 12, 2, 2, '#6e4526');

  b.rect(hx + 3, gy + 7, 1, 2, '#7d4a36');
  b.hline(hx + 1, gy + 8, 3, laugh ? '#e85d50' : '#ffffff');
  b.hline(hx, gy + 9, 5, '#d9483b');
  b.rect(hx, gy + 10, 5, 4, '#ffe8c2');
  if (back) b.vline(hx + 2, gy + 10, 4, '#d9b98c');
  else b.rect(hx + 1, gy + 11, 2, 2, sleep || angry ? '#ffe052' : '#5eb5e0');

  if (wave) {
    const sx = side ? 9 : 10;
    b.rect(sx, gy + 11, 3, 2, '#ffffff');
    b.rect(sx, gy + 8, 3, 2, '#ffffff');
    b.hline(sx, gy + 10, 3, '#e64e42');
    b.px(sx - 1, gy + 9, '#6e4526');
    b.px(sx - 1, gy + 8, '#6e4526');
    b.px(sx + 3, gy + 9, '#6e4526');
    b.px(sx + 3, gy + 8, '#6e4526');
    if (!back) b.px(side ? sx : sx + 1, gy + 9, '#ff8c2b');
    gpx(8, gy + 4, '#ffffff');
    gpx(14, gy + 5, '#ffffff');
  } else if (cry) {
    b.hline(7, gy + 1, 10, '#506175');
    b.hline(6, gy + 2, 12, '#65788f');
    b.hline(7, gy + 3, 10, '#506175');
    for (const [rx, ry] of [[7, 5], [10, 4], [14, 5], [16, 4], [8, 7], [12, 6], [15, 7]]) {
      gpx(rx, gy + ry, '#b8e3ff');
    }
    for (let i = 10; i <= 16; i++) {
      const [x0, w] = GLOBE_ROWS[i];
      for (let x = x0; x < x0 + w; x++) {
        const cur = b.get(x, gy + i);
        const waterCol = i === 10 ? '#85d2ff' : i <= 12 ? '#4ca8eb' : '#2d7ec7';
        b.px(x, gy + i, i === 10 ? waterCol : mix(cur || sky, waterCol, 0.74));
      }
    }
  } else if (laugh) {
    b.rect(15, gy + 2, 3, 3, '#ffe347');
    b.px(16, gy + 3, '#fff9b3');
    gpx(14, gy + 3, '#ffe347');
    gpx(16, gy + 1, '#ffe347');
  } else if (angry) {
    b.hline(7, gy + 1, 10, '#3e4459');
    b.hline(6, gy + 2, 12, '#515a73');
    for (const [lx, ly] of [[15, 3], [14, 4], [13, 5], [14, 5], [15, 5], [14, 6], [13, 7], [12, 8]]) {
      gpx(lx, gy + ly, '#ffe847');
    }
    gpx(14, gy + 5, '#ffffff');
    for (const [cx, cy] of [[6, 4], [7, 5], [6, 6], [7, 7], [8, 8], [7, 9]]) gpx(cx, gy + cy, '#bfe2ff');
  } else if (sleep) {
    b.rect(14, gy + 2, 3, 3, '#ffe875');
    b.px(14, gy + 3, sky);
    b.px(14, gy + 2, sky);
    gpx(8, gy + 2, '#fff5a8');
    gpx(11, gy + 4, '#fff5a8');
    gpx(6, gy + 5, '#ffe875');
  } else if (heart) {
    const hx0 = 9, hy0 = gy + 2, hc = '#ff266e';
    gpx(hx0 + 1, hy0, hc);
    gpx(hx0 + 3, hy0, hc);
    for (let x = hx0; x < hx0 + 5; x++) { gpx(x, hy0 + 1, hc); gpx(x, hy0 + 2, hc); }
    for (let x = hx0 + 1; x < hx0 + 4; x++) gpx(x, hy0 + 3, hc);
    gpx(hx0 + 2, hy0 + 4, hc);
    gpx(hx0 + 1, hy0 + 1, '#ffa8c7');
  } else if (yawn) {
    b.rect(6, gy + 2, 3, 3, '#ffe680');
    b.px(7, gy + 3, '#fff9cc');
    gpx(13, gy + 4, '#ffffff');
    gpx(16, gy + 6, '#ffffff');
  } else if (dance) {
    const pts = front
      ? [[6, 3], [7, 3], [11, 2], [15, 4], [16, 4], [8, 6], [17, 6]]
      : [[6, 4], [10, 2], [11, 2], [15, 3], [16, 6], [8, 7], [13, 5]];
    pts.forEach(([sx, sy], idx) => gpx(sx, gy + sy, idx % 2 === 0 ? '#ffffff' : '#ffe359'));
  } else if (pose === 'none' && f !== 0) {
    for (const [sx, sy] of WALK_FLAKES[f]) gpx(sx, gy + sy, '#ffffff');
  }

  if (!angry) {
    const shine = sleep ? '#5a78b8' : '#ffffff';
    gpx(7, gy + 2, shine);
    gpx(5, gy + 4, shine);
    gpx(5, gy + 5, shine);
    gpx(5, gy + 6, shine);
  }

  const by = gy + 17;
  b.hline(6, by, 12, gold);
  b.hline(8, by, 6, goldHi);
  b.hline(5, by + 1, 14, baseHi);
  b.rect(4, by + 2, 16, 5, baseMain);
  b.hline(3, by + 7, 18, baseLo);
  b.hline(3, by + 8, 18, baseMain);
  b.hline(4, by + 8, 16, gold);

  if (front) {
    if (wave) {
      drawEyes(b, 8, by + 2, -1, '#1a0b0a', 'none', false, '#ffffff');
      drawEyes(b, 14, by + 2, -1, '#1a0b0a', 'laugh', false, '#ffffff');
    } else {
      drawEyes(b, 8, by + 2, 14, '#1a0b0a', dance ? 'laugh' : pose, false, '#ffffff');
    }
    mouth(b, 11, by + 5, wave ? 'laugh' : pose, mouthCol, false, tongueCol);
    if (heart || laugh || dance || wave) {
      b.px(6, by + 4, '#ffa1b0');
      b.px(17, by + 4, '#ffa1b0');
    }
    if (cry) {
      b.px(8, by + 4, '#9ee3ff');
      b.px(8, by + 5, '#ffffff');
      b.px(15, by + 4, '#9ee3ff');
      b.px(15, by + 5, '#ffffff');
    }
  } else if (back) {
    b.rrect(7, by + 2, 10, 4, 1, baseLo);
    b.rect(11, by + 3, 2, 2, gold);
    b.px(10, by + 3, goldHi);
    b.px(13, by + 3, goldHi);
  } else {
    drawEyes(b, 7, by + 2, -1, '#1a0b0a', dance || wave ? 'laugh' : pose, false, '#ffffff');
    mouth(b, 7, by + 5, wave ? 'laugh' : pose, mouthCol, true, tongueCol);
    if (heart || laugh || dance || wave) b.px(10, by + 4, '#ffa1b0');
    b.rect(18, by + 3, 2, 3, gold);
    b.px(18, by + 3, goldHi);
  }

  return finish(b);
}
