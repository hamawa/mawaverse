import { PixelBuf, shade } from '../pixel';
import { drawEyes } from './face';
import { FRAME_W, FRAME_H, type CreatureParams, type Pose } from './types';
import type { Dir } from '../../shared/types';

// 비인간 캐릭터 (동물/외계인/로봇/슬라임 등). 2등신 치비 스타일.
export function drawCreature(p: CreatureParams, dir: Dir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const d: Dir = dir === 2 ? 1 : dir;
  const side = d === 1, back = d === 3, front = d === 0;
  frame = frame & 3;
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const bob = step !== 0 ? -1 : 0;
  const jump = pose === 'jump';
  const { c1, c2, c3 } = p;
  const c1d = shade(c1, -0.25);
  const c1l = shade(c1, 0.25);
  const sp = p.species;
  const hy = 3 + bob;          // 머리 윗부분
  const by = 19 + bob;         // 몸통 윗부분
  const noFeet = sp === 'slime' || sp === 'ghost' || sp === 'octopus';

  const feet = (color: string, w = 3) => {
    if (noFeet) return;
    const lift = (s: number) => (jump ? 3 : s ? 2 : 0);
    const ly = 31 + bob;
    if (!side) { b.rect(8, ly - lift(step === 1 ? 1 : 0), w, 3, color); b.rect(13, ly - lift(step === -1 ? 1 : 0), w, 3, color); }
    else { b.rect(step === 1 ? 7 : 9, ly - (jump ? 3 : 0), w, 3, color); b.rect(step === -1 ? 14 : 12, ly - (jump ? 3 : 0), w, 3, color); }
  };
  const eyes = (lx: number, y: number, rx: number, eye = p.eye, white = '#ffffff') => {
    if (back) return;
    if (side) drawEyes(b, lx - 1, y, -1, eye, pose, false, white);
    else drawEyes(b, lx, y, rx, eye, pose, false, white);
  };
  const mouth = (x: number, y: number, color: string) => {
    if (back) return;
    if (pose === 'laugh') { b.rect(x - 1, y, 4, 2, color); b.px(x, y + 1, '#e86a6a'); }
    else if (pose === 'yawn') b.rect(x, y, 2, 3, color);
    else if (pose === 'angry' || pose === 'cry') { b.px(x - 1, y + 1, color); b.px(x, y, color); b.px(x + 1, y, color); b.px(x + 2, y + 1, color); }
    else b.hline(side ? x - 2 : x, y, 2, color);
  };
  const blush = (y: number) => { if (front) { b.px(7, y, '#f7a1a1'); b.px(16, y, '#f7a1a1'); } else if (side) b.px(6, y, '#f7a1a1'); };
  const earTri = (cx: number, top: number, h: number, color: string, inner?: string) => {
    for (let j = 0; j < h; j++) b.hline(cx - j, top + j, 2 * j + 1, color);
    if (inner) for (let j = 1; j < h - 1; j++) b.hline(cx - j + 1, top + j + 1, 2 * j - 1, inner);
  };
  const tail = (color: string, tip?: string) => {
    if (side) { b.rect(19, 24 + bob, 3, 2, color); b.rect(21, 20 + bob, 2, 5, color); if (tip) b.rect(21, 20 + bob, 2, 2, tip); }
    if (back) { b.rect(11, 28 + bob, 2, 5, color); b.rect(12, 26 + bob, 2, 3, color); if (tip) b.rect(12, 26 + bob, 2, 2, tip); }
  };
  // 달걀 한 덩어리 (2026-11-18): 가장 넓은 줄(cy)에서 위쪽은 길게, 아래쪽은 짧게 좁아지는 매끈한 곡선 하나. 가운데는 눈·입과 같은 11|12 칸 사이
  const egg = (cy: number, rx: number, up: number, down: number, color: string) => {
    for (let y = cy - up + 1; y < cy + down; y++) {
      const t = (y - cy) / (y < cy ? up : down);
      const half = Math.max(1, Math.round(rx * Math.sqrt(1 - t * t)));
      b.hline(12 - half, y, half * 2, color);
    }
  };
  // ---- 음식·술 둘째 묶음(2026-12-03)에서 쓰는 도구 ----
  // 눈·입·볼을 한 번에 (입은 눈 4줄 아래, 볼은 2줄 아래)
  const face = (y: number, mc: string) => { eyes(9, y, 14, '#222'); mouth(11, y + 4, mc); blush(y + 2); };
  // 가운데(11|12 사이)를 기준으로 좌우 대칭인 한 줄
  const row = (y: number, half: number, color: string) => b.hline(12 - half, y, half * 2, color);
  const dots = (pts: number[][], color: string) => { for (const [x, y] of pts) b.px(x, y, color); };
  // 이미 칠한 칸에만 타원 모양으로 덧칠한다 (과일의 붉은 빛·윤기. 몸 밖으로 번지지 않게)
  const tint = (cx: number, cy: number, rx: number, ry: number, color: string) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1 && b.get(x, y)) b.px(x, y, color);
    }
  };
  const headBody = (headColor = c1, bodyColor = c1) => {
    b.ellipse(12, by + 6, 7, 6, bodyColor);
    b.circle(12, hy + 8, 8, headColor);
  };

  let cheek = hy + 9; // 하트 포즈의 붉은 볼이 오는 줄 (얼굴이 다른 높이에 있는 종은 제 줄로 바꾼다)
  switch (sp) {
    case 'cat': {
      headBody(); feet(c1);
      earTri(6, hy - 1, 4, c1, c2); earTri(18, hy - 1, 4, c1, c2);
      if (!back) { b.hline(10, hy + 2, 4, c3); b.hline(9, hy + 4, 2, c3); b.hline(13, hy + 4, 2, c3); }
      eyes(9, hy + 7, 14);
      if (!back) { b.px(12, hy + 10, '#f29a9a'); mouth(11, hy + 11, c1d); if (front) { b.hline(2, hy + 10, 3, c3); b.hline(19, hy + 10, 3, c3); } }
      if (front) b.ellipse(12, by + 8, 4, 3, c2);
      tail(c1, c2);
      break;
    }
    case 'dog': {
      headBody(); feet(c1);
      b.rrect(2, hy + 4, 3, 8, 1, c2); b.rrect(19, hy + 4, 3, 8, 1, c2);
      if (!back) { b.ellipse(12, hy + 11, 4, 2.5, c2); b.rect(11, hy + 10, 2, 1, '#222'); b.px(12, hy + 13, '#f66'); }
      eyes(9, hy + 7, 14);
      if (front) b.ellipse(12, by + 8, 4, 3, c2);
      tail(c1);
      break;
    }
    case 'rabbit': {
      headBody(); feet(c1);
      b.rrect(7, hy - 3, 3, 7, 1, c1); b.rect(8, hy - 2, 1, 5, c2);
      b.rrect(14, hy - 3, 3, 7, 1, c1); b.rect(15, hy - 2, 1, 5, c2);
      eyes(9, hy + 7, 14);
      if (!back) { b.px(12, hy + 10, '#f29a9a'); b.rect(11, hy + 12, 2, 1, '#fff'); }
      blush(hy + 9);
      if (front) b.ellipse(12, by + 8, 4, 3, c2);
      if (back) b.circle(12, by + 9, 2, '#fff');
      break;
    }
    case 'bear': {
      headBody(); feet(c1);
      b.circle(6, hy + 1, 2.5, c1); b.circle(18, hy + 1, 2.5, c1); b.px(6, hy + 1, c2); b.px(18, hy + 1, c2);
      if (!back) { b.ellipse(12, hy + 11, 3.5, 2.5, c2); b.rect(11, hy + 10, 2, 1, '#222'); }
      eyes(9, hy + 7, 14);
      if (front) b.ellipse(12, by + 8, 4, 3, c2);
      break;
    }
    case 'panda': {
      headBody(); feet(c2);
      b.circle(6, hy + 1, 2.5, c2); b.circle(18, hy + 1, 2.5, c2);
      if (!back) { b.ellipse(9, hy + 8, 2.5, 2.5, c2); b.ellipse(15, hy + 8, 2.5, 2.5, c2); }
      eyes(9, hy + 7, 14, '#111', '#fff');
      if (!back) { b.rect(11, hy + 11, 2, 1, '#222'); }
      b.rect(5, by + 3, 3, 6, c2); b.rect(16, by + 3, 3, 6, c2);
      break;
    }
    case 'fox': {
      headBody(); feet(c3);
      earTri(6, hy - 2, 5, c1, c3); earTri(18, hy - 2, 5, c1, c3);
      if (!back) { b.ellipse(12, hy + 11, 4, 3, c2); b.rect(11, hy + 10, 2, 1, '#222'); b.px(6, hy + 9, c2); b.px(18, hy + 9, c2); }
      eyes(9, hy + 7, 14);
      if (front) b.ellipse(12, by + 8, 4, 3, c2);
      if (side) { b.ellipse(20, by + 7, 3, 3, c1); b.rect(21, by + 4, 3, 3, c2); }
      if (back) { b.ellipse(12, by + 9, 3, 4, c1); b.rect(11, by + 10, 3, 2, c2); }
      break;
    }
    case 'pig': {
      headBody(); feet(c1d);
      earTri(6, hy, 3, c1); earTri(18, hy, 3, c1);
      if (!back) { b.rect(10, hy + 9, 5, 3, c2); b.px(11, hy + 10, c3); b.px(13, hy + 10, c3); }
      eyes(9, hy + 6, 14);
      blush(hy + 8);
      if (back) { b.px(13, by + 8, c1d); b.px(14, by + 7, c1d); b.px(14, by + 9, c1d); }
      break;
    }
    case 'frog': {
      headBody(); feet(c1);
      b.circle(8, hy + 1, 2.5, c1); b.circle(16, hy + 1, 2.5, c1);
      if (!back) { b.rect(7, hy, 3, 2, '#fff'); b.rect(15, hy, 3, 2, '#fff'); b.px(8, hy, '#111'); b.px(16, hy, '#111'); }
      if (!back) { b.hline(8, hy + 11, 8, c1d); b.px(7, hy + 10, c1d); b.px(16, hy + 10, c1d); }
      if (front) b.ellipse(12, by + 8, 5, 4, c2);
      blush(hy + 9);
      break;
    }
    case 'duck': {
      headBody(); feet(c2);
      if (!back) { b.rect(9, hy + 9, 6, 3, c2); b.hline(9, hy + 10, 6, shade(c2, -0.3)); }
      eyes(9, hy + 6, 14);
      b.ellipse(5, by + 6, 2, 4, c1d); b.ellipse(19, by + 6, 2, 4, c1d);
      if (!back) b.px(12, hy + 1, c1d);
      break;
    }
    case 'penguin': {
      headBody(); feet(c3);
      if (!back) { b.ellipse(12, hy + 9, 5, 4.5, c2); b.rect(11, hy + 10, 2, 2, c3); }
      eyes(9, hy + 7, 14, '#111');
      if (front) b.ellipse(12, by + 6, 5, 5, c2);
      b.rect(4, by + 2, 2, 8, c1); b.rect(18, by + 2, 2, 8, c1);
      break;
    }
    case 'owl': {
      headBody(); feet(c3);
      earTri(6, hy - 1, 3, c1); earTri(18, hy - 1, 3, c1);
      if (!back) { b.circle(9, hy + 8, 3, c2); b.circle(15, hy + 8, 3, c2); }
      eyes(8, hy + 7, 14, '#222');
      if (!back) { b.px(12, hy + 10, c3); b.px(12, hy + 11, c3); }
      if (front) { b.ellipse(12, by + 7, 4, 4, c2); b.px(11, by + 6, c1d); b.px(13, by + 6, c1d); b.px(12, by + 9, c1d); }
      b.ellipse(5, by + 6, 2, 4, c1d); b.ellipse(19, by + 6, 2, 4, c1d);
      break;
    }
    case 'slime': {
      const squash = step !== 0 ? 1 : 0;
      b.ellipse(12, 23, 10 + squash, 9 - squash, c1);
      b.ellipse(12, 18 + squash, 7, 5, c1);
      b.px(7, 16, c1l); b.px(8, 15, c1l); b.px(7, 17, c1l);
      eyes(9, 20, 14, '#222');
      mouth(11, 24, c1d);
      blush(23);
      break;
    }
    case 'ghost': {
      const fy = 6 + (frame === 1 || frame === 2 ? -1 : 0);
      b.rrect(4, fy, 16, 22, 6, c1);
      for (let x = 4; x < 20; x += 4) { b.rect(x, fy + 21, 2, 2, c1); b.rect(x + 2, fy + 20, 2, 1, c1); }
      b.rect(4, fy + 22, 16, 1, null); for (let x = 4; x < 20; x += 4) b.rect(x, fy + 22, 2, 1, c1);
      if (!back) { b.ellipse(9, fy + 9, 1.5, 2, '#222'); b.ellipse(15, fy + 9, 1.5, 2, '#222'); if (pose !== 'sleep') { b.px(9, fy + 8, '#fff'); b.px(15, fy + 8, '#fff'); } b.rect(11, fy + 13, 2, 2, c2); }
      if (side) { b.rect(8, fy + 6, 4, 4, c1); b.ellipse(7, fy + 9, 1.5, 2, '#222'); }
      blush(fy + 12);
      break;
    }
    case 'robot': {
      b.rect(5, hy + 1, 14, 11, c1); b.rect(6, hy + 1, 12, 1, c1l);
      b.vline(12, hy - 2, 3, c3); b.px(12, hy - 3, '#f55');
      if (!back) { b.rect(7, hy + 5, 10, 3, c2); b.px(8, hy + 6, '#fff'); b.px(15, hy + 6, '#fff'); if (pose === 'sleep') { b.rect(7, hy + 5, 10, 3, shade(c2, -0.4)); } b.rect(10, hy + 9, 4, 1, c3); }
      else { b.rect(7, hy + 4, 10, 5, c1d); }
      b.rect(6, by - 1, 12, 12, c1); b.rect(7, by - 1, 10, 1, c1l);
      if (!back) { b.rect(8, by + 2, 8, 5, c2); b.px(9, by + 3, '#f55'); b.px(11, by + 3, '#5f5'); b.px(13, by + 3, '#55f'); b.rect(9, by + 5, 6, 1, c1d); }
      b.rect(3, by, 3, 7, c3); b.rect(18, by, 3, 7, c3);
      feet(c3, 4);
      break;
    }
    case 'alien': {
      b.ellipse(12, by + 6, 5, 6, c1);
      b.ellipse(12, hy + 7, 9, 8, c1);
      b.vline(12, hy - 3, 3, c1); b.circle(12, hy - 4, 1, c2);
      if (!back) {
        b.ellipse(9, hy + 8, 2.5, 3.5, '#111'); b.ellipse(15, hy + 8, 2.5, 3.5, '#111');
        if (pose !== 'sleep') { b.px(8, hy + 6, '#fff'); b.px(14, hy + 6, '#fff'); } else { b.ellipse(9, hy + 8, 2.5, 3.5, c1d); b.ellipse(15, hy + 8, 2.5, 3.5, c1d); b.hline(7, hy + 9, 5, '#111'); b.hline(13, hy + 9, 5, '#111'); }
        mouth(11, hy + 13, c1d);
      }
      feet(c1);
      break;
    }
    case 'mushroom': {
      b.rrect(7, hy + 8, 10, 18, 3, c3);
      b.ellipse(12, hy + 5, 11, 6, c1); b.ellipse(12, hy + 3, 9, 4, c1l);
      b.circle(7, hy + 4, 1.5, c2); b.circle(15, hy + 2, 1.5, c2); b.circle(12, hy + 8, 1.5, c2); b.circle(19, hy + 6, 1, c2);
      eyes(9, hy + 14, 14, '#222');
      mouth(11, hy + 18, shade(c3, -0.3));
      blush(hy + 16);
      feet(shade(c3, -0.2));
      break;
    }
    case 'octopus': {
      b.ellipse(12, 14, 9, 9, c1);
      for (const [x, y] of [[5, 27], [10, 29], [14, 29], [19, 27]]) { b.ellipse(x, y + (step && (x < 12) ? 1 : 0), 2.5, 4, c1); b.px(x, y + 2, c2); }
      b.rect(5, 20, 14, 6, c1);
      eyes(9, 12, 14, '#222');
      mouth(11, 17, c1d);
      blush(15);
      break;
    }
    case 'dragon': {
      headBody(); feet(c3);
      b.rect(6, hy - 2, 2, 4, c3); b.rect(16, hy - 2, 2, 4, c3); b.px(6, hy - 3, c3); b.px(17, hy - 3, c3);
      if (!back) { b.rect(9, hy + 9, 6, 3, c2); b.px(10, hy + 10, c1d); b.px(13, hy + 10, c1d); }
      eyes(9, hy + 6, 14);
      if (front) b.ellipse(12, by + 7, 4, 4, c2);
      if (side) { b.rect(16, by - 2, 6, 2, c1d); b.rect(18, by - 4, 4, 3, c1d); b.rect(20, by - 6, 2, 2, c1d); }
      if (back) { for (let y = hy + 4; y < by + 8; y += 3) b.rect(11, y, 2, 2, c3); b.rect(2, by - 2, 6, 3, c1d); b.rect(16, by - 2, 6, 3, c1d); b.rect(1, by - 5, 3, 4, c1d); b.rect(20, by - 5, 3, 4, c1d); }
      tail(c1, c3);
      break;
    }
    case 'bat': {
      headBody(); feet(c3);
      earTri(6, hy - 2, 5, c1, c2); earTri(18, hy - 2, 5, c1, c2);
      eyes(9, hy + 7, 14, c2, '#fff');
      if (!back) { b.px(10, hy + 11, '#fff'); b.px(14, hy + 11, '#fff'); mouth(11, hy + 11, c1d); }
      for (let j = 0; j < 6; j++) { b.hline(1 + (j % 2), by + 1 + j, 5 - Math.floor(j / 3), c1d); b.hline(18 + Math.floor(j / 3), by + 1 + j, 5 - Math.floor(j / 3), c1d); }
      break;
    }
    case 'cactus': {
      b.rrect(7, hy + 3, 10, 26, 4, c1);
      b.rect(3, hy + 9, 4, 3, c1); b.rrect(2, hy + 4, 3, 7, 1, c1);
      b.rect(17, hy + 13, 4, 3, c1); b.rrect(19, hy + 8, 3, 7, 1, c1);
      for (const [x, y] of [[8, hy + 6], [15, hy + 9], [9, hy + 15], [14, hy + 20], [10, hy + 24], [3, hy + 6], [20, hy + 10]]) b.px(x, y, c3);
      b.px(12, hy + 1, c2); b.px(11, hy + 2, c2); b.px(13, hy + 2, c2); b.px(12, hy + 3, c2); b.px(12, hy + 2, '#ffe9a8');
      eyes(9, hy + 11, 14, '#222');
      mouth(11, hy + 15, c1d);
      blush(hy + 13);
      feet(shade(c1, -0.3));
      break;
    }
    // ---- 음식 캐릭터 (2026-11-17 건의 반영). c1 몸 · c2 포인트 · c3 보조. 얼굴은 다른 캐릭터와 같은 높이에 둔다 ----
    case 'shrimpfry': {
      // 새우튀김: 바삭한 튀김옷 몸통 위로 빨간 꼬리가 부채처럼 펴진다
      b.rect(10, hy + 2, 4, 6, c2); b.rect(7, hy - 1, 4, 5, c2); b.rect(13, hy - 1, 4, 5, c2); b.px(8, hy - 2, c2); b.px(15, hy - 2, c2); b.rect(11, hy + 1, 2, 4, shade(c2, -0.25));
      b.rrect(6, hy + 6, 12, 23, 5, c1);
      for (const [x, y] of [[7, hy + 9], [16, hy + 11], [8, hy + 19], [15, hy + 22], [10, hy + 26], [13, hy + 8]]) b.px(x, y, c1l);
      for (const [x, y] of [[9, hy + 22], [15, hy + 17], [7, hy + 14], [14, hy + 26], [16, hy + 8]]) b.px(x, y, c1d);
      b.px(5, hy + 12, c1); b.px(18, hy + 16, c1); b.px(5, hy + 21, c1); b.px(18, hy + 24, c1);
      eyes(9, hy + 13, 14, '#222'); mouth(11, hy + 17, c1d); blush(hy + 15);
      feet(c1d);
      break;
    }
    case 'shrimp': {
      // 새우: 마디가 있는 분홍 몸, 긴 더듬이, 밝은 배
      b.rect(8, hy, 1, 6, c3); b.rect(15, hy, 1, 6, c3); b.px(7, hy - 1, c3); b.px(16, hy - 1, c3);
      b.rrect(6, hy + 5, 12, 24, 6, c1);
      if (front) b.rrect(9, hy + 13, 6, 14, 3, c2);
      for (const y of [hy + 12, hy + 17, hy + 22, hy + 26]) { if (front) { b.hline(6, y, 3, c1d); b.hline(15, y, 3, c1d); } else b.hline(6, y, 12, c1d); }
      if (back || side) { b.rect(back ? 9 : 17, hy + 27, back ? 6 : 4, 3, c3); }
      eyes(9, hy + 9, 14, '#222'); mouth(11, hy + 12, c1d); blush(hy + 11);
      feet(c3, 2);
      break;
    }
    case 'bungeoppang': {
      // 붕어빵: 노릇한 붕어 모양, 아래쪽에 비늘 무늬와 꼬리지느러미, 한쪽에 팥이 살짝 보인다
      b.rect(4, hy + 24, 5, 5, c1); b.rect(15, hy + 24, 5, 5, c1); b.px(4, hy + 24, null); b.px(19, hy + 24, null);
      b.ellipse(12, hy + 14, 8, 12, c1);
      b.rect(11, hy, 2, 3, c1d);
      for (const y of [hy + 17, hy + 20, hy + 23]) for (let x = 7; x <= 15; x += 3) b.hline(x + ((y - hy) % 2), y, 2, c1d);
      b.ellipse(12, hy + 5, 5, 2, c3);
      if (!back) { b.rect(16, hy + 6, 3, 3, c2); b.px(17, hy + 5, c2); }
      eyes(9, hy + 9, 14, '#222'); mouth(11, hy + 13, c1d); blush(hy + 11);
      feet(c1d);
      break;
    }
    case 'onigiri': {
      // 삼각김밥: 흰 밥 삼각형에 김 한 장
      for (let j = 0; j < 23; j++) { const w = Math.min(20, 4 + j); b.hline(12 - Math.floor(w / 2), hy + 5 + j, w, c1); }
      b.hline(4, hy + 28, 16, c1); b.px(2, hy + 27, null); b.px(21, hy + 27, null);
      b.rect(8, hy + 20, 8, 9, c2); b.hline(9, hy + 21, 6, shade(c2, 0.2));
      for (const [x, y] of [[6, hy + 22], [17, hy + 18], [11, hy + 8], [14, hy + 11]]) b.px(x, y, '#e6e3d8');
      eyes(9, hy + 14, 14, '#222'); mouth(11, hy + 17, '#8a8478'); blush(hy + 16);
      feet(c3);
      break;
    }
    case 'mandu': {
      // 만두: 통통한 반달 몸에 위쪽으로 주름이 잡혀 있다
      b.ellipse(12, hy + 18, 10, 10, c1);
      b.ellipse(12, hy + 9, 8, 3, c2);
      for (let x = 5; x <= 18; x += 3) { b.rect(x, hy + 7, 2, 4, c3); b.px(x, hy + 6, c2); }
      b.ellipse(12, hy + 24, 7, 3, c1l);
      eyes(9, hy + 15, 14, '#222'); mouth(11, hy + 19, shade(c3, -0.25)); blush(hy + 17);
      feet(c3);
      break;
    }
    case 'eggfry': {
      // 계란프라이: 울퉁불퉁한 흰자 한가운데 노른자가 얼굴
      b.ellipse(12, hy + 16, 10, 11, c1); b.circle(5, hy + 10, 3, c1); b.circle(19, hy + 21, 3, c1); b.circle(18, hy + 8, 2.5, c1); b.circle(6, hy + 23, 2.5, c1);
      for (const [x, y] of [[3, hy + 9], [21, hy + 22], [4, hy + 25]]) b.px(x, y, c3);
      b.circle(12, hy + 14, 7, c2); b.px(8, hy + 10, '#fff3b0'); b.px(9, hy + 9, '#fff3b0'); b.px(8, hy + 11, '#fff3b0');
      eyes(9, hy + 13, 14, '#222'); mouth(11, hy + 17, shade(c2, -0.35)); blush(hy + 15);
      feet(c3);
      break;
    }
    case 'boiledegg': {
      // 삶은 계란 (2026-11-17 건의 반영): 흰 달걀, 배에 노른자가 비쳐 보인다. c1 흰자 · c2 노른자 · c3 그늘
      // 2026-11-18: 타원 둘을 겹친 몸이 울퉁불퉁해 보여서 매끈한 달걀 한 덩어리로 다시 그렸다 (아래 두 줄만 그늘)
      egg(hy + 19, 9, 13, 10, c3); egg(hy + 19, 9, 13, 8, c1);
      b.px(7, hy + 11, '#ffffff'); b.px(7, hy + 12, '#ffffff'); b.px(8, hy + 10, '#ffffff');
      if (!back) { b.ellipse(11.5, hy + 23.5, 3, 2.5, c2); b.px(10, hy + 22, '#ffe59a'); }
      eyes(9, hy + 13, 14, '#222'); mouth(11, hy + 17, shade(c3, -0.25)); blush(hy + 15);
      feet(shade(c3, -0.15));
      break;
    }
    case 'smokedegg': {
      // 훈제 계란: 갈색으로 익은 달걀, 윤기와 짙은 반점. c1 껍데기 · c2 윤기 · c3 반점·그늘
      egg(hy + 19, 9, 13, 10, c3); egg(hy + 19, 9, 13, 8, c1);
      b.ellipse(7.5, hy + 12, 1, 2.5, c2); b.px(9, hy + 9, c2);
      for (const [x, y] of [[16, hy + 11], [18, hy + 17], [5, hy + 20], [15, hy + 24], [8, hy + 25]]) b.px(x, y, c3);
      eyes(9, hy + 13, 14, '#222'); mouth(11, hy + 17, c3); blush(hy + 15);
      feet(c3);
      break;
    }
    // ---- 음식·술 캐릭터 둘째 묶음 (2026-12-03 저장소 주인 요청). c1 몸 · c2 포인트 · c3 보조. 병·잔에는 상표 글자를 넣지 않는다 ----
    case 'pizza': {
      // 피자 한 조각: 위가 두툼한 테두리, 아래로 좁아지는 치즈와 페퍼로니. 뒤는 노릇한 밑면
      for (let j = 0; j < 22; j++) row(hy + 6 + j, Math.max(2, Math.round(9 - j * 0.36)), back ? shade(c3, 0.3) : c1);
      if (!back) {
        for (const [x, y, r] of [[6, hy + 9.5, 1.5], [17.5, hy + 8.5, 1.5], [12, hy + 19, 1.8]]) b.circle(x, y, r, c2);
        dots([[5, hy + 9], [17, hy + 8], [11, hy + 18]], shade(c2, 0.3));
        dots([[4, hy + 12], [19, hy + 11], [8, hy + 22]], c1l);
      }
      b.rrect(2, hy + 1, 20, 6, 3, c3); b.hline(5, hy + 2, 14, shade(c3, 0.25));
      face(hy + 11, shade(c1, -0.5));
      feet(shade(c3, -0.2));
      break;
    }
    case 'burger': {
      // 햄버거: 깨 뿌린 윗빵에 얼굴, 그 아래 상추·치즈·고기·아랫빵
      b.rrect(3, hy + 22, 18, 6, 2, c1);
      b.rrect(2, hy + 18, 20, 5, 2, c3);
      b.hline(3, hy + 17, 18, '#f7c531'); dots([[4, hy + 18], [5, hy + 18], [5, hy + 19], [16, hy + 18], [16, hy + 19], [17, hy + 18]], '#f7c531');
      b.rect(2, hy + 15, 20, 2, c2); for (let x = 3; x < 21; x += 3) b.px(x, hy + 17, c2);
      for (let y = hy + 4; y <= hy + 14; y++) { const t = (y - hy - 14) / 10; row(y, Math.max(3, Math.round(10 * Math.sqrt(1 - t * t))), c1); }
      dots([[7, hy + 6], [11, hy + 5], [15, hy + 5], [18, hy + 8], [5, hy + 9], [12, hy + 7]], '#fff3d6');
      face(hy + 9, shade(c1, -0.5));
      feet(shade(c3, -0.1));
      break;
    }
    case 'fries': {
      // 감자튀김: 빨간 종이 상자 위로 감자가 삐죽삐죽. 앞면은 가운데가 파여 감자가 보인다
      [hy + 6, hy + 2, hy + 4, hy + 1, hy + 3, hy + 2, hy + 5, hy + 4].forEach((t, i) => { b.rect(4 + i * 2, t, 2, hy + 16 - t, i % 2 ? c1 : shade(c1, -0.12)); b.hline(4 + i * 2, t, 2, c1l); });
      const lip = (x: number) => { const dx = (x - 11.5) / 8; return hy + 12 + (back ? 0 : Math.round(3 * (1 - dx * dx))); };
      for (let y = hy + 12; y <= hy + 27; y++) {
        const half = Math.round(8 - (y - hy - 12) * 2 / 15);
        for (let x = 12 - half; x < 12 + half; x++) if (y >= lip(x)) b.px(x, y, y === lip(x) ? shade(c2, 0.25) : c2);
      }
      face(hy + 18, shade(c2, -0.55));
      feet(shade(c2, -0.35));
      break;
    }
    case 'hotdog': {
      // 핫도그: 갈라진 빵 사이에 소시지, 위에 머스터드. 얼굴은 앞쪽 빵에
      b.rrect(2, hy + 12, 20, 7, 3, shade(c1, -0.08));
      b.rrect(0, hy + 15, 24, 6, 3, c2); b.hline(3, hy + 16, 18, shade(c2, 0.2));
      for (let x = 3; x <= 20; x++) b.px(x, hy + 15 + ((x >> 1) & 1), c3);
      b.rrect(2, hy + 18, 20, 11, 4, c1); b.hline(5, hy + 19, 14, c1l);
      face(hy + 21, shade(c1, -0.5));
      feet(shade(c1, -0.35));
      break;
    }
    case 'avocado': {
      // 반 자른 아보카도: 진한 껍질 테두리, 연두 과육, 갈색 씨. 뒤는 껍질뿐
      egg(hy + 19, 9, 15, 10, c3);
      if (!back) { egg(hy + 19, 8, 14, 9, c2); egg(hy + 19, 7, 13, 8, c1); b.circle(12, hy + 21, 3.5, '#8a5a32'); dots([[10, hy + 20], [11, hy + 19]], '#b98656'); }
      else dots([[8, hy + 10], [15, hy + 13], [7, hy + 19], [16, hy + 22], [11, hy + 25], [12, hy + 15]], shade(c3, 0.2));
      face(hy + 11, shade(c1, -0.55));
      feet(shade(c3, -0.2));
      break;
    }
    case 'chestnut': {
      // 밤: 윤기 나는 갈색에 위가 뾰족하고, 아래는 둥글고 통통한 연한 밑동
      egg(hy + 19, 10, 13, 10, c2);
      egg(hy + 18, 10, 12, 5, c1);
      row(hy + 6, 2, c1); row(hy + 5, 1, c1); row(hy + 4, 1, c2);
      dots([[8, hy + 10], [7, hy + 11], [7, hy + 12], [8, hy + 9]], c1l);
      dots([[5, hy + 24], [9, hy + 26], [14, hy + 25], [18, hy + 23], [12, hy + 27], [16, hy + 27]], c3);
      face(hy + 14, shade(c1, -0.55));
      feet(shade(c1, -0.3));
      break;
    }
    case 'bread': {
      // 식빵 한 장: 봉긋한 윗머리, 갈색 테두리와 하얀 속
      b.rrect(3, hy + 2, 18, 12, 5, c3); b.rect(5, hy + 10, 14, 18, c3);
      b.rrect(4, hy + 3, 16, 10, 4, c1); b.rect(6, hy + 11, 12, 16, c1);
      dots([[8, hy + 6], [15, hy + 7], [12, hy + 22], [8, hy + 24], [16, hy + 20], [13, hy + 5]], shade(c1, -0.08));
      face(hy + 12, shade(c3, -0.25));
      feet(shade(c3, -0.25));
      break;
    }
    case 'croissant': {
      // 크루아상: 가운데가 통통하고 양 끝이 아래로 휘는 초승달. 마디마다 진한 결
      const seg = (cx: number, cy: number, rx: number, ry: number) => { b.ellipse(cx, cy, rx, ry, c3); b.ellipse(cx, cy, rx - 1, ry - 1, c1); b.ellipse(cx, cy - ry * 0.5, Math.max(1, rx * 0.5), 1, c2); };
      seg(2.5, hy + 24.5, 2.2, 3); seg(21.5, hy + 24.5, 2.2, 3);
      seg(6.5, hy + 22, 3.5, 5); seg(17.5, hy + 22, 3.5, 5);
      seg(12, hy + 21.5, 5, 7);
      face(hy + 20, shade(c1, -0.5));
      feet(shade(c3, -0.1));
      break;
    }
    case 'baguette': {
      // 바게트: 종이봉투에 바게트 두 개가 비스듬히 꽂혀 있다 (얼굴은 봉투에). 길이·기울기를 다르게 해서 귀처럼 보이지 않게
      const loaf = (x0: number, y0: number, x1: number, y1: number, cut: number) => {
        for (let i = 0; i <= 24; i++) { const t = i / 24; b.circle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, t < 0.75 ? 2.6 : Math.max(1.2, 2.6 - (t - 0.75) * 6), c1); }
        for (const t of [0.35, 0.55, 0.75]) { const cx = Math.round(x0 + (x1 - x0) * t), cy = Math.round(y0 + (y1 - y0) * t); dots([[cx - 1, cy + cut], [cx, cy], [cx + 1, cy - cut]], c2); }
      };
      loaf(15, hy + 16, 21, hy + 6, -1); loaf(9, hy + 17, 5, hy + 1, 1);
      b.rect(4, hy + 13, 16, 16, c3);
      for (let x = 4; x < 20; x += 2) b.px(x, hy + 13, null);
      b.vline(5, hy + 15, 13, shade(c3, -0.1)); b.vline(18, hy + 15, 13, shade(c3, -0.1)); b.hline(6, hy + 14, 12, shade(c3, 0.2));
      face(hy + 19, shade(c3, -0.5));
      feet(shade(c3, -0.35));
      break;
    }
    case 'onion': {
      // 양파: 넓적하고 둥근 알에 위로 가늘어지는 목과 마른 꼭지, 옅은 세로 결, 아래 잔뿌리
      egg(hy + 20, 10, 11, 9, c1);
      row(hy + 9, 2, c1); row(hy + 8, 1, c1); row(hy + 7, 1, c1); b.rect(11, hy + 4, 2, 3, c3);
      for (let y = hy + 11; y <= hy + 27; y++) {
        const t = (y - hy - 20) / (y < hy + 20 ? 11 : 9), h = 10 * Math.sqrt(1 - t * t);
        for (const f of [0.45, 0.8]) { const k = Math.round(h * f); b.px(12 - k, y, c1d); b.px(11 + k, y, c1d); }
      }
      tint(6.5, hy + 15, 1, 2, c1l);
      dots([[10, hy + 28], [11, hy + 28], [12, hy + 28], [13, hy + 28]], c2);
      face(hy + 16, shade(c1, -0.55));
      feet(shade(c1, -0.3));
      break;
    }
    case 'garlic': {
      // 마늘: 쪽이 볼록볼록 나뉜 흰 통마늘, 짧은 줄기 끝, 납작한 밑동과 잔뿌리, 쪽 아래쪽이 보랏빛
      b.rect(11, hy + 5, 2, 6, c1); b.px(11, hy + 5, c3); b.vline(12, hy + 6, 4, c3); row(hy + 10, 2, c1);
      const clove = (cx: number, cy: number, rx: number, ry: number) => { b.ellipse(cx, cy, rx, ry, c3); b.ellipse(cx, cy, rx - 1, ry - 1, c1); tint(cx, cy + ry * 0.55, rx - 1, ry * 0.3, c2); };
      clove(3.5, hy + 21, 2.5, 5.5); clove(20.5, hy + 21, 2.5, 5.5);
      clove(7, hy + 20, 4, 7.5); clove(17, hy + 20, 4, 7.5);
      clove(12, hy + 19, 5, 8.5);
      for (let x = 2; x < 22; x++) if (b.get(x, hy + 28)) b.px(x, hy + 28, null);
      b.hline(6, hy + 27, 12, c3); dots([[9, hy + 28], [11, hy + 28], [13, hy + 28], [15, hy + 28]], c3);
      face(hy + 16, shade(c3, -0.45));
      feet(shade(c3, -0.25));
      break;
    }
    case 'peanut': {
      // 땅콩 (껍질째): 위아래 두 덩이가 잘록하게 이어지고 그물 무늬. 위 덩이가 얼굴
      b.circle(12, hy + 21, 7.5, c1); b.circle(12, hy + 9, 6.5, c1);
      for (let y = hy + 3; y <= hy + 28; y++) for (let x = 4; x < 21; x++) {
        if (b.get(x, y) !== c1 || (x >= 8 && x <= 16 && y >= hy + 7 && y <= hy + 12)) continue;
        if ((x * 3 + y * 2) % 7 === 0) b.px(x, y, c3);
      }
      face(hy + 8, shade(c1, -0.5));
      feet(shade(c1, -0.3));
      break;
    }
    case 'broccoli': {
      // 브로콜리: 몽글몽글한 초록 송이와 연둣빛 줄기 (얼굴은 줄기에)
      b.rrect(7, hy + 13, 10, 16, 3, c2);
      for (const [x, y, r] of [[6, hy + 8, 4], [18, hy + 8, 4], [12, hy + 5, 5], [8.5, hy + 11, 3.5], [15.5, hy + 11, 3.5], [8, hy + 4, 3.5], [16, hy + 4, 3.5]]) b.circle(x, y, r, c1);
      dots([[5, hy + 6], [9, hy + 2], [13, hy + 3], [17, hy + 5], [11, hy + 8], [20, hy + 8]], c1l);
      dots([[7, hy + 9], [12, hy + 11], [16, hy + 9], [4, hy + 10], [19, hy + 11]], c1d);
      face(hy + 17, shade(c2, -0.55));
      feet(shade(c2, -0.3));
      break;
    }
    case 'eggplant': {
      // 가지: 아래가 통통한 보라 몸, 위에 초록 꼭지
      b.ellipse(12, hy + 20, 8, 8.5, c1); b.ellipse(12, hy + 11, 5.5, 7, c1);
      tint(6.5, hy + 21, 0.8, 3.5, c1l);
      b.rrect(8, hy + 3, 8, 4, 2, c2); dots([[7, hy + 6], [7, hy + 7], [16, hy + 6], [16, hy + 7], [10, hy + 7], [13, hy + 7]], c2); b.rect(11, hy, 2, 4, shade(c2, -0.2));
      face(hy + 15, '#2a1640');
      feet(shade(c1, -0.35));
      break;
    }
    case 'tomato': {
      // 토마토: 동그란 빨간 몸에 초록 별 꼭지
      b.ellipse(12, hy + 18, 10, 9.5, c1);
      tint(7, hy + 13, 1.3, 1.6, c1l);
      b.rect(11, hy + 5, 2, 4, shade(c2, -0.15));
      dots([[7, hy + 10], [8, hy + 10], [9, hy + 9], [10, hy + 9], [13, hy + 9], [14, hy + 9], [15, hy + 10], [16, hy + 10], [11, hy + 10], [12, hy + 10], [11, hy + 11], [9, hy + 8], [14, hy + 8]], c2);
      face(hy + 16, shade(c1, -0.55));
      feet(shade(c1, -0.35));
      break;
    }
    case 'apple': {
      // 사과 (풋사과는 빛깔만 다르다): 위가 살짝 파인 둥근 몸, 꼭지와 잎
      b.circle(8, hy + 14, 6, c1); b.circle(16, hy + 14, 6, c1); b.ellipse(12, hy + 19, 9.5, 9, c1);
      tint(6, hy + 13, 1.3, 1.8, c1l);
      b.rect(11, hy + 5, 2, 5, c3); b.ellipse(15, hy + 5, 2.5, 1.3, c2);
      face(hy + 16, shade(c1, -0.55));
      feet(shade(c1, -0.35));
      break;
    }
    case 'beer': {
      // 생맥주 잔: 노란 맥주에 넘치는 거품, 유리 손잡이 (뒤를 보면 손잡이가 반대쪽)
      const hx = back ? 1 : 18;
      b.rrect(hx, hy + 12, 5, 11, 2, c3); b.rect(back ? hx + 2 : hx + 1, hy + 14, 2, 7, null);
      b.rrect(5, hy + 8, 14, 21, 2, c1);
      b.vline(back ? 17 : 6, hy + 12, 14, c1l);
      dots([[9, hy + 24], [15, hy + 22], [12, hy + 26], [16, hy + 25], [8, hy + 20]], c1l);
      b.rect(4, hy + 6, 16, 4, c2); b.circle(7, hy + 5, 3, c2); b.circle(12, hy + 4, 3.5, c2); b.circle(16.5, hy + 5, 3, c2);
      b.rect(6, hy + 10, 2, 2, c2); b.px(6, hy + 12, c2);
      dots([[9, hy + 7], [14, hy + 8], [17, hy + 6]], shade(c2, -0.08));
      face(hy + 15, shade(c1, -0.55));
      feet(shade(c1, -0.35));
      break;
    }
    case 'pear': {
      // 배 (한국 배): 둥글고 누런 껍질에 잔점, 짧은 꼭지와 잎
      b.ellipse(12, hy + 19, 10, 9, c1);
      dots([[6, hy + 14], [9, hy + 12], [17, hy + 13], [5, hy + 20], [18, hy + 19], [7, hy + 25], [12, hy + 26], [16, hy + 25], [14, hy + 12], [4, hy + 17], [19, hy + 22]], c3);
      tint(6.5, hy + 14, 1.2, 1.6, c1l);
      b.rect(11, hy + 6, 1, 5, '#6b4423'); b.ellipse(14.5, hy + 7, 2.3, 1.1, c2);
      face(hy + 16, shade(c1, -0.55));
      feet(shade(c1, -0.35));
      break;
    }
    case 'peach': {
      // 복숭아: 위가 뾰족한 둥근 몸, 붉게 물든 볼, 골, 잎
      b.ellipse(12, hy + 19, 9.5, 9, c1); row(hy + 9, 2, c1); row(hy + 8, 1, c1);
      tint(16, hy + 22, 7, 7, c2);
      dots([[12, hy + 9], [12, hy + 10], [11, hy + 11], [11, hy + 12]], shade(c1, -0.15));
      b.ellipse(16, hy + 8, 2.5, 1.2, c3); b.px(13, hy + 8, '#6b4423');
      face(hy + 16, shade(c2, -0.5));
      feet(shade(c2, -0.3));
      break;
    }
    case 'pineapple': {
      // 파인애플: 다이아몬드 무늬의 노란 몸에 뾰족한 초록 잎
      b.ellipse(12, hy + 19, 8, 9.5, c1);
      for (let y = hy + 10; y <= hy + 28; y++) for (let x = 4; x <= 20; x++) {
        if (b.get(x, y) !== c1 || (x >= 8 && x <= 16 && y >= hy + 15 && y <= hy + 21)) continue;
        if ((x + y) % 4 === 0 || (x - y + 40) % 4 === 0) b.px(x, y, c3);
      }
      const leaf = (pts: number[][], color: string) => { for (const [x, y] of pts) { b.px(x, y, color); b.px(x + 1, y, color); } };
      leaf([[4, hy + 3], [5, hy + 4], [6, hy + 5], [7, hy + 6], [8, hy + 7], [9, hy + 8]], shade(c2, -0.15));
      leaf([[18, hy + 3], [17, hy + 4], [16, hy + 5], [15, hy + 6], [14, hy + 7], [13, hy + 8]], shade(c2, -0.15));
      leaf([[8, hy], [8, hy + 1], [9, hy + 2], [9, hy + 3], [9, hy + 4], [10, hy + 5], [10, hy + 6], [10, hy + 7]], c2);
      leaf([[14, hy], [14, hy + 1], [13, hy + 2], [13, hy + 3], [13, hy + 4], [12, hy + 5], [12, hy + 6], [12, hy + 7]], c2);
      b.rect(11, hy - 2, 2, 11, shade(c2, 0.15));
      face(hy + 16, shade(c1, -0.55));
      feet(shade(c3, -0.2));
      break;
    }
    case 'banana': {
      // 바나나 한 개: "(" 모양으로 휜 노란 몸, 위는 갈색 꼭지, 아래 끝도 갈색
      const P = [[17, hy + 2], [7, hy + 14], [13, hy + 29]];
      const at = (t: number) => [0, 1].map((k) => (1 - t) * (1 - t) * P[0][k] + 2 * (1 - t) * t * P[1][k] + t * t * P[2][k]);
      for (let i = 0; i <= 40; i++) { const t = i / 40, [x, y] = at(t); b.circle(x, y, 1.3 + 4.2 * Math.sin(Math.PI * t), c1); }
      for (let i = 6; i <= 34; i++) { const t = i / 40, [x, y] = at(t); b.px(Math.round(x - (1.3 + 4.2 * Math.sin(Math.PI * t)) * 0.45), Math.round(y), c1l); }
      b.rect(17, hy, 2, 3, c3); b.px(16, hy + 2, c3);
      const [ex, ey] = at(1); b.px(Math.round(ex), Math.round(ey), c3);
      face(hy + 14, shade(c1, -0.55));
      feet(shade(c1, -0.35));
      break;
    }
    case 'cheese': {
      // 치즈 한 조각 (저장소 주인이 보낸 그림처럼): 낮고 넓은 쐐기. 왼쪽 위는 둥근 껍질, 오른쪽으로 비탈이 내려가 뾰족해진다.
      // 밝은 윗면 · 진한 앞면 · 구멍과 파인 가장자리 (뒤를 보면 좌우가 바뀐다)
      const m = (x: number) => (back ? 23 - x : x);
      const topEdge = (x: number) => Math.round(hy + 16 + (x - 1) * 4 / 21);
      for (let x = 1; x <= 22; x++) {
        for (let y = topEdge(x); y <= Math.round(hy + 26 + (x - 1) * 2 / 21); y++) b.px(m(x), y, c1);
        const dx = (12 - x) / 11;
        const top = x <= 12 ? Math.round(hy + 16 - 5 * Math.sqrt(Math.max(0, 1 - dx * dx))) : Math.round(hy + 11 + (x - 12) * 9 / 10);
        for (let y = top; y < topEdge(x); y++) b.px(m(x), y, c2);
      }
      for (const [x, y, rx, ry] of [[6.5, hy + 14.5, 1.3, 0.7], [13, hy + 14, 1.8, 1]]) b.ellipse(m(x), y, rx, ry, shade(c2, -0.12));
      // 구멍: 크기마다 모서리를 깎은 네모 (작은 원을 그리면 + 모양이 된다)
      for (const [x, y, w, h] of [[3, hy + 21, 2, 2], [6, hy + 17, 2, 2], [16, hy + 23, 4, 4], [8, hy + 25, 2, 1]]) { for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (!(w > 2 && h > 2 && (xx === 0 || xx === w - 1) && (yy === 0 || yy === h - 1))) b.px(m(x + xx), y + yy, c3); }
      // 가장자리가 동그랗게 파인 자리 (앞면 오른쪽 끝, 윗면 비탈)
      for (const [x, y, r] of [[23, hy + 23.5, 1.8], [19, hy + 16.5, 1.4]]) for (let yy = Math.floor(y - r); yy <= Math.ceil(y + r); yy++) for (let xx = Math.floor(x - r); xx <= Math.ceil(x + r); xx++) {
        if ((xx - x) ** 2 + (yy - y) ** 2 <= r * r) b.px(m(xx), yy, null);
      }
      face(hy + 20, shade(c1, -0.55));
      feet(shade(c3, -0.2));
      break;
    }
    case 'soju': {
      // 소주병 (상표 없는 초록 병): 초록 뚜껑, 가는 목, 흰 띠 (얼굴은 띠에)
      b.rect(10, hy - 1, 4, 3, c3); b.hline(10, hy, 4, shade(c3, 0.2));
      b.rect(10, hy + 2, 4, 7, c1); row(hy + 9, 3, c1); row(hy + 10, 4, c1); row(hy + 11, 5, c1);
      b.rrect(6, hy + 12, 12, 17, 2, c1);
      b.vline(8, hy + 13, 14, c1l); b.vline(11, hy + 3, 5, c1l);
      if (back) b.rect(6, hy + 17, 12, 5, c2);
      else { b.rect(6, hy + 16, 12, 8, c2); b.hline(6, hy + 16, 12, shade(c2, -0.12)); b.hline(6, hy + 23, 12, shade(c2, -0.12)); }
      face(hy + 18, '#55705c');
      feet(shade(c1, -0.4));
      break;
    }
    case 'tangerine': {
      // 귤: 위아래가 눌린 동글납작한 몸, 별 모양 초록 꼭지, 껍질의 잔점
      b.ellipse(12, hy + 19, 11, 8.5, c1);
      dots([[4, hy + 16], [3, hy + 20], [6, hy + 24], [10, hy + 26], [15, hy + 25], [19, hy + 23], [20, hy + 18], [18, hy + 14], [8, hy + 13]], shade(c1, -0.12));
      tint(6, hy + 14, 1.8, 1.2, c1l);
      row(hy + 10, 4, c2); row(hy + 11, 2, c2); dots([[7, hy + 11], [16, hy + 11], [9, hy + 12], [14, hy + 12]], c2); b.rect(11, hy + 8, 2, 2, c3);
      face(hy + 16, shade(c1, -0.55));
      feet(shade(c1, -0.3));
      break;
    }
    case 'orange': {
      // 오렌지: 공처럼 동그란 몸, 짧은 꼭지와 큰 잎 하나, 껍질의 잔점
      b.circle(12, hy + 18, 10.5, c1);
      dots([[5, hy + 14], [3, hy + 19], [5, hy + 24], [9, hy + 27], [14, hy + 27], [18, hy + 24], [20, hy + 19], [19, hy + 14], [15, hy + 10]], shade(c1, -0.14));
      tint(7, hy + 12, 1.6, 1.6, c1l);
      b.rect(11, hy + 5, 2, 3, c3); row(hy + 8, 3, shade(c1, -0.12));
      b.hline(14, hy + 3, 4, c2); b.hline(13, hy + 4, 7, c2); b.hline(13, hy + 5, 7, c2); b.hline(14, hy + 6, 5, c2); dots([[14, hy + 5], [15, hy + 5], [16, hy + 4], [17, hy + 4]], shade(c2, 0.3));
      face(hy + 16, shade(c1, -0.55));
      feet(shade(c1, -0.35));
      break;
    }
    case 'hamster': {
      // 2026-11-16 건의 반영. c1 털 · c2 볼주머니·배 · c3 귀 안쪽·발. 볼이 머리보다 살짝 넓어 통통해 보인다
      headBody(); feet(c3);
      b.circle(6, hy + 1, 2, c1); b.circle(18, hy + 1, 2, c1); b.px(6, hy + 1, c3); b.px(18, hy + 1, c3);
      if (front) { b.ellipse(6, hy + 11, 3, 2.5, c2); b.ellipse(18, hy + 11, 3, 2.5, c2); b.ellipse(12, hy + 11, 3, 2, c2); }
      if (side) b.ellipse(7, hy + 11, 4, 2.5, c2);
      eyes(9, hy + 7, 14);
      if (!back) { b.px(side ? 5 : 12, hy + 10, '#f29a9a'); mouth(11, hy + 12, c1d); }
      if (front) b.ellipse(12, by + 8, 4, 3, c2);
      if (side) b.circle(19, by + 9, 1.5, c2);
      if (back) { b.rect(11, hy + 3, 2, 12, c1d); b.rect(11, by + 2, 2, 7, c1d); b.circle(12, by + 10, 1.5, c2); }
      break;
    }
    case 'mole': {
      // 두더지 (2026-12-10 건의 반영). c1 털 · c2 주둥이·배 · c3 코·앞발·발(분홍). 귀가 없고, 주둥이가 앞으로 나왔고, 땅 파는 앞발이 크다 (흰 점은 발톱)
      headBody(); feet(c3);
      const la = step === 1 ? -1 : 0, ra = step === -1 ? -1 : 0; // 걸을 때 앞발이 번갈아 올라간다
      if (front || back) {
        b.rect(3, by + 5 + la, 3, 3, c3); b.rect(18, by + 5 + ra, 3, 3, c3);
        dots([[3, by + 8 + la], [5, by + 8 + la], [18, by + 8 + ra], [20, by + 8 + ra]], '#ffffff');
      }
      if (side) { b.rect(6, by + 5 + la, 3, 3, c3); dots([[6, by + 8 + la], [8, by + 8 + la]], '#ffffff'); }
      eyes(9, hy + 6, 14);
      if (front) { b.ellipse(12, hy + 12, 4, 3, c2); b.rect(11, hy + 10, 2, 2, c3); mouth(11, hy + 13, c1d); }
      if (side) { b.ellipse(5, hy + 11, 4, 2.5, c2); b.rect(1, hy + 10, 2, 2, c3); mouth(7, hy + 13, c1d); }
      if (front) b.ellipse(12, by + 8, 4, 3, c2);
      if (side) b.rect(19, by + 9, 3, 1, c3);
      if (back) b.rect(11, by + 11, 2, 3, c3);
      break;
    }
    // ---- 가오리 · 두루미 · 고래 (2026-12-24 저장소 주인 요청). 가운데는 12번 칸이고 좌우로 10칸까지 쓴다 (그 바깥 한 칸은 외곽선) ----
    case 'stingray': {
      // 가오리: 넓은 날개를 펼친 몸. 앞은 하얀 배에 웃는 얼굴과 아가미, 뒤는 점박이 등, 긴 꼬리. 걸을 때 날개를 퍼덕인다. c1 등 · c2 배 · c3 아가미·입
      feet(c1d);
      const top = [3, 3, 4, 4, 5, 6, 7, 9, 10, 11, 12], low = [27, 27, 27, 27, 25, 23, 21, 20, 18, 17, 14]; // 가운데에서 k 칸 떨어진 세로줄의 위·아래 끝
      const flap = (k: number) => (step ? (k >= 9 ? -3 : k >= 7 ? -2 : k >= 5 ? -1 : 0) : 0);
      const tail = (pts: number[][]) => dots(pts.map(([x, y]) => [x, hy + y]), c1);
      if (!side) {
        for (let k = 0; k <= 10; k++) for (const x of k ? [12 - k, 12 + k] : [12]) {
          for (let y = top[k]; y <= low[k]; y++) b.px(x, hy + y + flap(k), c1);
          if (front && k <= 8) for (let y = top[k] + (k < 7 ? 4 : 3); y <= low[k] - 2; y++) b.px(x, hy + y + flap(k), c2);
        }
        if (front) { tail([[16, 27], [17, 27], [18, 27], [19, 26], [20, 25], [21, 24], [21, 23], [21, 22]]); for (const y of [19, 21, 23]) { b.hline(8, hy + y, 2, c3); b.hline(15, hy + y, 2, c3); } }
        else {
          for (const [x, y] of [[8, 11], [15, 11], [5, 13], [18, 13], [8, 16], [15, 16], [9, 21], [14, 21]]) b.rect(x, hy + y, 2, 1, c1l);
          b.vline(12, hy + 8, 12, c1d);
          tail([[8, 27], [7, 27], [6, 27], [5, 26], [4, 25], [3, 24], [3, 23], [3, 22]]);
        }
      } else {
        // 옆: 왼쪽은 하얀 배와 얼굴, 이쪽 날개는 망토처럼 뒤로 뻗는다
        for (let k = 0; k <= 10; k++) for (let y = top[k]; y <= low[k]; y++) b.px(10 + k, hy + y + flap(k), k >= 3 && y > 11 + k * 0.4 ? c1d : c1);
        for (const [x, t, l] of [[9, 3, 27], [8, 4, 27], [7, 5, 26], [6, 7, 25], [5, 10, 22]]) { b.vline(x, hy + t, l - t + 1, c1); b.vline(x, hy + Math.max(t, 8), Math.min(l, 25) - Math.max(t, 8) + 1, c2); }
        b.vline(10, hy + 9, 14, c2);
        b.rect(12, hy + 8, 2, 1, c1l); b.rect(15, hy + 10 + flap(6), 2, 1, c1l);
        tail([[13, 27], [14, 27], [15, 27], [16, 27], [17, 27], [18, 26], [19, 25], [20, 24], [20, 23], [20, 22]]);
      }
      eyes(side ? 8 : 9, hy + 11, 14, '#222');
      if (front && !['laugh', 'yawn', 'angry', 'cry'].includes(pose)) { b.hline(11, hy + 16, 3, shade(c3, -0.4)); dots([[10, hy + 15], [14, hy + 15]], shade(c3, -0.4)); }
      else mouth(side ? 8 : 11, hy + 15, shade(c3, -0.4));
      cheek = hy + 14; blush(hy + 13);
      break;
    }
    case 'crane': {
      // 두루미: 작은 머리에 빨간 정수리, 긴 부리, 검은 목, 하얀 몸, 검은 꽁지깃, 가늘고 긴 다리. c1 몸 · c2 검은 깃 · c3 정수리
      const leg = '#6d6f7a', beak = '#d0a843', wing = shade(c1, -0.1);
      const la = step === 1 ? 2 : 0, ra = step === -1 ? 2 : 0, up = jump ? 3 : 0;
      if (!side) {
        b.rect(10, hy + 23, 1, 8 - la - up, leg); b.rect(14, hy + 23, 1, 8 - ra - up, leg);
        b.rect(9, hy + 30 - la - up, 3, 1, leg); b.rect(13, hy + 30 - ra - up, 3, 1, leg);
        b.ellipse(12, hy + 20, 7, 5, c1);
        b.ellipse(6, hy + 20, 2, 4, wing); b.ellipse(18, hy + 20, 2, 4, wing);
        b.rect(5, hy + 22, 2, 3, c2); b.rect(18, hy + 22, 2, 3, c2);
        b.rect(11, hy + 10, 3, 7, c2); b.hline(10, hy + 16, 5, c2);
        if (back) { b.rect(12, hy + 10, 1, 5, c1); b.ellipse(12, hy + 23, 4, 3, c2); }
        b.ellipse(12, hy + 5, 6, 5, c1);
        b.hline(10, hy, 5, c3); b.hline(8, hy + 1, 9, c3); b.hline(9, hy + 2, 7, c3);
        if (front) { b.rect(11, hy + 7, 3, 2, beak); b.rect(12, hy + 9, 1, 2, shade(beak, -0.2)); }
      } else {
        const s1 = step === 1 ? -2 : step === -1 ? 2 : 0;
        b.rect(12 + s1, hy + 23, 1, 8 - up, leg); b.rect(14 - s1, hy + 23, 1, 8 - up, leg);
        b.rect(10 + s1, hy + 30 - up, 3, 1, leg); b.rect(12 - s1, hy + 30 - up, 3, 1, leg);
        b.ellipse(13, hy + 20, 7, 5, c1);
        b.ellipse(14, hy + 20, 5, 3, wing);
        b.ellipse(20, hy + 21, 2, 3, c2); b.rect(17, hy + 22, 4, 3, c2);
        b.rect(10, hy + 10, 3, 5, c2); b.rect(9, hy + 14, 4, 3, c2);
        b.ellipse(11, hy + 5, 5, 5, c1);
        b.hline(9, hy, 5, c3); b.hline(8, hy + 1, 7, c3); b.hline(8, hy + 2, 6, c3);
        b.rect(1, hy + 6, 6, 1, beak); b.rect(2, hy + 7, 5, 1, shade(beak, -0.2));
      }
      eyes(9, hy + 4, 14, '#222');
      cheek = side ? -1 : hy + 8; if (front) blush(hy + 7); // 옆은 볼 자리에 부리가 있어 그리지 않는다
      break;
    }
    case 'whale': {
      // 고래: 크고 둥근 몸, 양 끝에 벌어진 작은 눈, 넓은 입 아래로 하얀 배와 세로 주름, 머리 위로 뿜는 물. c1 등 · c2 배 · c3 물
      feet(c1d);
      const u = step ? -1 : 0, sx = side ? 10 : 12; // 걸을 때 물줄기가 출렁인다
      b.rect(sx - 1, hy + 5, 3, 4, c3);
      for (const s of [-1, 1]) { const at = (k: number, y: number, h: number) => b.rect(sx + s * k, hy + y + u, 1, h, c3); at(1, 3, 3); at(2, 2, 2); at(3, 1, 2); at(4, 1, 2); at(5, 2, 2); at(6, 3, 2 + (step ? 1 : 0)); }
      dots([[sx - 3, hy + 1 + u], [sx + 3, hy + 1 + u], [sx, hy + 6]], '#ffffff');
      if (!side) {
        b.ellipse(12, hy + 18.5, 9.5, 10.5, c1);
        if (front) {
          for (let x = 2; x <= 22; x++) { const t = (x - 12) / 10, m = hy + 18 + Math.round(2.4 * (1 - t * t)); for (let y = m; y <= hy + 30; y++) if (b.get(x, y) === c1) b.px(x, y, y === m ? c1d : c2); }
          for (const x of [6, 9, 12, 15, 18]) for (let y = hy + 23; y <= hy + 28; y++) if (b.get(x, y) === c2) b.px(x, y, shade(c2, -0.14));
        } else {
          // 뒤: 위로 말아 올린 꼬리지느러미
          for (const [y, x, w] of [[12, 5, 3], [12, 17, 3], [13, 5, 5], [13, 15, 5], [14, 6, 13], [15, 8, 9], [16, 10, 5]]) b.hline(x, hy + y, w, c1d);
          b.rect(11, hy + 17, 3, 9, c1d);
        }
        tint(7, hy + 11, 2, 1.2, c1l);
        const l = step === 1 ? -1 : 0, r = step === -1 ? -1 : 0;
        b.rect(2, hy + 19 + l, 3, 5, c1d); b.rect(20, hy + 19 + r, 3, 5, c1d);
      } else {
        b.rect(15, hy + 19, 5, 4, c1d); b.rect(18, hy + 16, 3, 5, c1d); b.rect(16, hy + 12, 3, 3, c1d); b.rect(18, hy + 14, 3, 3, c1d); b.rect(20, hy + 12, 3, 3, c1d);
        b.ellipse(9, hy + 18.5, 8, 10.5, c1);
        for (let x = 1; x <= 15; x++) { const m = x <= 8 ? hy + 20 : x === 9 ? hy + 19 : hy + 19 + (x - 9); for (let y = m; y <= hy + 30; y++) if (b.get(x, y) === c1) b.px(x, y, y === m && x <= 9 ? c1d : c2); }
        for (const x of [4, 7]) for (let y = hy + 23; y <= hy + 28; y++) if (b.get(x, y) === c2) b.px(x, y, shade(c2, -0.14));
        b.rect(10, hy + 20, 4, 2, c1d); b.rect(11, hy + 22, 4, 2, c1d); b.rect(12, hy + 24, 3, 1, c1d);
        tint(5, hy + 11, 1.6, 1.1, c1l);
      }
      eyes(6, hy + 14, 17, '#222');
      cheek = hy + 17; blush(hy + 17);
      break;
    }
    case 'bee': {
      // 꿀벌 (2026-12-29 저장소 주인 요청): 둥근 머리에 더듬이 둘, 줄무늬 몸, 투명한 날개, 작은 침. 걸을 때 날개를 퍼덕인다. c1 몸 · c2 날개 · c3 줄무늬·더듬이·발
      const up = step ? -2 : 0, vein = shade(c2, -0.14);
      const wing = (cx: number, cy: number, rx: number, ry: number) => { b.ellipse(cx, cy + up, rx, ry, c2); b.vline(cx, cy + up - 1, 3, vein); };
      const stripes = (x0: number, x1: number) => { for (const y of [by + 4, by + 5, by + 8, by + 9]) for (let x = x0; x <= x1; x++) if (b.get(x, y) === c1) b.px(x, y, c3); };
      const feeler = (x: number, s: number) => { b.px(x, hy + 2, c3); b.px(x + s, hy + 1, c3); b.rect(x + s * 2 - (s < 0 ? 1 : 0), hy - 1, 2, 2, c3); };
      feet(c3);
      if (side) b.rect(19, by + 7, 3, 1, c3);
      if (front) { wing(4, by + 4, 3, 4); wing(19, by + 4, 3, 4); }
      b.ellipse(side ? 13 : 12, by + 6, 6.5, 6, c1);
      stripes(4, 20);
      if (back) { wing(6, by + 5, 3.5, 4.5); wing(17, by + 5, 3.5, 4.5); b.rect(11, by + 12, 2, 2, c3); }
      if (side) { wing(17, by + 3, 4, 3); }
      b.circle(12, hy + 9, 7, c1);
      if (side) { feeler(9, -1); feeler(13, -1); } else { feeler(9, -1); feeler(14, 1); }
      eyes(9, hy + 8, 14, '#222'); mouth(11, hy + 12, c3); blush(hy + 11);
      cheek = hy + 11;
      break;
    }
    default: {
      headBody(); feet(c1); eyes(9, hy + 7, 14); mouth(11, hy + 11, c1d);
    }
  }
  if (pose === 'heart' && !back) blush(cheek);
  return b;
}
