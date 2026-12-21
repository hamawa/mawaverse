// 서버 도우미(worker/)를 진짜 에뮬레이터(로그인 + Realtime Database)에 붙여 보는 시험. 실행: npm run test:worker
// 가짜로는 알 수 없는 것을 본다: 에뮬레이터가 내준 로그인 증명서를 받는지, REST 의 조건부 쓰기(ETag)가 실제로 그렇게 도는지,
// 한꺼번에 온 요청이 값을 잃어버리지 않는지, 예약 실행이 가입 신청을 읽고 알리는지.
// WORKER_URL 을 주면 코드를 직접 부르지 않고 그 주소(예: wrangler dev 의 http://127.0.0.1:8787)로 요청을 보낸다:
// 진짜 Workers 실행 환경에서 도는지 볼 때 쓴다. 그때 예약 실행은 worker/.dev.vars 의 DISCORD_WEBHOOK_URL 이
// http://127.0.0.1:7777/hook 이어야 한다.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) { if (spec.startsWith('.') && !/\.([cm]?[jt]s|json)$/.test(spec)) return next(`${spec}.ts`, ctx); throw e; }
  },
  load(url, ctx, next) {
    if (url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
    if (url.endsWith('.json')) return { format: 'module', source: `export default ${readFileSync(fileURLToPath(url), 'utf8')};`, shortCircuit: true };
    return next(url, ctx);
  },
});

const { handle } = await import('../worker/src/index.ts');
const { cron, CRON_PATH } = await import('../worker/src/cron.ts');
const { confOf } = await import('../worker/src/env.ts');
const { makeDb, SERVER_TIME, increment } = await import('../worker/src/rtdb.ts');
const { DEPS } = await import('../worker/src/wire.ts');
const { SELFTEST_PATH } = await import('../worker/src/actions.ts');
const { STATE_PATH } = await import('../worker/src/signup.ts');

const AUTH = 'http://127.0.0.1:9099';
const DB = 'http://127.0.0.1:9000';
const NS = 'demo-mawaverse-default-rtdb';
const HOOK_PORT = 7777;
const ENV = {
  FIREBASE_PROJECT_ID: 'demo-mawaverse',
  DATABASE_URL: `https://${NS}.firebaseio.com`,
  FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9000',
  DISCORD_WEBHOOK_URL: `http://127.0.0.1:${HOOK_PORT}/hook`,
};
const REMOTE = (process.env.WORKER_URL || '').replace(/\/+$/, '');

// 관리자 권한으로 DB 를 직접 만진다 (시험 준비와 확인용)
const admin = async (method, path, value) => {
  const r = await fetch(`${DB}/${path}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: value === undefined ? undefined : JSON.stringify(value) });
  assert.ok(r.ok, `준비 실패 ${method} ${path}: ${r.status}`);
  return r.json();
};
const seed = (path, value) => admin('PUT', path, value);
const peek = (path) => admin('GET', path);

// 에뮬레이터에 가입해 로그인 증명서를 받는다
let serial = 0;
async function signUp() {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `wk${Date.now()}${serial++}@example.com`, password: 'emulator-only-pw', returnSecureToken: true }),
  });
  assert.ok(r.ok, `에뮬레이터 가입 실패: ${r.status}`);
  const j = await r.json();
  return { uid: j.localId, token: j.idToken };
}

async function api(path, { method = 'POST', token, body, headers = {} } = {}) {
  const init = { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined };
  const r = REMOTE ? await fetch(`${REMOTE}${path}`, init) : await handle(new Request(`https://api.local${path}`, init), ENV);
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null, headers: r.headers };
}

// 시험이 찍는 기록(액션 한 줄씩)을 가린다
const quiet = async (fn) => {
  const { log, error } = console;
  console.log = () => {};
  console.error = () => {};
  try { return await fn(); } finally { console.log = log; console.error = error; }
};

// 가짜 디스코드: 받은 글을 모아 둔다
const hooks = [];
let hookStatus = 204;
const hookServer = createServer((req, res) => {
  let buf = '';
  req.on('data', (c) => { buf += c; });
  req.on('end', () => { hooks.push(JSON.parse(buf || '{}')); res.statusCode = hookStatus; res.end(); });
});
await new Promise((res) => hookServer.listen(HOOK_PORT, '127.0.0.1', res));
after(() => new Promise((res) => hookServer.close(res)));

