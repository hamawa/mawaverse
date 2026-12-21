// 승인·이용 시간 검사. 보안 규칙에서는 tools/gen-gate.cjs 가 모든 읽기·쓰기에 붙이는 조건(FULL)이고,
// 서버 도우미는 관리자 권한으로 쓰기 때문에 그 조건이 저절로 걸리지 않는다. 그래서 요청마다 여기서 같은 것을 본다:
//   관리자이거나, (승인된 사람이고 이용 시간일 때)
// 이용 시간 = 차단 설정(config/hoursBlock)이 꺼져 있거나, 평일 09~18시가 아니거나, 쉬는 시간·주말·공휴일.
// 시각은 이 서버의 시각이다(기기 시계가 아니다). 판정 함수와 쉬는 시간·공휴일 목록은 화면과 같은 파일을 쓴다.
// DB 요청을 아끼려고 꼭 필요할 때만 읽는다: 보통은 approved 한 번.
import { hoursState, parseBreaks } from '../../src/shared/hours';
import HOLIDAYS from '../../holidays.json';
import HOURS from '../../hours.json';
import type { Db } from './rtdb';

const BREAKS = parseBreaks(HOURS.breaks);

export type GateResult = { ok: true } | { ok: false; code: 'unapproved' | 'hours' };

export interface Who {
  uid: string;
  /** 관리자인가 (한 번 읽으면 기억한다) */
  isAdmin(): Promise<boolean>;
}

export function whoOf(db: Db, uid: string): Who {
  let admin: Promise<boolean> | null = null;
  return { uid, isAdmin: () => (admin ??= db.get(`admins/${uid}`).then((v) => v === true)) };
}

/** 평일 근무시간(쉬는 시간·공휴일 제외)인가. 차단 설정이 켜져 있을 때만 뜻이 있다 */
export const workHours = (now: number): boolean => hoursState(now, HOLIDAYS as Record<string, unknown>, BREAKS) === 'blocked';

export async function gate(db: Db, who: Who, now: number): Promise<GateResult> {
  const approved = (await db.get(`approved/${who.uid}`)) === true;
  if (!approved) return (await who.isAdmin()) ? { ok: true } : { ok: false, code: 'unapproved' };
  if (!workHours(now)) return { ok: true };
  if ((await db.get('config/hoursBlock')) !== true) return { ok: true };
  return (await who.isAdmin()) ? { ok: true } : { ok: false, code: 'hours' };
}
