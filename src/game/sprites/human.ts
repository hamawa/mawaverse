import { PixelBuf, shade } from '../pixel';
import { drawEyes } from './face';
import { FRAME_W, FRAME_H, faceOf, type HumanParams, type Pose } from './types';
import type { Dir } from '../../shared/types';

export function drawHuman(p: HumanParams, dir: Dir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const d: Dir = dir === 2 ? 1 : dir; // 오른쪽은 왼쪽을 미러링
  const side = d === 1, back = d === 3, front = d === 0;
  frame = frame & 3;
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const face = faceOf(pose);                 // 눈·입의 표정. 카드 포즈(p…)는 표정과 팔다리가 따로다
  const sit = pose === 'psit';               // 바닥에 앉은 모습: 몸을 5칸 내린다
  const bob = sit ? 5 : step !== 0 ? -1 : 0;
  const jump = pose === 'jump' || pose === 'pjump' || pose === 'pcheer';
  const skinD = shade(p.skin, -0.3);
  const topD = shade(p.topColor, -0.25);
  const topL = shade(p.topColor, 0.2);
  const legsSkin = p.bottom === 1 || p.bottom === 2 || p.bottom === 3 || p.top === 3;
  const legColor = p.top === 6 ? p.topColor2 : p.bottomColor;
  const longSleeve = [2, 4, 5, 8].includes(p.top);
  const noSleeve = p.top === 7 || p.top === 3;

  // ---------- 다리 ----------
  const legY = 25 + bob;
  const drawLeg = (x: number, lift: number, w: number) => {
    const h = 8 - lift;
    if (legsSkin) {
      b.rect(x, legY, w, h, p.skin);
      if (p.bottom === 1) b.rect(x, legY, w, 4, p.bottomColor);
    } else b.rect(x, legY, w, h, legColor);
    b.rect(x, legY + h - 2, w, 3, p.shoe);
  };
  if (sit) {
    // 다리를 앞으로 뻗어 짧게 보인다 (발끝의 높이는 서 있을 때와 같다)
    for (const x of [6, 14]) { b.rect(x, 29, 4, 3, legsSkin ? p.skin : legColor); if (legsSkin && p.bottom === 1) b.rect(x, 29, 4, 2, p.bottomColor); b.rect(x, 31, 4, 3, p.shoe); }
  } else if (!side) {
    const liftL = jump ? 3 : step === 1 || pose === 'pdance' ? 2 : 0;
    const liftR = jump ? 3 : step === -1 ? 2 : 0;
    drawLeg(8, liftL, 3);
    drawLeg(13, liftR, 3);
  } else {
    const ax = step === 1 ? 7 : step === -1 ? 12 : 9;
    const bx = step === 1 ? 13 : step === -1 ? 8 : 12;
    drawLeg(bx, jump ? 3 : 0, 3);
    drawLeg(ax, jump ? 3 : 0, 3);
  }
  // 치마
  if (p.bottom === 2 || p.bottom === 3) {
    const sc = p.bottomColor;
    const sh = sit ? 3 : p.bottom === 2 ? 4 : 7;
    if (!side) { b.rect(7, 24 + bob, 10, sh - 1, sc); b.rect(6, 24 + bob + sh - 2, 12, 2, sc); b.hline(6, 24 + bob + sh - 1, 12, shade(sc, -0.25)); }
    else { b.rect(8, 24 + bob, 8, sh - 1, sc); b.rect(7, 24 + bob + sh - 2, 10, 2, sc); b.hline(7, 24 + bob + sh - 1, 10, shade(sc, -0.25)); }
  }

  // ---------- 몸통 ----------
  const ty = 16 + bob;
  const tx = side ? 8 : 7, tw = side ? 8 : 10;
  if (p.top === 7) { b.rect(tx, ty, tw, 9, p.skin); b.rect(tx + 1, ty, tw - 2, 9, p.topColor); }
  else b.rect(tx, ty, tw, 9, p.topColor);
  switch (p.top) {
    case 1:
      if (!back) { b.px(tx + 2, ty, '#ffffff'); b.px(tx + tw - 3, ty, '#ffffff'); for (let yy = ty + 2; yy < ty + 8; yy += 2) b.px(tx + Math.floor(tw / 2), yy, topD); }
      break;
    case 2:
      b.rect(tx + 1, ty - 2, tw - 2, 3, topD);
      if (front) { b.rect(tx + 2, ty + 5, tw - 4, 3, topD); b.px(tx + 4, ty + 1, '#ffffff'); b.px(tx + 5, ty + 1, '#ffffff'); }
      break;
    case 3: {
      const sh = sit ? 3 : 6;
      if (!side) { b.rect(6, 25 + bob, 12, sh - 1, p.topColor); b.rect(5, 25 + bob + sh - 2, 14, 2, p.topColor); b.hline(5, 25 + bob + sh - 1, 14, topD); b.hline(7, 24 + bob, 10, topD); }
      else { b.rect(7, 25 + bob, 10, sh - 1, p.topColor); b.rect(6, 25 + bob + sh - 2, 12, 2, p.topColor); b.hline(6, 25 + bob + sh - 1, 12, topD); }
      if (front) { b.px(tx + 3, ty + 1, topL); b.px(tx + tw - 4, ty + 1, topL); }
      break;
    }
    case 4:
      if (front) { b.rect(tx + 3, ty, tw - 6, 2, '#ffffff'); b.rect(tx + 4, ty + 2, 2, 5, p.topColor2); b.px(tx + 2, ty + 1, topD); b.px(tx + tw - 3, ty + 1, topD); }
      break;
    case 5:
      b.hline(tx, ty + 2, tw, p.topColor2); b.hline(tx, ty + 5, tw, p.topColor2); b.hline(tx, ty + 8, tw, p.topColor2);
      break;
    case 6:
      if (!back) { b.rect(tx + 2, ty + 2, tw - 4, 7, p.topColor2); b.px(tx + 2, ty, p.topColor2); b.px(tx + 2, ty + 1, p.topColor2); b.px(tx + tw - 3, ty, p.topColor2); b.px(tx + tw - 3, ty + 1, p.topColor2); b.rect(tx + 3, ty + 4, tw - 6, 2, shade(p.topColor2, -0.2)); }
      else b.rect(tx + 1, ty + 2, tw - 2, 7, p.topColor2);
      break;
    case 8:
      if (front) { b.rect(tx + 4, ty, 2, 9, p.topColor2); b.px(tx + 3, ty, topL); b.px(tx + 6, ty, topL); }
      break;
  }

  // ---------- 팔 ----------
  const armSleeve = noSleeve ? 0 : longSleeve ? 7 : 3;
  const drawArm = (x: number, y: number, h: number) => {
    b.rect(x, y, 2, h, p.skin);
    if (armSleeve) b.rect(x, y, 2, Math.min(h, armSleeve), p.topColor);
  };
  // 카드 포즈의 팔: 조각마다 [x, y(몸통 위에서부터), 너비, 높이, 부위]. 부위는 위팔 U(소매가 있으면 옷 빛깔) · 아래팔 F(긴소매만 옷 빛깔) · 손 H(살빛).
  // 그림의 오른쪽 팔로 적고 왼쪽 팔은 좌우를 뒤집는다. 머리 옆으로 올라가는 팔은 머리에서 한 칸 띄우고(외곽선이 그 사이에 들어간다) 머리카락에 덮이지 않게 맨 나중에 그린다
  const late: (() => void)[] = [];
  const segs = (list: readonly Seg[], left: boolean, after = false): void => {
    const go = (): void => { for (const [x, y, w, h, part] of list) b.rect(left ? FRAME_W - x - w : x, ty + y, w, h, part === 'H' ? p.skin : part === 'U' ? (armSleeve ? p.topColor : p.skin) : longSleeve ? p.topColor : p.skin); };
    if (after) late.push(go); else go();
  };
  const armsUp = pose === 'dance';
  if (!side) {
    if (pose === 'pwave') { drawArm(5, ty, 8); segs(ARM_WAVE, false, true); }
    else if (pose === 'pcheer') { segs(ARM_UP, false, true); segs(ARM_UP, true, true); }
    else if (pose === 'pyawn') { drawArm(5, ty, 8); segs(ARM_UP, false, true); }
    else if (pose === 'pv') { drawArm(5, ty, 8); segs(ARM_V, false, true); }
    else if (pose === 'pdance') { segs(ARM_UP, true, true); segs(ARM_SIDE, false); }
    else if (pose === 'pjump') { segs(ARM_OUT, false); segs(ARM_OUT, true); }
    else if (pose === 'phips') { segs(ARM_HIPS, false); segs(ARM_HIPS, true); }
    else if (pose === 'pheart') { segs(ARM_HOLD, false); segs(ARM_HOLD, true); }
    else if (pose === 'pcry') { segs(ARM_FIST, false); segs(ARM_FIST, true); }
    else if (pose === 'plaugh') { segs(ARM_BELLY, false); segs(ARM_BELLY, true); }
    else if (armsUp) { drawArm(4, ty - 6, 8); drawArm(18, ty - 6, 8); }
    else if (pose === 'push') { drawArm(5, ty + 2, 6); drawArm(17, ty + 2, 6); b.rect(5, ty + 7, 2, 2, p.skin); b.rect(17, ty + 7, 2, 2, p.skin); }
    else {
      drawArm(5, ty + step, 8);
      if (pose === 'wave' && front) { b.rect(17, ty - 7, 2, 9, p.skin); if (armSleeve) b.rect(17, ty - 1, 2, Math.min(5, armSleeve), p.topColor); b.rect(17, ty - 8, 2, 1, p.skin); }
      else drawArm(17, ty - step, 8);
      if (pose === 'pback' && back) b.rect(10, ty + 6, 4, 2, p.skin); // 뒷짐
    }
  } else {
    const sleeve = armSleeve ? p.topColor : p.skin;
    if (pose === 'pfish') { b.rect(4, ty + 3, 6, 2, sleeve); b.rect(4, ty + 3, 2, 2, p.skin); }          // 낚싯대를 든 팔 (앞으로)
    else if (pose === 'prun') { b.rect(5, ty + 2, 5, 2, sleeve); b.rect(5, ty + 2, 2, 2, p.skin); b.rect(14, ty + 3, 4, 2, sleeve); b.rect(16, ty + 3, 2, 2, p.skin); } // 앞뒤로 흔드는 팔
    else if (armsUp) drawArm(10, ty - 6, 8);
    else if (pose === 'push') { b.rect(4, ty + 3, 6, 2, p.topColor); b.rect(4, ty + 3, 2, 2, p.skin); }
    else drawArm(10 + (step === 1 ? -1 : step === -1 ? 1 : 0), ty + 1, 7);
  }

  // ---------- 목/머리 ----------
  const hy = 3 + bob;
  b.rect(10, hy + 12, 4, 1, p.skin);
  b.rrect(6, hy, 12, 12, 3, p.skin);
  if (p.hair === 18) { if (side) b.rrect(6, hy + 2, 12, 10, 2, p.skin); else b.rrect(5, hy + 1, 14, 11, 2, p.skin); } // 납작 머리: 얼굴이 네모나다 (앞·뒤는 양옆으로 한 칸씩 넓다)
  b.rect(5, hy + 6, 1, 2, p.skin);
  b.rect(18, hy + 6, 1, 2, p.skin);
  if (front) {
    drawEyes(b, 8, hy + 6, 14, p.eye, face, p.female);
    if (p.acc === 10) tallEyes(b, [8, 14], hy + 5, p.eye, face);
    if (face === 'laugh') { b.rect(10, hy + 9, 4, 2, skinD); b.rect(11, hy + 10, 2, 1, '#e86a6a'); }
    else if (face === 'yawn') { b.rect(11, hy + 9, 2, 3, skinD); }
    else if (face === 'angry' || face === 'cry') { b.px(10, hy + 10, skinD); b.px(11, hy + 9, skinD); b.px(12, hy + 9, skinD); b.px(13, hy + 10, skinD); }
    else if (p.brow) b.hline(11, hy + 10, 2, p.brow); // 눈썹이 두꺼운 얼굴은 입도 또렷한 한 줄
    else { b.px(11, hy + 9, skinD); b.px(12, hy + 9, skinD); }
    if (p.female || face === 'heart') { b.px(7, hy + 8, '#f7a1a1'); b.px(16, hy + 8, '#f7a1a1'); }
    if (p.blush) { b.hline(5, hy + 9, 3, '#f39a94'); b.hline(16, hy + 9, 3, '#f39a94'); }
    if (p.brow) { const an = face === 'angry' ? 1 : 0; b.hline(7, hy + 3 - an, 3 - an, p.brow); b.hline(14 + an, hy + 3 - an, 3 - an, p.brow); if (an) { b.hline(9, hy + 3, 2, p.brow); b.hline(13, hy + 3, 2, p.brow); } }
    if (face === 'heart') { b.px(6, hy + 8, '#f7a1a1'); b.px(17, hy + 8, '#f7a1a1'); }
  } else if (side) {
    drawEyes(b, 7, hy + 6, -1, p.eye, face, p.female);
    if (p.acc === 10) tallEyes(b, [7], hy + 5, p.eye, face);
    b.px(5, hy + 8, p.skin);
    b.px(7, hy + 9, skinD);
    b.rect(15, hy + 6, 2, 2, skinD);
    if (p.female || face === 'heart') b.px(7, hy + 8, '#f7a1a1');
    if (p.blush) b.rect(8, hy + 9, 2, 1, '#f39a94');
    if (p.brow) b.hline(6, hy + 3, 3, p.brow);
  }

  drawHair(b, p, d, hy);
  drawAcc(b, p, d, hy);
  for (const f of late) f();
  return b;
}

