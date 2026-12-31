// 낮은 미드십 슈퍼카로 변신하는 정통 영웅형 로봇
import { PixelBuf } from '../../pixel';
import { FRAME_H, FRAME_W, type Pose } from '../types';
import { finish, type ObjectDir } from './parts';

// 4단계 메탈릭 틸 + 카본/실버/오렌지/시안 발광 팔레트
const T_DD = '#07525e', T_LO = '#0b7888', T = '#12a5b5', T_HI = '#3fd2e0', T_EDGE = '#9bf4fa';
const CARBON = '#1b212a', DARK = '#323a46', DARK_HI = '#4e5968', TYRE = '#21262e';
const SILVER = '#c9d2dc', SILVER_HI = '#eef4fa', SILVER_LO = '#7f8c9c';
const STRIPE = '#f2f6fa', STRIPE_LO = '#bdcad8';
const GLASS = '#16222e', GLASS_HI = '#8fe0f5', WINDOW = '#2b5470';
const ORANGE = '#ff8826', EYE = '#5ef2ff', EYE_HI = '#e8ffff';
const LIGHT = '#fff29c', LIGHT_HI = '#ffffff', LIGHT_OFF = '#4d5764';
const RED = '#ff3830', RED_LO = '#9e1c20', RED_OFF = '#4f2224';
const HEART = '#ff245b', HEART_HI = '#ff9ebb', TEAR = '#52c4ff', TEAR_HI = '#d6f4ff';

const POSES = new Set<Pose>(['morph', 'wave', 'jump', 'laugh', 'cry', 'sleep', 'yawn', 'angry', 'heart', 'dance']);
const mpx = (b: PixelBuf, x: number, y: number, c: string) => { b.px(x, y, c); b.px(FRAME_W - 1 - x, y, c); };
const mrect = (b: PixelBuf, x: number, y: number, w: number, h: number, c: string) => {
  b.rect(x, y, w, h, c); b.rect(FRAME_W - x - w, y, w, h, c);
};

function drawBlades(b: PixelBuf, x0: number, y0: number): void {
  for (let i = 0; i < 5; i++) {
    const x = x0 - i, y = y0 - i;
    mpx(b, x, y, i >= 3 ? T_EDGE : T_HI);
    mpx(b, x + 1, y, i === 4 ? ORANGE : T);
    if (i < 4) mpx(b, x + 1, y + 1, T_DD);
  }
}

function drawWheel7(b: PixelBuf, wx: number, wy: number, spin: number): void {
  b.rect(wx + 2, wy, 3, 7, TYRE); b.rect(wx + 1, wy + 1, 5, 5, TYRE); b.rect(wx, wy + 2, 7, 3, TYRE);
  b.rect(wx + 2, wy + 1, 3, 5, SILVER_LO); b.rect(wx + 1, wy + 2, 5, 3, SILVER); b.px(wx + 2, wy + 2, SILVER_HI);
  if (spin === 1) { b.hline(wx + 1, wy + 3, 5, CARBON); b.vline(wx + 3, wy + 1, 5, CARBON); }
  else if (spin === 2) { for (let i = -2; i <= 2; i++) { b.px(wx + 3 + i, wy + 3 + i, CARBON); b.px(wx + 3 + i, wy + 3 - i, CARBON); } }
  else if (spin === 3) { b.hline(wx + 2, wy + 2, 3, CARBON); b.vline(wx + 2, wy + 2, 3, CARBON); b.px(wx + 4, wy + 4, CARBON); }
  else { b.px(wx + 3, wy + 3, CARBON); b.px(wx + 2, wy + 3, DARK); b.px(wx + 4, wy + 3, DARK); }
  b.px(wx + 3, wy + 3, ORANGE);
}

