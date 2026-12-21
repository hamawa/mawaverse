// 자주 안 바뀌는 설정값을 이 실행 환경이 잠깐 기억한다 (DB 요청 하나하나가 다운로드 한도에 든다).
// 실행 환경은 여러 개이고 언제든 새로 뜬다: 관리자가 설정을 바꾸면 여기에는 최대 ttl 만큼 늦게 닿는다.
import type { Db } from './rtdb';

export const CACHE_TTL_MS = 60000;
const mem = new Map<string, { v: unknown; until: number; ttl: number }>();

/** path 의 값을 읽는다. ttl 안에 읽은 적이 있으면 그 값을 돌려준다 */
export async function cached(db: Db, path: string, now: number, ttl = CACHE_TTL_MS): Promise<unknown> {
  const hit = mem.get(path);
  if (hit && now < hit.until && now >= hit.until - hit.ttl) return hit.v;
  const v = await db.get(path);
  if (mem.size > 200) mem.clear();
  mem.set(path, { v, until: now + ttl, ttl });
  return v;
}

/** 시험용: 기억해 둔 것을 비운다 */
export function resetCache(): void {
  mem.clear();
}

/** 고쳐 쓴 값을 바로 기억에 넣는다 (같은 실행 환경의 다음 요청이 옛 값을 보지 않게) */
export function remember(path: string, v: unknown, now: number, ttl = CACHE_TTL_MS): void {
  mem.set(path, { v, until: now + ttl, ttl });
}
