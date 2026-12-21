// 서버 도우미(Cloudflare Workers)의 입구. 설명은 worker/README.md.
//   GET  /health        살아 있는지 (로그인 없이)
//   POST /api/{액션}    화면이 부르는 일. Authorization: Bearer {Firebase 로그인 증명서}
//   예약 실행           cron.ts (5분마다)
// 요청 하나의 순서: 액션이 있는가 → 로그인 증명서 확인 → 승인·이용 시간 → (관리자 전용이면 관리자인가) → 액션.
// 앞에서 걸러지는 요청일수록 싸게 끝나게 이 순서를 지킨다 (증명서가 틀린 요청은 DB 에 닿지 않는다).
import { ACTIONS, ActionError } from './actions';
import { cron } from './cron';
import { confOf, ConfigError } from './env';
import type { Conf, Env } from './env';
import { gateCached, whoOf } from './gate';
import { verifyIdToken } from './idtoken';
import { DbError } from './rtdb';
import { DEPS, authOf, dbOf, safeMessage } from './wire';
import type { Deps } from './wire';

const MAX_BODY = 8192;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/;

/** 화면이 열린 주소가 우리 것일 때만 브라우저가 응답을 읽게 한다. 로컬 주소는 에뮬레이터 모드에서만 받는다 */
function corsOf(origin: string | null, conf: Conf): Record<string, string> {
  if (!origin) return {};
  const ok = conf.emulator ? LOCAL_ORIGIN.test(origin) : conf.origins.includes(origin);
  return ok ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
}

function json(status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
}

const fail = (status: number, code: string, headers: Record<string, string>) => json(status, { ok: false, code }, headers);

/**
 * 요청 하나를 처리한다.
 * wait: 응답을 보낸 뒤에도 끝까지 돌릴 일을 맡기는 함수(Workers 의 ctx.waitUntil). 없으면(시험) 그 일이 끝난 뒤에 응답한다
 */
export async function handle(req: Request, env: Env, deps: Deps = DEPS, wait?: (work: Promise<unknown>) => void): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) return json(200, { ok: true, name: 'mawaverse-api' });

  let conf: Conf;
  try {
    conf = confOf(env);
  } catch {
    return fail(503, 'config', {});
  }
  const cors = corsOf(req.headers.get('Origin'), conf);
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-MV', 'Access-Control-Max-Age': '86400' } });
  }

  const m = /^\/api\/([a-z][A-Za-z0-9]{0,31})$/.exec(url.pathname);
  if (!m || !Object.prototype.hasOwnProperty.call(ACTIONS, m[1])) return fail(404, 'unknown', cors);
  if (req.method !== 'POST') return fail(405, 'method', cors);
  const name = m[1];
  const action = ACTIONS[name];
  const started = Date.now();
  let status = 200;
  try {
    const auth = req.headers.get('Authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) return fail((status = 401), 'auth', cors);
    if (+(req.headers.get('Content-Length') || 0) > MAX_BODY) return fail((status = 413), 'big', cors);
    const text = await req.text();
    if (text.length > MAX_BODY) return fail((status = 413), 'big', cors);
    let body: unknown = {};
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        return fail((status = 400), 'bad', cors);
      }
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail((status = 400), 'bad', cors);

    const now = deps.now();
    const uid = await verifyIdToken(token, conf, now, deps.fetch);
    if (!uid) return fail((status = 401), 'auth', cors);

    const db = dbOf(env, conf, deps);
    const who = whoOf(db, uid);
    const g = await gateCached(db, who, now);
    if (!g.ok) return fail((status = 403), g.code, cors);
    if (action.admin && !(await who.isAdmin())) return fail((status = 403), 'admin', cors);

    const v = +(req.headers.get('X-MV') || 0);
    const later: Promise<unknown>[] = [];
    const defer = (work: Promise<unknown>): void => {
      const safe = work.catch((e) => console.error(`${name} (뒤에 하는 일): ${safeMessage(e)}`));
      if (wait) wait(safe);
      else later.push(safe);
    };
    const running = action.run({ uid, who, now, clock: deps.now, db, auth: authOf(env, conf, deps), body: body as Record<string, unknown>, conf, clientVersion: Number.isFinite(v) ? v : 0, rand: deps.rand, defer });
    // 화면이 응답을 기다리다 끊겨도(탭을 닫음) 하던 일은 끝까지 한다: 코인을 빼고 기록을 적기 전에 멈추면 안 된다
    if (wait) wait(running.catch(() => {}));
    const out = await running;
    if (later.length) await Promise.all(later);
    return json(200, { ok: true, ...out }, cors);
  } catch (e) {
    if (e instanceof ActionError) return fail((status = e.status), e.code, cors);
    if (e instanceof DbError && e.status === 409) return fail((status = 409), 'busy', cors);
    if (e instanceof ConfigError) return fail((status = 503), 'config', cors);
    console.error(`${name}: ${safeMessage(e)}`);
    return fail((status = 500), 'server', cors);
  } finally {
    // 기록에는 액션 이름·결과·걸린 시간만 남긴다 (누가 불렀는지는 남기지 않는다)
    console.log(JSON.stringify({ a: name, s: status, ms: Date.now() - started }));
  }
}

export default {
  fetch(req: Request, env: Env, ctx?: { waitUntil(work: Promise<unknown>): void }): Promise<Response> {
    return handle(req, env, DEPS, ctx ? (work) => ctx.waitUntil(work) : undefined);
  },
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    await cron(env, DEPS);
  },
};
