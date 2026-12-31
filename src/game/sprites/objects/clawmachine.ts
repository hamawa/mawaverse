// 인형뽑기 기계
import { PixelBuf } from '../../pixel';
import { drawEyes } from '../face';
import { FRAME_W, FRAME_H, type Pose } from '../types';
import { finish, type ObjectDir } from './parts';

const drawMouth = (b: PixelBuf, x: number, y: number, pose: Pose, color: string, side = false): void => {
  if (pose === 'laugh' || pose === 'dance' || pose === 'wave') {
    b.rect(x - 1, y, 4, 2, color);
    b.px(x, y + 1, '#e86a6a');
  } else if (pose === 'yawn') {
    b.rect(x, y - 1, 2, 3, color);
    b.px(x, y, '#e86a6a');
  } else if (pose === 'angry' || pose === 'cry') {
    b.px(x - 1, y + 1, color);
    b.hline(x, y, 2, color);
    b.px(x + 2, y + 1, color);
  } else if (pose === 'heart') {
    b.hline(side ? x - 1 : x, y, 2, color);
    b.px(side ? x - 1 : x + 1, y - 1, '#ff6b8b');
  } else {
    b.hline(side ? x - 1 : x, y, 2, color);
  }
};

const drawFeet = (b: PixelBuf, color: string, frame: number, jump: boolean, side: boolean, bob = 0): void => {
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const lift = (s: boolean) => (jump ? 3 : s ? 2 : 0);
  const ly = 31 + bob;
  if (!side) {
    if (frame === 2 && !jump) {
      b.rect(6, ly - 1, 3, 3, color);
      b.rect(15, ly, 3, 3, color);
    } else {
      b.rect(6, ly - lift(step === 1), 3, 3, color);
      b.rect(15, ly - lift(step === -1), 3, 3, color);
    }
  } else if (frame === 2 && !jump) {
    b.rect(8, ly - 1, 3, 3, color);
    b.rect(13, ly, 3, 3, color);
  } else {
    b.rect(step === 1 ? 6 : 8, ly - (jump ? 3 : 0), 3, 3, color);
    b.rect(step === -1 ? 14 : 12, ly - (jump ? 3 : 0), 3, 3, color);
  }
};