// 동그란 안경 속의 눈: 보통 눈(2×2)보다 한 줄 높다. 감은 눈은 그대로 둔다
function tallEyes(b: PixelBuf, xs: number[], y: number, eye: string, face: Pose): void {
  if (face === 'sleep' || face === 'yawn' || face === 'laugh') return;
  for (const x of xs) { b.rect(x, y, 2, 3, eye); b.px(x, y, '#ffffff'); }
}

// 카드 포즈의 팔 조각 (drawHuman 의 segs 가 그린다)
type Seg = readonly [x: number, y: number, w: number, h: number, part: 'U' | 'F' | 'H'];
const ARM_UP: readonly Seg[] = [[17, 0, 3, 2, 'U'], [19, -4, 2, 5, 'U'], [20, -9, 2, 5, 'F'], [20, -11, 3, 2, 'H']];    // 위로 뻗은 팔 (만세·하품·춤)
const ARM_WAVE: readonly Seg[] = [[17, 0, 3, 2, 'U'], [19, -4, 2, 5, 'U'], [20, -9, 2, 5, 'F'], [19, -12, 4, 3, 'H']];  // 손바닥을 펴서 흔드는 팔
const ARM_V: readonly Seg[] = [[17, 1, 4, 2, 'U'], [20, -4, 2, 6, 'F'], [20, -6, 3, 2, 'H'], [20, -8, 1, 2, 'H'], [22, -8, 1, 2, 'H']]; // 얼굴 옆의 브이
const ARM_OUT: readonly Seg[] = [[17, 1, 2, 2, 'U'], [19, 1, 2, 2, 'F'], [21, 1, 2, 2, 'H']];                           // 옆으로 쭉 편 팔 (점프)
const ARM_SIDE: readonly Seg[] = [[17, 1, 2, 3, 'U'], [18, 3, 3, 2, 'F'], [21, 3, 2, 2, 'H']];                          // 비스듬히 내린 팔 (춤)
const ARM_HIPS: readonly Seg[] = [[17, 0, 2, 2, 'U'], [18, 2, 2, 3, 'U'], [17, 5, 2, 2, 'H']];                          // 허리에 올린 손 (화남)
const ARM_HOLD: readonly Seg[] = [[17, 0, 2, 5, 'U'], [15, 4, 3, 2, 'F']];                                              // 가슴 앞에 든 팔 (하트를 든다)
const ARM_FIST: readonly Seg[] = [[17, 0, 2, 4, 'U'], [15, 2, 3, 2, 'F'], [14, 0, 2, 2, 'H']];                          // 가슴에 모은 주먹 (울기)
const ARM_BELLY: readonly Seg[] = [[17, 0, 2, 6, 'U'], [14, 5, 4, 2, 'F'], [13, 5, 2, 2, 'H']];                         // 배를 잡은 손 (웃음)