const user = await signUp();
const boss = await signUp();
const stranger = await signUp();
await seed(`approved/${user.uid}`, true);
await seed(`approved/${boss.uid}`, true);
await seed(`admins/${boss.uid}`, true);
await seed('config/hoursBlock', false);
await seed('ops', null);
await seed('signups', null);

test(`대상: ${REMOTE || '코드를 직접 부른다'}`, async () => {
  const r = await api('/health', { method: 'GET' });
  assert.deepEqual([r.status, r.body], [200, { ok: true, name: 'mawaverse-api' }]);
});

test('에뮬레이터가 내준 로그인 증명서: 승인된 사람은 통과, 승인 전·증명서 없음은 거절', async () => {
  const r = await quiet(async () => ({
    ok: await api('/api/ping', { token: user.token }),
    none: await api('/api/ping'),
    junk: await api('/api/ping', { token: `${user.token.split('.').slice(0, 2).join('.')}x.` }),
    stranger: await api('/api/ping', { token: stranger.token }),
    unknown: await api('/api/nope', { token: user.token }),
  }));
  assert.equal(r.ok.status, 200);
  assert.equal(r.ok.body.ok, true);
  assert.ok(Math.abs(r.ok.body.t - Date.now()) < 5000, '서버 시각을 돌려준다');
  assert.deepEqual([r.none.status, r.none.body.code], [401, 'auth']);
  assert.deepEqual([r.junk.status, r.junk.body.code], [401, 'auth']);
  assert.deepEqual([r.stranger.status, r.stranger.body.code], [403, 'unapproved']);
  assert.deepEqual([r.unknown.status, r.unknown.body.code], [404, 'unknown']);
});

test('관리자 전용: 보통 사람은 거절, 관리자는 조건부 쓰기와 여러 경로 쓰기가 실제로 된다', async () => {
  const r = await quiet(async () => ({ user: await api('/api/selftest', { token: user.token }), boss: await api('/api/selftest', { token: boss.token }) }));
  assert.deepEqual([r.user.status, r.user.body.code], [403, 'admin']);
  assert.equal(r.boss.status, 200);
  assert.equal(r.boss.body.n, 1);
  const saved = await peek(SELFTEST_PATH);
  assert.equal(saved.n, 1);
  assert.ok(Math.abs(saved.at - Date.now()) < 5000, '서버가 채운 시각');
  assert.equal(typeof saved.ms, 'number');
});

test('한꺼번에 온 요청 12개: 성공한 만큼만 정확히 는다 (잃어버리거나 두 번 세지 않는다)', async () => {
  const before = (await peek(SELFTEST_PATH)).n;
  const rs = await quiet(() => Promise.all(Array.from({ length: 12 }, () => api('/api/selftest', { token: boss.token }))));
  const okN = rs.filter((r) => r.status === 200).length;
  assert.ok(okN >= 1, '하나는 성공한다');
  assert.ok(rs.every((r) => r.status === 200 || (r.status === 409 && r.body.code === 'busy')), `성공 아니면 "잠시 후 다시": ${rs.map((r) => r.status)}`);
  assert.equal((await peek(SELFTEST_PATH)).n, before + okN);
  const got = rs.filter((r) => r.status === 200).map((r) => r.body.n).sort((a, b) => a - b);
  assert.deepEqual(got, Array.from({ length: okN }, (_x, i) => before + 1 + i), '같은 번호를 받은 요청이 없다');
});

test('이용 시간 차단: 켜져 있어도 관리자는 통과한다 (보통 사람은 지금이 근무시간일 때만 막힌다)', async () => {
  await seed('config/hoursBlock', true);
  try {
    const r = await quiet(async () => ({ boss: await api('/api/ping', { token: boss.token }), user: await api('/api/ping', { token: user.token }) }));
    assert.equal(r.boss.status, 200);
    assert.ok(r.user.status === 200 || (r.user.status === 403 && r.user.body.code === 'hours'));
  } finally {
    await seed('config/hoursBlock', false);
  }
});

