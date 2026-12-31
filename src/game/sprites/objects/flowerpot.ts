// 화분: 감정·행동에 따라 윗부분의 식물이 바뀌는 테라코타 화분
import { PixelBuf } from '../../pixel';
import { drawEyes } from '../face';
import type { Pose } from '../types';
import { finish, type ObjectDir } from './parts';

const potMouth = (b: PixelBuf, x: number, y: number, pose: Pose, color: string, side = false): void => {
  if (pose === 'laugh') { b.hline(x - 1, y, 4, color); b.hline(x, y + 1, 2, color); } // 혀의 빛깔이 화분과 같아서 넣으면 입꼬리가 내려가 보인다
  else if (pose === 'yawn') { b.rect(x, y - 1, 2, 3, color); b.px(x, y, '#e86a6a'); }
  else if (pose === 'angry' || pose === 'cry') { b.px(x - 1, y + 1, color); b.hline(x, y, 2, color); b.px(x + 2, y + 1, color); }
  else if (pose === 'dance' || pose === 'wave') { b.rect(x, y, 2, 2, color); b.px(x, y + 1, '#e86a6a'); }
  else if (pose === 'jump') { b.rect(x, y - 1, 2, 2, color); b.px(x, y, '#e86a6a'); }
  else b.hline(side ? x - 1 : x, y, 2, color);
};

