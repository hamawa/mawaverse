// 서버 도우미(worker/) 시험. 구글·Firebase·디스코드는 가짜로 바꿔 돌린다. 실행: node --test tests/worker.test.mjs
// 실제 에뮬레이터에 붙여 보는 시험은 tests/worker-e2e.test.mjs (npm run test:worker).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// .ts 는 타입만 걷어 내고, .json 은 모듈로 읽는다 (번들러가 하는 일을 흉내 낸다)
// 화면 쪽 도우미(src/firebase/server.ts)를 읽을 때만: Firebase 초기화와 설정 파일을 가짜로 바꾼다
const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
const CLIENT_STUBS = { './app': 'export const auth = globalThis.__auth; export const useEmulator = false;', '../shared/config': 'export const CLIENT_VERSION = 99;' };
globalThis.__auth = { currentUser: null };
globalThis.__viteEnv = { VITE_SERVER_URL: 'https://api.example.test/' };
registerHooks({
  resolve(spec, ctx, next) {
    if (spec in CLIENT_STUBS && ctx.parentURL?.endsWith('/src/firebase/server.ts')) return stub(CLIENT_STUBS[spec]);
    try { return next(spec, ctx); } catch (e) { if (spec.startsWith('.') && !/\.([cm]?[jt]s|json)$/.test(spec)) return next(`${spec}.ts`, ctx); throw e; }
  },
  load(url, ctx, next) {
    if (url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }).replaceAll('import.meta.env', 'globalThis.__viteEnv'), shortCircuit: true };
    if (url.endsWith('.json')) return { format: 'module', source: `export default ${readFileSync(fileURLToPath(url), 'utf8')};`, shortCircuit: true };
    return next(url, ctx);
  },
});

const { confOf, ConfigError, b64uToBytes, bytesToB64u, textToB64u, b64uToText } = await import('../worker/src/env.ts');
const { verifyIdToken, resetKeys, JWK_URL } = await import('../worker/src/idtoken.ts');
const { accessToken, resetToken, TOKEN_URL, SCOPES } = await import('../worker/src/google.ts');
const { makeDb, checkPath, DbError, SERVER_TIME, increment } = await import('../worker/src/rtdb.ts');
const { gate, whoOf, workHours } = await import('../worker/src/gate.ts');
const { handle } = await import('../worker/src/index.ts');
const worker = (await import('../worker/src/index.ts')).default;
const { cron, webhookOf, CRON_PATH } = await import('../worker/src/cron.ts');
const { ACTIONS, SELFTEST_PATH } = await import('../worker/src/actions.ts');
const { STATE_PATH } = await import('../worker/src/signup.ts');
const { buildSecrets } = await import('../tools/worker-secrets.mjs');
const { callServer, serverUrlOf, SERVER_URL } = await import('../src/firebase/server.ts');

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const HOLIDAYS = JSON.parse(read('../holidays.json'));

// ───────────── 시험용 열쇠와 증명서 ─────────────
const PROJECT = 'mawa-test';
const DB_URL = 'https://mawa-test-default-rtdb.asia-southeast1.firebasedatabase.app';
const HOOK = 'https://discord.test/api/webhooks/1/abc';
const ALG = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const googleKeys = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);   // 구글이 증명서에 서명하는 열쇠인 척
const otherKeys = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);    // 남이 만든 열쇠
const saKeys = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);       // 서비스 계정 열쇠인 척
const KID = 'kid-1';
const PUB_JWK = { ...(await crypto.subtle.exportKey('jwk', googleKeys.publicKey)), kid: KID, use: 'sig', alg: 'RS256' };
const pem = (der) => `-----BEGIN PRIVATE KEY-----\n${Buffer.from(der).toString('base64').match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;
const SA = { type: 'service_account', project_id: PROJECT, private_key_id: 'x', client_email: 'worker@mawa-test.iam.gserviceaccount.com', private_key: pem(await crypto.subtle.exportKey('pkcs8', saKeys.privateKey)) };
const ENV = { FIREBASE_PROJECT_ID: PROJECT, DATABASE_URL: DB_URL, FIREBASE_SA: JSON.stringify({ client_email: SA.client_email, private_key: SA.private_key }) };
const EMU_ENV = { FIREBASE_PROJECT_ID: 'demo-mawaverse', DATABASE_URL: 'https://demo-mawaverse-default-rtdb.firebaseio.com', FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9000' };

const at = (s) => Date.parse(`${s}+09:00`);        // 한국 시각 → ms
const SAT = at('2026-12-26T10:00:00');             // 토요일
const WORK = at('2026-12-23T10:00:00');            // 수요일 근무시간
const LUNCH = at('2026-12-23T12:30:00');           // 수요일 쉬는 시간
const NOW = SAT;

async function mint(over = {}, opt = {}) {
  const sec = Math.floor((opt.now ?? NOW) / 1000);
  const project = opt.project ?? PROJECT;
  const head = { alg: 'RS256', kid: KID, typ: 'JWT', ...(opt.head || {}) };
  const body = { iss: `https://securetoken.google.com/${project}`, aud: project, auth_time: sec - 100, user_id: 'u1', sub: 'u1', iat: sec - 10, exp: sec + 3590, ...over };
  for (const k of Object.keys(body)) if (body[k] === undefined) delete body[k];
  const unsigned = `${textToB64u(JSON.stringify(head))}.${textToB64u(JSON.stringify(body))}`;
  if (opt.unsigned) return `${unsigned}.`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', (opt.keys ?? googleKeys).privateKey, new TextEncoder().encode(unsigned));
  return `${unsigned}.${bytesToB64u(new Uint8Array(sig))}`;
}