function drawHair(b: PixelBuf, p: HumanParams, d: Dir, hy: number): void {
  const c = p.hairColor;
  const cd = shade(c, -0.3);
  const side = d === 1, back = d === 3, front = d === 0;
  const cap = () => b.rrect(5, hy - 2, 14, 7, 3, c);
  const backFull = (h: number) => b.rrect(5, hy - 2, 14, h, 3, c);
  const sideBack = (h: number) => b.rect(11, hy + 2, 8, h, c);
  const style = p.hair;
  if (style === 9) return; // 대머리
  if (style === 6) { // 짧은 스포츠
    if (back) b.rrect(6, hy - 1, 12, 9, 3, cd); else b.rrect(6, hy - 1, 12, 5, 3, cd);
    return;
  }
  if (style === 8) { // 모히칸
    b.rect(11, hy - 4, 2, 8, c);
    if (back) b.rect(11, hy - 4, 2, 15, c);
    if (side) b.rect(8, hy - 3, 10, 2, c);
    return;
  }
  if (style === 13) { // 아프로
    b.circle(12, hy + 3, 8, c);
    if (!back) b.rrect(6, hy + 3, 12, 8, 3, p.skin); // 얼굴 다시 노출
    if (back) b.circle(12, hy + 5, 8, c);
    if (side) { b.circle(13, hy + 3, 8, c); b.rrect(6, hy + 4, 8, 7, 2, p.skin); }
    return;
  }
  if (style === 18) { // 납작 머리 (2026-12-29): 얼굴보다 한 칸씩 넓은 네모난 띠. 윗면에 옅은 윤기
    b.rrect(4, hy - 2, 16, 4, 1, c);
    if (back) b.rrect(5, hy, 14, 9, 2, c);
    if (side) b.rrect(12, hy, 7, 8, 1, c);
    b.hline(7, hy - 1, 7, shade(c, 0.16));
    return;
  }
  // 기본 캡
  if (back) backFull(style === 2 || style === 16 || style === 15 ? 21 : style === 3 || style === 17 ? 14 : 11);
  else { cap(); if (side) sideBack(style === 2 || style === 16 ? 16 : style === 3 || style === 17 || style === 15 ? 9 : 5); }
  switch (style) {
    case 0: // 짧은 머리
      if (front) { b.px(5, hy + 5, c); b.px(18, hy + 5, c); }
      break;
    case 1: // 삐죽
      for (const x of [6, 9, 12, 15, 18]) { b.px(x, hy - 3, c); b.px(x, hy - 4, c); }
      break;
    case 2: // 긴 생머리
      if (front) { b.rect(5, hy + 3, 2, 14, c); b.rect(17, hy + 3, 2, 14, c); }
      if (side) { b.rect(10, hy + 2, 9, 16, c); b.rect(5, hy + 3, 1, 4, c); }
      break;
    case 3: // 단발
      if (front) { b.rect(5, hy + 3, 2, 9, c); b.rect(17, hy + 3, 2, 9, c); b.rect(6, hy + 4, 3, 2, c); b.rect(15, hy + 4, 3, 2, c); }
      if (side) { b.rect(5, hy + 3, 1, 6, c); }
      break;
    case 4: // 포니테일
      if (side) { b.rect(18, hy + 2, 3, 3, c); b.rect(19, hy + 4, 3, 10, c); b.vline(20, hy + 5, 8, cd); }
      if (back) { b.rect(10, hy + 6, 4, 12, c); b.vline(11, hy + 8, 9, cd); }
      if (front) { b.px(5, hy + 5, c); b.px(18, hy + 5, c); }
      break;
    case 5: // 올림머리(번)
      b.circle(12, hy - 2, 3, c); b.px(12, hy - 3, cd);
      break;
    case 7: // 곱슬
      for (const [x, y] of [[5, hy + 3], [18, hy + 3], [7, hy - 2], [12, hy - 3], [17, hy - 2]]) b.circle(x, y, 2, c);
      if (!back) { b.px(6, hy + 5, cd); b.px(17, hy + 5, cd); }
      break;
    case 10: // 양갈래
      if (!side) { b.rect(3, hy + 2, 3, 3, c); b.rect(2, hy + 4, 3, 10, c); b.rect(18, hy + 2, 3, 3, c); b.rect(19, hy + 4, 3, 10, c); b.vline(3, hy + 5, 8, cd); b.vline(20, hy + 5, 8, cd); }
      else { b.rect(2, hy + 3, 3, 10, c); b.rect(18, hy + 3, 3, 11, c); }
      break;
    case 11: // 옆가르마 앞머리
      if (front) { b.rect(6, hy + 3, 8, 2, c); b.rect(6, hy + 5, 3, 1, c); }
      if (side) { b.rect(5, hy + 3, 4, 2, c); }
      break;
    case 12: // 가운데 가르마
      if (front) { b.rect(6, hy + 3, 4, 2, c); b.rect(14, hy + 3, 4, 2, c); b.vline(12, hy - 1, 5, cd); }
      if (side) { b.rect(5, hy + 3, 3, 2, c); }
      if (back) b.vline(12, hy - 1, 4, cd);
      break;
    case 14: // 투블럭
      if (front) { b.rect(5, hy + 3, 1, 3, cd); b.rect(18, hy + 3, 1, 3, cd); b.rect(7, hy + 3, 10, 1, c); }
      if (side) { b.rect(11, hy + 2, 8, 6, cd); b.rrect(5, hy - 2, 14, 7, 3, c); }
      break;
    case 15: // 땋은 머리
      if (front) { b.rect(17, hy + 3, 2, 15, c); for (let y = hy + 4; y < hy + 18; y += 2) b.px(17 + (y % 4 === 0 ? 1 : 0), y, cd); }
      if (side) { b.rect(18, hy + 3, 2, 15, c); for (let y = hy + 4; y < hy + 18; y += 2) b.px(18 + (y % 4 === 0 ? 1 : 0), y, cd); }
      if (back) { b.rect(11, hy + 8, 3, 12, c); for (let y = hy + 9; y < hy + 20; y += 2) b.px(11 + (y % 4 === 0 ? 1 : 0), y, cd); }
      break;
    case 16: // 웨이브 긴머리
      if (front) for (let y = hy + 3; y < hy + 18; y++) { b.rect(5 + (y % 2), y, 2, 1, c); b.rect(17 - (y % 2), y, 2, 1, c); }
      if (side) { b.rect(10, hy + 2, 9, 16, c); for (let y = hy + 5; y < hy + 18; y += 2) b.px(18, y, cd); }
      if (back) for (let y = hy + 10; y < hy + 20; y += 2) { b.px(6, y, cd); b.px(17, y, cd); }
      break;
    case 17: // 앞머리 단발
      if (front) { b.rect(6, hy + 3, 12, 2, c); b.rect(5, hy + 3, 2, 9, c); b.rect(17, hy + 3, 2, 9, c); }
      if (side) { b.rect(5, hy + 3, 4, 2, c); b.rect(5, hy + 3, 1, 7, c); }
      break;
  }
}