function drawCar(b: PixelBuf, dir: ObjectDir, f: number, sleep: boolean): void {
  const spin = sleep ? 0 : f, hl = sleep ? LIGHT_OFF : LIGHT;

  if (dir === 1) {
    b.hline(18, 20, 5, T_HI); b.px(22, 20, ORANGE); b.hline(18, 21, 4, T_DD); b.vline(20, 22, 3, CARBON);
    b.hline(11, 22, 5, T_EDGE); b.hline(9, 23, 9, T_HI); b.hline(7, 24, 13, T);
    b.hline(5, 25, 17, T_HI); b.hline(5, 25, 6, T_EDGE);
    b.hline(2, 26, 21, T); b.hline(2, 26, 6, T_HI);
    b.rect(1, 27, 21, 2, T); b.rect(1, 29, 20, 2, T_LO); // 꼬리 아래는 들어가 있다: 그 틈에 배기 불꽃이 나온다
    b.hline(1, 31, 3, CARBON); b.hline(9, 31, 6, CARBON);

    b.hline(9, 23, 2, WINDOW); b.hline(7, 24, 3, WINDOW); b.hline(12, 23, 4, WINDOW); b.hline(11, 24, 5, WINDOW);
    b.px(17, 24, CARBON); b.px(19, 24, CARBON);
    if (sleep) b.hline(12, 24, 3, EYE_HI);
    else { const [gx, gy] = [[9, 23], [8, 24], [13, 23], [14, 24]][spin]; b.px(gx, gy, GLASS_HI); b.px(gx - 1, gy + 1, spin === 2 ? GLASS_HI : b.get(gx - 1, gy + 1)); }

    b.px(2, 27, hl); b.px(3, 27, sleep ? hl : LIGHT_HI); b.px(4, 26, hl);
    b.hline(20, 26, 3, sleep ? RED_OFF : RED);
    drawWheel7(b, 3, 27, spin); drawWheel7(b, 14, 27, spin);
    b.px(13, 26, CARBON); b.hline(12, 27, 2, CARBON); b.hline(11, 28, 3, CARBON); b.px(10, 29, STRIPE); b.hline(11, 29, 2, STRIPE_LO);
    return;
  }

  mrect(b, 1, 28, 3, 6, TYRE); mpx(b, 2, 28, DARK_HI);
  if (spin > 0) { mpx(b, 1, 29 + spin, SILVER_LO); mpx(b, 2, 29 + spin, DARK_HI); }

  if (dir === 0) {
    mpx(b, 6, 22, T_DD); b.hline(8, 22, 8, T_HI); b.hline(11, 22, 2, STRIPE);
    b.rect(7, 23, 10, 3, CARBON); b.px(7 + (spin || 1), 24, GLASS_HI);
    if (sleep) mrect(b, 8, 24, 2, 1, EYE_HI);
    mpx(b, 5, 24, T_HI); mpx(b, 4, 24, ORANGE);

    mrect(b, 2, 25, 5, 3, T_HI); mrect(b, 2, 26, 3, 2, T); mpx(b, 3, 25, T_EDGE);
    b.rect(6, 25, 12, 4, T); b.hline(8, 25, 8, T_EDGE); b.rect(11, 23, 2, 8, STRIPE);
    mpx(b, 9, 26, T_HI); mpx(b, 8, 27, T_LO);
    mpx(b, 3, 26, hl); mpx(b, 4, 26, hl); mpx(b, 5, 27, hl); mpx(b, 6, 27, hl);
    if (!sleep) mpx(b, 3, 26, LIGHT_HI);
    mpx(b, 2, 28, ORANGE);

    b.rect(1, 28, 22, 4, T_LO); b.rect(11, 28, 2, 3, STRIPE);
    mrect(b, 3, 28, 5, 3, CARBON); mrect(b, 9, 29, 2, 2, T_DD);
    b.hline(4, 31, 16, DARK); b.hline(3, 32, 18, CARBON); mpx(b, 4, 32, DARK_HI);
    return;
  }

  b.hline(2, 20, 20, T_EDGE); b.hline(2, 21, 20, T); mrect(b, 2, 20, 1, 2, ORANGE); mrect(b, 6, 22, 2, 2, CARBON);
  b.rect(7, 22, 10, 4, T); b.rect(11, 22, 2, 1, STRIPE); b.rect(8, 22, 8, 4, CARBON);
  b.hline(9, 23, 6, DARK_HI); b.hline(9, 25, 6, DARK_HI); b.px(9 + (spin || 1), 24, GLASS_HI);
  mrect(b, 2, 25, 5, 3, T_HI); mpx(b, 3, 25, T_EDGE);
  b.rect(1, 26, 22, 4, T_LO); b.rect(11, 26, 2, 3, STRIPE);
  b.hline(2, 27, 20, sleep ? RED_OFF : RED_LO); mrect(b, 2, 27, 4, 1, sleep ? RED_OFF : RED);
  if (!sleep) mpx(b, 3, 27, '#ffa099');
  b.rect(4, 29, 16, 4, CARBON); mpx(b, 5, 30, DARK_HI); mpx(b, 7, 30, DARK_HI);
  mpx(b, 10, 30, SILVER); mpx(b, 10, 31, SILVER_LO);
}

