// 화면이 부르는 일(액션) 목록. 주소는 POST /api/{이름}.
// 액션을 부르기 전에 index.ts 가 로그인 증명서와 승인·이용 시간을 이미 확인했다. 여기서는 그 일 자체의 조건만 본다.
// 새 콘텐츠의 검사는 여기에 액션으로 더한다 (보안 규칙 자리를 쓰지 않는다). 지킬 것은 worker/README.md.
import { SERVER_TIME } from './rtdb';
import type { Db } from './rtdb';
import type { Who } from './gate';
import type { Conf } from './env';

export interface Ctx {
  uid: string;
  who: Who;
  /** 이 요청을 받은 서버 시각 (ms) */
  now: number;
  db: Db;
  /** 화면이 보낸 값. 믿지 않는다: 쓰기 전에 모양과 범위를 확인할 것 */
  body: Record<string, unknown>;
  conf: Conf;
  /** 화면의 버전 (CLIENT_VERSION). 모르면 0 */
  clientVersion: number;
}

/** 조건에 안 맞아 거절할 때 던진다. code 는 화면이 안내 글을 고르는 데 쓴다 */
export class ActionError extends Error {
  code: string;
  status: number;
  constructor(code: string, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export interface Action {
  /** 관리자만 부를 수 있다 */
  admin?: boolean;
  run(c: Ctx): Promise<Record<string, unknown>>;
}

/** 연결 확인용 기록을 두는 곳. 규칙에 없는 경로라 화면은 읽지도 쓰지도 못한다 */
export const SELFTEST_PATH = 'ops/worker/selftest';

export const ACTIONS: Record<string, Action> = {
  // 연결 확인: 로그인 증명서와 승인·이용 시간 검사를 통과하는지만 본다. DB 에 쓰지 않는다
  ping: {
    async run(c) {
      return { t: c.now };
    },
  },
  // 관리자용 연결 확인: 조건부 쓰기(동시 요청 처리)와 여러 경로 쓰기가 실제로 되는지, 얼마나 걸리는지 본다
  selftest: {
    admin: true,
    async run(c) {
      const t0 = Date.now();
      const { result: n } = await c.db.cas(`${SELFTEST_PATH}/n`, (cur) => {
        const next = (typeof cur === 'number' ? cur : 0) + 1;
        return { value: next, result: next };
      });
      const t1 = Date.now();
      await c.db.update({ [`${SELFTEST_PATH}/at`]: SERVER_TIME, [`${SELFTEST_PATH}/ms`]: t1 - t0 });
      return { n, ms: { cas: t1 - t0, update: Date.now() - t1 } };
    },
  },
};