// ───────────── 가짜 바깥 세상: 구글 열쇠 목록 · 구글 토큰 · Realtime Database(REST) · 디스코드 ─────────────
function world(root = {}) {
  const calls = { jwk: 0, token: 0, db: [], hook: [] };
  const S = { root, calls, jwkAge: 3600, tokenStatus: 0, hookStatus: 204, dbDown: false, beforeWrite: null, serverNow: NOW, assertion: null };
  const walk = (segs) => segs.reduce((o, k) => (o && typeof o === 'object' && k in o ? o[k] : null), S.root) ?? null;
  const etagOf = (v) => (v === null ? 'null_etag' : `e${[...JSON.stringify(v)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)}`);
  const sv = (v, cur) => {
    if (v && typeof v === 'object' && '.sv' in v) return v['.sv'] === 'timestamp' ? S.serverNow : (typeof cur === 'number' ? cur : 0) + v['.sv'].increment;
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sv(x, cur && typeof cur === 'object' ? cur[k] : undefined)]));
    return v;
  };
  const set = (segs, v) => {
    let o = S.root;
    for (const k of segs.slice(0, -1)) o = o[k] && typeof o[k] === 'object' ? o[k] : (o[k] = {});
    const val = sv(v, o[segs.at(-1)]);
    if (val === null) delete o[segs.at(-1)]; else o[segs.at(-1)] = val;
  };
  S.get = (path) => walk(path.split('/'));
  S.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const hdr = new Headers(init.headers);
    if (url === JWK_URL) { calls.jwk++; return new Response(JSON.stringify({ keys: [PUB_JWK] }), { headers: { 'cache-control': `public, max-age=${S.jwkAge}, must-revalidate` } }); }
    if (url === TOKEN_URL) {
      calls.token++;
      S.assertion = new URLSearchParams(init.body).get('assertion');
      return S.tokenStatus ? new Response('{"error":"invalid_grant","error_description":"secret detail"}', { status: S.tokenStatus }) : Response.json({ access_token: `tok${calls.token}`, expires_in: 3600, token_type: 'Bearer' });
    }
    if (url === HOOK || u.origin === 'http://127.0.0.1:7777') { calls.hook.push(JSON.parse(init.body)); return new Response(null, { status: S.hookStatus }); }
    if (u.origin === new URL(DB_URL).origin || u.origin === 'http://127.0.0.1:9000') {
      if (S.dbDown) throw new TypeError(`fetch failed ${url}`);
      const method = init.method || 'GET';
      const segs = u.pathname.replace(/\.json$/, '').split('/').filter(Boolean).map(decodeURIComponent);
      calls.db.push({ method, path: segs.join('/'), auth: hdr.get('authorization'), q: Object.fromEntries(u.searchParams), origin: u.origin });
      if (!/^Bearer (tok\d+|owner)$/.test(hdr.get('authorization') || '')) return new Response('{"error":"Unauthorized"}', { status: 401 });
      if (method === 'GET') {
        let v = walk(segs);
        const headers = hdr.get('x-firebase-etag') === 'true' ? { ETag: etagOf(v) } : {};
        if (u.searchParams.get('shallow') === 'true' && v && typeof v === 'object') v = Object.fromEntries(Object.keys(v).map((k) => [k, true]));
        return new Response(JSON.stringify(v), { headers });
      }
      const body = JSON.parse(init.body);
      if (method === 'PUT') {
        S.beforeWrite?.(segs.join('/'));
        const want = hdr.get('if-match');
        // 진짜 서버는 조건부 쓰기에 print=silent 를 같이 쓰면 거절한다
        if (want && u.searchParams.has('print')) return new Response('{"error":"Mixing print=silent and if-match is not supported"}', { status: 400 });
        if (want && want !== etagOf(walk(segs))) return new Response('{"error":"ETag mismatch"}', { status: 412, headers: { ETag: etagOf(walk(segs)) } });
        set(segs, body);
        return new Response(null, { status: 204 });
      }
      if (method === 'PATCH' && !segs.length) {
        for (const [p, v] of Object.entries(body)) set(p.split('/'), v);
        return new Response(null, { status: 204 });
      }
      return new Response('{"error":"unsupported"}', { status: 400 });
    }
    throw new Error(`시험에 없는 주소: ${u.origin}`);
  };
  S.deps = { fetch: S.fetch, now: () => S.serverNow };
  return S;
}

const fresh = () => { resetKeys(); resetToken(); };
const post = (action, { token, body, headers = {}, origin } = {}) => new Request(`https://api.test/api/${action}`, {
  method: 'POST',
  headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...headers },
  body: body === undefined ? '{}' : typeof body === 'string' ? body : JSON.stringify(body),
});
const call = async (W, action, opt = {}, env = ENV) => {
  const r = await handle(post(action, opt), env, W.deps);
  return { status: r.status, body: await r.json(), headers: r.headers };
};
const quiet = async (fn) => {
  const { log, error } = console;
  const out = [];
  console.log = (...a) => out.push(a.join(' '));
  console.error = (...a) => out.push(a.join(' '));
  try { return { value: await fn(), out }; } finally { console.log = log; console.error = error; }
};

// ───────────── 설정 ─────────────
test('설정: 값이 빠지면 던지고, 화면 주소는 프로젝트 id 에서 나온다', () => {
  const c = confOf(ENV);
  assert.deepEqual(c.origins, [`https://${PROJECT}.web.app`, `https://${PROJECT}.firebaseapp.com`]);
  assert.equal(c.dbBase, DB_URL);
  assert.equal(c.emulator, false);
  assert.equal(c.ns, null);
  assert.equal(c.adminUrl, `https://${PROJECT}.web.app/admin.html`);
  assert.equal(confOf({ ...ENV, DATABASE_URL: `${DB_URL}/` }).dbBase, DB_URL, '끝의 / 는 뗀다');
  assert.throws(() => confOf({ ...ENV, FIREBASE_PROJECT_ID: '' }), ConfigError);
  assert.throws(() => confOf({ ...ENV, DATABASE_URL: 'not a url' }), ConfigError);
  assert.throws(() => confOf({ ...ENV, DATABASE_URL: 'http://plain.example.com' }), ConfigError, 'https 만');
});

test('설정: 에뮬레이터 모드는 이 PC 주소만 받고, DB 는 그 주소로만 간다', () => {
  const c = confOf(EMU_ENV);
  assert.equal(c.emulator, true);
  assert.equal(c.dbBase, 'http://127.0.0.1:9000');
  assert.equal(c.ns, 'demo-mawaverse-default-rtdb');
  assert.deepEqual(c.origins, []);
  assert.equal(confOf({ ...EMU_ENV, FIREBASE_DATABASE_EMULATOR_HOST: 'localhost:9000' }).emulator, true);
  for (const bad of ['10.0.0.5:9000', 'evil.example.com:9000', '127.0.0.1', '127.0.0.1:9000/x', 'localhost:9000@evil.com'])
    assert.throws(() => confOf({ ...EMU_ENV, FIREBASE_DATABASE_EMULATOR_HOST: bad }), ConfigError, bad);
});

