// 승인·이용 시간 검사. 보안 규칙에서는 tools/gen-gate.cjs 가 모든 읽기·쓰기에 붙이는 조건(FULL)이고,
// 서버 도우미는 관리자 권한으로 쓰기 때문에 그 조건이 저절로 걸리지 않는다. 그래서 요청마다 여기서 같은 것을 본다:
//   관리자이거나, (승인된 사람이고 이용 시간일 때)
// 이용 시간 = 차단 설정(config/hoursBlock)이 꺼져 있거나, 평일 09~18시가 아니거나, 쉬는 시간·주말·공휴일.
// 시각은 이 서버의 시각이다(기기 시계가 아니다). 판정 함수와 쉬는 시간·공휴일 목록은 화면과 같은 파일을 쓴다.
// DB 요청을 아끼려고 꼭 필요할 때만 읽는다: 보통은 approved 한 번.
// 요청을 받는 입구(index.ts)는 gateCached 를 쓴다: 승인된 사람과 차단 설정을 이 실행 환경이 1분 동안 기억한다(응답 시간과 다운로드 한도).
// 그래서 승인을 거두거나 차단 설정을 바꾼 것이 서버 도우미에는 최대 1분 늦게 닿는다. 승인 안 된 사람·관리자 여부는 기억하지 않는다.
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

interface Reads {
  approved(): Promise<boolean>;
  blockOn(): Promise<boolean>;
}

async function decide(r: Reads, who: Who, now: number): Promise<GateResult> {
  if (!(await r.approved())) return (await who.isAdmin()) ? { ok: true } : { ok: false, code: 'unapproved' };
  if (!workHours(now)) return { ok: true };
  if (!(await r.blockOn())) return { ok: true };
  return (await who.isAdmin()) ? { ok: true } : { ok: false, code: 'hours' };
}

const direct = (db: Db, who: Who): Reads => ({
  approved: async () => (await db.get(`approved/${who.uid}`)) === true,
  blockOn: async () => (await db.get('config/hoursBlock')) === true,
});

/** 요청마다 DB 에서 읽어 판정한다 */
export function gate(db: Db, who: Who, now: number): Promise<GateResult> {
  return decide(direct(db, who), who, now);
}

export const GATE_TTL_MS = 60000;
const APPROVED_CAP = 5000;
const approvedUntil = new Map<string, number>(); // 승인된 uid → 이 시각까지는 다시 읽지 않는다
let blockCache: { on: boolean; until: number } | null = null;
const live = (until: number | undefined, now: number): boolean => until !== undefined && now < until && now >= until - GATE_TTL_MS;

/** 시험용: 기억해 둔 것을 비운다 */
export function resetGate(): void {
  approvedUntil.clear();
  blockCache = null;
}

/** gate 와 같은 판정. 승인된 사람과 차단 설정은 GATE_TTL_MS 동안 기억한 값을 쓴다 */
export function gateCached(db: Db, who: Who, now: number): Promise<GateResult> {
  const d = direct(db, who);
  return decide({
    async approved() {
      if (live(approvedUntil.get(who.uid), now)) return true;
      const ok = await d.approved();
      if (ok) {
        if (approvedUntil.size >= APPROVED_CAP) approvedUntil.clear();
        approvedUntil.set(who.uid, now + GATE_TTL_MS);
      } else approvedUntil.delete(who.uid);
      return ok;
    },
    async blockOn() {
      if (blockCache && live(blockCache.until, now)) return blockCache.on;
      const on = await d.blockOn();
      blockCache = { on, until: now + GATE_TTL_MS };
      return on;
    },
  }, who, now);
}