test('브라우저: 로컬 화면 주소에서 미리 묻는 요청(OPTIONS)에 허락으로 답한다', async () => {
  const r = await api('/api/ping', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type,x-mv' } });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  const ok = await quiet(() => api('/api/ping', { token: user.token, headers: { Origin: 'http://127.0.0.1:5173' } }));
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');
});

test('DB(REST): 조건부 쓰기는 읽은 뒤에 값이 바뀌었으면 거절된다', async () => {
  const db = makeDb(confOf(ENV), async () => 'owner', DEPS.fetch);
  await seed('ops/worker/t', { c: 100 });
  const a = await db.read('ops/worker/t/c');
  assert.equal(a.value, 100);
  await seed('ops/worker/t/c', 101);                                   // 그 사이에 남이 고쳤다
  assert.equal(await db.putIf('ops/worker/t/c', 50, a.etag), false);
  assert.equal(await peek('ops/worker/t/c'), 101, '덮어쓰지 않았다');
  const b = await db.read('ops/worker/t/c');
  assert.equal(await db.putIf('ops/worker/t/c', 50, b.etag), true);
  assert.equal(await peek('ops/worker/t/c'), 50);
  // 없는 값에서 시작하는 것도 조건부로 된다 (둘이 한꺼번에 만들면 하나만 된다)
  const none = await db.read('ops/worker/t/fresh');
  assert.equal(none.value, null);
  assert.equal(await db.putIf('ops/worker/t/fresh', 1, none.etag), true);
  assert.equal(await db.putIf('ops/worker/t/fresh', 2, none.etag), false);
  assert.equal(await peek('ops/worker/t/fresh'), 1);
});

test('DB(REST): 여러 경로를 한 번에 고치고, 서버가 채우는 값(더하기·시각)이 된다', async () => {
  const db = makeDb(confOf(ENV), async () => 'owner', DEPS.fetch);
  await seed('ops/worker/t', { c: 10, gone: 1 });
  await db.update({ 'ops/worker/t/c': increment(-3), 'ops/worker/t/at': SERVER_TIME, 'ops/worker/t/gone': null, 'ops/worker/t/deep/x': 'y' });
  const v = await peek('ops/worker/t');
  assert.equal(v.c, 7);
  assert.equal(v.gone, undefined);
  assert.equal(v.deep.x, 'y');
  assert.ok(Math.abs(v.at - Date.now()) < 5000);
  assert.deepEqual(await db.get('ops/worker/t', { shallow: true }), { at: true, c: true, deep: true });
  await seed('ops/worker/t', null);
});

test('예약 실행: 새 가입 신청을 가짜 디스코드로 한 번 알리고, 돌았다는 표시를 적는다', async () => {
  const runCron = async () => {
    if (!REMOTE) return quiet(() => cron(ENV, DEPS));
    const r = await fetch(`${REMOTE}/cdn-cgi/local/scheduled`);   // wrangler dev 가 예약 실행을 대신 불러 주는 주소
    assert.ok(r.ok, `예약 실행을 부르지 못했다: ${r.status}`);
    return null;
  };
  await seed(STATE_PATH, { t: 1000 });
  await seed('signups', { [stranger.uid]: { at: 2000, name: '시험 실명', reason: '시험 사유' }, [user.uid]: { at: 3000, name: '이미 승인', reason: 'x' } });
  hooks.length = 0;
  await runCron();
  assert.equal(hooks.length, 1);
  assert.match(hooks[0].content, /가입 신청 1건이 들어왔습니다\. \(승인 대기 1건\)/);
  assert.ok(!/실명|사유/.test(JSON.stringify(hooks)), '실명·사유는 나가지 않는다');
  assert.deepEqual(await peek(STATE_PATH), { t: 2000 });
  const beat = await peek(CRON_PATH);
  assert.equal(beat.r, 'sent');
  assert.ok(Math.abs(beat.t - Date.now()) < 5000);
  await runCron();
  assert.equal(hooks.length, 1, '같은 신청을 또 알리지 않는다');
  assert.equal((await peek(CRON_PATH)).r, 'none');
  await seed('signups', null);
});