test('설정: 배포되는 설정 파일·비밀값 목록에 에뮬레이터 주소가 없다 (있으면 서명 확인이 꺼진다)', () => {
  const wr = read('../worker/wrangler.jsonc');
  const code = wr.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/EMULATOR/i.test(code), 'wrangler.jsonc');
  assert.ok(!/"vars"/.test(code), '값은 비밀값으로만 넣는다');
  assert.match(code, /"crons":\s*\[\s*"\*\/5 \* \* \* \*"\s*\]/);
  const secrets = buildSecrets({ WORKER_FIREBASE_SA: JSON.stringify(SA), FIREBASE_PROJECT_ID: PROJECT, DATABASE_URL: DB_URL, DISCORD_WEBHOOK_URL: HOOK, FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9000' });
  assert.deepEqual(Object.keys(secrets).sort(), ['DATABASE_URL', 'DISCORD_WEBHOOK_URL', 'FIREBASE_PROJECT_ID', 'FIREBASE_SA']);
  assert.ok(/^\.dev\.vars/m.test(read('../.gitignore')), '.dev.vars 는 git 에 올리지 않는다');
  assert.ok(!/EMULATOR/.test(read('../.github/workflows/deploy.yml')));
});

test('base64url: 오가도 같은 값', () => {
  for (const s of ['', 'a', 'ab', 'abc', '한글 ✓', '{"a":1}']) assert.equal(b64uToText(textToB64u(s)), s);
  assert.deepEqual([...b64uToBytes(bytesToB64u(new Uint8Array([0, 250, 251, 252, 253, 254, 255])))], [0, 250, 251, 252, 253, 254, 255]);
  assert.ok(!/[+/=]/.test(bytesToB64u(new Uint8Array([251, 255, 254, 62, 63]))));
});

// ───────────── 로그인 증명서 ─────────────
test('증명서: 구글이 서명한 우리 프로젝트의 것만 받는다', async () => {
  fresh();
  const W = world();
  const conf = confOf(ENV);
  const v = (t, now = NOW) => verifyIdToken(t, conf, now, W.fetch);
  assert.equal(await v(await mint()), 'u1');
  assert.equal(await v(await mint({ sub: 'someone-else' })), 'someone-else');
  assert.equal(await v(await mint({ aud: 'other-project' })), null, '다른 프로젝트');
  assert.equal(await v(await mint({ iss: 'https://securetoken.google.com/other-project' })), null);
  assert.equal(await v(await mint({ iss: `https://evil.example.com/${PROJECT}` })), null);
  assert.equal(await v(await mint({ exp: Math.floor(NOW / 1000) - 1 })), null, '기한이 지났다');
  assert.equal(await v(await mint({ exp: Math.floor(NOW / 1000) })), null, '기한이 딱 지금');
  assert.equal(await v(await mint({ iat: Math.floor(NOW / 1000) + 600 })), null, '아직 발급되지 않은 시각');
  assert.equal(await v(await mint({ iat: Math.floor(NOW / 1000) + 20 })), 'u1', '시계 차이 30초는 봐준다');
  assert.equal(await v(await mint({ auth_time: Math.floor(NOW / 1000) + 600 })), null);
  assert.equal(await v(await mint({ sub: '' })), null);
  assert.equal(await v(await mint({ sub: undefined })), null);
  assert.equal(await v(await mint({ sub: 'x'.repeat(129) })), null);
  assert.equal(await v(await mint({ exp: undefined })), null);
  assert.equal(await v(await mint({}, { keys: otherKeys })), null, '남이 서명한 것');
  assert.equal(await v(await mint({}, { unsigned: true })), null, '서명이 없는 것');
  assert.equal(await v(await mint({}, { head: { alg: 'none' }, unsigned: true })), null, 'alg none');
  assert.equal(await v(await mint({}, { head: { alg: 'HS256' } })), null);
  // 서명은 그대로 두고 내용만 바꾼 것
  const [h, , s] = (await mint()).split('.');
  const forged = `${h}.${textToB64u(JSON.stringify({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: 'admin-uid', auth_time: 1, iat: 1, exp: Math.floor(NOW / 1000) + 999 }))}.${s}`;
  assert.equal(await v(forged), null);
  for (const junk of ['', 'a.b', 'a.b.c', 'a.b.c.d', '....', 'x'.repeat(5000), `${h}.%%%.${s}`]) assert.equal(await v(junk), null, junk.slice(0, 12));
});

test('증명서: 공개 열쇠는 기억해 두고, 모르는 열쇠 id 로는 1분에 한 번만 다시 받는다', async () => {
  fresh();
  const W = world();
  const conf = confOf(ENV);
  const t = await mint();
  await verifyIdToken(t, conf, NOW, W.fetch);
  await verifyIdToken(t, conf, NOW + 1000, W.fetch);
  assert.equal(W.calls.jwk, 1, '두 번째는 다시 받지 않는다');
  const odd = await mint({}, { head: { kid: 'unknown-kid' } });
  assert.equal(await verifyIdToken(odd, conf, NOW + 2000, W.fetch), null);
  assert.equal(await verifyIdToken(odd, conf, NOW + 3000, W.fetch), null);
  assert.equal(W.calls.jwk, 1, '방금 받았으면 다시 받지 않는다');
  assert.equal(await verifyIdToken(odd, conf, NOW + 62000, W.fetch), null);
  assert.equal(W.calls.jwk, 2, '1분 뒤에는 한 번 다시 받는다 (열쇠가 바뀌었을 수 있다)');
  const later = NOW + 62000 + 3600 * 1000 + 1;
  assert.equal(await verifyIdToken(await mint({}, { now: later }), conf, later, W.fetch), 'u1');
  assert.equal(W.calls.jwk, 3, 'max-age 가 지나면 다시 받는다');
});

test('증명서: 에뮬레이터 모드에서는 서명 없는 증명서를 받되 나머지는 똑같이 본다', async () => {
  fresh();
  const W = world();
  const conf = confOf(EMU_ENV);
  const emu = { project: 'demo-mawaverse', unsigned: true, head: { alg: 'none', kid: undefined } };
  assert.equal(await verifyIdToken(await mint({}, emu), conf, NOW, W.fetch), 'u1');
  assert.equal(await verifyIdToken(await mint({ exp: 1 }, emu), conf, NOW, W.fetch), null);
  assert.equal(await verifyIdToken(await mint({}, { ...emu, project: 'mawaverse' }), conf, NOW, W.fetch), null, '실제 프로젝트의 증명서는 안 받는다');
  assert.equal(W.calls.jwk, 0, '구글에 묻지 않는다');
});

// ───────────── 구글 토큰 ─────────────
test('구글 토큰: 서비스 계정 열쇠로 서명해 받고, 기한까지 기억한다', async () => {
  fresh();
  const W = world();
  assert.equal(await accessToken(ENV.FIREBASE_SA, NOW, W.fetch), 'tok1');
  const [h, b, s] = W.assertion.split('.');
  assert.deepEqual(JSON.parse(b64uToText(h)), { alg: 'RS256', typ: 'JWT' });
  const claims = JSON.parse(b64uToText(b));
  assert.equal(claims.iss, SA.client_email);
  assert.equal(claims.aud, TOKEN_URL);
  assert.equal(claims.scope, SCOPES);
  assert.equal(claims.iat, Math.floor(NOW / 1000));
  assert.ok(claims.exp - claims.iat <= 3600);
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', saKeys.publicKey, b64uToBytes(s), new TextEncoder().encode(`${h}.${b}`)), '서명이 서비스 계정 열쇠의 것');
  assert.equal(await accessToken(ENV.FIREBASE_SA, NOW + 3000 * 1000, W.fetch), 'tok1');
  assert.equal(W.calls.token, 1);
  assert.equal(await accessToken(ENV.FIREBASE_SA, NOW + 3301 * 1000, W.fetch), 'tok2', '끝나기 5분 전부터 새로 받는다');
});

test('구글 토큰: 한꺼번에 불러도 한 번만 묻고, 실패 글에 구글의 답을 싣지 않는다', async () => {
  fresh();
  const W = world();
  const got = await Promise.all([1, 2, 3, 4].map(() => accessToken(ENV.FIREBASE_SA, NOW, W.fetch)));
  assert.deepEqual(got, ['tok1', 'tok1', 'tok1', 'tok1']);
  assert.equal(W.calls.token, 1);
  fresh();
  W.tokenStatus = 400;
  await assert.rejects(accessToken(ENV.FIREBASE_SA, NOW, W.fetch), (e) => e.message === '구글 인증 실패: HTTP 400');
  await assert.rejects(accessToken('not json', NOW, W.fetch), /^Error: 구글 인증 실패: 서비스 계정 열쇠를 읽지 못했습니다$/);
  await assert.rejects(accessToken('{"client_email":"a"}', NOW, W.fetch), /필요한 칸이 없습니다/);
  await assert.rejects(accessToken(JSON.stringify({ client_email: 'a', private_key: 'garbage' }), NOW, W.fetch), /열쇠의 모양이 틀립니다/);
});

// ───────────── DB ─────────────
test('DB: 읽기·쓰기·여러 경로 쓰기와 서버가 채우는 값', async () => {
  fresh();
  const W = world({ a: { b: 1, c: { d: 2 } } });
  const db = makeDb(confOf(ENV), () => accessToken(ENV.FIREBASE_SA, NOW, W.fetch), W.fetch);
  assert.equal(await db.get('a/b'), 1);
  assert.equal(await db.get('nope/x'), null);
  assert.deepEqual(await db.get('a', { shallow: true }), { b: true, c: true });
  await db.put('a/b', 5);
  await db.put('a/c', null);
  assert.deepEqual(W.root.a, { b: 5 });
  await db.update({ 'a/b': increment(2), 'x/y/z': SERVER_TIME, 'a/gone': null });
  assert.deepEqual(W.root, { a: { b: 7 }, x: { y: { z: NOW } } });
  await db.update({});
  assert.deepEqual(db.stats, { reads: 3, writes: 3 }, '빈 쓰기는 보내지 않는다');
  assert.ok(W.calls.db.every((c) => c.auth === 'Bearer tok1' && c.origin === new URL(DB_URL).origin));
  assert.ok(W.calls.db.filter((c) => c.method !== 'GET').every((c) => c.q.print === 'silent'), '조건 없는 쓰기의 응답은 받지 않는다 (전송량)');
  assert.equal(W.calls.token, 1);
});

test('DB: 경로에 못 쓰는 글자·빈 마디를 막고, 열쇠는 주소에 맞게 바꿔 싣는다', async () => {
  fresh();
  const W = world({ users: { 'a b+c': { nick: '가' } } });
  const db = makeDb(confOf(ENV), async () => 'tok1', W.fetch);
  assert.equal(await db.get('users/a b+c/nick'), '가');
  for (const bad of ['', '/a', 'a/', 'a//b', 'a/../b', 'a/b.json', 'a/$x', 'a/#', 'a/[0]', 'a/b\n', '.info/connected'])
    assert.throws(() => checkPath(bad), DbError, JSON.stringify(bad));
  await assert.rejects(db.get('users/../admins'), DbError);
  await assert.rejects(db.update({ 'ok/path': 1, 'bad/../path': 2 }), DbError);
  assert.equal(W.calls.db.length, 1, '잘못된 경로는 보내지 않는다');
});

test('DB: 조건부 쓰기는 그 사이에 값이 바뀌면 다시 읽어서 한다 (잃어버리는 쓰기가 없다)', async () => {
  fresh();
  const W = world({ n: 10 });
  const db = makeDb(confOf(ENV), async () => 'tok1', W.fetch);
  const add = () => db.cas('n', (cur) => ({ value: cur + 1, result: cur + 1 }));
  assert.deepEqual(await add(), { committed: true, result: 11 });
  // 읽고 쓰는 사이에 남이 두 번 끼어든다
  let cut = 2;
  W.beforeWrite = () => { if (cut-- > 0) W.root.n += 100; };
  assert.deepEqual(await add(), { committed: true, result: 212 });
  assert.equal(W.root.n, 212);
  // 계속 끼어들면 포기하고 알린다 (값을 덮어쓰지 않는다)
  W.beforeWrite = () => { W.root.n += 1; };
  await assert.rejects(add(), (e) => e instanceof DbError && e.status === 409);
  W.beforeWrite = null;
  // 계산하다 그만두면 쓰지 않는다
  const before = W.calls.db.length;
  assert.deepEqual(await db.cas('n', () => ({ abort: 'no' })), { committed: false, result: 'no' });
  assert.equal(W.calls.db.length - before, 1);
  // 없는 값에도 된다
  assert.deepEqual(await db.cas('fresh/k', (cur) => ({ value: (cur ?? 0) + 1, result: 1 })), { committed: true, result: 1 });
  assert.equal(W.root.fresh.k, 1);
});

test('DB: 실패 글에는 경로의 맨 앞 마디만 들어간다', async () => {
  fresh();
  const W = world();
  const db = makeDb(confOf(ENV), async () => 'wrong-token', W.fetch);
  await assert.rejects(db.get('wallet/SECRETUID/c'), (e) => e.message === 'DB 읽기 실패 (wallet): HTTP 401' && e.status === 401);
  await assert.rejects(db.put('wallet/SECRETUID/c', 1), (e) => e.message === 'DB 쓰기 실패 (wallet): HTTP 401');
  W.dbDown = true;
  await assert.rejects(db.get('wallet/SECRETUID/c'), (e) => e.message === 'DB 읽기 실패 (wallet): 연결하지 못했습니다');
});

// ───────────── 승인·이용 시간 ─────────────
test('승인·이용 시간: 규칙의 조건(관리자이거나, 승인되고 이용 시간)과 같고 꼭 필요한 것만 읽는다', async () => {
  const holiday = Object.keys(HOLIDAYS).find((k) => /^\d{4}-\d\d-\d\d$/.test(k) && k > '2026-12' && ![0, 6].includes(new Date(`${k}T03:00:00Z`).getUTCDay()));
  assert.ok(holiday, '평일인 공휴일이 목록에 있다');
  assert.equal(workHours(WORK), true);
  assert.equal(workHours(SAT), false);
  assert.equal(workHours(LUNCH), false);
  assert.equal(workHours(at(`${holiday}T10:00:00`)), false);
  assert.equal(workHours(at('2026-12-23T08:59:59')), false);
  assert.equal(workHours(at('2026-12-23T18:00:00')), false);
  const run = async (root, now, uid = 'u1') => {
    const W = world(root);
    const db = makeDb(confOf(ENV), async () => 'tok1', W.fetch);
    const r = await gate(db, whoOf(db, uid), now);
    return [r.ok ? 'ok' : r.code, W.calls.db.map((c) => c.path).join(' ')];
  };
  const ok = { approved: { u1: true } };
  assert.deepEqual(await run(ok, SAT), ['ok', 'approved/u1'], '보통은 한 번만 읽는다');
  assert.deepEqual(await run(ok, LUNCH), ['ok', 'approved/u1']);
  assert.deepEqual(await run(ok, at(`${holiday}T10:00:00`)), ['ok', 'approved/u1']);
  assert.deepEqual(await run(ok, WORK), ['ok', 'approved/u1 config/hoursBlock'], '차단 설정이 꺼져 있으면 근무시간에도 된다');
  assert.deepEqual(await run({ ...ok, config: { hoursBlock: false } }, WORK), ['ok', 'approved/u1 config/hoursBlock']);
  assert.deepEqual(await run({ ...ok, config: { hoursBlock: true } }, WORK), ['hours', 'approved/u1 config/hoursBlock admins/u1']);
  assert.deepEqual(await run({ ...ok, config: { hoursBlock: true }, admins: { u1: true } }, WORK), ['ok', 'approved/u1 config/hoursBlock admins/u1']);
  assert.deepEqual(await run({ ...ok, config: { hoursBlock: true } }, SAT), ['ok', 'approved/u1']);
  assert.deepEqual(await run({}, SAT), ['unapproved', 'approved/u1 admins/u1']);
  assert.deepEqual(await run({ approved: { u1: false } }, SAT), ['unapproved', 'approved/u1 admins/u1']);
  assert.deepEqual(await run({ approved: { other: true } }, SAT), ['unapproved', 'approved/u1 admins/u1']);
  assert.deepEqual(await run({ admins: { u1: true }, config: { hoursBlock: true } }, WORK), ['ok', 'approved/u1 admins/u1'], '관리자는 승인·시간과 무관');
  assert.deepEqual(await run({ approved: { u1: true }, admins: { u1: 'yes' }, config: { hoursBlock: true } }, WORK), ['hours', 'approved/u1 config/hoursBlock admins/u1'], '관리자 표시는 true 여야 한다');
});

// ───────────── 요청 처리 ─────────────
test('요청: 살아 있는지 묻는 주소는 로그인 없이 답하고 바깥에 아무것도 보내지 않는다', async () => {
  fresh();
  const W = world();
  for (const p of ['/', '/health']) {
    const r = await handle(new Request(`https://api.test${p}`), {}, W.deps);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, name: 'mawaverse-api' });
  }
  assert.deepEqual([W.calls.jwk, W.calls.token, W.calls.db.length], [0, 0, 0]);
});

