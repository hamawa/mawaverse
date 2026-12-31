import type { PixelBuf } from '../../pixel';
import { OUTLINE, type Pose } from '../types';

// 사물 캐릭터가 같이 쓰는 도구. 그림마다 표정이 다르면 그 파일에서 따로 그린다
export type ObjectDir = 0 | 1 | 3; // 앞 · 왼쪽 · 뒤 (오른쪽은 getSprite 가 왼쪽을 뒤집는다)

export function mouth(b: PixelBuf, x: number, y: number, pose: Pose, color: string, side = false, tongue = '#e86a6a'): void {
  if (pose === 'laugh') { b.rect(x - 1, y, 4, 2, color); b.px(x, y + 1, tongue); }
  else if (pose === 'yawn') { b.rect(x, y - 1, 2, 3, color); b.px(x, y, tongue); }
  else if (pose === 'angry' || pose === 'cry') { b.px(x - 1, y + 1, color); b.hline(x, y, 2, color); b.px(x + 2, y + 1, color); }
  else if (pose === 'dance') { b.rect(x, y, 2, 2, color); b.px(x, y + 1, tongue); }
  else b.hline(side ? x - 1 : x, y, 2, color);
}

export function feet(b: PixelBuf, color: string, frame: number, jump: boolean, side: boolean, bob = 0): void {
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0, y = 31 + bob, up = jump ? 3 : 0;
  if (side) { b.rect(step === 1 ? 6 : 8, y - up, 3, 3, color); b.rect(step === -1 ? 14 : 12, y - up, 3, 3, color); }
  else { b.rect(7, y - (up || (step === 1 ? 2 : 0)), 3, 3, color); b.rect(14, y - (up || (step === -1 ? 2 : 0)), 3, 3, color); }
}

// 음영과 외곽선. 외곽선 없는 빛·김은 이것을 부른 뒤에 빈칸에만 얹는다
export const finish = (b: PixelBuf): PixelBuf => b.autoShade(-0.16).outline(OUTLINE);