function drawHead(b: PixelBuf, dir: ObjectDir, hy: number, p: Pose, half = false): void {
  const ec = p === 'angry' ? RED : EYE;
  if (dir === 1) {
    const x = p === 'cry' ? 6 : 7;
    b.hline(x + 2, hy, 4, T_EDGE); b.hline(x + 1, hy + 1, 6, T_HI); b.px(x + 7, hy, T_EDGE); b.px(x + 7, hy + 1, T);
    b.rect(x + 3, hy + 2, 4, 4, T); b.rect(x + 6, hy + 2, 1, 4, T_LO); b.hline(x, hy + 2, 4, T_HI);
    b.rect(x, hy + 3, 4, 2, CARBON); b.rect(x + 5, hy + 3, 1, 2, ORANGE);
    if (p === 'yawn') b.hline(x + 1, hy + 4, 2, ec);
    else if (p === 'cry') { b.px(x + 1, hy + 4, ec); b.px(x + 2, hy + 3, ec); }
    else if (p === 'laugh' || p === 'heart' || p === 'wave' || p === 'dance') { b.px(x, hy + 4, ec); b.px(x + 1, hy + 3, EYE_HI); b.px(x + 2, hy + 4, ec); }
    else { b.px(x + 1, hy + 3, p === 'angry' ? ec : EYE_HI); b.px(x, hy + 4, ec); b.px(x + 2, hy + (p === 'angry' ? 2 : 3), ec); }
    if (!half) { b.hline(x, hy + 5, 4, SILVER_HI); if (p === 'yawn') b.px(x, hy + 5, CARBON); b.hline(x + 1, hy + 6, 4, SILVER_LO); }
    return;
  }

  mpx(b, 7, hy, T_EDGE); mrect(b, 7, hy + 1, 1, 2, T); mpx(b, 7, hy + 3, ORANGE); // 귀에서 솟은 핀
  b.hline(10, hy, 4, T_EDGE); b.hline(8, hy + 1, 8, T_HI); b.rect(8, hy + 2, 8, 3, T); b.rect(11, hy, 2, 2, STRIPE);
  if (!half) { mpx(b, 9, hy + 5, T_LO); b.hline(10, hy + 5, 4, SILVER); b.hline(10, hy + 6, 4, SILVER_LO); }
  if (dir === 3) { b.rect(10, hy + 3, 4, 2, CARBON); b.hline(11, hy + 3, 2, STRIPE_LO); return; }

  b.hline(9, hy + 2, 6, CARBON); b.rect(8, hy + 3, 8, 2, CARBON);
  const smile = (x: number) => { b.px(x, hy + 4, ec); b.px(x + 1, hy + 3, EYE_HI); b.px(x + 2, hy + 4, ec); };
  if (p === 'laugh' || p === 'heart') { smile(8); smile(13); }
  else if (p === 'yawn') { mrect(b, 9, hy + 4, 2, 1, ec); b.rect(11, hy + 5, 2, 1, CARBON); }
  else if (p === 'cry') { mrect(b, 8, hy + 4, 2, 1, ec); mpx(b, 10, hy + 3, ec); }
  else {
    // 바깥이 높고 안쪽이 낮은 눈매
    mpx(b, 9, hy + 3, ec); mpx(b, 10, hy + 3, p === 'angry' ? ec : EYE_HI); mpx(b, 10, hy + 4, ec);
    if (p === 'angry') { mpx(b, 8, hy + 3, ec); mpx(b, 9, hy + 2, ec); }
    if (p === 'wave' || p === 'dance') { b.rect(13, hy + 3, 3, 2, CARBON); smile(13); }
  }
}

