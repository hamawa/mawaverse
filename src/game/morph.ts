import { presetById } from './sprites';

// 변신 로봇: 서 있으면 로봇, 걸으면 자동차. 바뀔 때 반쯤 접힌 그림을 잠깐 끼운다. 서버로 가는 것은 없고 화면마다 센다
export const MORPH_IN_MS = 90, MORPH_OUT_MS = 130;
export const MORPH_HOLD_MS = 180; // 멈춘 뒤에도 자동차로 두는 시간: 남의 걸음은 칸 사이에 틈이 있어, 없으면 걷는 내내 로봇이 깜빡인다
export type MorphStage = 'stand' | 'morph' | 'drive';

export const canMorph = (avatar: string): boolean => { const p = presetById(avatar).params; return p.kind === 'custom' && p.id === 'racerbot'; };

const drives = new Map<string, { from: number; last: number }>();

// emoteAt: 지금 보이는 이모트를 시작한 시각. 멈춘 뒤에 쓴 이모트는 기다리지 않고 바로 로봇으로 나온다
export function morphStage(uid: string, moving: boolean, now: number, emoteAt = -Infinity): MorphStage {
  let d = drives.get(uid);
  if (moving) {
    if (!d || now - d.last > MORPH_HOLD_MS) drives.set(uid, d = { from: now, last: now });
    d.last = now;
    return now - d.from < MORPH_IN_MS ? 'morph' : 'drive';
  }
  if (!d) return 'stand';
  const t = now - d.last;
  if (emoteAt < d.last && t <= MORPH_HOLD_MS) return 'drive';
  if (emoteAt < d.last && t <= MORPH_HOLD_MS + MORPH_OUT_MS) return 'morph';
  drives.delete(uid);
  return 'stand';
}
