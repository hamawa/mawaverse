// 액션이 받는 것(Ctx)과 액션의 모양. actions.ts(목록)와 액션 파일들이 같이 쓴다.
import type { Db } from './rtdb';
import type { Who } from './gate';
import type { Conf } from './env';
import type { AuthAdmin } from './authadmin';

export interface Ctx {
  uid: string;
  who: Who;
  /** 이 요청을 받은 서버 시각 (ms) */
  now: number;
  /** 지금 시각 (ms). DB 를 몇 번 오간 뒤의 시각이 필요할 때 (적어 넣는 시각, 마감 판정) */
  clock: () => number;
  db: Db;
  /** 로그인 계정 관리 (관리자 전용 액션만 쓴다: 다른 사람의 비밀번호 바꾸기) */
  auth: AuthAdmin;
  /** 화면이 보낸 값. 믿지 않는다: 쓰기 전에 모양과 범위를 확인할 것 */
  body: Record<string, unknown>;
  conf: Conf;
  /** 화면의 버전 (CLIENT_VERSION). 모르면 0 */
  clientVersion: number;
  /** 0 ~ 2^32-1 의 고른 정수 하나 (서버의 난수. 결과를 뽑을 때는 이것만 쓴다: 화면이 보낸 값·시각에서 뽑지 말 것) */
  rand: () => number;
  /**
   * 응답을 보낸 뒤에 마저 할 일을 맡긴다 (응답 시간을 줄이려고). 실패해도 화면에는 알릴 길이 없으므로,
   * 값이 걸린 쓰기(코인 등)는 맡기지 말 것: 집계처럼 늦어도·빠져도 되는 것만.
   */
  defer: (work: Promise<unknown>) => void;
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
