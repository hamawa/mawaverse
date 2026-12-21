// 서비스 계정 열쇠로 구글 액세스 토큰 받기: 서명한 JWT 를 토큰으로 바꾼다. Realtime Database 를 관리자 권한으로 읽고 쓰는 데 쓴다.
// 토큰은 한 시간짜리다. 이 실행 환경(isolate)이 살아 있는 동안 기억해 두고, 끝나기 5분 전에 새로 받는다.
// 토큰을 다른 곳(캐시·KV)에 적어 두지 않는다: 한 시간 동안 DB 전체를 고칠 수 있는 값이다.
import { bytesToB64u, textToB64u, reach } from './env';
import type { Fetcher } from './env';

export const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const SCOPES = 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email';

interface Sa { client_email: string; private_key: string }

let memo: { email: string; token: string; exp: number } | null = null;
let flight: Promise<string> | null = null;
let keyMemo: { pem: string; key: CryptoKey } | null = null;

/** 시험용: 기억해 둔 토큰과 열쇠를 버린다 */
export function resetToken(): void {
  memo = null;
  flight = null;
  keyMemo = null;
}

function parseSa(raw: string | undefined): Sa {
  let v: unknown;
  try {
    v = JSON.parse(raw || '');
  } catch {
    throw new Error('구글 인증 실패: 서비스 계정 열쇠를 읽지 못했습니다');
  }
  const o = v as Partial<Sa> | null;
  if (!o || typeof o.client_email !== 'string' || typeof o.private_key !== 'string') throw new Error('구글 인증 실패: 서비스 계정 열쇠에 필요한 칸이 없습니다');
  return { client_email: o.client_email, private_key: o.private_key };
}

async function signingKey(pem: string): Promise<CryptoKey> {
  if (keyMemo && keyMemo.pem === pem) return keyMemo.key;
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  let der: Uint8Array<ArrayBuffer>;
  try {
    const bin = atob(b64);
    der = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) der[i] = bin.charCodeAt(i);
  } catch {
    throw new Error('구글 인증 실패: 서비스 계정 열쇠의 모양이 틀립니다');
  }
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  } catch {
    throw new Error('구글 인증 실패: 서비스 계정 열쇠의 모양이 틀립니다');
  }
  keyMemo = { pem, key };
  return key;
}

async function fresh(sa: Sa, now: number, fetcher: Fetcher): Promise<string> {
  const iat = Math.floor(now / 1000);
  const unsigned = `${textToB64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${textToB64u(JSON.stringify({ iss: sa.client_email, scope: SCOPES, aud: TOKEN_URL, iat, exp: iat + 600 }))}`;
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await signingKey(sa.private_key), new TextEncoder().encode(unsigned)));
  const r = await reach(fetcher, '구글 인증 실패', TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${bytesToB64u(sig)}` }).toString(),
  });
  if (!r.ok) throw new Error(`구글 인증 실패: HTTP ${r.status}`);
  const j = (await r.json()) as { access_token?: unknown; expires_in?: unknown };
  if (typeof j.access_token !== 'string' || !j.access_token) throw new Error('구글 인증 실패: 토큰이 없습니다');
  const life = typeof j.expires_in === 'number' && j.expires_in > 0 ? j.expires_in : 3600;
  memo = { email: sa.client_email, token: j.access_token, exp: now + Math.max(life - 300, 60) * 1000 };
  return j.access_token;
}

/** 관리자 권한의 액세스 토큰. 같은 때에 여럿이 불러도 구글에는 한 번만 묻는다 */
export async function accessToken(saJson: string | undefined, now: number, fetcher: Fetcher): Promise<string> {
  const sa = parseSa(saJson);
  if (memo && memo.email === sa.client_email && now < memo.exp) return memo.token;
  if (!flight) flight = fresh(sa, now, fetcher).finally(() => { flight = null; });
  return flight;
}