function drawRobot(b: PixelBuf, dir: ObjectDir, p: Pose): void {
  const jump = p === 'jump', cry = p === 'cry', dance = p === 'dance';
  // 다리는 늘 바닥(y=33)에 붙여 발이 뜨지 않게 하고, laugh 는 상체만 1px 기운차게 들린다
  const dy = jump ? -1 : cry ? 1 : dance ? 2 : 0;
  const hy = 4 + dy + (cry ? 1 : 0) + (p === 'laugh' ? -1 : 0);
  const cy = 11 + dy + (cry ? 1 : 0) + (p === 'laugh' ? -1 : 0);
  const wy = cy + 7 + (p === 'laugh' ? 1 : 0);

  if (dir === 1) {
    for (let i = 0; i < 4; i++) {
      b.px(15 + i, cy - 1 - i, T_EDGE); b.px(16 + i, cy - 1 - i, i === 3 ? ORANGE : T); b.px(16 + i, cy - i, T_DD);
    }
    b.rect(14, cy, 3, 5, CARBON); b.px(15, cy + 1, DARK_HI); b.px(16, cy + 4, RED);

    if (jump) {
      b.rect(7, wy + 2, 3, 3, SILVER); b.rect(6, wy + 5, 4, 3, T); b.rect(5, wy + 8, 5, 2, DARK);
      b.rect(12, wy + 2, 3, 3, SILVER_LO); b.rect(12, wy + 5, 3, 3, T_LO); b.rect(12, wy + 8, 4, 2, DARK);
    } else if (dance) {
      b.rect(11, wy + 2, 3, 4, SILVER); b.rect(11, wy + 6, 4, 5, T); b.rect(13, wy + 7, 3, 4, TYRE); b.px(14, wy + 8, SILVER);
      b.rect(10, 32, 5, 2, CARBON);
      b.rect(7, wy + 2, 3, 2, SILVER); b.rect(4, wy + 3, 4, 3, T); b.rect(3, wy + 4, 2, 3, DARK);
    } else {
      b.rect(12, wy + 2, 3, 4, SILVER_LO); b.rect(12, wy + 6, 4, 6, T_LO);
      b.rect(14, wy + 7, 3, 4, TYRE); b.px(15, wy + 8, SILVER_LO); b.rect(12, 32, 5, 2, DARK);
      b.rect(7, wy + 2, 3, 4, SILVER); b.rect(6, wy + 4, 3, 2, SILVER_HI);
      b.rect(5, wy + 6, 4, 6, T); b.px(5, wy + 7, T_EDGE); b.rect(8, wy + 7, 2, 4, TYRE); b.px(8, wy + 8, SILVER);
      b.rect(4, 32, 6, 2, CARBON); b.px(4, 32, SILVER);
    }

    b.rect(9, wy, 4, 3, CARBON); b.px(9, wy + 1, ORANGE);
    b.rect(6, cy, 8, 7, T); b.hline(5, cy + 1, 7, T_HI); b.px(5, cy + 2, T_EDGE);
    const hl = p === 'angry' ? RED : p === 'laugh' ? LIGHT_HI : LIGHT;
    b.px(5, cy + 2, hl); b.px(6, cy + 3, hl); b.rect(7, cy + 4, 3, 3, CARBON);
    if (p === 'heart') {
      b.hline(6, cy - 2, 4, T_EDGE); b.rect(5, cy + 1, 4, 5, GLASS);
      b.hline(5, cy + 2, 3, HEART); b.hline(5, cy + 3, 3, HEART); b.px(6, cy + 4, HEART);
    } else if (p === 'cry') {
      b.rect(7, cy + 3, 3, 4, WINDOW); b.rect(6, cy - 1, 2, 7, TEAR); b.px(7, cy + 2, TEAR_HI);
      b.px(7, cy + 6, '#ffffff'); b.px(8, cy + 5, '#ffffff'); b.px(9, cy + 4, SILVER_HI);
    }

    b.rect(10, cy, 4, 3, T_HI); b.rect(11, cy, 3, 3, TYRE); b.px(12, cy + 1, SILVER);
    if (p === 'wave') {
      b.rect(8, cy + 3, 2, 2, SILVER); b.rect(5, cy + 1, 3, 3, T_HI);
      b.rect(3, cy - 2, 3, 2, SILVER); b.px(3, cy - 3, SILVER_HI); b.px(5, cy - 3, SILVER_HI);
    } else if (p === 'yawn' || p === 'dance') {
      b.rect(13, cy, 2, 2, SILVER); b.rect(14, cy - 4, 2, 4, T_HI); b.rect(14, cy - 7, 2, 3, SILVER_HI);
      if (p === 'dance') b.rect(14, cy + 3, 3, 2, SILVER_LO);
    } else if (p === 'laugh') {
      b.rect(12, cy + 3, 3, 2, SILVER); b.rect(14, cy + 5, 2, 2, DARK); b.rect(11, cy + 6, 3, 2, T_HI);
    } else if (p === 'angry') {
      b.rect(11, cy + 3, 2, 2, DARK); b.rect(7, cy + 2, 4, 2, T_HI);
      b.rect(4, cy - 2, 3, 3, SILVER_HI); b.rect(6, cy + 2, 3, 2, SILVER);
    } else if (p === 'heart') {
      b.rect(11, cy + 3, 2, 2, SILVER); b.rect(8, cy + 5, 3, 2, T_HI);
    } else if (p === 'jump') {
      b.rect(12, cy + 3, 3, 2, SILVER); b.rect(15, cy + 4, 4, 2, T); b.rect(19, cy + 5, 2, 2, CARBON);
    } else {
      b.rect(11, cy + 3, 2, 2, SILVER); b.rect(10, cy + 5, 3, 4, T_HI); b.rect(10, cy + 9, 2, 2, CARBON);
    }
    drawHead(b, 1, hy, p);
    return;
  }

  drawBlades(b, 6, cy);
  if (jump) {
    mrect(b, 6, wy + 2, 4, 3, SILVER); mrect(b, 5, wy + 5, 4, 3, T_HI);
    mrect(b, 4, wy + 5, 2, 3, TYRE); mpx(b, 4, wy + 6, SILVER);
    mrect(b, 4, wy + 8, 5, 2, CARBON);
  } else if (dance) {
    b.rect(6, wy + 2, 3, 3, SILVER); b.rect(5, wy + 5, 4, 6, T); b.px(6, wy + 6, STRIPE);
    b.rect(4, wy + 7, 2, 4, TYRE); b.px(4, wy + 8, SILVER); b.rect(4, 32, 5, 2, CARBON);
    b.rect(14, wy + 2, 3, 2, SILVER); b.rect(16, wy + 3, 4, 3, T_HI); b.rect(18, wy + 5, 3, 2, CARBON); b.rect(18, wy + 2, 2, 3, TYRE);
  } else {
    mrect(b, 6, wy + 2, 4, 3, SILVER); mrect(b, 6, wy + 2, 1, 3, SILVER_LO);
    mrect(b, 5, wy + 5, 4, 2, SILVER_HI); mrect(b, 6, wy + 6, 2, 1, DARK);
    mrect(b, 5, wy + 7, 4, 5, T); mrect(b, 6, wy + 7, 1, 4, STRIPE); mpx(b, 5, wy + 8, T_EDGE);
    mrect(b, 4, wy + 7, 2, 4, TYRE); mrect(b, 4, wy + 8, 1, 2, SILVER);
    mrect(b, 4, 32, 5, 2, CARBON); mpx(b, 4, 32, SILVER); mpx(b, 5, 32, DARK_HI);
  }

  b.rect(9, wy, 6, 3, CARBON); b.hline(10, wy, 4, DARK_HI); b.rect(11, wy + 1, 2, 1, ORANGE);
  mrect(b, 2, cy, 5, 4, T_HI); mpx(b, 3, cy, T_EDGE);
  mrect(b, 2, cy + 1, 2, 3, TYRE); mpx(b, 2, cy + 2, SILVER);
  b.rect(6, cy, 12, 5, T); b.hline(7, cy, 10, T_EDGE);
  b.rect(7, cy + 5, 10, 2, T_LO); b.rect(9, cy + 7, 6, 1, T_DD);

  if (dir === 3) {
    b.rect(9, cy + 1, 6, 3, CARBON); b.hline(10, cy + 2, 4, DARK_HI); b.rect(11, cy + 3, 2, 4, STRIPE);
    b.hline(7, cy + 4, 10, p === 'angry' ? RED : p === 'heart' ? '#ff6999' : p === 'cry' ? RED_OFF : RED);
    mrect(b, 9, cy + 5, 2, 2, SILVER);
    if (p === 'cry') mrect(b, 8, cy - 2, 1, 4, TEAR_HI);
  } else if (p === 'heart') {
    b.hline(8, cy - 1, 8, T_EDGE); b.hline(11, cy - 1, 2, STRIPE);
    b.rect(8, cy + 1, 8, 6, CARBON);
    mpx(b, 10, cy + 1, HEART); b.hline(9, cy + 2, 6, HEART); b.hline(9, cy + 3, 6, HEART);
    b.hline(10, cy + 4, 4, HEART); b.hline(11, cy + 5, 2, HEART); b.px(10, cy + 2, HEART_HI);
  } else {
    const hl = p === 'angry' ? RED : p === 'laugh' ? LIGHT_HI : LIGHT;
    b.rect(11, cy, 2, 7, STRIPE);
    mpx(b, 7, cy + 1, hl); mpx(b, 8, cy + 2, hl); mpx(b, 9, cy + 2, hl);
    if (p === 'laugh') mpx(b, 7, cy + 1, LIGHT_HI);
    mrect(b, 8, cy + 4, 3, 2, CARBON);
    if (p === 'cry') {
      // 가슴이 앞유리로 바뀌어 눈물이 흐르고 와이퍼가 닦는다
      b.rect(8, cy + 2, 8, 5, WINDOW); mrect(b, 8, cy - 1, 2, 7, TEAR); mpx(b, 9, cy + 1, TEAR_HI);
      for (let i = 0; i < 5; i++) b.px(10 + i, cy + 6 - i, '#ffffff');
    }
  }

  const drawSideArm = (x: number, mode: string, right: boolean) => {
    const s = right ? 1 : -1;
    if (mode === 'up' || (mode === 'wave' && right)) {
      b.rect(x, cy - 3, 2, 4, T_HI); b.rect(x, cy + 1, 2, 2, CARBON);
      if (mode === 'wave') {
        b.rect(x, cy - 5, 3, 2, SILVER); b.px(x, cy - 6, SILVER_HI); b.px(x + 2, cy - 6, SILVER_HI);
      } else {
        b.rect(x, cy - 7, 2, 4, T_HI); b.rect(x, cy - 7, 2, 2, SILVER_HI);
      }
      return;
    }
    if (mode === 'hips') {
      // 팔꿈치를 바깥쪽으로 크게 꺾어 허리 손 실루엣을 강조한다
      const ex = right ? 21 : 1, hx = right ? 18 : 4;
      b.rect(x, cy + 4, 2, 2, SILVER); b.rect(ex, cy + 5, 2, 2, CARBON);
      b.rect(hx, cy + 7, 3, 2, T_HI); b.rect(hx + (right ? -1 : 2), cy + 7, 2, 2, SILVER);
      return;
    }
    if (mode === 'back') {
      const bx = right ? 20 : 1;
      b.rect(x, cy + 4, 2, 2, SILVER_LO); b.rect(bx, cy + 6, 2, 2, T_LO); b.px(bx + (right ? 1 : 0), cy + 8, CARBON);
      return;
    }
    if (mode === 'angry') {
      const fx = right ? 19 : 2;
      b.rect(x, cy + 4, 2, 2, SILVER); b.rect(fx, cy + 3, 2, 2, CARBON);
      b.rect(fx, cy, 3, 3, T_HI); b.hline(fx, cy - 1, 3, CARBON);
      b.rect(fx, cy - 4, 3, 3, SILVER); b.hline(fx, cy - 4, 3, SILVER_HI);
      return;
    }
    if (mode === 'heart') { b.rect(x, cy + 4, 2, 2, SILVER); b.rect(x - s, cy + 6, 2, 3, T_HI); b.px(x - s, cy + 5, SILVER_HI); return; }
    b.rect(x, cy + 4, 2, 2, SILVER); b.rect(x, cy + 6, 2, 1, CARBON);
    b.rect(x - (right ? 0 : 1), cy + 7, 3, 3, T_HI); b.rect(x, cy + 10, 2, 2, CARBON);
  };
  const lm = p === 'yawn' ? 'up' : p === 'laugh' || p === 'dance' ? 'hips' : p === 'angry' ? 'angry' : p === 'heart' ? 'heart' : p === 'jump' ? 'back' : 'down';
  drawSideArm(2, lm, false);
  drawSideArm(20, p === 'wave' ? 'wave' : p === 'dance' ? 'up' : lm, true);
  drawHead(b, dir, hy, p);
}

