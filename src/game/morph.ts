import { presetById, type Pose } from './sprites';

// 상황에 따라 모습이 바뀌는 외모. 서버로 가는 것은 없고 화면마다 센다
const customId = (avatar: string): string => { const p = presetById(avatar).params; return p.kind === 'custom' ? p.id : ''; };

// ① 변신 로봇(걸으면 자동차) · 종이 한 장(걸으면 종이비행기): 바뀔 때 반쯤 접힌 그림을 잠깐 끼운다
export const MORPH_IN_MS = 90, MORPH_OUT_MS = 130;
export const MORPH_HOLD_MS = 180; // 멈춘 뒤에도 걷는 모습으로 두는 시간: 남의 걸음은 칸 사이에 틈이 있어, 없으면 걷는 내내 서 있는 그림이 깜빡인다
export type MorphStage = 'stand' | 'morph' | 'drive';

export const canMorph = (avatar: string): boolean => ['racerbot', 'paper'].includes(customId(avatar));

const drives = new Map<string, { from: number; last: number }>();

// emoteAt: 지금 보이는 이모트를 시작한 시각. 멈춘 뒤에 쓴 이모트는 기다리지 않고 바로 나온다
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

// ② 스프링: 걸으면 앞으로 휘고(1) 활이 됐다가(2) 뒤가 넘어와(3) 1자로 선다(0). 한 번 넘을 때마다 위아래가 바뀌고, 멈추면 넘던 것을 마저 넘는다
export const TURN_MS = 360;
const TURN = [1, 2, 2, 3, 0, 0];
const turns = new Map<string, { from: number | null; last: number; over: boolean }>(); // from: 지금 넘기 시작한 시각, last: 마지막으로 걷고 있던 시각, over: 넘기 시작할 때 위아래가 바뀌어 있었는지

export const canTurn = (avatar: string): boolean => customId(avatar) === 'spring';

// 서서 이모트를 쓰면(emoteAt) null: 이모트 그림이 바로 나오고, 다음에는 처음 색으로 선다. 걷기 전이나 걷는 중에 쓴 이모트는 넘던 것을 마저 넘은 뒤에 이어진다
export function springTurn(uid: string, moving: boolean, now: number, emoteAt?: number): { frame: number; over: boolean } | null {
  let d = turns.get(uid);
  if (!moving && emoteAt !== undefined && !(d && d.from !== null && now - d.from < TURN_MS && emoteAt < d.last)) { turns.delete(uid); return null; }
  if (!d) turns.set(uid, d = { from: null, last: now, over: false });
  if (d.from !== null && now - d.from >= TURN_MS) { d.over = !d.over; d.from = null; }
  if (moving) { d.from ??= now; d.last = now; }
  if (d.from === null) return { frame: 0, over: d.over };
  const frame = TURN[Math.floor(((now - d.from) / TURN_MS) * TURN.length)];
  return { frame, over: d.over !== (frame === 0) };
}

// ③ 종이 한 장과 스프링은 말랑이에 맞으면 1초 동안 구겨지거나 엉키고(휘청이는 시간과 같다), 종이 한 장은 물에서 종이배다
export function forcedForm(avatar: string, hitT: number, depth: number): Pose | null {
  const id = customId(avatar);
  if (hitT >= 0 && hitT < 1000 && (id === 'paper' || id === 'spring')) return 'crumple';
  return id === 'paper' && depth > 0 ? 'boat' : null;
}
