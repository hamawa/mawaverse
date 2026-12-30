// 밤 12시가 지나면 하루에 한 번: 탈퇴하거나 거절된 사람의 서버 전용 기록(srv/u/{uid}: 미션 · 첫걸음)을 치운다 (2026-12-30).
// 화면은 이 자리를 지울 수 없다 (받은 기록을 지우면 보상을 또 받을 수 있어서 쓰기 규칙을 두지 않았다). 열쇠만 받아서 견준다 (값은 받지 않는다).
import { kstParts } from '../../src/shared/hours';
import type { Db } from './rtdb';

export const TIDY_MARK = 'ops/tidy/day'; // 마지막으로 치운 날
export const TIDY_WINDOW_MIN = 60;       // 밤 12시부터 이만큼(분) 사이에만 본다

/** 치운 사람 수. 때가 아니면 -1 */
export async function tidyGone(db: Db, clock: () => number): Promise<number> {
  const { day, min } = kstParts(clock());
  if (min >= TIDY_WINDOW_MIN || (await db.get(TIDY_MARK)) === day) return -1;
  const kept = Object.keys(((await db.get('srv/u', { shallow: true })) || {}) as object);
  const alive = kept.length ? (((await db.get('users', { shallow: true })) || {}) as Record<string, unknown>) : {};
  const gone = Object.keys(alive).length ? kept.filter((uid) => !(uid in alive)) : []; // 사람 목록이 비어 왔으면 아무것도 지우지 않는다
  await db.update({ [TIDY_MARK]: day, ...Object.fromEntries(gone.map((uid) => [`srv/u/${uid}`, null])) });
  return gone.length;
}