function drawMorph(b: PixelBuf, dir: ObjectDir): void {
  if (dir === 1) {
    // 무릎을 굽혀 내려앉으며 앞코가 뻗어 나오고 앞바퀴가 어깨에 걸린다
    for (let i = 0; i < 4; i++) { b.px(15 + i, 17 - i, T_EDGE); b.px(16 + i, 17 - i, i === 3 ? ORANGE : T); b.px(16 + i, 18 - i, T_DD); }
    b.rect(15, 18, 3, 6, CARBON); b.px(17, 22, RED); b.px(16, 20, DARK_HI);
    b.rect(12, 26, 3, 2, SILVER_LO); b.rect(12, 28, 4, 4, T_LO); b.rect(15, 27, 3, 5, TYRE); b.rect(16, 28, 1, 2, SILVER_LO); b.rect(12, 32, 6, 2, DARK);
    b.rect(6, 26, 4, 2, SILVER); b.rect(5, 28, 4, 4, T); b.px(5, 28, T_EDGE); b.rect(8, 28, 2, 4, TYRE); b.rect(3, 32, 6, 2, CARBON); b.px(3, 32, SILVER);
    b.rect(8, 24, 6, 2, CARBON); b.px(8, 24, ORANGE);
    b.hline(5, 18, 9, T_EDGE); b.hline(3, 19, 12, T_HI); b.rect(2, 20, 13, 2, T); b.hline(3, 22, 12, T_LO); b.hline(5, 23, 9, T_DD);
    b.px(2, 20, LIGHT); b.px(3, 20, LIGHT_HI); b.px(4, 19, LIGHT); b.rect(4, 22, 4, 2, CARBON);
    drawWheel7(b, 9, 18, 0);
    drawHead(b, 1, 13, 'none', true);
    return;
  }

  drawBlades(b, 6, 17);
  mrect(b, 2, 18, 5, 4, T_HI); mrect(b, 1, 20, 2, 4, TYRE); mpx(b, 1, 21, SILVER);
  mrect(b, 2, 22, 3, 4, T_LO); mpx(b, 3, 25, CARBON);
  b.rect(6, 17, 12, 6, T); b.hline(7, 17, 10, T_EDGE); b.rect(8, 23, 8, 3, CARBON); b.rect(11, 23, 2, 1, ORANGE);
  if (dir === 0) { b.rect(11, 17, 2, 6, STRIPE); mpx(b, 7, 19, LIGHT); mpx(b, 8, 20, LIGHT); mrect(b, 8, 21, 3, 2, CARBON); }
  else { b.rect(9, 18, 6, 3, CARBON); b.hline(7, 22, 10, RED); }
  mrect(b, 5, 25, 4, 3, SILVER); mrect(b, 4, 28, 4, 4, T);
  mrect(b, 3, 28, 2, 4, TYRE); mpx(b, 3, 29, SILVER); mrect(b, 3, 32, 5, 2, CARBON);
  drawHead(b, dir, 13, 'none', true);
}

