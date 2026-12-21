// 서버 도우미(Cloudflare Workers)의 설정 읽기. 전체 그림은 worker/README.md.
// 값은 전부 배포할 때 넣는 비밀값(secret)이다. 저장소에는 적지 않는다 (.github/workflows/deploy.yml 이 GitHub Secrets 에서 만들어 넣는다).

export interface Env {
  /** Firebase 프로젝트 id (로그인 증명서의 받는 곳과 견준다) */
  FIREBASE_PROJECT_ID?: string;
  /** Realtime Database 주소 */
  DATABASE_URL?: string;
  /** 서비스 계정 열쇠 (JSON 글자. client_email 과 private_key 만 쓴다) */
  FIREBASE_SA?: string;
  /** 가입 신청 알림을 보낼 디스코드 웹후크 주소. 없거나 주소 모양이 아니면 알림을 보내지 않는다 */
  DISCORD_WEBHOOK_URL?: string;
  /** 알림 글에 넣을 관리자 페이지 주소. 없으면 https://{프로젝트 id}.web.app/admin.html */
  ADMIN_URL?: string;
  /**
   * 로컬 시험 전용: Realtime Database 에뮬레이터의 "주소:포트" (예: 127.0.0.1:9000).
   * 이 값이 있으면 에뮬레이터 모드다: DB 는 이 주소로만 가고, 로그인 증명서의 서명을 확인하지 않는다(에뮬레이터의 증명서에는 서명이 없다).
   * 그래서 이 PC 자신(127.0.0.1·localhost)만 받는다. 배포되는 설정에는 절대 넣지 않는다 (tests/worker.test.mjs 가 본다).
   */
  FIREBASE_DATABASE_EMULATOR_HOST?: string;
  /**
   * 로컬 시험 전용: 로그인(Auth) 에뮬레이터의 "주소:포트". 에뮬레이터 모드(위 값이 있을 때)에서만 읽는다. 없으면 127.0.0.1:9099.
   * 에뮬레이터 모드가 아니면 이 값은 보지 않는다: 이것만 넣어서는 로그인 계정 관리 요청이 다른 곳으로 가지 않는다.
   */
  FIREBASE_AUTH_EMULATOR_HOST?: string;
}

export interface Conf {
  projectId: string;
  /** REST 요청의 앞부분 (끝에 / 없음) */
  dbBase: string;
  /** 에뮬레이터에서만: 어느 DB 인지 (?ns=) */
  ns: string | null;
  /** 로그인 계정 관리 REST 의 앞부분 (끝에 / 없음. authadmin.ts) */
  authBase: string;
  emulator: boolean;
  /** 화면이 열리는 주소들 (CORS) */
  origins: string[];
  adminUrl: string;
}

/** 설정이 빠졌을 때. 요청에는 503 으로 답한다 */
export class ConfigError extends Error {}

const LOOPBACK = /^(127\.0\.0\.1|localhost):\d{2,5}$/;

export function confOf(env: Env): Conf {
  const projectId = (env.FIREBASE_PROJECT_ID || '').trim();
  const url = (env.DATABASE_URL || '').trim().replace(/\/+$/, '');
  const emu = (env.FIREBASE_DATABASE_EMULATOR_HOST || '').trim();
  if (!/^[a-z0-9-]{4,40}$/.test(projectId)) throw new ConfigError('FIREBASE_PROJECT_ID 가 없습니다');
  let host: string;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') throw new Error('https 가 아니다');
    host = u.hostname;
  } catch {
    throw new ConfigError('DATABASE_URL 이 주소 모양이 아닙니다');
  }
  const adminUrl = (env.ADMIN_URL || '').trim() || `https://${projectId}.web.app/admin.html`;
  if (emu) {
    if (!LOOPBACK.test(emu)) throw new ConfigError('에뮬레이터 주소는 이 PC(127.0.0.1·localhost)만 받습니다');
    const authEmu = (env.FIREBASE_AUTH_EMULATOR_HOST || '').trim() || '127.0.0.1:9099';
    if (!LOOPBACK.test(authEmu)) throw new ConfigError('에뮬레이터 주소는 이 PC(127.0.0.1·localhost)만 받습니다');
    return { projectId, dbBase: `http://${emu}`, ns: host.split('.')[0], authBase: `http://${authEmu}/identitytoolkit.googleapis.com`, emulator: true, origins: [], adminUrl };
  }
  return {
    projectId,
    dbBase: url,
    ns: null,
    authBase: 'https://identitytoolkit.googleapis.com',
    emulator: false,
    origins: [`https://${projectId}.web.app`, `https://${projectId}.firebaseapp.com`],
    adminUrl,
  };
}

// ───────────── base64url (증명서·서명에 쓴다) ─────────────

export function b64uToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

export function bytesToB64u(u8: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const textToB64u = (s: string): string => bytesToB64u(new TextEncoder().encode(s));
export const b64uToText = (s: string): string => new TextDecoder().decode(b64uToBytes(s));

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/** 바깥으로 나가는 요청 하나. 연결조차 못 했을 때의 오류를 우리 글로 바꾼다 (원래 오류에는 주소가 섞여 나올 수 있다) */
export async function reach(fetcher: Fetcher, what: string, url: string, init: RequestInit = {}, timeoutMs = 8000): Promise<Response> {
  try {
    return await fetcher(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new Error(`${what}: 연결하지 못했습니다`);
  }
}
