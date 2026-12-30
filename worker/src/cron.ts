// 정해진 시각에 도는 일 (5분마다: wrangler.jsonc 의 triggers).
//   1) 가입 신청 알림 (signup.ts). 디스코드 웹후크 주소가 없으면 건너뛴다.
//   2) 화면이 마무리하지 못한 일의 뒤처리: 끝나지 않은 1:1 내기 (duel.ts sweepDuels) · 멈춘 포커 판 (poker.ts sweepPoker)
//   3) 밤 12시가 지나면 하루에 한 번: 낚시 누적 1등에게 강태공 칭호 (king.ts crownKing). 그 밖의 시각에는 아무것도 읽지 않는다
//   4) 밤 12시가 지나면 하루에 한 번: 오늘이 생일인 사람의 파티 열기 (bday.ts openBirthdays)
//   5) 밤 12시가 지나면 하루에 한 번: 탈퇴한 사람의 서버 전용 기록 치우기 (tidy.ts tidyGone)
//   6) 돌았다는 표시를 ops/worker/cron 에 적는다 (언제 · 걸린 시간 · 결과). 예약 실행이 살아 있는지 여기서 본다.
// 기록(콘솔)에는 건수와 우리가 만든 오류 글만 찍는다.
import { openBirthdays } from './bday';
import { sweepDuels } from './duel';
import { confOf, reach } from './env';
import { crownKing } from './king';
import { sweepPoker } from './poker';
import type { Conf, Env, Fetcher } from './env';
import { SERVER_TIME } from './rtdb';
import { run } from './signup';
import { tidyGone } from './tidy';
import { dbOf, safeMessage } from './wire';
import type { Deps } from './wire';

/** 예약 실행이 마지막으로 돈 때를 적는 곳. 규칙에 없는 경로라 관리자 권한으로만 읽고 쓴다 */
export const CRON_PATH = 'ops/worker/cron';

/** 웹후크 주소가 쓸 만한가. 로컬 시험(에뮬레이터 모드)에서만 http 를 받는다 */
export function webhookOf(raw: string | undefined, conf: Conf): string | null {
  const s = (raw || '').trim();
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || (conf.emulator && u.protocol === 'http:') ? s : null;
  } catch {
    return null;
  }
}

function discordSender(webhook: string, fetcher: Fetcher) {
  return async (content: string): Promise<void> => {
    const r = await reach(fetcher, '디스코드 전송 실패', webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    });
    if (!r.ok) throw new Error(`디스코드 전송 실패: HTTP ${r.status}`);
  };
}

export type CronResult = { signup: 'off' | 'none' | 'sent' | 'fail'; sweep: 'ok' | 'fail' };

export async function cron(env: Env, deps: Deps): Promise<CronResult> {
  const t0 = Date.now();
  const conf = confOf(env);
  const db = dbOf(env, conf, deps);
  const hook = webhookOf(env.DISCORD_WEBHOOK_URL, conf);
  let signup: CronResult['signup'] = 'off';
  let err: unknown = null;
  if (hook) {
    try {
      const r = await run({
        db: { get: (path, shallow) => db.get(path, { shallow: !!shallow }), put: (path, value) => db.put(path, value) },
        send: discordSender(hook, deps.fetch),
        url: conf.adminUrl,
        log: (text) => console.log(text),
      });
      signup = r.sent ? 'sent' : r.failed ? 'fail' : 'none';
    } catch (e) {
      signup = 'fail';
      err = e;
    }
  }
  // 뒤처리는 가입 알림이 실패해도 한다 (서로 무관한 일이다)
  let sweep: CronResult['sweep'] = 'ok';
  for (const work of [sweepDuels, sweepPoker, crownKing, openBirthdays, tidyGone]) {
    try {
      await work(db, deps.now);
    } catch (e) {
      sweep = 'fail';
      err = err || e;
    }
  }
  await db.put(CRON_PATH, { t: SERVER_TIME, ms: Date.now() - t0, r: signup, w: sweep });
  if (err) {
    console.error(safeMessage(err));
    throw new Error(safeMessage(err));
  }
  return { signup, sweep };
}
