// Firebase 로그인 증명서(ID 토큰) 확인. 화면이 요청마다 실어 보내고, 여기서 "누가 보낸 요청인가"를 알아낸다.
// 구글이 서명한 것인지(RS256), 우리 프로젝트의 것인지(aud·iss), 기한이 남았는지(exp)를 본다.
// 확인 항목은 Firebase 문서 "Verify ID tokens using a third-party JWT library" 를 따랐다.
// 틀린 증명서에는 이유를 알려 주지 않는다(null).
import { b64uToBytes, b64uToText, reach } from './env';
import type { Conf, Fetcher } from './env';

/** 구글이 증명서 서명에 쓰는 공개 열쇠 목록 (자주 바뀐다: 응답의 max-age 만큼만 기억한다) */
export const JWK_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const SKEW_SEC = 30;             // 구글 시계와의 차이를 이만큼 봐준다 (발급 시각이 조금 앞서 보일 수 있다)
const REFETCH_GAP_MS = 60000;    // 모르는 열쇠 id 가 와도 목록을 다시 받는 것은 1분에 한 번 (엉터리 증명서로 구글에 요청을 쏟게 하지 못하게)
const MAX_LEN = 4096;

let keys: Map<string, CryptoKey> = new Map();
let keysExp = 0;
let keysAt = 0;

/** 시험용: 기억해 둔 공개 열쇠를 버린다 */
export function resetKeys(): void {
  keys = new Map();
  keysExp = 0;
  keysAt = 0;
}

async function loadKeys(fetcher: Fetcher, now: number): Promise<void> {
  keysAt = now;
  const r = await reach(fetcher, '공개 열쇠 받기 실패', JWK_URL);
  if (!r.ok) throw new Error(`공개 열쇠 받기 실패: HTTP ${r.status}`);
  const body = (await r.json()) as { keys?: (JsonWebKey & { kid?: string })[] };
  const next = new Map<string, CryptoKey>();
  for (const k of body.keys ?? []) {
    if (!k.kid || k.kty !== 'RSA') continue;
    next.set(k.kid, await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  if (!next.size) throw new Error('공개 열쇠 받기 실패: 목록이 비었습니다');
  const age = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
  keys = next;
  keysExp = now + Math.min(Math.max(age ? +age[1] : 3600, 300), 86400) * 1000;
}

async function keyFor(kid: string, fetcher: Fetcher, now: number): Promise<CryptoKey | null> {
  if (now >= keysExp || (!keys.has(kid) && now - keysAt > REFETCH_GAP_MS)) await loadKeys(fetcher, now);
  return keys.get(kid) ?? null;
}

const json = (part: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(b64uToText(part)) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** 증명서가 맞으면 그 사람의 uid, 아니면 null */
export async function verifyIdToken(token: string, conf: Conf, now: number, fetcher: Fetcher): Promise<string | null> {
  if (typeof token !== 'string' || token.length > MAX_LEN) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const head = json(parts[0]);
  const body = json(parts[1]);
  if (!head || !body) return null;

  const sec = now / 1000;
  const uid = body.sub;
  if (typeof uid !== 'string' || !uid || uid.length > 128) return null;
  if (body.aud !== conf.projectId || body.iss !== `https://securetoken.google.com/${conf.projectId}`) return null;
  if (typeof body.exp !== 'number' || body.exp <= sec) return null;
  if (typeof body.iat !== 'number' || body.iat > sec + SKEW_SEC) return null;
  if (typeof body.auth_time !== 'number' || body.auth_time > sec + SKEW_SEC) return null;

  // 에뮬레이터의 증명서에는 서명이 없다. 에뮬레이터 모드는 이 PC 의 DB 에만 닿는다 (env.ts confOf)
  if (conf.emulator) return uid;

  if (head.alg !== 'RS256' || typeof head.kid !== 'string' || !head.kid) return null;
  const key = await keyFor(head.kid, fetcher, now);
  if (!key) return null;
  let sig: Uint8Array<ArrayBuffer>;
  try {
    sig = b64uToBytes(parts[2]);
  } catch {
    return null;
  }
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  return ok ? uid : null;
}
