// 바깥과 닿는 것(요청 보내기·시각)을 한곳에 모은다. 시험에서는 이 둘을 가짜로 바꿔 끼운다.
import { accessToken, AUTH_SCOPE } from './google';
import { makeAuthAdmin } from './authadmin';
import type { AuthAdmin } from './authadmin';
import { makeDb } from './rtdb';
import type { Db } from './rtdb';
import type { Conf, Env, Fetcher } from './env';

export interface Deps {
  fetch: Fetcher;
  now: () => number;
  /** 0 ~ 2^32-1 의 고른 정수 (결과를 뽑는 데 쓴다) */
  rand: () => number;
}

export const DEPS: Deps = { fetch: (input, init) => fetch(input, init), now: () => Date.now(), rand: () => crypto.getRandomValues(new Uint32Array(1))[0] };

/** 관리자 권한의 DB. 에뮬레이터는 토큰 'owner' 를 관리자로 받는다 */
export function dbOf(env: Env, conf: Conf, deps: Deps): Db {
  return makeDb(conf, conf.emulator ? async () => 'owner' : () => accessToken(env.FIREBASE_SA, deps.now(), deps.fetch), deps.fetch);
}

/** 관리자 권한의 로그인 계정 관리. 에뮬레이터는 토큰 'owner' 를 관리자로 받는다. 토큰은 처음 쓸 때 받는다 (보통 요청은 받지 않는다) */
export function authOf(env: Env, conf: Conf, deps: Deps): AuthAdmin {
  return makeAuthAdmin(conf, conf.emulator ? async () => 'owner' : () => accessToken(env.FIREBASE_SA, deps.now(), deps.fetch, AUTH_SCOPE), deps.fetch);
}

/** 기록에 찍어도 되는 글: 우리가 만든 오류 글만 그대로 찍는다 (그 밖의 오류 글에는 주소나 열쇠 조각이 섞여 나올 수 있다) */
export function safeMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : '';
  return /^(DB |구글 인증|공개 열쇠|디스코드|로그인 계정|FIREBASE_|DATABASE_|에뮬레이터)/.test(m) ? m : `실패: ${e instanceof Error ? e.name : 'Error'}`;
}
