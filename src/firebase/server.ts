// 서버 도우미(Cloudflare Workers, worker/)를 부른다. 새 콘텐츠의 검사는 보안 규칙 대신 서버 도우미가 한다:
// 화면은 "이거 할래요"라고 요청만 하고, 서버 도우미가 조건을 확인한 뒤 관리자 권한으로 DB 를 고친다.
// 고쳐진 값은 화면이 원래 하던 구독으로 받는다 (응답에 든 값으로 화면의 상태를 바꾸지 말 것: 두 곳이 어긋난다).
//
// 지킬 것
//   · 자주 일어나는 일(걷기·채팅·낚시)은 여기로 보내지 않는다: 한 번에 0.몇 초가 걸리고 하루 요청 수에 한도가 있다.
//   · 'offline' 은 "안 됐다"가 아니라 "됐는지 모른다"다 (요청이 닿은 뒤에 응답만 못 받았을 수 있다).
//     되풀이해 보내면 두 번 될 수 있는 일은 구독으로 받은 값을 보고 판단한다.
import { auth, useEmulator } from './app';
import { CLIENT_VERSION } from '../shared/config';

/** 서버 도우미의 주소. 설정(VITE_SERVER_URL)이 없으면 에뮬레이터 모드에서는 이 PC 의 wrangler dev, 그 밖에는 빈 값 */
export function serverUrlOf(raw: unknown, emulator: boolean): string {
  const s = typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
  return s || (emulator ? 'http://127.0.0.1:8787' : '');
}

export const SERVER_URL = serverUrlOf(import.meta.env.VITE_SERVER_URL, useEmulator);

/**
 * 실패의 종류(code)
 *   nourl 주소가 설정되지 않았다 · auth 로그인이 없거나 증명서가 틀렸다 · unapproved 승인 전 · hours 이용 시간이 아니다
 *   admin 관리자 전용 · busy 같은 값을 고치는 요청이 몰렸다(잠시 후 다시) · offline 응답을 못 받았다(됐는지 모른다)
 *   server 서버 쪽 오류 · 그 밖에는 액션이 정한 값
 */
export type ServerFail = { ok: false; code: string };
export type ServerOk<T> = { ok: true } & T;

export async function callServer<T extends object = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}, timeoutMs = 10000): Promise<ServerOk<T> | ServerFail> {
  if (!SERVER_URL) return { ok: false, code: 'nourl' };
  const user = auth.currentUser;
  if (!user) return { ok: false, code: 'auth' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const token = await user.getIdToken();
    const r = await fetch(`${SERVER_URL}/api/${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-MV': String(CLIENT_VERSION) },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const j = (await r.json().catch(() => null)) as { ok?: unknown; code?: unknown } | null;
    if (j && j.ok === true) return j as ServerOk<T>;
    if (j && j.ok === false && typeof j.code === 'string') return { ok: false, code: j.code };
    return { ok: false, code: 'server' };
  } catch {
    return { ok: false, code: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}
