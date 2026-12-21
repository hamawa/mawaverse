// 가입 신청 알림의 판단: 승인을 기다리는 새 가입 신청이 있으면 디스코드로 알린다.
// 서버 도우미의 예약 실행(cron.ts)이 5분마다 돌리고, 손으로 확인할 때는 tools/signup-notify.mjs 가 같은 함수를 부른다.
//
// 하는 일
//   1) signups·approved 의 열쇠만 읽는다(shallow). 실명·가입 사유는 내려받지 않는다.
//   2) 승인 안 된 신청의 신청 시각(at)만 읽어, 지난번에 알린 시각(ops/signupNotify/t)보다 뒤의 것이 있으면 알린다.
//   3) 보낸 뒤에 그 시각을 적는다. 신청 하나에 알림 한 번.
// 알림 글에는 건수와 관리자 페이지 주소만 들어간다(닉네임·실명·사유 없음). 기록에도 건수만 찍는다.
// 이 파일은 다른 파일을 불러오지 않는다 (Node 가 그대로 읽는다).

/** 지난번에 알린 신청 시각(t)과 전송 실패 표시(e)를 두는 곳. 규칙에 없는 경로라 관리자 권한으로만 읽고 쓴다 */
export const STATE_PATH = 'ops/signupNotify';

export interface SignupDb {
  get(path: string, shallow?: boolean): Promise<unknown>;
  put(path: string, value: unknown): Promise<void>;
}

/** 승인을 기다리는 uid 들. 둘 다 shallow 로 읽은 값이다(열쇠 → true) */
export function pendingUids(signups: unknown, approved: unknown): string[] {
  const ok = (approved || {}) as Record<string, unknown>;
  return Object.keys((signups || {}) as Record<string, unknown>).filter((uid) => !ok[uid]);
}

/** 처음 연결됐을 때 한 번 보내는 글 */
export function firstText(pending: number, url: string): string {
  return `✅ MawaVerse 가입 알림이 연결됐습니다. 지금 승인을 기다리는 신청: ${pending}건\n<${url}>`;
}

/** 새 신청이 들어왔을 때 보내는 글 */
export function newText(fresh: number, pending: number, url: string): string {
  return `🔔 MawaVerse 가입 신청 ${fresh}건이 들어왔습니다. (승인 대기 ${pending}건)\n<${url}>`;
}

export interface SignupRun {
  db: SignupDb;
  send: (text: string) => Promise<void>;
  url: string;
  dry?: boolean;
  log?: (text: string) => void;
}

/**
 * 한 번 확인한다.
 * 전송이 실패하면 던진다. 다만 실패가 이어지는 동안에는 처음 한 번만 던진다(돌 때마다 실패로 기록되지 않게).
 */
export async function run({ db, send, url, dry = false, log = console.log }: SignupRun): Promise<{ pending: number; fresh: number; sent: boolean; failed: boolean }> {
  // 읽기는 하나씩 차례로 한다: 한꺼번에 보내면 연결을 여러 개 열고, 연결을 여는 비용도 다운로드 한도에 든다
  const signups = await db.get('signups', true);
  const approved = await db.get('approved', true);
  const state = (await db.get(STATE_PATH)) as { t?: unknown; e?: unknown } | null;
  const pend = pendingUids(signups, approved);
  const last = state && typeof state.t === 'number' ? state.t : null;   // null = 처음 도는 것

  const ats: number[] = [];
  for (const uid of pend) {
    const at = await db.get(`signups/${uid}/at`);
    if (typeof at === 'number') ats.push(at);
  }
  const fresh = last === null ? ats.length : ats.filter((at) => at > last).length;
  const out = { pending: pend.length, fresh, sent: false, failed: false };

  if (last !== null && fresh === 0) {
    log(`새 가입 신청 없음 (승인 대기 ${pend.length}건)`);
    return out;
  }
  const text = last === null ? firstText(pend.length, url) : newText(fresh, pend.length, url);
  if (dry) {
    log(`[dry] ${last === null ? '처음 연결 알림' : `새 신청 ${fresh}건 알림`}을 보낼 차례 (승인 대기 ${pend.length}건). 보내지 않음`);
    return out;
  }

  try {
    await send(text);
  } catch (e) {
    out.failed = true;
    if (state && state.e === 1) {
      log(`알림 전송이 계속 실패하고 있습니다: ${e instanceof Error ? e.message : '알 수 없는 오류'}`);
      return out;
    }
    await db.put(STATE_PATH, last === null ? { e: 1 } : { t: last, e: 1 });
    throw e;
  }
  // 보낸 뒤에 적는다: 반대로 하면 전송이 실패했을 때 그 신청을 영영 알리지 못한다
  await db.put(STATE_PATH, { t: Math.max(last ?? 0, ...ats) });
  out.sent = true;
  log(last === null ? `연결 알림을 보냈습니다 (승인 대기 ${pend.length}건)` : `새 가입 신청 ${fresh}건을 알렸습니다 (승인 대기 ${pend.length}건)`);
  return out;
}