export function drawFlowerPot(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(24, 36);
  const side = dir === 1, back = dir === 3, f = frame & 3;
  const jump = pose === 'jump', walking = pose === 'none' && f !== 0;
  const bob = jump ? -2 : pose === 'dance' ? (side ? -1 : 0) : walking ? (f === 2 ? 0 : -1) : 0;

  const clay = '#d96b43', clayHi = '#f0946c', clayLo = '#a84725', soil = '#593722';
  const footCol = '#5c3422', eyeCol = '#241510', mouthCol = '#6b2c16';
  const leaf = '#4ebd42', leafHi = '#88eb67', leafLo = '#2c822b', stemCol = '#358c31';

  // 발 (기존 화분 시트와 동일한 보폭·점프 높이 유지)
  const ly = 31 + bob;
  if (jump) { b.rect(7, 29, 3, 3, footCol); b.rect(14, 29, 3, 3, footCol); }
  else if (pose === 'dance') { b.rect(side ? 8 : 7, 29, 3, 3, footCol); b.rect(side ? 13 : 14, 31, 3, 3, footCol); }
  else if (side) {
    if (f === 1) { b.rect(6, ly - 1, 3, 3, footCol); b.rect(14, ly, 3, 3, footCol); }
    else if (f === 2) { b.rect(13, ly - 1, 3, 3, footCol); b.rect(8, ly, 3, 3, footCol); }
    else if (f === 3) { b.rect(14, ly - 1, 3, 3, footCol); b.rect(7, ly, 3, 3, footCol); }
    else { b.rect(7, ly, 3, 3, footCol); b.rect(13, ly, 3, 3, footCol); }
  } else {
    b.rect(7, ly - (f === 1 ? 2 : 0), 3, 3, footCol);
    b.rect(14, ly - (f === 3 ? 2 : f === 2 ? 1 : 0), 3, 3, footCol);
  }

  const rimY = 18 + bob;
  if (side) {
    b.hline(7, rimY, 10, soil);
    b.rect(5, rimY + 1, 14, 3, clay); b.hline(6, rimY + 1, 12, clayHi); b.hline(5, rimY + 3, 14, clayLo);
    b.rect(6, rimY + 4, 12, 4, clay); b.rect(7, rimY + 8, 10, 5, clay);
    b.hline(6, rimY + 4, 12, clayLo); b.rect(6, rimY + 5, 2, 3, clayHi); b.hline(7, rimY + 12, 10, clayLo);
  } else {
    b.hline(5, rimY, 14, soil);
    b.rect(3, rimY + 1, 18, 3, clay); b.hline(4, rimY + 1, 16, clayHi); b.hline(3, rimY + 3, 18, clayLo);
    b.rect(5, rimY + 4, 14, 3, clay); b.rect(6, rimY + 7, 12, 3, clay); b.rect(7, rimY + 10, 10, 3, clay);
    b.hline(5, rimY + 4, 14, clayLo); b.rect(5, rimY + 5, 2, 2, clayHi); b.rect(6, rimY + 7, 2, 3, clayHi); b.hline(7, rimY + 12, 10, clayLo);
  }

  const sprout = (dx: number, dy: number) => {
    const sy = rimY + dy, scx = 11 + Math.round(dx * 0.5);
    b.rect(scx, sy - 8, 2, 9, stemCol);
    if (side) {
      b.rect(5 + Math.round(dx * 0.5), sy - 6, 5, 3, leaf); b.hline(6 + Math.round(dx * 0.5), sy - 6, 3, leafHi);
      b.rect(13 + Math.round(dx * 0.5), sy - 4, 4, 2, leafLo);
      b.rect(8 + dx, sy - 11, 7, 4, leaf); b.hline(9 + dx, sy - 12, 5, leafHi);
    } else {
      const lT = dx < 0 ? 1 : dx > 0 ? -1 : 0, rT = dx > 0 ? 1 : dx < 0 ? -1 : 0, lx = Math.round(dx * 0.5);
      b.rect(5 + lx, sy - 5 + lT, 5, 3, leaf); b.hline(6 + lx, sy - 5 + lT, 3, leafHi); b.rect(4 + lx, sy - 6 + lT, 3, 2, leafHi);
      b.rect(14 + lx, sy - 5 + rT, 5, 3, leaf); b.hline(15 + lx, sy - 5 + rT, 3, leafHi); b.rect(17 + lx, sy - 6 + rT, 3, 2, leafHi);
      b.rect(8 + dx, sy - 11, 8, 4, leaf); b.hline(9 + dx, sy - 12, 6, leafHi); b.hline(9 + dx, sy - 11, 5, leafHi); b.hline(9 + dx, sy - 8, 6, leafLo);
    }
  };

  if (jump) {
    const py = rimY - 2;
    b.rect(11, py - 4, 2, 3, '#d9b580'); b.rect(9, py - 2, 2, 2, '#a8814d'); b.rect(13, py - 2, 2, 2, '#a8814d');
    b.rect(8, py, 2, 2, '#d9b580'); b.rect(11, py - 1, 2, 2, '#a8814d'); b.rect(14, py, 2, 2, '#d9b580');
    b.rect(11, py - 9, 2, 5, stemCol);
    if (side) {
      b.rect(6, py - 7, 4, 3, leaf); b.hline(7, py - 7, 3, leafHi);
      b.rect(13, py - 5, 4, 2, leafLo);
      b.rect(8, py - 11, 7, 3, leaf); b.hline(9, py - 12, 5, leafHi);
    } else {
      b.rect(6, py - 7, 4, 3, leaf); b.hline(6, py - 8, 3, leafHi);
      b.rect(14, py - 7, 4, 3, leaf); b.hline(15, py - 8, 3, leafHi);
      b.rect(8, py - 11, 8, 3, leaf); b.hline(9, py - 12, 6, leafHi);
    }
  } else if (pose === 'laugh') {
    b.rect(11, rimY - 4, 2, 5, stemCol);
    const cy = rimY - 10;
    if (side) {
      b.rect(7, rimY - 3, 4, 2, leaf);
      b.rect(8, cy - 5, 6, 11, '#ffd629'); b.rect(7, cy - 3, 7, 7, '#ffd629');
      b.hline(9, cy - 6, 4, '#fff08a'); b.hline(9, cy + 6, 4, '#f09e18');
      b.rect(6, cy - 3, 3, 7, '#6e3a1c'); b.rect(7, cy - 2, 2, 3, '#9c592d');
      b.rect(11, cy - 3, 4, 7, leaf); b.rect(12, cy - 2, 3, 5, leafLo);
    } else {
      b.rect(6, rimY - 3, 4, 2, leaf); b.rect(14, rimY - 3, 4, 2, leaf);
      b.rect(6, cy - 5, 12, 11, '#ffd629'); b.rect(5, cy - 3, 14, 7, '#ffd629');
      b.hline(8, cy - 6, 8, '#ffd629'); b.hline(8, cy + 6, 8, '#f09e18');
      for (const [px, py, c] of [[6, cy - 5, '#f09e18'], [17, cy - 5, '#f09e18'], [5, cy, '#f09e18'], [18, cy, '#f09e18'], [11, cy - 6, '#fff08a'], [12, cy - 6, '#fff08a'], [6, cy + 5, '#f09e18'], [17, cy + 5, '#f09e18']] as const) b.px(px, py, c);
      if (back) {
        b.rect(9, cy - 3, 6, 7, leaf); b.rect(8, cy - 2, 8, 5, leaf); b.rect(10, cy - 2, 4, 4, leafLo); b.rect(11, cy + 2, 2, 4, stemCol);
      } else {
        b.rect(9, cy - 3, 6, 7, '#6e3a1c'); b.rect(8, cy - 2, 8, 5, '#6e3a1c'); b.rect(10, cy - 2, 3, 3, '#9c592d');
      }
    }
  } else if (pose === 'cry') {
    const wilt = '#8c6a38', wiltHi = '#ad874c', wiltLo = '#634720';
    b.rect(11, rimY - 3, 2, 4, wiltLo);
    if (side) {
      b.rect(8, rimY - 3, 3, 2, wilt); b.rect(5, rimY - 2, 4, 3, wilt); b.rect(3, rimY, 3, 4, wiltLo); b.rect(2, rimY + 3, 2, 3, wiltLo); b.px(6, rimY - 1, wiltHi);
      b.rect(13, rimY - 3, 2, 2, wilt); b.rect(15, rimY - 1, 3, 3, wiltLo); b.rect(17, rimY + 2, 2, 3, wiltLo);
    } else {
      b.rect(8, rimY - 3, 3, 2, wilt); b.rect(5, rimY - 2, 4, 3, wilt); b.rect(3, rimY, 3, 4, wiltLo); b.rect(2, rimY + 3, 2, 3, wiltLo); b.px(6, rimY - 1, wiltHi);
      b.rect(13, rimY - 3, 3, 2, wilt); b.rect(15, rimY - 2, 4, 3, wilt); b.rect(18, rimY, 3, 4, wiltLo); b.rect(20, rimY + 3, 2, 3, wiltLo); b.px(17, rimY - 1, wiltHi);
    }
  } else if (pose === 'angry') {
    const trap = '#3eb540', trapHi = '#7de665', maw = '#d42c49', mawDark = '#8c172b';
    b.rect(10, rimY - 4, 4, 5, leafLo);
    if (side) {
      b.rect(7, rimY - 3, 3, 2, trap);
      b.rect(5, rimY - 13, 11, 4, trap); b.hline(6, rimY - 14, 9, trapHi);
      b.rect(6, rimY - 7, 10, 3, trap); b.hline(7, rimY - 4, 8, leafLo);
      b.rect(12, rimY - 12, 4, 7, trap); b.rect(14, rimY - 11, 2, 5, leafLo);
      b.rect(6, rimY - 10, 7, 4, maw); b.rect(9, rimY - 9, 4, 2, mawDark);
      b.rect(6, rimY - 10, 2, 2, '#ffffff'); b.rect(9, rimY - 10, 2, 2, '#ffffff');
      b.rect(7, rimY - 7, 2, 2, '#ffffff'); b.rect(10, rimY - 7, 2, 2, '#ffffff');
    } else {
      b.rect(6, rimY - 3, 4, 2, trap); b.rect(14, rimY - 3, 4, 2, trap);
      b.rect(5, rimY - 12, 14, 7, trap); b.hline(6, rimY - 13, 12, trap); b.hline(7, rimY - 14, 10, trapHi);
      b.hline(6, rimY - 5, 12, leafLo); b.hline(8, rimY - 4, 8, leafLo);
      if (back) {
        b.rect(7, rimY - 12, 2, 7, leafLo); b.rect(11, rimY - 13, 2, 8, leafLo); b.rect(15, rimY - 12, 2, 7, leafLo);
        b.hline(9, rimY - 10, 6, trapHi);
      } else {
        b.rect(6, rimY - 12, 12, 6, maw); b.rect(8, rimY - 10, 8, 3, mawDark);
        b.rect(7, rimY - 12, 2, 2, '#ffffff'); b.rect(11, rimY - 12, 2, 2, '#ffffff'); b.rect(15, rimY - 12, 2, 2, '#ffffff');
        b.rect(9, rimY - 8, 2, 2, '#ffffff'); b.rect(13, rimY - 8, 2, 2, '#ffffff');
      }
    }
  } else if (pose === 'sleep') {
    b.rect(11, rimY - 5, 2, 6, stemCol); b.rect(9, rimY - 7, 3, 3, stemCol); b.rect(7, rimY - 8, 3, 2, stemCol);
    b.rect(4, rimY - 8, 5, 4, '#6fc458'); b.rect(3, rimY - 6, 4, 5, '#f5a9be'); b.hline(4, rimY - 5, 2, '#ffdbe6');
    b.rect(13, rimY - 3, 4, 2, leafLo);
  } else if (pose === 'yawn') {
    b.rect(11, rimY - 8, 2, 9, stemCol);
    if (side) {
      b.rect(5, rimY - 12, 5, 4, leaf); b.hline(6, rimY - 13, 3, leafHi);
      b.rect(13, rimY - 11, 4, 3, leafLo); b.hline(14, rimY - 12, 2, leaf);
      b.rect(10, rimY - 10, 3, 3, '#ffe875');
    } else {
      b.rect(5, rimY - 12, 4, 4, leaf); b.rect(7, rimY - 10, 4, 3, leaf); b.hline(5, rimY - 13, 3, leafHi);
      b.rect(15, rimY - 12, 4, 4, leaf); b.rect(13, rimY - 10, 4, 3, leaf); b.hline(16, rimY - 13, 3, leafHi);
      b.rect(11, rimY - 10, 2, 3, '#ffe875');
    }
  } else if (pose === 'heart') {
    b.rect(11, rimY - 4, 2, 5, stemCol);
    const rose = '#e62249', roseHi = '#ff85a0', roseLo = '#a81330', hy = rimY - 14;
    if (side) {
      b.rect(7, rimY - 3, 4, 2, leaf);
      b.rect(7, hy + 1, 8, 7, rose); b.rect(8, hy, 2, 2, rose); b.rect(11, hy, 3, 2, rose); b.hline(9, hy + 8, 5, roseLo);
      b.rect(7, hy + 1, 3, 3, roseHi); b.rect(11, hy + 3, 3, 3, roseLo); b.rect(9, hy + 9, 4, 2, leaf);
    } else {
      b.rect(6, rimY - 3, 4, 2, leaf); b.rect(14, rimY - 3, 4, 2, leaf);
      b.rect(7, hy, 4, 2, rose); b.rect(13, hy, 4, 2, rose); b.hline(6, hy + 1, 5, rose); b.hline(13, hy + 1, 5, rose);
      b.rect(6, hy + 2, 12, 4, rose); b.rect(7, hy + 6, 10, 2, rose); b.rect(9, hy + 8, 6, 2, rose); b.hline(10, hy + 10, 4, roseLo);
      if (back) {
        b.rect(9, hy + 7, 6, 3, leaf); b.hline(10, hy + 9, 4, leafLo); b.rect(10, hy + 2, 4, 3, roseLo);
      } else {
        b.rect(7, hy + 1, 3, 2, roseHi); b.px(14, hy + 1, roseHi); b.px(15, hy + 2, roseHi);
        b.rect(11, hy + 3, 2, 3, roseLo); b.px(10, hy + 4, roseHi); b.px(13, hy + 5, roseLo);
      }
    }
  } else if (pose === 'wave') {
    // 인사: 한쪽 큰 잎을 높이 들어 흔들고 작은 데이지 꽃이 핀 모습
    b.rect(11, rimY - 9, 2, 10, stemCol);
    b.rect(3, rimY - 10, 5, 3, leaf); b.hline(3, rimY - 11, 4, leafHi); b.rect(7, rimY - 8, 4, 2, stemCol);
    b.rect(14, rimY - 4, 4, 2, leafLo);
    const dx = side ? 10 : 11, dy = rimY - 14;
    b.rect(dx, dy, 4, 6, '#ffffff'); b.rect(dx - 1, dy + 1, 6, 4, '#ffffff');
    if (back) { b.rect(dx, dy + 3, 4, 3, leaf); b.hline(dx + 1, dy + 4, 2, leafLo); }
    else { b.rect(dx + 1, dy + 2, 2, 2, '#ffd629'); }
  } else if (pose === 'dance') {
    sprout(-2, -1);
    b.rect(side ? 15 : 18, rimY - 10, 2, 2, '#ffe052');
  } else if (walking) {
    sprout(f === 1 ? -2 : f === 3 ? (side ? 1 : 2) : 0, f === 2 ? -1 : 0);
  } else {
    sprout(0, 0);
  }

  if (back) {
    b.hline(6, rimY + 6, 12, clayLo); b.hline(6, rimY + 7, 12, clayHi); b.rect(11, rimY + 9, 2, 2, clayLo);
  } else {
    const eyePose: Pose = pose === 'dance' ? 'laugh' : jump || pose === 'wave' ? 'none' : pose;
    drawEyes(b, 8, rimY + 5, side ? -1 : 14, eyeCol, eyePose, false, '#ffffff');
    potMouth(b, side ? 8 : 11, rimY + 9, pose, mouthCol, side);
    if (pose === 'heart' || pose === 'laugh' || pose === 'dance' || pose === 'wave') {
      if (side) b.px(11, rimY + 7, '#f79c94');
      else { b.px(6, rimY + 7, '#f79c94'); b.px(17, rimY + 7, '#f79c94'); }
    }
  }
  return finish(b);
}