function drawAcc(b: PixelBuf, p: HumanParams, d: Dir, hy: number): void {
  const c = p.accColor;
  const cd = shade(c, -0.3);
  const side = d === 1, back = d === 3, front = d === 0;
  switch (p.acc) {
    case 1: // 안경
      if (front) { b.hline(7, hy + 5, 4, '#333'); b.hline(13, hy + 5, 4, '#333'); b.px(7, hy + 6, '#333'); b.px(10, hy + 6, '#333'); b.px(13, hy + 6, '#333'); b.px(16, hy + 6, '#333'); b.hline(11, hy + 6, 2, '#333'); }
      if (side) { b.hline(6, hy + 5, 4, '#333'); b.px(6, hy + 6, '#333'); b.px(9, hy + 6, '#333'); b.hline(10, hy + 6, 5, '#333'); }
      break;
    case 2: // 캡모자
      b.rrect(5, hy - 3, 14, 6, 3, c);
      if (front) b.rect(4, hy + 2, 16, 2, cd);
      if (side) b.rect(2, hy + 2, 10, 2, cd);
      if (back) b.px(12, hy - 3, cd);
      break;
    case 3: // 리본
      if (!side) { b.rect(15, hy - 2, 5, 3, c); b.px(17, hy - 1, cd); b.px(14, hy - 1, c); b.px(20, hy - 1, c); }
      else { b.rect(14, hy - 2, 5, 3, c); b.px(16, hy - 1, cd); }
      break;
    case 4: // 비니
      b.rrect(5, hy - 3, 14, 8, 3, c); b.hline(5, hy + 3, 14, cd); b.px(12, hy - 4, cd);
      break;
    case 5: // 헤드폰
      b.hline(6, hy - 3, 12, '#333'); b.px(5, hy - 2, '#333'); b.px(18, hy - 2, '#333');
      if (!side) { b.rect(4, hy + 4, 2, 4, '#333'); b.rect(18, hy + 4, 2, 4, '#333'); b.px(4, hy + 5, '#666'); b.px(19, hy + 5, '#666'); }
      else { b.rect(14, hy + 4, 3, 4, '#333'); b.px(15, hy + 5, '#666'); }
      break;
    case 6: // 선글라스
      if (front) { b.rect(7, hy + 6, 4, 2, '#111'); b.rect(13, hy + 6, 4, 2, '#111'); b.hline(11, hy + 6, 2, '#111'); b.px(7, hy + 6, '#555'); b.px(13, hy + 6, '#555'); }
      if (side) { b.rect(6, hy + 6, 4, 2, '#111'); b.hline(10, hy + 6, 5, '#111'); }
      break;
    case 7: // 머리띠
      b.hline(6, hy - 1, 12, c); if (!back) { b.px(5, hy, c); b.px(18, hy, c); }
      break;
    case 8: // 꽃
      if (!back) { b.px(17, hy - 2, c); b.px(16, hy - 1, c); b.px(18, hy - 1, c); b.px(17, hy, c); b.px(17, hy - 1, '#ffe9a8'); }
      else { b.px(7, hy - 2, c); b.px(6, hy - 1, c); b.px(8, hy - 1, c); b.px(7, hy, c); b.px(7, hy - 1, '#ffe9a8'); }
      break;
    case 9: // 베레모
      b.ellipse(12, hy - 2, 8, 3, c); b.px(14, hy - 5, cd); b.hline(6, hy, 12, cd);
      break;
    case 10: { // 동그란 안경 (2026-12-29): 눈을 감싸는 5×5 고리 둘과 가운데 다리
      const ring = (x: number) => { b.hline(x + 1, hy + 4, 3, c); b.hline(x + 1, hy + 8, 3, c); b.vline(x, hy + 5, 3, c); b.vline(x + 4, hy + 5, 3, c); };
      if (front) { ring(6); ring(13); b.hline(11, hy + 6, 2, c); }
      if (side) { ring(5); b.hline(10, hy + 6, 4, c); }
      break;
    }
  }
}
