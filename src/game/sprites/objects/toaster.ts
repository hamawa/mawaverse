// 토스터: 평소엔 식빵이 살짝 빼꼼, 점프하면 높이 튀어 오르고 화나면 탄 빵과 연기
import { PixelBuf, mix } from '../../pixel';
import { drawEyes } from '../face';
import { FRAME_W, FRAME_H, type Pose } from '../types';
import { finish, feet, mouth, type ObjectDir } from './parts';

export function drawToaster(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const front = dir === 0, side = dir === 1;
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const jump = pose === 'jump', wave = pose === 'wave', cry = pose === 'cry';
  const sleep = pose === 'sleep', angry = pose === 'angry', heart = pose === 'heart';
  const bob = pose === 'dance' ? 0 : step !== 0 ? -1 : 0;

  const body = '#7bc8ea', bodyHi = '#b2e5fa', bodyLo = '#56a4c9';
  const chrome = '#eef4f8', chromeLo = '#a8bac7';
  const slot = '#2b3038', foot = '#383d45', mouthCol = '#2a5670';
  const golden = '#f7d894', crust = '#c97c36';
  const burnt = '#4a352a', burntCrust = '#261a14';
  const rimY = 13 + bob;

  feet(b, foot, frame, jump, side, bob);

  const drawSlice = (x: number, y: number, w: number, h: number, isBurnt: boolean, withHeart = false) => {
    if (h <= 0) return;
    const cr = isBurnt ? burntCrust : crust, ins = isBurnt ? burnt : golden;
    b.hline(x + 1, y, w - 2, cr);
    if (h >= 2) b.rect(x, y + 1, w, h - 1, cr);
    if (w >= 4 && h >= 2) {
      b.hline(x + 1, y + 1, w - 2, ins);
      if (h >= 3) b.rect(x + 1, y + 2, w - 2, h - 2, ins);
    }
    if (isBurnt && h >= 4) {
      b.px(x + 2, y + 2, '#33221a');
      if (w >= 6) b.px(x + w - 3, y + 3, '#33221a');
    }
    if (withHeart && w >= 7 && h >= 6) {
      const hx = x + Math.floor((w - 5) / 2), hy = y + 2, mark = '#8c4414';
      b.px(hx + 1, hy, mark); b.px(hx + 3, hy, mark);
      b.hline(hx, hy + 1, 5, mark); b.hline(hx, hy + 2, 5, mark);
      b.hline(hx + 1, hy + 3, 3, mark); b.px(hx + 2, hy + 4, mark);
    }
  };

  const drawSadTears = (x1: number, x2: number) => {
    for (const tx of x2 < 0 ? [x1] : [x1, x2]) {
      b.vline(tx, rimY + 8, 5, '#eef9ff');
      b.px(tx + 1, rimY + 11, '#2f7cd4');
      b.hline(tx, rimY + 13, 2, '#eef9ff');
    }
  };

  if (!side) {
    if (!sleep) {
      if (heart) {
        drawSlice(7, rimY - 8, 9, 8, false, true);
      } else if (cry) {
        // 눅눅하고 부스러진 빵
        drawSlice(5, rimY - 4, 5, 4, false);
        b.px(5, rimY - 4, null);
        b.px(6, rimY - 4, crust);
        drawSlice(12, rimY - 1, 4, 1, false);
        b.rect(14, rimY - 2, 2, 1, golden);
      } else {
        let leftTop = rimY - 2, rightTop = rimY - 2;
        if (jump) { leftTop = 1; rightTop = 2; }
        else if (wave) { leftTop = rimY - 6; rightTop = rimY - 2; }
        else if (pose === 'laugh') { leftTop = rimY - 6; rightTop = rimY - 7; }
        else if (angry) { leftTop = rimY - 6; rightTop = rimY - 5; }
        else if (pose === 'dance') { leftTop = rimY - 4; rightTop = rimY - 2; }
        else if (pose === 'none' && frame !== 0) {
          leftTop = frame === 2 ? rimY - 1 : rimY - 4;
          rightTop = frame === 2 ? rimY - 4 : rimY - 1;
        }
        if (jump) {
          drawSlice(5, leftTop, 6, 8, false);
          drawSlice(12, rightTop, 6, 8, false);
          b.px(7, rimY - 2, chrome); b.px(15, rimY - 2, chrome);
        } else {
          drawSlice(5, leftTop, 6, Math.max(0, rimY - leftTop), angry);
          drawSlice(12, rightTop, 6, Math.max(0, rimY - rightTop), angry);
        }
      }
    }

    b.hline(4, rimY, 15, chrome);
    b.hline(6, rimY, 5, slot); b.hline(12, rimY, 5, slot);
    b.rrect(3, rimY + 1, 17, 16, 3, body);
    b.hline(4, rimY + 1, 15, chrome);
    b.hline(5, rimY + 2, 13, bodyHi);
    b.rect(5, rimY + 3, 2, 10, bodyHi);
    b.hline(3, rimY + 15, 17, chromeLo);
    b.hline(4, rimY + 16, 15, chrome);

    if (sleep) {
      b.hline(6, rimY, 5, '#ff8e3c'); b.hline(7, rimY, 3, '#ffd584');
      b.hline(12, rimY, 5, '#ff8e3c'); b.hline(13, rimY, 3, '#ffd584');
      b.hline(6, rimY + 1, 11, mix(chrome, '#ffaa55', 0.45));
    }

    const leverY = sleep ? rimY + 10 : wave ? rimY + 1 : cry ? rimY + 7 : rimY + 4;
    if (front) {
      b.vline(19, rimY + 4, 9, slot);
      b.hline(20, leverY, 2, chrome);
      b.rect(20, leverY + 1, 2, 2, '#3a404a');
      b.px(20, leverY + 1, chromeLo);

      if (wave) {
        drawEyes(b, 8, rimY + 6, -1, '#222222', 'none', false, '#ffffff');
        b.hline(13, rimY + 7, 2, '#111111');
        mouth(b, 10, rimY + 10, 'laugh', mouthCol, false);
      } else {
        drawEyes(b, 8, rimY + 6, 13, '#222222', pose === 'dance' ? 'laugh' : pose, false, '#ffffff');
        mouth(b, 10, rimY + 10, pose, mouthCol, false);
      }
      if (heart || pose === 'laugh' || pose === 'dance' || wave) {
        b.px(6, rimY + 8, '#f7949e'); b.px(16, rimY + 8, '#f7949e');
      }
      if (cry) {
        drawSadTears(8, 13);
        b.rect(5, rimY + 1, 2, 1, crust);
        b.rect(14, rimY + 15, 2, 1, golden);
      }
    } else {
      b.vline(3, rimY + 4, 9, slot);
      b.hline(1, leverY, 2, chrome);
      b.rect(1, leverY + 1, 2, 2, '#3a404a');
      b.px(2, leverY + 1, chromeLo);
      for (let vx = 7; vx <= 15; vx += 2) b.vline(vx, rimY + 6, 4, bodyLo);
      b.rect(10, rimY + 12, 4, 2, '#3a404a');
      b.px(14, rimY + 13, '#3a404a'); b.px(14, rimY + 14, '#3a404a');
    }
  } else {
    if (!sleep) {
      if (cry) {
        drawSlice(7, rimY - 3, 3, 3, false);
        b.px(7, rimY - 3, null);
        drawSlice(12, rimY - 1, 3, 1, false);
      } else {
        let t1 = rimY - 2, t2 = rimY - 1;
        if (jump) { t1 = 1; t2 = 2; }
        else if (wave) { t1 = rimY - 6; t2 = rimY - 2; }
        else if (pose === 'laugh' || heart) { t1 = rimY - 7; t2 = rimY - 6; }
        else if (angry) { t1 = rimY - 6; t2 = rimY - 5; }
        else if (pose === 'dance') { t1 = rimY - 4; t2 = rimY - 2; }
        else if (pose === 'none' && frame !== 0) {
          t1 = frame === 2 ? rimY - 1 : rimY - 4;
          t2 = frame === 2 ? rimY - 4 : rimY - 1;
        }
        if (jump) { drawSlice(7, t1, 3, 7, false); drawSlice(12, t2, 3, 7, false); }
        else { drawSlice(7, t1, 3, Math.max(0, rimY - t1), angry); drawSlice(12, t2, 3, Math.max(0, rimY - t2), angry); }
      }
    }

    b.hline(6, rimY, 11, chrome);
    b.hline(7, rimY, 3, slot); b.hline(12, rimY, 3, slot);
    b.rrect(5, rimY + 1, 13, 16, 3, body);
    b.hline(6, rimY + 1, 11, chrome);
    b.hline(7, rimY + 2, 9, bodyHi);
    b.hline(5, rimY + 15, 13, chromeLo);
    b.hline(6, rimY + 16, 11, chrome);

    if (sleep) {
      b.hline(7, rimY, 3, '#ff8e3c'); b.hline(12, rimY, 3, '#ff8e3c');
      b.hline(7, rimY + 1, 8, mix(chrome, '#ffaa55', 0.45));
    }

    const leverY = sleep ? rimY + 10 : wave ? rimY + 1 : cry ? rimY + 7 : rimY + 4;
    b.vline(14, rimY + 4, 9, slot);
    b.rect(12, leverY, 4, 2, '#3a404a');
    b.hline(12, leverY, 4, chrome);

    if (wave) {
      b.hline(7, rimY + 7, 2, '#111111');
      mouth(b, 7, rimY + 10, 'laugh', mouthCol, true);
    } else {
      drawEyes(b, 7, rimY + 6, -1, '#222222', pose === 'dance' ? 'laugh' : pose, false, '#ffffff');
      mouth(b, 7, rimY + 10, pose, mouthCol, true);
    }
    if (heart || pose === 'laugh' || pose === 'dance' || wave) b.px(9, rimY + 8, '#f7949e');
    if (cry) {
      drawSadTears(7, -1);
      b.rect(6, rimY + 1, 2, 1, crust);
    }
  }

  const out = finish(b);
  if (angry) {
    // 연기는 빵 옆으로 피어오른다: 빵보다 높이 그리면 모자가 연기에 얹힌다
    const [l, r] = side ? [3, 17] : [1, 20];
    for (let i = 0; i < 6; i++) for (const [x, y] of [[l + (i >> 1) % 2, 6 + i], [r + ((i >> 1) + 1) % 2, 7 + i]]) for (const k of [0, 1]) if (!out.get(x + k, y)) out.px(x + k, y, i < 2 ? '#ffffff' : i < 4 ? '#e4eaf0' : '#c3cdd8');
  }
  return out;
}