export function drawRacerBot(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const f = frame & 3;
  const p: Pose = POSES.has(pose) ? pose : 'none';

  if (f !== 0) drawCar(b, dir, f, false);
  else if (p === 'sleep') drawCar(b, dir, 0, true);
  else if (p === 'morph') drawMorph(b, dir);
  else drawRobot(b, dir, p);

  const out = finish(b);
  const lpx = (x: number, y: number, c: string) => {
    if (x >= 1 && x <= 22 && y >= 1 && y <= 33 && !out.get(x, y)) out.px(x, y, c);
  };

  if (f !== 0) {
    const fc = f === 2 ? '#fff4a8' : '#ff8c2b';
    if (dir === 1) { lpx(22, 29, fc); if (f !== 3) lpx(22, 30, '#ff4d24'); }
    else if (dir === 3) { mpx(out, 10, 32, fc); if (f !== 3) mpx(out, 10, 33, '#ff4d24'); } // 배기구가 차체 안에 있어 빈칸이 아니라 그 위에 그린다
  } else if (p === 'jump') {
    const xs = dir === 1 ? [6, 7, 8, 12, 13, 14] : [5, 6, 7, 16, 17, 18];
    for (const x of xs) { lpx(x, 28, '#fff29c'); lpx(x, 29, '#ffd066'); lpx(x, 30, '#ff942e'); lpx(x, 31, '#ff5924'); }
    for (const x of dir === 1 ? [7, 13] : [6, 17]) { lpx(x, 32, '#ff4d24'); lpx(x, 33, '#ffd466'); }
  } else if (p === 'angry') {
    for (const [x, y, c] of [[5, 6, '#e3ebf2'], [4, 5, '#ffffff'], [5, 4, '#ffffff']] as [number, number, string][]) {
      lpx(x, y, c); lpx(FRAME_W - 1 - x, y, c);
    }
  } else if (p === 'cry') {
    for (const x of dir === 1 ? [1, 2, 18, 19, 20] : [1, 2, 10, 11, 12, 13, 21, 22]) lpx(x, 33, TEAR);
    for (const x of dir === 1 ? [2, 18] : [10, 11, 12, 13]) lpx(x, 32, TEAR_HI);
  } else if (p === 'laugh' && dir === 1) {
    lpx(3, 12, '#fff9c4'); lpx(4, 11, '#fff59d');
  }
  return out;
}
