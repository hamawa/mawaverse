// 브라운관 TV: 걸을 때 치지직 노이즈, 감정마다 화면이 바뀐다
import { PixelBuf } from '../../pixel';
import { FRAME_W, FRAME_H, type Pose } from '../types';
import { finish, type ObjectDir } from './parts';

export function drawTv(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const front = dir === 0, side = dir === 1;
  frame = frame & 3;
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const bob = step !== 0 ? -1 : 0;
  const jump = pose === 'jump';
  const backTilt = !front && !side ? (pose === 'yawn' ? 1 : pose === 'laugh' || pose === 'wave' || pose === 'dance' ? -1 : 0) : 0;
  const yOff = bob - (jump ? 3 : 0) + backTilt;

  const wood = '#965832', woodL = '#b87448', woodD = '#6e3d20';
  const cream = '#e8dec8', creamD = '#c7bba2', bezel = '#323842';
  const dialC = '#4a4138', dialHi = '#f5ebd6', footC = '#3b3632';

  const lift = (s: boolean) => (jump ? 3 : s ? 2 : 0);
  const ly = 31 + bob;
  if (!side) {
    b.rect(6, ly - lift(step === 1), 3, 3, footC);
    b.rect(15, ly - lift(step === -1), 3, 3, footC);
    if (!jump) {
      b.px(7, ly - 1 - lift(step === 1), woodD);
      b.px(16, ly - 1 - lift(step === -1), woodD);
    }
  } else {
    b.rect(step === 1 ? 5 : 7, ly - (jump ? 3 : 0), 3, 3, footC);
    b.rect(step === -1 ? 14 : 12, ly - (jump ? 3 : 0), 3, 3, footC);
    if (!jump) {
      b.px(step === 1 ? 6 : 8, ly - 1, woodD);
      b.px(step === -1 ? 15 : 13, ly - 1, woodD);
    }
  }

  const drawScreenFront = (oy: number) => {
    const sx = 4, sy = 13 + oy, sw = 11, sh = 10;
    const roundCorners = () => {
      for (const [cx, cy] of [[sx, sy], [sx + sw - 1, sy], [sx, sy + sh - 1], [sx + sw - 1, sy + sh - 1]]) b.px(cx, cy, bezel);
    };
    const fillScreen = (col: string) => { b.rect(sx, sy, sw, sh, col); roundCorners(); };

    if (pose === 'cry') {
      fillScreen('#1e57d6');
      b.hline(sx + 2, sy + 1, 7, '#6ea3ff');
      b.rect(sx + 2, sy + 3, 2, 2, '#ffffff'); b.rect(sx + 7, sy + 3, 2, 2, '#ffffff');
      b.vline(sx + 2, sy + 5, 2, '#8cd4ff'); b.vline(sx + 8, sy + 5, 2, '#8cd4ff');
      b.hline(sx + 4, sy + 7, 3, '#ffffff'); b.px(sx + 3, sy + 8, '#ffffff'); b.px(sx + 7, sy + 8, '#ffffff');
      return;
    }
    if (pose === 'angry') {
      fillScreen('#df2c2c');
      b.hline(sx + 2, sy + 1, 7, '#ff6b6b');
      b.px(sx + 2, sy + 2, '#fff2b2'); b.px(sx + 3, sy + 3, '#fff2b2');
      b.px(sx + 8, sy + 2, '#fff2b2'); b.px(sx + 7, sy + 3, '#fff2b2');
      b.rect(sx + 2, sy + 4, 2, 2, '#ffffff'); b.rect(sx + 7, sy + 4, 2, 2, '#ffffff');
      b.hline(sx + 3, sy + 7, 5, '#4d0c0c'); b.px(sx + 4, sy + 7, '#ffffff'); b.px(sx + 6, sy + 7, '#ffffff');
      return;
    }
    if (pose === 'sleep') {
      fillScreen('#1d2328');
      b.px(sx + 1, sy + 1, '#343f47'); b.px(sx + 2, sy + 1, '#343f47');
      b.hline(sx + 4, sy + 5, 3, '#b8f7f2'); b.px(sx + 5, sy + 5, '#ffffff');
      return;
    }
    if (pose === 'yawn') {
      fillScreen('#3f7378');
      b.hline(sx + 1, sy + 1, 3, '#5d979c');
      b.hline(sx + 1, sy + sh - 2, sw - 2, '#315c61');
      b.hline(sx + 2, sy + 3, 2, '#132226'); b.hline(sx + 7, sy + 3, 2, '#132226');
      b.rect(sx + 4, sy + 5, 3, 3, '#132226'); b.px(sx + 5, sy + 6, '#c95d6b');
      return;
    }
    if (pose === 'wave') {
      fillScreen('#9ff5da');
      b.px(sx + 1, sy + 1, '#d9fff2');
      const ec = '#173038';
      b.px(sx + 1, sy + 4, ec); b.px(sx + 2, sy + 3, ec); b.px(sx + 3, sy + 4, ec);
      b.rect(sx + 5, sy + 3, 1, 2, ec);
      b.px(sx + 1, sy + 6, '#ff8aa8');
      b.hline(sx + 2, sy + 7, 3, ec);
      b.rect(sx + 7, sy + 4, 3, 3, '#ffd54f');
      b.px(sx + 7, sy + 2, '#ffd54f'); b.px(sx + 8, sy + 2, '#ffd54f'); b.px(sx + 9, sy + 3, '#ffd54f');
      b.vline(sx + 8, sy + 7, 2, '#e0a82e');
      b.px(sx + 9, sy + 1, '#ffffff');
      return;
    }
    if (pose === 'heart') {
      fillScreen('#ffd4e3');
      const hc = '#e62958';
      b.hline(sx + 3, sy + 2, 2, hc); b.hline(sx + 6, sy + 2, 2, hc);
      b.hline(sx + 2, sy + 3, 7, hc); b.hline(sx + 2, sy + 4, 7, hc);
      b.hline(sx + 3, sy + 5, 5, hc); b.hline(sx + 4, sy + 6, 3, hc); b.px(sx + 5, sy + 7, hc);
      b.px(sx + 3, sy + 3, '#ffb3c6');
      return;
    }
    if (pose === 'dance') {
      const cols = ['#f2f2f2', '#f2f2f2', '#f5da36', '#f5da36', '#4be3e3', '#4be3e3', '#49d65a', '#49d65a', '#e34be3', '#e63939', '#395be6'];
      for (let i = 0; i < sw; i++) b.vline(sx + i, sy, sh - 2, cols[i]);
      b.rect(sx, sy + sh - 2, 4, 2, '#1e306e');
      b.rect(sx + 4, sy + sh - 2, 3, 2, '#ffffff');
      b.rect(sx + 7, sy + sh - 2, 4, 2, '#22262e');
      roundCorners();
      return;
    }
    if (pose === 'laugh') {
      fillScreen('#9ff7ea');
      b.px(sx + 1, sy + 1, '#d9fff9');
      const ec = '#173038';
      b.px(sx + 2, sy + 4, ec); b.px(sx + 3, sy + 3, ec); b.px(sx + 4, sy + 4, ec);
      b.px(sx + 6, sy + 4, ec); b.px(sx + 7, sy + 3, ec); b.px(sx + 8, sy + 4, ec);
      b.px(sx + 1, sy + 5, '#ff8aa8'); b.px(sx + 9, sy + 5, '#ff8aa8');
      b.rect(sx + 4, sy + 6, 3, 2, ec); b.px(sx + 5, sy + 7, '#f26b7a');
      return;
    }
    if (frame === 1 || frame === 3) {
      fillScreen('#486868');
      const alt = frame === 3;
      for (let row = 0; row < sh; row++) {
        const y = sy + row;
        if ((row + (alt ? 1 : 0)) % 2 === 0) b.hline(sx + 1, y, sw - 2, (row + (alt ? 0 : 2)) % 4 === 0 ? '#a8dbd7' : '#2a3d40');
        for (let col = 1; col < sw - 1; col++) {
          const h = (col * 7 + row * 13 + (alt ? 5 : 0)) % 11;
          if (h < 3) b.px(sx + col, y, '#f0ffff');
          else if (h === 5) b.px(sx + col, y, '#1d2b2e');
        }
      }
      roundCorners();
      return;
    }
    fillScreen('#72e6da');
    b.hline(sx + 1, sy + 1, 3, '#b8fff6'); b.px(sx + 1, sy + 2, '#b8fff6');
    b.hline(sx + 1, sy + sh - 2, sw - 2, '#5acdc2');
    const faceC = '#18323a';
    b.rect(sx + 2, sy + 3, 2, 2, faceC); b.rect(sx + 7, sy + 3, 2, 2, faceC);
    b.px(sx + 2, sy + 3, '#ffffff'); b.px(sx + 7, sy + 3, '#ffffff');
    b.px(sx + 4, sy + 6, faceC); b.px(sx + 5, sy + 6, faceC); b.px(sx + 5, sy + 7, faceC); b.px(sx + 6, sy + 6, faceC);
  };

  if (front) {
    b.rect(3, 10 + yOff, 18, 20, wood);
    b.rect(2, 11 + yOff, 20, 18, wood);
    b.hline(3, 10 + yOff, 18, woodL);
    b.hline(3, 29 + yOff, 18, woodD);
    b.rect(3, 11 + yOff, 18, 17, cream);
    b.hline(3, 27 + yOff, 18, creamD);
    b.rect(3, 12 + yOff, 13, 12, bezel);
    drawScreenFront(yOff);

    b.rect(17, 13 + yOff, 3, 3, dialC);
    b.px(18, 14 + yOff, dialHi); b.px(19, 13 + yOff, '#8f8373');
    b.rect(17, 18 + yOff, 3, 3, dialC);
    b.px(18, 19 + yOff, dialHi); b.px(17, 18 + yOff, '#8f8373');
    b.px(17, 23 + yOff, '#786e5e'); b.px(19, 23 + yOff, '#786e5e');
    b.px(18, 25 + yOff, pose === 'sleep' ? '#6e3232' : '#4ee66f');
    b.hline(7, 25 + yOff, 5, '#8c8273');
    b.hline(8, 25 + yOff, 2, '#d9d0be');
  } else if (side) {
    b.rect(4, 10 + yOff, 10, 20, wood);
    b.hline(4, 10 + yOff, 10, woodL);
    b.hline(4, 29 + yOff, 10, woodD);
    b.rect(4, 11 + yOff, 2, 17, cream);
    b.rect(4, 12 + yOff, 2, 12, bezel);

    let sideGlow = '#72e6da';
    if (pose === 'cry') sideGlow = '#1e57d6';
    else if (pose === 'angry') sideGlow = '#df2c2c';
    else if (pose === 'sleep') sideGlow = '#1d2328';
    else if (pose === 'yawn') sideGlow = '#3f7378';
    else if (pose === 'heart') sideGlow = '#ffd4e3';
    else if (pose === 'laugh') sideGlow = '#9ff7ea';
    else if (pose === 'wave') sideGlow = '#9ff5da';
    b.rect(3, 13 + yOff, 2, 10, sideGlow);

    if (pose === 'dance') {
      const bars = ['#ffffff', '#f5da36', '#4be3e3', '#49d65a', '#e34be3', '#e63939', '#395be6', '#ffffff', '#1e306e', '#22262e'];
      for (let i = 0; i < 10; i++) b.hline(3, 13 + yOff + i, 2, bars[i]);
    } else if (pose === 'cry') {
      b.px(3, 16 + yOff, '#ffffff');
      b.vline(3, 18 + yOff, 4, '#8cd4ff');
    } else if (pose === 'angry') {
      b.px(3, 15 + yOff, '#fff2b2');
      b.px(3, 17 + yOff, '#ffffff');
    } else if (pose === 'sleep') {
      b.px(3, 18 + yOff, '#b8f7f2');
    } else if (pose === 'yawn') {
      b.px(3, 16 + yOff, '#132226');
      b.rect(3, 18 + yOff, 1, 2, '#132226');
    } else if (pose === 'heart') {
      b.rect(3, 16 + yOff, 2, 3, '#e62958');
    } else if (pose === 'laugh') {
      b.px(3, 16 + yOff, '#173038');
      b.px(3, 18 + yOff, '#ff8aa8');
    } else if (pose === 'wave') {
      b.rect(3, 15 + yOff, 2, 3, '#ffd54f');
      b.px(3, 19 + yOff, '#173038');
    } else if (frame === 1 || frame === 3) {
      b.hline(3, 14 + yOff, 2, '#ffffff');
      b.hline(3, 17 + yOff, 2, '#222d30');
      b.hline(3, 20 + yOff, 2, '#d6eceb');
    } else {
      b.px(3, 16 + yOff, '#18323a');
    }

    b.rect(7, 15 + yOff, 4, 10, woodD);
    b.rect(8, 16 + yOff, 2, 8, wood);

    b.rect(14, 12 + yOff, 4, 15, '#4b515c');
    b.hline(14, 12 + yOff, 4, '#666e7d');
    b.rect(18, 14 + yOff, 2, 11, '#3d424b');
    const ventC = pose === 'angry' ? '#d94836' : '#262930';
    b.hline(15, 15 + yOff, 2, ventC);
    b.hline(15, 17 + yOff, 2, ventC);
    b.hline(15, 19 + yOff, 2, ventC);

    b.px(20, 21 + yOff, '#2e3036');
    b.vline(21, 21 + yOff, 4, '#2e3036');
    b.px(20, 25 + yOff, '#2e3036');
    b.px(19, 24 + yOff, '#2e3036');
  } else {
    b.rect(3, 10 + yOff, 18, 20, wood);
    b.rect(2, 11 + yOff, 20, 18, wood);
    b.hline(3, 10 + yOff, 18, woodL);
    b.hline(3, 29 + yOff, 18, woodD);

    b.rect(5, 12 + yOff, 14, 15, '#484e59');
    b.hline(5, 12 + yOff, 14, '#626a78');
    b.hline(5, 26 + yOff, 14, '#363a42');
    b.rect(8, 19 + yOff, 8, 6, '#393e47');

    const ventC = pose === 'angry' ? '#e64532'
      : pose === 'cry' ? '#3b7cff'
      : pose === 'heart' ? '#ff699c'
      : pose === 'laugh' ? '#7ef5e8'
      : pose === 'wave' ? '#7ff59c'
      : pose === 'sleep' ? '#1c1f24'
      : pose === 'yawn' ? '#313740'
      : '#25282e';
    const dCols = ['#f5da36', '#4be3e3', '#e34be3'];
    for (let i = 0; i < 3; i++) {
      const vy = 14 + i * 2 + yOff;
      const c = pose === 'dance' ? dCols[i] : ventC;
      b.hline(7, vy, 4, c);
      b.hline(13, vy, 4, c);
    }

    b.rect(15, 21 + yOff, 2, 2, '#ebe4d0');
    if (pose === 'sleep') b.px(16, 22 + yOff, '#6e3232');
    if (pose === 'cry') {
      b.px(9, 25 + yOff, '#5cc2ff');
      b.vline(10, 26 + yOff, 2, '#5cc2ff');
    }

    const cord = '#25272b';
    b.vline(10, 23 + yOff, 3, cord);
    b.hline(10, 26 + yOff, 4, cord);
    b.vline(13, 25 + yOff, 2, cord);
    b.rect(12, 26 + yOff, 3, 2, '#3d4147');
    b.px(12, 28 + yOff, '#c8ced6');
    b.px(14, 28 + yOff, '#c8ced6');
  }

  return finish(b);
}