export function drawClawMachine(dir: ObjectDir, frame: number, pose: Pose): PixelBuf {
  const b = new PixelBuf(FRAME_W, FRAME_H);
  const front = dir === 0;
  const side = dir === 1;
  const f = frame & 3;
  const step = f === 1 ? 1 : f === 3 ? -1 : 0;
  const jump = pose === 'jump';
  const isAngry = pose === 'angry';
  const isLaugh = pose === 'laugh';
  const isCry = pose === 'cry';
  const isSleep = pose === 'sleep';
  const isYawn = pose === 'yawn';
  const isHeart = pose === 'heart';
  const isDance = pose === 'dance';
  const isWave = pose === 'wave';

  const bob = jump ? -2 : isDance ? 0 : step !== 0 ? -1 : 0;
  const cy = 3 + bob;

  const cab = isSleep ? '#6660a6' : '#938cf0';
  const cabHi = isSleep ? '#8079bf' : '#c4bfff';
  const cabLo = isSleep ? '#464178' : '#635cbf';
  const trim = isSleep ? '#464178' : '#534bb0';

  const isBackCry = isCry && dir === 3;
  const marq = isAngry ? '#ff2b2b' : isSleep ? '#3b4057' : isHeart ? '#ff5e9b' : isBackCry ? '#6e92d9' : isYawn ? '#a88432' : '#ffd43b';
  const marqHi = isAngry ? '#ff8570' : isSleep ? '#525975' : isHeart ? '#ff9ec2' : isBackCry ? '#a8c7ff' : isYawn ? '#c9a653' : '#fff3a8';
  const marqLo = isAngry ? '#b81414' : isSleep ? '#282c3d' : isHeart ? '#cf3872' : isBackCry ? '#4463a3' : isYawn ? '#7a5c1c' : '#cf9619';

  const glass = isSleep ? '#1a1f33' : isAngry ? '#ffb3ad' : isYawn ? '#4d628a' : '#a8e0fa';
  const glassHi = isSleep ? '#262d4a' : isAngry ? '#ffe0dc' : isYawn ? '#6e85ad' : '#e8f9ff';
  const rail = isSleep ? '#434b6b' : isYawn ? '#3c4966' : '#4a5570';
  const clawCol = isSleep ? '#555e80' : '#252b3d';
  const clawHi = isSleep ? '#7580a6' : '#7a87a6';
  const clawTip = isSleep ? '#3a415c' : '#181c29';

  const deck = isSleep ? '#9e9ab8' : '#f2effa';
  const deckLo = isSleep ? '#595580' : '#7c74cf';
  const chute = '#23203d';
  const foot = '#3c3a52';
  const mouthCol = '#26204d';

  const mint = isSleep ? '#2c4a4a' : isYawn ? '#398f6d' : '#4cd995';
  const mintHi = isSleep ? '#3a6161' : isYawn ? '#64b895' : '#a8f5cd';
  const mintLo = isSleep ? '#1f3636' : isYawn ? '#236149' : '#269460';

  const coral = isSleep ? '#4d3342' : isYawn ? '#b86839' : '#ff8838';
  const coralHi = isSleep ? '#634355' : isYawn ? '#d98f62' : '#ffc48a';
  const coralLo = isSleep ? '#36222e' : isYawn ? '#8a441e' : '#c95212';

  drawFeet(b, foot, f, jump, side, jump ? -1 : bob);

  const drawBigPlush = (px: number, py: number, main: string, hi: string, lo: string, tilted = false): void => {
    if (tilted) {
      b.rect(px + 1, py, 4, 1, main);
      b.rect(px, py + 1, 6, 3, main);
      b.rect(px + 1, py + 4, 3, 1, lo);
      b.px(px + 1, py + 1, hi);
      b.px(px + 2, py + 1, hi);
      b.px(px + 2, py + 2, '#1e1c2b');
      b.px(px + 4, py + 2, '#1e1c2b');
      b.px(px + 5, py + 1, lo);
    } else {
      b.rect(px, py, 2, 1, lo);
      b.rect(px + 4, py, 2, 1, lo);
      b.rect(px, py + 1, 6, 4, main);
      b.hline(px + 1, py + 1, 2, hi);
      b.hline(px + 1, py + 4, 4, lo);
      b.px(px + 1, py + 2, '#1e1c2b');
      b.px(px + 4, py + 2, '#1e1c2b');
    }
  };

  const drawBigClaw = (cx: number, topY: number, mode: 'idle' | 'closed' | 'open', held: 'none' | 'plush' | 'heart' = 'none'): void => {
    b.vline(cx, cy + 5, Math.max(1, topY - (cy + 5)), clawTip);
    b.vline(cx + 1, cy + 5, Math.max(1, topY - (cy + 5)), clawHi);
    b.rect(cx - 1, topY, 4, 2, clawCol);
    b.hline(cx, topY, 2, clawHi);

    if (mode === 'open') {
      b.rect(cx - 3, topY + 1, 2, 1, clawCol);
      b.rect(cx - 4, topY + 2, 2, 2, clawCol);
      b.px(cx - 3, topY + 4, clawTip);
      b.rect(cx + 3, topY + 1, 2, 1, clawCol);
      b.rect(cx + 4, topY + 2, 2, 2, clawCol);
      b.px(cx + 4, topY + 4, clawTip);
    } else {
      b.rect(cx - 3, topY + 1, 2, 3, clawCol);
      b.px(cx - 2, topY + 4, clawTip);
      b.rect(cx + 3, topY + 1, 2, 3, clawCol);
      b.px(cx + 3, topY + 4, clawTip);
    }

    if (held === 'plush') {
      drawBigPlush(cx - 2, topY + 2, '#ff8838', '#ffc48a', '#c95212', false);
      b.px(cx - 2, topY + 4, clawTip);
      b.px(cx + 3, topY + 4, clawTip);
    } else if (held === 'heart') {
      const hx = cx - 2;
      const hy = topY + 2;
      b.rect(hx, hy, 2, 1, '#ff3b7d');
      b.rect(hx + 4, hy, 2, 1, '#ff3b7d');
      b.hline(hx, hy + 1, 6, '#ff3b7d');
      b.hline(hx, hy + 2, 6, '#ff3b7d');
      b.hline(hx + 1, hy + 3, 4, '#ff3b7d');
      b.hline(hx + 2, hy + 4, 2, '#ff3b7d');
      b.px(hx + 1, hy + 1, '#ffc4d8');
    }
  };

  if (!side) {
    b.hline(4, cy, 16, marqHi);
    b.rect(3, cy + 1, 18, 3, marq);
    b.hline(3, cy + 3, 18, marqLo);

    if (isSleep) {
      b.hline(5, cy + 2, 2, '#282c3d');
      b.hline(11, cy + 2, 2, '#282c3d');
      b.hline(17, cy + 2, 2, '#282c3d');
    } else if (isYawn) {
      b.hline(5, cy + 2, 2, '#5c4d2d');
      b.hline(11, cy + 2, 2, '#ffe394');
      b.hline(17, cy + 2, 2, '#5c4d2d');
    } else if (isAngry) {
      b.rect(5, cy + 1, 3, 2, '#fff0a8');
      b.rect(11, cy + 1, 2, 2, '#fff0a8');
      b.rect(16, cy + 1, 3, 2, '#fff0a8');
    } else if (isLaugh || isDance || isHeart || isWave) {
      const b1 = isHeart ? '#ffffff' : isWave ? '#5cf0ff' : isDance ? '#5cf0ff' : '#ff4f9a';
      const b2 = isHeart ? '#ffd6e6' : isWave ? '#fff3a8' : '#ffffff';
      const b3 = isHeart ? '#ffffff' : isWave ? '#ff59a6' : isDance ? '#ff4f9a' : '#5cf0ff';
      b.rect(5, cy + 1, 3, 2, b1);
      b.rect(11, cy + 1, 2, 2, b2);
      b.rect(16, cy + 1, 3, 2, b3);
    } else if (isBackCry) {
      b.hline(5, cy + 2, 2, '#cfe0ff');
      b.hline(11, cy + 2, 2, '#435887');
      b.hline(17, cy + 2, 2, '#cfe0ff');
    } else {
      const shift = f === 1 || f === 3;
      b.hline(5, cy + 2, 2, shift ? '#ffffff' : '#ff5997');
      b.hline(11, cy + 2, 2, shift ? '#5cebff' : '#ffffff');
      b.hline(17, cy + 2, 2, shift ? '#ff5997' : '#5cebff');
    }

    b.rect(3, cy + 4, 18, 24, cab);
    b.vline(3, cy + 4, 24, cabHi);
    b.vline(20, cy + 4, 24, cabLo);
    b.hline(3, cy + 27, 18, trim);

    if (front) {
      b.rect(4, cy + 4, 16, 12, glass);
      b.hline(4, cy + 4, 16, rail);
      b.px(5, cy + 6, glassHi);
      b.px(5, cy + 7, glassHi);
      b.px(6, cy + 6, glassHi);
      b.px(17, cy + 8, glassHi);
      b.px(18, cy + 7, glassHi);

      drawBigPlush(4, cy + 11, mint, mintHi, mintLo, false);
      if (isWave) {
        b.rect(9, cy + 9, 2, 2, mintHi);
        b.px(10, cy + 8, '#fff275');
      }
      if (!isLaugh && !isCry && !isHeart) {
        drawBigPlush(14, cy + 11, coral, coralHi, coralLo, false);
      }

      if (isLaugh) {
        drawBigClaw(11, cy + 5, 'closed', 'plush');
      } else if (isCry) {
        drawBigClaw(11, cy + 4, 'open', 'none');
        drawBigPlush(10, cy + 9, coral, coralHi, coralLo, true);
        b.px(8, cy + 9, '#ffffff');
        b.px(17, cy + 9, '#ffffff');
      } else if (isAngry) {
        drawBigClaw(11, cy + 9, 'idle', 'none');
        b.px(7, cy + 10, '#ff2626');
        b.px(16, cy + 10, '#ff2626');
        b.px(11, cy + 13, '#fff066');
        b.px(12, cy + 14, '#ff2626');
      } else if (isHeart) {
        drawBigClaw(11, cy + 5, 'closed', 'heart');
      } else if (isSleep) {
        drawBigClaw(11, cy + 5, 'idle', 'none');
      } else if (isYawn) {
        drawBigClaw(11, cy + 8, 'open', 'none');
      } else if (jump) {
        drawBigClaw(11, cy + 5, 'idle', 'none');
      } else if (isWave) {
        drawBigClaw(14, cy + 5, 'idle', 'none');
      } else if (isDance) {
        drawBigClaw(15, cy + 6, 'idle', 'none');
        b.px(6, cy + 7, '#fff275');
        b.px(8, cy + 6, '#ff59a6');
      } else if (pose === 'none' && f !== 0) {
        if (f === 1) drawBigClaw(8, cy + 5, 'idle', 'none');
        else if (f === 2) drawBigClaw(11, cy + 5, 'open', 'none');
        else drawBigClaw(14, cy + 5, 'idle', 'none');
      } else {
        drawBigClaw(11, cy + 5, 'idle', 'none');
      }

      b.hline(2, cy + 16, 20, deck);
      b.hline(2, cy + 17, 20, deckLo);
      const jx = f === 1 ? 3 : f === 3 || isDance ? 5 : 4;
      const jy = isWave ? cy + 12 : cy + 13;
      b.vline(4, isWave ? cy + 13 : cy + 15, isWave ? 3 : 2, '#4d576e');
      b.rect(jx, jy, 2, 2, isSleep ? '#7a3545' : '#ff3859');
      b.px(jx, jy, isSleep ? '#9e4c60' : '#ff9eb0');
      b.rect(16, cy + 16, 2, 1, isSleep ? '#7a3f5c' : '#ff5296');
      b.rect(19, cy + 16, 2, 1, isSleep ? '#336b78' : '#2ee0ff');

      const eyePose = isDance ? 'laugh' : pose;
      drawEyes(b, 7, cy + 18, 15, '#1d1a38', eyePose, false, '#ffffff');
      if (isCry) {
        b.px(7, cy + 20, '#6ed0ff');
        b.px(7, cy + 21, '#6ed0ff');
        b.px(16, cy + 20, '#6ed0ff');
        b.px(16, cy + 21, '#6ed0ff');
      }
      drawMouth(b, 11, cy + 21, pose, mouthCol, false);
      if (isHeart || isLaugh || isDance || isWave) {
        b.px(5, cy + 20, '#ff85a6');
        b.px(18, cy + 20, '#ff85a6');
      }

      b.rect(4, cy + 23, 2, 3, '#c8d2e0');
      b.px(4, cy + 24, '#2b3042');
      b.rect(8, cy + 23, 8, 4, trim);
      b.rect(9, cy + 24, 6, 3, chute);
      b.hline(9, cy + 23, 6, '#dce4f2');

      if (jump) {
        drawBigPlush(9, cy + 22, '#ff8838', '#ffc48a', '#c95212', false);
        b.px(7, cy + 24, '#fff275');
        b.px(16, cy + 24, '#fff275');
      }
    } else {
      b.rect(4, cy + 5, 16, 11, cabLo);
      for (let vy = cy + 7; vy <= cy + 13; vy += 2) {
        b.hline(6, vy, 12, trim);
      }
      b.rect(5, cy + 18, 14, 8, cabLo);
      b.hline(5, cy + 18, 14, trim);
      b.rect(16, cy + 20, 2, 2, '#d9e0eb');
      b.rect(14, cy + 24, 3, 2, '#2a2e3d');
      if (jump) {
        b.rect(9, cy + 26, 6, 2, '#ff8838');
        b.hline(10, cy + 26, 2, '#ffc48a');
      }
    }
  } else {
    b.hline(6, cy, 12, marqHi);
    b.rect(5, cy + 1, 14, 3, marq);
    b.hline(5, cy + 3, 14, marqLo);
    if (isSleep) {
      b.hline(7, cy + 2, 2, '#282c3d');
      b.hline(14, cy + 2, 2, '#282c3d');
    } else if (isYawn) {
      b.hline(7, cy + 2, 2, '#5c4d2d');
      b.hline(14, cy + 2, 2, '#ffe394');
    } else if (isAngry) {
      b.rect(7, cy + 1, 2, 2, '#fff0a8');
      b.rect(14, cy + 1, 2, 2, '#fff0a8');
    } else {
      b.rect(7, cy + 1, 2, 2, isDance ? '#ff4f9a' : isWave ? '#5cf0ff' : '#ffffff');
      b.rect(14, cy + 1, 2, 2, isDance ? '#5cf0ff' : isWave ? '#fff3a8' : isHeart ? '#ffffff' : '#ff5997');
    }

    b.rect(5, cy + 4, 14, 24, cab);
    b.vline(5, cy + 4, 24, cabHi);
    b.vline(18, cy + 4, 24, cabLo);
    b.hline(5, cy + 27, 14, trim);

    b.rect(6, cy + 4, 11, 12, glass);
    b.hline(6, cy + 4, 11, rail);
    b.px(7, cy + 6, glassHi);
    b.px(7, cy + 7, glassHi);

    drawBigPlush(7, cy + 11, mint, mintHi, mintLo, false);
    if (isWave) {
      b.rect(12, cy + 9, 2, 2, mintHi);
      b.px(13, cy + 8, '#fff275');
    }
    if (!isLaugh && !isCry && !isHeart) {
      drawBigPlush(12, cy + 11, coral, coralHi, coralLo, false);
    }

    if (isLaugh) {
      drawBigClaw(10, cy + 5, 'closed', 'plush');
    } else if (isCry) {
      drawBigClaw(10, cy + 4, 'open', 'none');
      drawBigPlush(10, cy + 9, coral, coralHi, coralLo, true);
      b.px(8, cy + 9, '#ffffff');
    } else if (isAngry) {
      drawBigClaw(10, cy + 9, 'idle', 'none');
      b.px(7, cy + 10, '#ff2626');
      b.px(14, cy + 10, '#ff2626');
      b.px(11, cy + 13, '#fff066');
    } else if (isHeart) {
      drawBigClaw(10, cy + 5, 'closed', 'heart');
    } else if (isYawn) {
      drawBigClaw(10, cy + 8, 'open', 'none');
    } else if (isDance) {
      drawBigClaw(8, cy + 5, 'idle', 'none');
    } else if (isWave) {
      drawBigClaw(12, cy + 5, 'idle', 'none');
    } else if (pose === 'none' && f !== 0) {
      if (f === 1) drawBigClaw(9, cy + 5, 'idle', 'none');
      else if (f === 2) drawBigClaw(11, cy + 5, 'open', 'none');
      else drawBigClaw(13, cy + 5, 'idle', 'none');
    } else {
      drawBigClaw(11, cy + 5, 'idle', 'none');
    }

    b.hline(2, cy + 16, 17, deck);
    b.hline(2, cy + 17, 17, deckLo);
    const sjx = isDance || f === 1 ? 2 : 3;
    const sjy = isWave ? cy + 12 : cy + 13;
    b.vline(3, isWave ? cy + 13 : cy + 15, isWave ? 3 : 2, '#4d576e');
    b.rect(sjx, sjy, 2, 2, isSleep ? '#7a3545' : '#ff3859');
    b.px(sjx, sjy, isSleep ? '#9e4c60' : '#ff9eb0');
    b.rect(6, cy + 16, 2, 1, isSleep ? '#336b78' : '#2ee0ff');

    b.vline(18, cy + 19, 6, trim);
    b.rect(17, cy + 25, 2, 2, '#2a2e3d');

    const eyePose = isDance ? 'laugh' : pose;
    drawEyes(b, 7, cy + 18, -1, '#1d1a38', eyePose, false, '#ffffff');
    if (isCry) {
      b.px(7, cy + 20, '#6ed0ff');
      b.px(7, cy + 21, '#6ed0ff');
    }
    drawMouth(b, 8, cy + 21, pose, mouthCol, true);
    if (isDance || isWave || isHeart || isLaugh) {
      b.px(10, cy + 20, '#ff85a6');
    }

    b.rect(7, cy + 24, 5, 3, chute);
    b.hline(7, cy + 23, 5, '#dce4f2');
    if (jump) {
      drawBigPlush(5, cy + 22, '#ff8838', '#ffc48a', '#c95212', false);
      b.px(4, cy + 24, '#fff275');
    }
  }

  return finish(b);
}
