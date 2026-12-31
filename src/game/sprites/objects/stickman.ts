import { PixelBuf } from '../../pixel';
import { FRAME_W, FRAME_H, type Pose } from '../types';
import type { ObjectDir } from './parts';

const INK = '#1c1c20', PAPER = '#ffffff', RED = '#f0383e', BLUE = '#3fa4ff';
type Pt = readonly [number, number];
interface Limbs { hip?: Pt; l: readonly Pt[]; r: readonly Pt[]; ll: readonly Pt[]; rl: readonly Pt[] } // 골반 · 왼팔 · 오른팔 · 왼다리 · 오른다리 (그림에서 보이는 쪽). 팔은 어깨, 다리는 골반에서 시작한다

const flip = (pts: readonly Pt[]): Pt[] => pts.map(([x, y]) => [22 - x, y]);
const both = (arm: readonly Pt[], leg: readonly Pt[]): Limbs => ({ l: arm, r: flip(arm), ll: leg, rl: flip(leg) });
const swap = (s: Limbs): Limbs => ({ l: flip(s.r), r: flip(s.l), ll: flip(s.rl), rl: flip(s.ll) });

const STAND = both([[7, 23]], [[8, 33]]);
const STEP: Limbs = { l: [[7, 20], [4, 17]], r: [[15, 20], [18, 23]], ll: [[6, 26], [7, 30]], rl: [[14, 33]] };
const PASS = both([[7, 21], [8, 24]], [[10, 33]]);
const SIDE_STAND: Limbs = { l: [[8, 23]], r: [], ll: [[9, 33]], rl: [[13, 33]] };
const SIDE_STEP: Limbs = { hip: [13, 24], l: [[7, 20], [3, 18]], r: [[16, 19], [19, 22]], ll: [[7, 26], [4, 32]], rl: [[17, 28], [22, 28]] };
const SIDE_STEP2: Limbs = { hip: [13, 24], l: [[8, 21], [4, 22]], r: [[16, 20], [20, 18]], ll: [[8, 28], [3, 30]], rl: [[16, 29], [20, 32]] };
const SIDE_PASS: Limbs = { hip: [12, 24], l: [[8, 21], [6, 19]], r: [[14, 21], [12, 23]], ll: [[8, 27], [12, 30]], rl: [[12, 33]] };
const WAVE: Limbs = { l: [[7, 23]], r: [[17, 16], [20, 9]], ll: [[8, 33]], rl: [[14, 33]] };
const DANCE: Limbs = { l: [[6, 20], [2, 16]], r: [[17, 17], [21, 12]], ll: [[10, 33]], rl: [[17, 25], [18, 31]] };
const POSES: Partial<Record<Pose, Limbs>> = {
  jump: { l: [[6, 20], [9, 23]], r: [[18, 15], [20, 6]], ll: [[5, 26], [8, 30]], rl: [[15, 33]] },
  laugh: { l: [[6, 20], [10, 22]], r: [[16, 19], [21, 18]], ll: [[8, 28], [7, 33]], rl: [[15, 33]] },
  yawn: both([[5, 15], [2, 7]], [[9, 33]]),
  angry: both([[5, 20], [3, 14]], [[5, 33]]),
  heart: both([[6, 20], [7, 23]], [[8, 33]]),
};

const HEAD = ['...#####...', '..#ooooo#..', '.#ooooooo#.', '#ooooooooo#', '#ooooooooo#', '#ooooooooo#', '#ooooooooo#', '#ooooooooo#', '.#ooooooo#.', '..#ooooo#..', '...#####...'];

// 막대 인간: 2000년대 초 플래시 만화처럼 동그란 머리에 가는 선 하나로 그린 몸. 눈코입은 일부러 없다. 선이 어두운 바닥에 묻히지 않게 둘레에 흰 종이를 남긴다
export function drawStickMan(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const side = dir === 1, low = pose === 'cry' || pose === 'sleep';
  const top = low ? 13 : 4;
  const line = (from: Pt, pts: readonly Pt[], c = INK): void => {
    let [x0, y0] = from;
    for (const [x1, y1] of pts) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let i = 0; i <= n; i++) b.px(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c);
      [x0, y0] = [x1, y1];
    }
  };
  const pair = (from: Pt, pts: readonly Pt[], c = INK): void => { line(from, pts, c); line(flip([from])[0], flip(pts), c); };

  if (low) {
    // 주저앉아 다리를 뻗는다. 잘 때는 팔을 늘어뜨린다
    line([11, 24], [[11, 30]]);
    pair([11, 26], pose === 'cry' ? [[7, 29]] : [[8, 28], [7, 31]]);
    pair([11, 30], [[pose === 'cry' ? 3 : 5, 33]]);
  } else {
    const s = POSES[pose]
      ?? (pose === 'wave' ? (side ? swap(WAVE) : WAVE)
        : pose === 'dance' ? (side ? swap(DANCE) : DANCE)
          : side ? [SIDE_STAND, SIDE_STEP, SIDE_PASS, SIDE_STEP2][frame]
            : [STAND, STEP, PASS, swap(STEP)][frame]);
    const hip = s.hip ?? [11, 24];
    line([11, 15], [[11, 17], hip]);
    line([11, 17], s.l); line([11, 17], s.r);
    line(hip, s.ll); line(hip, s.rl);
    if (pose === 'jump' || pose === 'angry') for (const arm of [s.l, s.r]) { const [x, y] = arm[arm.length - 1]; b.rect(x - (x > 11 ? 1 : 0), y, 2, 2, INK); } // 주먹
  }

  HEAD.forEach((r, y) => [...r].forEach((c, x) => { if (c !== '.') b.px(6 + x, top + y, c === '#' ? INK : pose === 'angry' ? '#ff9c94' : PAPER); }));

  if (pose === 'heart' && dir !== 3) [[19, 8, 3], [19, 12, 3], [20, 7, 9], [21, 7, 9], [22, 8, 7], [23, 9, 5], [24, 10, 3], [25, 11, 1]].forEach(([y, x, w]) => b.hline(x, y, w, RED));
  if (pose === 'cry') {
    // 분수처럼 뿜는 눈물
    pair([6, 16], [[4, 13], [2, 15], [1, 19], [1, 26]], BLUE);
  }
  return b.outline(PAPER);
}
