// 로그인 계정 관리(관리자 권한): 지금은 "다른 사람의 비밀번호 바꾸기" 하나다 (2026-12-21, 관리자 화면의 비밀번호 초기화).
// Firebase 로그인(Identity Toolkit)의 관리자용 REST 를 부른다: POST {authBase}/v1/projects/{프로젝트}/accounts:update  { localId, password }
// 서비스 계정에 "Firebase 인증 관리자"(Firebase Authentication Admin) 역할이 있어야 한다. 없으면 구글이 403 으로 거절하고 여기서는 'perm' 으로 알린다.
// 토큰은 DB 용 토큰과 따로 받는다 (범위가 다르다: google.ts AUTH_SCOPE). DB 를 읽고 쓰는 길은 이 기능과 무관하게 그대로 돈다.
// 비밀번호 글자를 기록(console)에 남기지 않는다. 오류 글도 우리가 만든 것만 던진다.
import { ActionError } from './ctx';
import { reach } from './env';
import type { Conf, Fetcher } from './env';

export interface AuthAdmin {
  /** uid 의 로그인 비밀번호를 password 로 바꾼다. 그 계정의 기존 로그인은 구글이 무효로 만든다 */
  setPassword(uid: string, password: string): Promise<void>;
}

export function makeAuthAdmin(conf: Conf, token: () => Promise<string>, fetcher: Fetcher): AuthAdmin {
  return {
    async setPassword(uid, password) {
      const r = await reach(fetcher, '로그인 계정 관리 실패', `${conf.authBase}/v1/projects/${conf.projectId}/accounts:update`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ localId: uid, password }),
      });
      if (r.ok) return;
      let message = '';
      try {
        const j = (await r.json()) as { error?: { message?: unknown } };
        if (typeof j.error?.message === 'string') message = j.error.message;
      } catch { /* 글이 없는 오류 */ }
      if (r.status === 403 || r.status === 401) throw new ActionError('perm', 503); // 서비스 계정에 역할이 없다 (또는 아직 퍼지지 않았다)
      if (/USER_NOT_FOUND/.test(message)) throw new ActionError('nouser', 404);     // 로그인 계정이 이미 지워졌다
      if (/PASSWORD|INVALID/.test(message)) throw new ActionError('bad', 400);
      throw new Error(`로그인 계정 관리 실패: HTTP ${r.status}`);
    },
  };
}