test('요청: 설정이 없으면 503, 없는 액션은 404, POST 가 아니면 405 (바깥에 묻기 전에 걸러진다)', async () => {
  fresh();
  const W = world({ approved: { u1: true } });
  const token = await mint();
  assert.equal((await handle(post('ping', { token }), {}, W.deps)).status, 503);
  for (const name of ['nope', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'Ping', 'ping/extra', 'a'.repeat(40)]) {
    const r = await handle(new Request(`https://api.test/api/${name}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{}' }), ENV, W.deps);
    assert.equal(r.status, 404, name);
  }
  assert.equal((await handle(new Request('https://api.test/other', { method: 'POST' }), ENV, W.deps)).status, 404);
  assert.equal((await handle(new Request('https://api.test/api/ping', { headers: { Authorization: `Bearer ${token}` } }), ENV, W.deps)).status, 405);
  assert.deepEqual([W.calls.jwk, W.calls.token, W.calls.db.length], [0, 0, 0]);
});

test('요청: 증명서가 없거나 틀리면 401 이고 DB 에 닿지 않는다', async () => {
  fresh();
  const W = world({ approved: { u1: true } });
  const { value: r } = await quiet(async () => [
    await call(W, 'ping'),
    await call(W, 'ping', { headers: { Authorization: 'Basic abc' } }),
    await call(W, 'ping', { token: 'garbage' }),
    await call(W, 'ping', { token: await mint({}, { keys: otherKeys }) }),
    await call(W, 'ping', { token: await mint({ exp: 1 }) }),
  ]);
  for (const x of r) assert.deepEqual([x.status, x.body], [401, { ok: false, code: 'auth' }]);
  assert.deepEqual([W.calls.token, W.calls.db.length], [0, 0]);
});

test('요청: 본문이 크거나 JSON 객체가 아니면 거절한다', async () => {
  fresh();
  const W = world({ approved: { u1: true } });
  const token = await mint();
  const { value: r } = await quiet(async () => [
    await call(W, 'ping', { token, body: JSON.stringify({ x: 'a'.repeat(9000) }) }),
    await call(W, 'ping', { token, body: '{not json' }),
    await call(W, 'ping', { token, body: '[1,2]' }),
    await call(W, 'ping', { token, body: '"text"' }),
    await call(W, 'ping', { token, body: 'null' }),
  ]);
  assert.deepEqual(r.map((x) => [x.status, x.body.code]), [[413, 'big'], [400, 'bad'], [400, 'bad'], [400, 'bad'], [400, 'bad']]);
  assert.equal(W.calls.db.length, 0);
});

test('요청: 승인된 사람의 ping 은 DB 를 한 번만 읽고 답한다', async () => {
  fresh();
  const W = world({ approved: { u1: true } });
  const { value: r, out } = await quiet(async () => call(W, 'ping', { token: await mint() }));
  assert.deepEqual([r.status, r.body], [200, { ok: true, t: NOW }]);
  assert.deepEqual(W.calls.db.map((c) => `${c.method} ${c.path}`), ['GET approved/u1']);
  assert.equal(W.calls.token, 1);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  // 기록에는 액션·결과·시간만
  assert.equal(out.length, 1);
  assert.deepEqual(Object.keys(JSON.parse(out[0])), ['a', 's', 'ms']);
  assert.ok(!out.join(' ').includes('u1'));
});

test('요청: 승인 안 된 사람·차단 시간의 사람은 403, 관리자 전용은 관리자만', async () => {
  fresh();
  const W = world({ approved: { u1: true, adm: true }, admins: { adm: true }, config: { hoursBlock: true } });
  const { value: r } = await quiet(async () => {
    const out = {};
    out.nobody = await call(W, 'ping', { token: await mint({ sub: 'stranger' }) });
    out.user = await call(W, 'selftest', { token: await mint() });
    assert.equal(W.root.ops, undefined, '거절된 요청은 아무것도 쓰지 않는다');
    out.admin = await call(W, 'selftest', { token: await mint({ sub: 'adm' }) });
    out.again = await call(W, 'selftest', { token: await mint({ sub: 'adm' }) });
    W.serverNow = WORK;
    out.blocked = await call(W, 'ping', { token: await mint({}, { now: WORK }) });
    out.adminAtWork = await call(W, 'ping', { token: await mint({ sub: 'adm' }, { now: WORK }) });
    return out;
  });
  assert.deepEqual([r.nobody.status, r.nobody.body], [403, { ok: false, code: 'unapproved' }]);
  assert.deepEqual([r.user.status, r.user.body], [403, { ok: false, code: 'admin' }]);
  assert.equal(r.admin.status, 200);
  assert.equal(r.admin.body.n, 1);
  assert.equal(r.again.body.n, 2);
  assert.equal(typeof r.admin.body.ms.cas, 'number');
  assert.equal(W.get(SELFTEST_PATH).n, 2);
  assert.equal(W.get(SELFTEST_PATH).at, NOW);
  assert.deepEqual([r.blocked.status, r.blocked.body.code], [403, 'hours']);
  assert.equal(r.adminAtWork.status, 200);
});

test('요청: 한꺼번에 온 요청이 같은 값을 고쳐도 성공한 만큼만 정확히 는다', async () => {
  fresh();
  const W = world({ approved: { adm: true }, admins: { adm: true } });
  const token = await mint({ sub: 'adm' });
  const { value: rs } = await quiet(() => Promise.all(Array.from({ length: 10 }, () => call(W, 'selftest', { token }))));
  const okN = rs.filter((r) => r.status === 200).length;
  assert.ok(okN >= 1);
  assert.ok(rs.every((r) => r.status === 200 || (r.status === 409 && r.body.code === 'busy')), '성공이 아니면 "잠시 후 다시"로 알린다');
  assert.equal(W.get(SELFTEST_PATH).n, okN, '성공한 요청 수와 값이 같다');
  assert.deepEqual(rs.filter((r) => r.status === 200).map((r) => r.body.n).sort((a, b) => a - b), Array.from({ length: okN }, (_x, i) => i + 1), '같은 번호를 받은 요청이 없다');
});

test('요청: DB 나 구글이 죽으면 500 으로 답하고 속사정을 싣지 않는다', async () => {
  fresh();
  const W = world({ approved: { u1: true } });
  const token = await mint();
  W.dbDown = true;
  const { value: r, out } = await quiet(() => call(W, 'ping', { token }));
  assert.deepEqual([r.status, r.body], [500, { ok: false, code: 'server' }]);
  assert.ok(out.some((l) => l === 'ping: DB 읽기 실패 (approved): 연결하지 못했습니다'));
  assert.ok(!out.join(' ').includes('firebasedatabase'), '기록에 주소가 남지 않는다');
  fresh();
  W.dbDown = false;
  W.tokenStatus = 401;
  const { value: r2, out: out2 } = await quiet(() => call(W, 'ping', { token }));
  assert.deepEqual([r2.status, r2.body], [500, { ok: false, code: 'server' }]);
  assert.ok(out2.some((l) => l === 'ping: 구글 인증 실패: HTTP 401'));
  assert.ok(!out2.join(' ').includes('secret detail'));
});

test('요청: 브라우저에는 우리 화면 주소에서 온 요청에만 읽기를 허락한다 (CORS)', async () => {
  fresh();
  const W = world({ approved: { u1: true } });
  const token = await mint();
  const good = `https://${PROJECT}.web.app`;
  const pre = (origin, env = ENV) => handle(new Request('https://api.test/api/ping', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type,x-mv' } }), env, W.deps);
  const p = await pre(good);
  assert.equal(p.status, 204);
  assert.equal(p.headers.get('access-control-allow-origin'), good);
  assert.match(p.headers.get('access-control-allow-headers'), /Authorization/);
  assert.match(p.headers.get('access-control-allow-headers'), /X-MV/);
  assert.equal(p.headers.get('vary'), 'Origin');
  for (const bad of ['https://evil.example.com', `https://${PROJECT}.web.app.evil.com`, `http://${PROJECT}.web.app`, 'http://localhost:5173', 'null'])
    assert.equal((await pre(bad)).headers.get('access-control-allow-origin'), null, bad);
  const { value: r } = await quiet(async () => [await call(W, 'ping', { token, origin: good }), await call(W, 'ping', { token, origin: 'https://evil.example.com' }), await call(W, 'nope', { token, origin: good }), await call(W, 'ping', { origin: good })]);
  assert.equal(r[0].headers.get('access-control-allow-origin'), good);
  assert.equal(r[1].headers.get('access-control-allow-origin'), null);
  assert.equal(r[2].headers.get('access-control-allow-origin'), good, '거절 응답도 화면이 읽을 수 있어야 한다');
  assert.equal(r[3].headers.get('access-control-allow-origin'), good);
  assert.deepEqual([W.calls.jwk, W.calls.token], [1, 1], '미리 묻는 요청(OPTIONS)은 바깥에 아무것도 보내지 않는다');
  // 로컬 주소는 에뮬레이터 모드에서만
  assert.equal((await pre('http://localhost:5173', EMU_ENV)).headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.equal((await pre('http://127.0.0.1:5173', EMU_ENV)).headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');
  assert.equal((await pre(good, EMU_ENV)).headers.get('access-control-allow-origin'), null);
});

test('요청: 에뮬레이터 모드는 이 PC 의 DB 로만 가고 구글에 묻지 않는다', async () => {
  fresh();
  const W = world({ approved: { u1: true } });
  const token = await mint({}, { project: 'demo-mawaverse', unsigned: true, head: { alg: 'none', kid: undefined } });
  const { value: r } = await quiet(() => call(W, 'ping', { token }, EMU_ENV));
  assert.equal(r.status, 200);
  assert.deepEqual(W.calls.db.map((c) => [c.origin, c.auth, c.q.ns]), [['http://127.0.0.1:9000', 'Bearer owner', 'demo-mawaverse-default-rtdb']]);
  assert.deepEqual([W.calls.jwk, W.calls.token], [0, 0]);
  // 같은 증명서를 실제 설정으로 보내면 거절된다
  const { value: r2 } = await quiet(() => call(W, 'ping', { token }));
  assert.equal(r2.status, 401);
});

test('액션 목록: 이름은 주소 규칙에 맞고, 화면 버전을 받는다', async () => {
  for (const name of Object.keys(ACTIONS)) assert.match(name, /^[a-z][A-Za-z0-9]{0,31}$/);
  fresh();
  const W = world({ approved: { u1: true } });
  let seen = null;
  ACTIONS.zzProbe = { async run(c) { seen = { uid: c.uid, v: c.clientVersion, body: c.body, now: c.now }; return { echo: 1 }; } };
  try {
    const { value: r } = await quiet(async () => call(W, 'zzProbe', { token: await mint(), body: { a: 1 }, headers: { 'X-MV': '99' } }));
    assert.deepEqual(r.body, { ok: true, echo: 1 });
    assert.deepEqual(seen, { uid: 'u1', v: 99, body: { a: 1 }, now: NOW });
  } finally { delete ACTIONS.zzProbe; }
});

// ───────────── 예약 실행 ─────────────
test('예약 실행: 웹후크가 없으면 가입 신청을 읽지 않고, 돌았다는 표시만 적는다', async () => {
  fresh();
  const W = world({ signups: { a: { at: 5, name: '실명', reason: '사유' } } });
  for (const hook of [undefined, '', 'off', 'not a url', 'http://plain.example.com/hook', 'ftp://x/y']) {
    const { value: r } = await quiet(() => cron({ ...ENV, DISCORD_WEBHOOK_URL: hook }, W.deps));
    assert.deepEqual(r, { signup: 'off' }, String(hook));
  }
  assert.ok(W.calls.db.every((c) => c.method === 'PUT' && c.path === CRON_PATH));
  assert.equal(W.get(CRON_PATH).r, 'off');
  assert.equal(W.get(CRON_PATH).t, NOW);
  assert.equal(W.calls.hook.length, 0);
  assert.equal(webhookOf('http://127.0.0.1:7777/hook', confOf(EMU_ENV)), 'http://127.0.0.1:7777/hook', '로컬 시험에서만 http 를 받는다');
  assert.equal(webhookOf('http://127.0.0.1:7777/hook', confOf(ENV)), null);
});

test('예약 실행: 새 가입 신청을 한 번만 알리고, 실명·사유는 읽지도 보내지도 않는다', async () => {
  fresh();
  const W = world({
    signups: { a: { at: 100, name: '김실명', reason: '비밀 사유' }, b: { at: 200, name: '이실명', reason: 'x' }, done: { at: 50, name: '박실명', reason: 'y' } },
    approved: { done: true },
    [STATE_PATH.split('/')[0]]: { signupNotify: { t: 100 } },
  });
  const env = { ...ENV, DISCORD_WEBHOOK_URL: HOOK };
  const { value: r1, out } = await quiet(() => cron(env, W.deps));
  assert.deepEqual(r1, { signup: 'sent' });
  assert.equal(W.calls.hook.length, 1);
  assert.match(W.calls.hook[0].content, /가입 신청 1건/);
  assert.match(W.calls.hook[0].content, new RegExp(`https://${PROJECT}\\.web\\.app/admin\\.html`));
  assert.deepEqual(W.calls.hook[0].allowed_mentions, { parse: [] });
  assert.deepEqual(W.get(STATE_PATH), { t: 200 });
  assert.equal(W.get(CRON_PATH).r, 'sent');
  const reads = W.calls.db.filter((c) => c.method === 'GET');
  assert.deepEqual(reads.map((c) => c.path + (c.q.shallow ? '?shallow' : '')), ['signups?shallow', 'approved?shallow', STATE_PATH, 'signups/a/at', 'signups/b/at']);
  const all = JSON.stringify(W.calls.hook) + out.join(' ');
  for (const secret of ['실명', '사유', '"a"', HOOK]) assert.ok(!all.includes(secret), secret);
  const { value: r2 } = await quiet(() => cron(env, W.deps));
  assert.deepEqual(r2, { signup: 'none' });
  assert.equal(W.calls.hook.length, 1, '같은 신청을 또 알리지 않는다');
});

test('예약 실행: 전송이 실패하면 표시를 남기고 던지되, 알린 시각은 그대로 둔다 (다음에 다시 알린다)', async () => {
  fresh();
  const W = world({ signups: { a: { at: 300 } }, ops: { signupNotify: { t: 100 } } });
  const env = { ...ENV, DISCORD_WEBHOOK_URL: HOOK };
  W.hookStatus = 500;
  const { out } = await quiet(() => assert.rejects(cron(env, W.deps), (e) => e.message === '디스코드 전송 실패: HTTP 500'));
  assert.deepEqual(W.get(STATE_PATH), { t: 100, e: 1 });
  assert.equal(W.get(CRON_PATH).r, 'fail');
  assert.ok(!out.join(' ').includes('discord.test'), '기록에 웹후크 주소가 남지 않는다');
  const { value: r2 } = await quiet(() => cron(env, W.deps));
  assert.deepEqual(r2, { signup: 'fail' }, '이어지는 실패는 던지지 않는다');
  W.hookStatus = 204;
  const { value: r3 } = await quiet(() => cron(env, W.deps));
  assert.deepEqual(r3, { signup: 'sent' });
  assert.deepEqual(W.get(STATE_PATH), { t: 300 });
});

test('예약 실행: 입구(scheduled)가 cron 을 부르고, 설정이 없으면 던진다', async () => {
  fresh();
  assert.equal(typeof worker.fetch, 'function');
  await assert.rejects(worker.scheduled({}, {}), ConfigError);
});

// ───────────── 배포 준비 ─────────────
test('비밀값 파일: 열쇠에서 필요한 두 칸만 싣고, 틀린 열쇠는 값 없이 알린다', () => {
  const env = { WORKER_FIREBASE_SA: JSON.stringify(SA), FIREBASE_PROJECT_ID: PROJECT, DATABASE_URL: DB_URL };
  const s = buildSecrets(env);
  assert.deepEqual(Object.keys(JSON.parse(s.FIREBASE_SA)).sort(), ['client_email', 'private_key']);
  assert.equal(s.DISCORD_WEBHOOK_URL, 'off', '웹후크가 없으면 끈다 (전에 넣은 값이 남지 않게)');
  assert.equal(buildSecrets({ ...env, DISCORD_WEBHOOK_URL: ` ${HOOK}\n` }).DISCORD_WEBHOOK_URL, HOOK);
  assert.ok(confOf(s), '만든 값으로 설정이 읽힌다');
  const bad = (over, re) => assert.throws(() => buildSecrets({ ...env, ...over }), (e) => re.test(e.message) && !e.message.includes('PRIVATE') && !e.message.includes(SA.client_email));
  bad({ WORKER_FIREBASE_SA: 'nope' }, /JSON 이 아닙니다/);
  bad({ WORKER_FIREBASE_SA: JSON.stringify({ client_email: 'a@b' }) }, /client_email·private_key/);
  bad({ WORKER_FIREBASE_SA: JSON.stringify({ ...SA, project_id: 'another-project' }) }, /다른 프로젝트/);
  bad({ FIREBASE_PROJECT_ID: '' }, /FIREBASE_PROJECT_ID/);
  bad({ DATABASE_URL: '' }, /DATABASE_URL/);
});

test('배포: 서버 도우미는 Cloudflare 값이 있을 때만, 화면보다 먼저 올린다', () => {
  const y = read('../.github/workflows/deploy.yml');
  const step = y.indexOf('wrangler@4 deploy');
  assert.ok(step > 0);
  assert.ok(step < y.indexOf('firebase-tools@15 deploy'), '서버 도우미가 먼저 (새 화면이 옛 서버를 부르지 않게)');
  assert.ok(step > y.indexOf('npm test'), '테스트 뒤에');
  assert.match(y, /--secrets-file/);
  assert.match(y, /건너뜁니다/);
  for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'WORKER_FIREBASE_SA']) assert.ok(y.includes(`secrets.${name}`), name);
  // 없어도 게임 배포가 멈추지 않는다: 꼭 있어야 하는 Secrets 목록에는 넣지 않는다
  const must = y.slice(y.indexOf('Check secrets'), y.indexOf('actions/checkout'));
  assert.ok(!/CLOUDFLARE|WORKER_/.test(must));
});

// ───────────── 화면 쪽 도우미 (src/firebase/server.ts) ─────────────
test('화면: 서버 도우미 주소는 설정에서 읽고, 없으면 에뮬레이터 모드에서만 이 PC 를 쓴다', () => {
  assert.equal(SERVER_URL, 'https://api.example.test');
  assert.equal(serverUrlOf(' https://x.workers.dev// ', false), 'https://x.workers.dev');
  assert.equal(serverUrlOf(undefined, false), '');
  assert.equal(serverUrlOf('', false), '');
  assert.equal(serverUrlOf(undefined, true), 'http://127.0.0.1:8787');
  assert.equal(serverUrlOf('https://x.workers.dev', true), 'https://x.workers.dev');
});

test('화면: 로그인 증명서와 버전을 실어 보내고, 서버의 답과 실패의 종류를 그대로 돌려준다', async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  let reply = () => Response.json({ ok: true, t: 5 });
  globalThis.fetch = async (url, init) => { sent.push({ url, init }); return reply(init); };
  try {
    globalThis.__auth.currentUser = null;
    assert.deepEqual(await callServer('ping'), { ok: false, code: 'auth' });
    assert.equal(sent.length, 0, '로그인이 없으면 보내지 않는다');
    globalThis.__auth.currentUser = { getIdToken: async () => 'id-token-1' };
    assert.deepEqual(await callServer('ping', { a: 1 }), { ok: true, t: 5 });
    assert.equal(sent[0].url, 'https://api.example.test/api/ping');
    assert.equal(sent[0].init.method, 'POST');
    assert.deepEqual(sent[0].init.headers, { Authorization: 'Bearer id-token-1', 'Content-Type': 'application/json', 'X-MV': '99' });
    assert.equal(sent[0].init.body, '{"a":1}');
    reply = () => Response.json({ ok: false, code: 'hours' }, { status: 403 });
    assert.deepEqual(await callServer('ping'), { ok: false, code: 'hours' });
    reply = () => new Response('<html>502</html>', { status: 502 });
    assert.deepEqual(await callServer('ping'), { ok: false, code: 'server' });
    reply = () => Response.json({ weird: true });
    assert.deepEqual(await callServer('ping'), { ok: false, code: 'server' });
    reply = () => { throw new TypeError('Failed to fetch'); };
    assert.deepEqual(await callServer('ping'), { ok: false, code: 'offline' });
    // 답이 오지 않으면 기다리다 끊는다
    reply = (init) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));
    assert.deepEqual(await callServer('ping', {}, 30), { ok: false, code: 'offline' });
    globalThis.__auth.currentUser = { getIdToken: async () => { throw new Error('network'); } };
    assert.deepEqual(await callServer('ping'), { ok: false, code: 'offline' });
  } finally {
    globalThis.fetch = realFetch;
    globalThis.__auth.currentUser = null;
  }
});
