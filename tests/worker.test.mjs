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
const { accessToken, resetToken, TOKEN_URL, SCOPES, AUTH_SCOPE } = await import('../worker/src/google.ts');
const { makeDb, checkPath, DbError, SERVER_TIME, increment } = await import('../worker/src/rtdb.ts');
const { gate, gateCached, resetGate, GATE_TTL_MS, whoOf, workHours } = await import('../worker/src/gate.ts');
const { seedOf, resetSlots, JACKPOT_PATH } = await import('../worker/src/slots.ts');
const { DUEL_OPS, settleDuel, sweepDuels } = await import('../worker/src/duel.ts');
const DU = await import('../src/shared/duel.ts');
// 예약 실행의 뒤처리가 읽는 서버 전용 색인 (가입 알림 시험에서는 이 읽기를 빼고 센다)
const { POKER_OPS } = await import('../worker/src/poker.ts');
const PK = await import('../src/shared/poker.ts');
const SWEEPS = [DUEL_OPS, POKER_OPS];
const DB = await import('../src/shared/derby.ts');
const SL = await import('../src/shared/slots.ts');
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
  const calls = { jwk: 0, token: 0, db: [], hook: [], auth: [] };
  const S = { root, calls, jwkAge: 3600, tokenStatus: 0, hookStatus: 204, dbDown: false, patchDown: false, patchFails: 0, beforeWrite: null, serverNow: NOW, assertion: null, rands: [], scopes: [], authReply: null };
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
      try { S.scopes.push(JSON.parse(b64uToText(S.assertion.split('.')[1])).scope); } catch { /* 모양이 다른 요청 */ }
      return S.tokenStatus ? new Response('{"error":"invalid_grant","error_description":"secret detail"}', { status: S.tokenStatus }) : Response.json({ access_token: `tok${calls.token}`, expires_in: 3600, token_type: 'Bearer' });
    }
    // 로그인 계정 관리 (관리자의 비밀번호 초기화): 받은 것을 적어 두고 S.authReply 가 있으면 그 답을 준다
    if (u.origin === 'https://identitytoolkit.googleapis.com' || u.origin === 'http://127.0.0.1:9099') {
      calls.auth.push({ url, auth: hdr.get('authorization'), body: JSON.parse(init.body) });
      return S.authReply ? new Response(JSON.stringify(S.authReply.body), { status: S.authReply.status }) : Response.json({ localId: JSON.parse(init.body).localId });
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
        if (u.searchParams.has('orderBy') && v && typeof v === 'object') { const by = JSON.parse(u.searchParams.get('orderBy')).split('/'), want = JSON.parse(u.searchParams.get('equalTo')); v = Object.fromEntries(Object.entries(v).filter(([, x]) => (by.reduce((o, k) => o?.[k], x) ?? null) === want)); }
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
        if (S.patchFails > 0) { S.patchFails--; return new Response('{"error":"down"}', { status: 503 }); } // 다음 n 번만 실패
        if (S.patchDown) return new Response('{"error":"down"}', { status: 503 });
        for (const [p, v] of Object.entries(body)) set(p.split('/'), v);
        return new Response(null, { status: 204 });
      }
      return new Response('{"error":"unsupported"}', { status: 400 });
    }
    throw new Error(`시험에 없는 주소: ${u.origin}`);
  };
  // 난수: 시험이 넣어 둔 값을 차례로 내주고, 다 쓰면 꽝이 나오는 값
  S.deps = { fetch: S.fetch, now: () => S.serverNow, rand: () => (S.rands.length ? S.rands.shift() : MISS) };
  return S;
}

// 씨앗 고르기: 섞은 값(slotHash)이 조건에 맞는 가장 작은 씨앗
const seedWhere = (pred) => { for (let r = 1; r < 200000; r++) if (pred(SL.slotHash(r))) return r; throw new Error('씨앗을 못 찾음'); };
const MISS = seedWhere((h) => h >= SL.SLOT_TIERS.at(-1).below && h % 2 === 0); // 슬롯은 꽝, 홀짝은 짝
const fresh = () => { resetKeys(); resetToken(); resetGate(); resetSlots(); };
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
    assert.deepEqual(r, { signup: 'off', sweep: 'ok' }, String(hook));
  }
  assert.ok(W.calls.db.every((c) => (c.method === 'PUT' && c.path === CRON_PATH) || (c.method === 'GET' && SWEEPS.includes(c.path))));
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
  assert.deepEqual(r1, { signup: 'sent', sweep: 'ok' });
  assert.equal(W.calls.hook.length, 1);
  assert.match(W.calls.hook[0].content, /가입 신청 1건/);
  assert.match(W.calls.hook[0].content, new RegExp(`https://${PROJECT}\\.web\\.app/admin\\.html`));
  assert.deepEqual(W.calls.hook[0].allowed_mentions, { parse: [] });
  assert.deepEqual(W.get(STATE_PATH), { t: 200 });
  assert.equal(W.get(CRON_PATH).r, 'sent');
  const reads = W.calls.db.filter((c) => c.method === 'GET' && !SWEEPS.includes(c.path));
  assert.deepEqual(reads.map((c) => c.path + (c.q.shallow ? '?shallow' : '')), ['signups?shallow', 'approved?shallow', STATE_PATH, 'signups/a/at', 'signups/b/at']);
  const all = JSON.stringify(W.calls.hook) + out.join(' ');
  for (const secret of ['실명', '사유', '"a"', HOOK]) assert.ok(!all.includes(secret), secret);
  const { value: r2 } = await quiet(() => cron(env, W.deps));
  assert.deepEqual(r2, { signup: 'none', sweep: 'ok' });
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
  assert.deepEqual(r2, { signup: 'fail', sweep: 'ok' }, '이어지는 실패는 던지지 않는다');
  W.hookStatus = 204;
  const { value: r3 } = await quiet(() => cron(env, W.deps));
  assert.deepEqual(r3, { signup: 'sent', sweep: 'ok' });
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

// ───────────── 기억하는 판정 (승인·차단 설정을 1분 동안) ─────────────
test('판정 기억: 승인된 사람은 1분 동안 다시 읽지 않고, 승인을 거두면 1분 안에 반영된다', async () => {
  fresh();
  const W = world({ approved: { u1: true } });
  const reads = () => W.calls.db.filter((c) => c.method === 'GET').map((c) => c.path);
  await quiet(async () => {
    assert.equal((await call(W, 'ping', { token: await mint() })).status, 200);
    assert.equal((await call(W, 'ping', { token: await mint() })).status, 200);
    assert.deepEqual(reads(), ['approved/u1'], '두 번째 요청은 DB 를 읽지 않는다');
    delete W.root.approved.u1;                                   // 승인을 거뒀다
    W.serverNow = NOW + GATE_TTL_MS - 1;
    assert.equal((await call(W, 'ping', { token: await mint({}, { now: W.serverNow }) })).status, 200, '기억한 동안에는 통과한다');
    W.serverNow = NOW + GATE_TTL_MS;
    const r = await call(W, 'ping', { token: await mint({}, { now: W.serverNow }) });
    assert.deepEqual([r.status, r.body.code], [403, 'unapproved'], '1분이 지나면 다시 읽어 거절한다');
    // 승인 안 된 사람은 기억하지 않는다: 승인되면 바로 통과
    W.root.approved.u1 = true;
    assert.equal((await call(W, 'ping', { token: await mint({}, { now: W.serverNow }) })).status, 200);
  });
});

test('판정 기억: 차단 설정도 1분 동안 기억하고, 시각 판정은 요청마다 한다', async () => {
  fresh();
  const W = world({ approved: { u1: true }, config: { hoursBlock: true } });
  W.serverNow = WORK;
  const who = whoOf(makeDb(confOf(ENV), async () => 'tok1', W.fetch), 'u1');
  const db = makeDb(confOf(ENV), async () => 'tok1', W.fetch);
  assert.deepEqual(await gateCached(db, who, WORK), { ok: false, code: 'hours' });
  W.root.config.hoursBlock = false;
  assert.deepEqual(await gateCached(db, who, WORK + 1000), { ok: false, code: 'hours' }, '기억한 값');
  assert.deepEqual(await gate(db, who, WORK + 1000), { ok: true }, '기억하지 않는 판정은 바로 본다');
  assert.deepEqual(await gateCached(db, who, WORK + GATE_TTL_MS), { ok: true });
  // 쉬는 시간·주말은 설정을 읽지 않고 통과한다
  resetGate();
  W.root.config.hoursBlock = true;
  const before = W.calls.db.length;
  assert.deepEqual(await gateCached(db, who, LUNCH), { ok: true });
  assert.deepEqual(W.calls.db.slice(before).map((c) => c.path), ['approved/u1']);
});

// ───────────── 슬롯·홀짝 (worker/src/slots.ts) ─────────────
const WIN4 = seedWhere((h) => h >= 240 && h < 739);                  // 트리플 체리 ×4
const JACK = seedWhere((h) => h < 10);                               // 잭팟 칸
const ODD = seedWhere((h) => h % 2 === 1), EVEN = seedWhere((h) => h % 2 === 0);
const slotWorld = (over = {}) => world({ approved: { u1: true, u2: true }, wallet: { u1: { c: 5000, e: 9000, sp: 100, b: 'rod2', rs: 7 } }, slot: { jp: 12000 }, ...over });
const play = async (W, body, sub = 'u1') => call(W, 'slotPlay', { token: await mint({ sub, user_id: sub }, { now: W.serverNow }), body });

test('슬롯: 씨앗은 0 ~ SLOT_MOD-1 에 고르게 퍼지고, 남는 꼬리 구간은 버리고 다시 뽑는다', () => {
  const limit = Math.floor(2 ** 32 / SL.SLOT_MOD) * SL.SLOT_MOD;
  const q = [limit, 2 ** 32 - 1, 12345];
  assert.equal(seedOf(() => q.shift()), 12345);
  assert.equal(seedOf(() => limit - 1), limit - 1);
  assert.throws(() => seedOf(() => 2 ** 32 - 1));
  // 이어진 SLOT_MOD 개의 씨앗은 섞은 값이 전부 다르다 (그래서 고른 씨앗이면 결과도 고르다)
  const seen = new Set();
  for (let r = 777; r < 777 + SL.SLOT_MOD; r++) seen.add(SL.slotHash(r));
  assert.equal(seen.size, SL.SLOT_MOD);
  assert.equal(limit % SL.SLOT_MOD, 0);
});

test('슬롯: 꽝이면 건 돈만 빠지고, 당첨이면 건 돈을 빼고 딴 돈을 더한 값이 코인 한 칸에 한 번에 적힌다', async () => {
  fresh();
  const W = slotWorld();
  await quiet(async () => {
    W.rands = [MISS];
    const a = await play(W, { k: 's', b: 500 });
    assert.deepEqual([a.status, a.body], [200, { ok: true, r: MISS, win: 0, jp: false }]);
    assert.deepEqual(W.root.wallet.u1, { c: 4500, e: 9000, sp: 600, b: 'rod2', rs: 7 }, '다른 칸은 그대로');
    assert.equal(W.root.slot.jp, 12015, '슬롯 베팅의 3% 가 잭팟에 쌓인다');
    W.serverNow += SL.INSTANT_GAP_MS;
    W.rands = [WIN4];
    const b = await play(W, { k: 's', b: 500 });
    assert.deepEqual(b.body, { ok: true, r: WIN4, win: 2000, jp: false });
    assert.deepEqual(W.root.wallet.u1, { c: 4500 - 500 + 2000, e: 11000, sp: 1100, b: 'rod2', rs: 7 });
    assert.equal(W.root.slot.jp, 12030);
  });
  // 코인은 그 한 칸만 조건부로 쓴다 (지갑을 통째로 쓰지 않는다)
  const puts = W.calls.db.filter((c) => c.method === 'PUT').map((c) => c.path);
  assert.deepEqual(puts, ['wallet/u1/c', 'wallet/u1/c']);
  assert.ok(W.calls.db.filter((c) => c.method === 'PUT').every((c) => !('print' in c.q)));
  // 화면이 받은 씨앗으로 같은 결과를 낸다
  assert.equal(SL.slotResult(WIN4, 500).mult, 4);
  assert.deepEqual(SL.slotReels(WIN4, 500), ['🍒', '🍒', '🍒']);
});

test('홀짝: 맞히면 1.9배, 틀리면 0. 고른 쪽이 없거나 틀린 값이면 받지 않는다', async () => {
  fresh();
  const W = slotWorld();
  await quiet(async () => {
    W.rands = [ODD];
    const a = await play(W, { k: 'o', b: 1000, p: 1 });
    assert.deepEqual(a.body, { ok: true, r: ODD, win: 1900, jp: false });
    assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u1.e, W.root.wallet.u1.sp], [5900, 10900, 1100]);
    assert.equal(W.root.slot.jp, 12000, '홀짝은 잭팟에 쌓지 않는다');
    W.serverNow += 2000;
    W.rands = [EVEN];
    const b = await play(W, { k: 'o', b: 1000, p: 1 });
    assert.deepEqual(b.body, { ok: true, r: EVEN, win: 0, jp: false });
    assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u1.e, W.root.wallet.u1.sp], [4900, 10900, 2100]);
    for (const body of [{ k: 'o', b: 1000 }, { k: 'o', b: 1000, p: 2 }, { k: 'o', b: 1000, p: '1' }, { k: 'o', b: 1000, p: true }]) {
      W.serverNow += 2000;
      const r = await play(W, body);
      assert.deepEqual([r.status, r.body.code], [400, 'bad'], JSON.stringify(body));
    }
    assert.equal(W.root.wallet.u1.c, 4900);
  });
});

test('슬롯: 값의 모양·한도·코인이 안 맞으면 아무것도 쓰지 않고 거절한다', async () => {
  fresh();
  const W = slotWorld();
  const snap = () => JSON.stringify(W.root);
  const before = snap();
  await quiet(async () => {
    for (const body of [{}, { k: 'x', b: 100 }, { k: 's' }, { k: 's', b: '100' }, { k: 's', b: 99 }, { k: 's', b: 150 }, { k: 's', b: 100.5 }, { k: 's', b: -100 }, { k: 's', b: 0 }, { k: 's', b: 2 ** 60 }, { k: 's', b: null }]) {
      const r = await play(W, body);
      assert.deepEqual([r.status, r.body.code], [400, 'bad'], JSON.stringify(body));
    }
    assert.equal(W.calls.db.filter((c) => c.path !== 'approved/u1').length, 0, '모양이 틀린 요청은 DB 에 닿지 않는다');
    // 한도: 설정이 없으면 10,000
    let r = await play(W, { k: 's', b: 10100 });
    assert.deepEqual([r.status, r.body.code], [400, 'max']);
    // 코인이 모자람 (5,000 가진 사람이 5,100)
    W.serverNow += 2000;
    r = await play(W, { k: 's', b: 5100 });
    assert.deepEqual([r.status, r.body.code], [400, 'coins']);
    // 지갑이 없는 사람
    r = await play(W, { k: 's', b: 100 }, 'u2');
    assert.deepEqual([r.status, r.body.code], [400, 'coins']);
    assert.equal(snap(), before, '거절된 요청은 아무것도 바꾸지 않는다');
    // 가진 만큼은 걸 수 있다
    W.serverNow += 2000;
    r = await play(W, { k: 's', b: 5000 });
    assert.equal(r.status, 200);
    assert.equal(W.root.wallet.u1.c, 0);
  });
});

test('슬롯: 한도는 관리자 설정을 따르고 1분 동안 기억한다', async () => {
  fresh();
  const W = slotWorld({ config: { casinoMax: 3000 } });
  await quiet(async () => {
    assert.equal((await play(W, { k: 's', b: 3100 })).body.code, 'max');
    W.serverNow += 2000;
    assert.equal((await play(W, { k: 's', b: 3000 })).status, 200);
    assert.equal(W.calls.db.filter((c) => c.path === 'config/casinoMax').length, 1, '한도는 한 번만 읽는다');
    W.root.config.casinoMax = 500;
    W.serverNow += 60000;
    W.root.wallet.u1.c = 5000;
    assert.equal((await play(W, { k: 's', b: 600 })).body.code, 'max', '1분 뒤에는 다시 읽는다');
  });
});

test('슬롯: 1초 안에 또 누르면 받지 않는다 (사람마다 따로)', async () => {
  fresh();
  const W = slotWorld({ wallet: { u1: { c: 5000, e: 0 }, u2: { c: 5000, e: 0 } } });
  await quiet(async () => {
    assert.equal((await play(W, { k: 's', b: 100 })).status, 200);
    W.serverNow += SL.INSTANT_GAP_MS - 1;
    const r = await play(W, { k: 's', b: 100 });
    assert.deepEqual([r.status, r.body.code], [429, 'fast']);
    assert.equal((await play(W, { k: 's', b: 100 }, 'u2')).status, 200, '다른 사람은 상관없다');
    W.serverNow += 1;
    assert.equal((await play(W, { k: 's', b: 100 })).status, 200);
    assert.equal(W.root.wallet.u1.c, 4800);
  });
});

test('잭팟: 1,000코인 이상 건 잭팟 칸에서 쌓인 금액과 이 판의 3% 를 받고, 금액은 시작 금액으로 돌아간다', async () => {
  fresh();
  const W = slotWorld({ slot: { jp: 34590 }, wallet: { u1: { c: 5000, e: 0 } } });
  await quiet(async () => {
    W.rands = [JACK];
    const a = await play(W, { k: 's', b: 1000 });
    assert.deepEqual(a.body, { ok: true, r: JACK, win: 34590 + 30, jp: true });
    assert.deepEqual(W.root.wallet.u1, { c: 5000 - 1000 + 34620, e: 34620, sp: 1000 });
    assert.equal(W.root.slot.jp, SL.JACKPOT_SEED);
    // 1,000코인보다 적게 걸면 같은 칸이 50배 (잭팟은 그대로 쌓인다)
    W.serverNow += 2000;
    W.rands = [JACK];
    const b = await play(W, { k: 's', b: 500 });
    assert.deepEqual(b.body, { ok: true, r: JACK, win: 25000, jp: false });
    assert.equal(W.root.slot.jp, SL.JACKPOT_SEED + 15);
    // 잭팟 금액이 없으면 시작 금액에서 시작한 것으로 본다
    delete W.root.slot;
    W.serverNow += 2000;
    W.rands = [JACK];
    const c = await play(W, { k: 's', b: 1000 });
    assert.equal(c.body.win, SL.JACKPOT_SEED + 30);
    assert.equal(W.root.slot.jp, SL.JACKPOT_SEED);
  });
  assert.equal(SL.slotResult(JACK, 1000).jackpot, true);
  assert.deepEqual(SL.slotReels(JACK, 1000), ['💎', '💎', '💎']);
});

test('잭팟: 금액을 꺼낸 뒤 코인을 못 쓰면 꺼낸 만큼을 도로 넣는다', async () => {
  fresh();
  const W = slotWorld({ slot: { jp: 34590 }, wallet: { u1: { c: 5000, e: 0 } } });
  await quiet(async () => {
    // 금액을 꺼내는 순간에 코인이 줄었다 (다른 기기에서 썼다)
    W.rands = [JACK];
    W.beforeWrite = (path) => { if (path === JACKPOT_PATH) W.root.wallet.u1.c = 10; };
    const a = await play(W, { k: 's', b: 1000 });
    assert.deepEqual([a.status, a.body.code], [400, 'coins']);
    assert.equal(W.root.slot.jp, 34590, '잭팟은 그대로');
    assert.deepEqual(W.root.wallet.u1, { c: 10, e: 0 });
    // 코인 칸이 계속 바뀌어 쓰지 못한 경우
    W.root.wallet.u1.c = 5000;
    W.serverNow += 2000;
    W.rands = [JACK];
    W.beforeWrite = (path) => { if (path === 'wallet/u1/c') W.root.wallet.u1.c += 1; };
    const b = await play(W, { k: 's', b: 1000 });
    assert.deepEqual([b.status, b.body.code], [409, 'busy']);
    assert.equal(W.root.slot.jp, 34590);
    assert.equal(W.root.wallet.u1.e, 0);
  });
});

test('슬롯: 한꺼번에 온 요청이 같은 지갑을 고쳐도 성공한 판만큼만 정확히 바뀐다', async () => {
  fresh();
  const W = slotWorld({ wallet: { u1: { c: 100000, e: 0 } } });
  W.rands = [WIN4, MISS, WIN4, MISS, MISS, WIN4, MISS, MISS];
  const token = await mint();
  const { value: rs } = await quiet(() => Promise.all(Array.from({ length: 8 }, () => call(W, 'slotPlay', { token, body: { k: 's', b: 1000 } }))));
  const ok = rs.filter((r) => r.status === 200);
  assert.ok(ok.length >= 1);
  assert.ok(rs.every((r) => r.status === 200 || ['busy', 'fast'].includes(r.body.code)));
  const won = ok.reduce((n, r) => n + r.body.win, 0);
  assert.equal(W.root.wallet.u1.c, 100000 - 1000 * ok.length + won);
  assert.equal(W.root.wallet.u1.sp, 1000 * ok.length);
  assert.equal(W.root.wallet.u1.e ?? 0, won);
  assert.equal(W.root.slot.jp, 12000 + 30 * ok.length);
});

test('슬롯: 집계(누적 사용·누적 획득·잭팟 3%)는 응답 뒤에 적고, 그것이 실패해도 코인과 응답은 맞다', async () => {
  fresh();
  const W = slotWorld();
  // 응답 뒤에 할 일을 맡길 곳이 있으면(Workers) 응답이 먼저 나간다
  const later = [];
  W.rands = [WIN4];
  const { value: res } = await quiet(async () => handle(post('slotPlay', { token: await mint(), body: { k: 's', b: 500 } }), ENV, W.deps, (work) => later.push(work)));
  assert.equal(res.status, 200);
  assert.equal(W.root.wallet.u1.c, 5000 - 500 + 2000, '코인은 응답 전에 바뀌어 있다');
  assert.equal(later.length, 2, '액션 자체(화면이 끊겨도 끝까지 돌게)와 뒤로 미룬 집계');
  await Promise.all(later);
  assert.deepEqual([W.root.wallet.u1.sp, W.root.wallet.u1.e, W.root.slot.jp], [600, 11000, 12015]);
  // 집계 쓰기가 실패: 기록에만 남는다 (열쇠·주소·uid 없이)
  W.serverNow += 2000;
  W.patchDown = true;
  W.rands = [WIN4];
  const { value: r, out } = await quiet(async () => play(W, { k: 's', b: 500 }));
  assert.deepEqual([r.status, r.body.win], [200, 2000]);
  assert.equal(W.root.wallet.u1.c, 6500 - 500 + 2000);
  assert.equal(W.root.wallet.u1.sp, 600, '집계는 빠졌다');
  assert.ok(out.some((l) => l.includes('slotPlay 집계')));
  assert.ok(!out.join(' ').includes('u1') && !out.join(' ').includes('tok'));
});

test('슬롯: 승인 안 된 사람·차단 시간에는 돌릴 수 없다', async () => {
  fresh();
  const W = slotWorld({ config: { hoursBlock: true } });
  await quiet(async () => {
    const a = await play(W, { k: 's', b: 100 }, 'stranger');
    assert.deepEqual([a.status, a.body.code], [403, 'unapproved']);
    W.serverNow = WORK;
    const b = await play(W, { k: 's', b: 100 });
    assert.deepEqual([b.status, b.body.code], [403, 'hours']);
    assert.equal(W.root.wallet.u1.c, 5000);
  });
});

// ───────────── 1:1 내기 ─────────────
const duelWorld = (over = {}) => world({
  approved: { u1: true, u2: true, u3: true },
  players: { u1: { n: '가나' }, u2: { n: '다라' }, u3: { n: '마' } },
  wallet: { u1: { c: 5000, e: 5000 }, u2: { c: 3000, e: 3000 }, u3: { c: 100 } },
  ...over,
});
const as = async (W, sub, action, body) => call(W, action, { token: await mint({ sub, user_id: sub }, { now: W.serverNow }), body });
const openDuel = async (W, k = 'dice', s = 1000, from = 'u1', to = 'u2') => (await as(W, from, 'duelOpen', { to, k, s })).body.id;
const ACCEPT_UNTIL = DU.DUEL_ACCEPT_MS + DU.DUEL_ACCEPT_GRACE_MS, FISH_UNTIL = DU.DUEL_FISH_MS + DU.DUEL_FISH_GRACE_MS;

test('내기 신청: 판돈을 빼고 내기와 초대를 만든다. 안 되는 신청은 코인을 건드리지 않는다', async () => {
  fresh();
  const W = duelWorld();
  await quiet(async () => {
    const bad = async (sub, body, code) => assert.equal((await as(W, sub, 'duelOpen', body)).body.code, code, JSON.stringify(body));
    await bad('u1', { to: 'u1', k: 'dice', s: 1000 }, 'bad');
    await bad('u1', { to: 'u2', k: 'coin', s: 1000 }, 'bad');
    await bad('u1', { to: 'u2', k: 'dice', s: 150 }, 'bad');
    await bad('u1', { to: 'u2', k: 'dice', s: 0 }, 'bad');
    await bad('u1', { to: 'u2', k: 'dice', s: '1000' }, 'bad');
    await bad('u1', { to: 'a/b', k: 'dice', s: 100 }, 'bad');
    await bad('u1', { to: 'nobody', k: 'dice', s: 100 }, 'gone');
    await bad('u1', { to: 'u2', k: 'dice', s: 20000 }, 'max');
    await bad('u1', { to: 'u2', k: 'fish', s: DU.DUEL_FISH_MAX + 100 }, 'max');
    await bad('u3', { to: 'u2', k: 'dice', s: 1000 }, 'coins');
    W.root.players.u2.r = 'slots';
    await bad('u1', { to: 'u2', k: 'dice', s: 1000 }, 'room');
    delete W.root.players.u2.r;
    W.root.players.u2.nd = true;
    await bad('u1', { to: 'u2', k: 'dice', s: 1000 }, 'nodu');
    delete W.root.players.u2.nd;
    assert.deepEqual(W.root.wallet.u1, { c: 5000, e: 5000 });
    assert.equal(W.root.duel, undefined);

    const r = await as(W, 'u1', 'duelOpen', { to: 'u2', k: 'dice', s: 1000 });
    assert.equal(r.status, 200);
    const id = r.body.id;
    assert.match(id, /^d[a-z0-9]{8,}$/);
    assert.deepEqual(W.root.duel[id], { a: 'u1', b: 'u2', an: '가나', bn: '다라', k: 'dice', s: 1000, o: NOW });
    assert.deepEqual(W.root.duelInv.u2, { id, f: 'u1', fn: '가나', s: 1000, k: 'dice', t: NOW });
    assert.deepEqual(W.root.wallet.u1, { c: 4000, e: 5000, sp: 1000 });
    assert.equal(W.get(`${DUEL_OPS}/open/${id}`), NOW + ACCEPT_UNTIL);
    // 방금 초대받은 사람에게는 30초 동안 다른 신청이 가지 않는다
    W.root.wallet.u3.c = 5000;
    await bad('u3', { to: 'u2', k: 'dice', s: 100 }, 'taken');
    assert.equal(W.root.wallet.u3.c, 5000);
    W.serverNow += 30001;
    assert.equal((await as(W, 'u3', 'duelOpen', { to: 'u2', k: 'dice', s: 100 })).status, 200);
  });
});

test('내기 신청: 판돈을 뺀 뒤 내기를 적지 못하면 뺀 돈을 도로 넣는다', async () => {
  fresh();
  const W = duelWorld();
  await quiet(async () => {
    W.patchFails = 3; // 내기를 적는 쓰기가 세 번 다 실패하고, 돌려주는 쓰기는 된다
    const r = await as(W, 'u1', 'duelOpen', { to: 'u2', k: 'dice', s: 1000 });
    assert.deepEqual([r.status, r.body.code], [500, 'server']);
    assert.deepEqual(W.root.wallet.u1, { c: 5000, e: 5000 });
    assert.equal(W.root.duel, undefined);
  });
});

test('주사위 대결: 수락하면 상대의 판돈을 빼고 그 자리에서 이긴 쪽에 준다 (한 번만)', async () => {
  fresh();
  const W = duelWorld();
  await quiet(async () => {
    const id = await openDuel(W);
    W.serverNow += 3000;
    assert.equal((await as(W, 'u1', 'duelAnswer', { id, yes: true })).body.code, 'bad', '신청한 사람이 대신 수락할 수 없다');
    assert.equal((await as(W, 'u3', 'duelAnswer', { id, yes: true })).body.code, 'bad', '남이 수락할 수 없다');
    assert.equal((await as(W, 'u2', 'duelAnswer', { id, yes: 1 })).body.code, 'bad');
    W.rands = [ODD]; // 섞은 값이 홀수면 수락한 쪽(b)이 이긴다
    assert.equal(DU.duelWinner(ODD), 'b');
    const r = await as(W, 'u2', 'duelAnswer', { id, yes: true });
    assert.deepEqual(r.body, { ok: true, acc: NOW + 3000, r: ODD });
    assert.deepEqual(W.root.duel[id], { a: 'u1', b: 'u2', an: '가나', bn: '다라', k: 'dice', s: 1000, o: NOW, acc: NOW + 3000, r: ODD, paid: true });
    assert.deepEqual(W.root.wallet.u2, { c: 3000 - 1000 + 1900, e: 3000 + 1900, sp: 1000 }, '판돈 합계에서 수수료 5% 를 뗀 돈');
    assert.deepEqual(W.root.wallet.u1, { c: 4000, e: 5000, sp: 1000 });
    assert.equal(W.get('duelInv/u2'), null);
    assert.equal(W.get(`${DUEL_OPS}/open/${id}`), null);
    assert.equal(W.get(`${DUEL_OPS}/done/${id}`), NOW + 3000);
    // 또 수락·거절·마무리해도 돈이 다시 나가지 않는다
    assert.equal((await as(W, 'u2', 'duelAnswer', { id, yes: true })).body.code, 'late');
    assert.equal((await as(W, 'u2', 'duelAnswer', { id, yes: false })).status, 200);
    assert.equal((await as(W, 'u1', 'duelEnd', { id })).body.end, 'done');
    assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u2.c], [4000, 3900]);
  });
  // 신청한 쪽이 이기는 판 · 수수료 설정(10%)
  fresh();
  const V = duelWorld({ config: { duelFee: 10 } });
  await quiet(async () => {
    const id = await openDuel(V);
    V.rands = [EVEN];
    assert.equal((await as(V, 'u2', 'duelAnswer', { id, yes: true })).body.r, EVEN);
    assert.deepEqual(V.root.wallet.u1, { c: 4000 + 1800, e: 5000 + 1800, sp: 1000 });
    assert.deepEqual(V.root.wallet.u2, { c: 2000, e: 3000, sp: 1000 });
  });
});

test('주사위 대결: 코인이 모자라면 수락되지 않고, 수락하는 사이에 내기가 끝났으면 뺀 판돈을 돌려준다', async () => {
  fresh();
  const W = duelWorld();
  await quiet(async () => {
    W.root.wallet.u1.c = 50000;
    const id = await openDuel(W, 'dice', 5000);
    const r = await as(W, 'u2', 'duelAnswer', { id, yes: true });
    assert.equal(r.body.code, 'coins');
    assert.equal(W.root.duel[id].acc, undefined);
    assert.equal(W.root.wallet.u2.c, 3000);
    // 판돈을 뺀 직후, 내기를 고치기 직전에 신청한 쪽의 시간 초과 환불이 먼저 들어온 경우
    W.serverNow += 31000;
    const id2 = await openDuel(W, 'dice', 1000);
    let hit = false;
    W.beforeWrite = (path) => { if (path === `duel/${id2}` && !hit) { hit = true; Object.assign(W.root.duel[id2], { paid: true }); } };
    const late = await as(W, 'u2', 'duelAnswer', { id: id2, yes: true });
    W.beforeWrite = null;
    assert.equal(late.body.code, 'late');
    assert.equal(hit, true);
    assert.deepEqual(W.root.wallet.u2, { c: 3000, e: 3000 }, '뺀 판돈이 돌아왔고 집계도 그대로');
    assert.equal(W.root.duel[id2].acc, undefined);
  });
});

test('내기: 거절하면 바로, 수락 시간이 지나면 마무리 때 신청한 사람에게 돌려준다', async () => {
  fresh();
  const W = duelWorld();
  await quiet(async () => {
    const id = await openDuel(W);
    assert.deepEqual((await as(W, 'u2', 'duelAnswer', { id, yes: false })).body, { ok: true });
    assert.deepEqual(W.root.duel[id], { a: 'u1', b: 'u2', an: '가나', bn: '다라', k: 'dice', s: 1000, o: NOW, no: true, paid: true });
    assert.deepEqual(W.root.wallet.u1, { c: 5000, e: 6000, sp: 1000 }, '돌려받은 돈도 누적 획득에 든다 (옮기기 전과 같다)');
    assert.equal(W.get('duelInv/u2'), null);
    assert.equal((await as(W, 'u2', 'duelAnswer', { id, yes: true })).body.code, 'late');
    assert.equal(W.root.wallet.u2.c, 3000);

    W.serverNow += 31000;
    const id2 = await openDuel(W);
    assert.equal(W.root.wallet.u1.c, 4000);
    W.serverNow += ACCEPT_UNTIL - 1000;
    assert.equal((await as(W, 'u1', 'duelEnd', { id: id2 })).body.end, 'wait', '수락 시간이 남았으면 돌려주지 않는다');
    assert.equal(W.root.wallet.u1.c, 4000);
    W.serverNow += 1001;
    assert.equal((await as(W, 'u2', 'duelAnswer', { id: id2, yes: true })).body.code, 'late', '시간이 지나면 수락되지 않는다');
    assert.equal(W.root.wallet.u2.c, 3000);
    assert.equal((await as(W, 'u3', 'duelEnd', { id: id2 })).body.end, 'gone', '낀 사람만 마무리를 청할 수 있다');
    const ends = (await Promise.all([as(W, 'u1', 'duelEnd', { id: id2 }), as(W, 'u2', 'duelEnd', { id: id2 })])).map((r) => r.body.end).sort();
    assert.deepEqual(ends, ['back', 'done'], '둘이 같이 청해도 한 번만 돌려준다');
    assert.equal((await as(W, 'u1', 'duelEnd', { id: id2 })).body.end, 'done');
    assert.equal(W.root.wallet.u1.c, 5000);
    assert.equal((await as(W, 'u1', 'duelEnd', { id: 'nope' })).body.end, 'gone');
    assert.equal((await as(W, 'u1', 'duelEnd', { id: 'a/b' })).body.code, 'bad');
  });
});

test('낚시 내기: 수락 뒤 5분 동안 최고 크기를 적고, 끝나면 큰 쪽이 받는다. 같으면 둘 다 돌려받는다', async () => {
  fresh();
  const W = duelWorld();
  await quiet(async () => {
    const id = await openDuel(W, 'fish');
    W.serverNow += 2000;
    const acc = W.serverNow;
    assert.deepEqual((await as(W, 'u2', 'duelAnswer', { id, yes: true })).body, { ok: true, acc }, '낚시 내기는 수락할 때 승패가 정해지지 않는다');
    assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u2.c], [4000, 2000]);
    assert.equal(W.root.duel[id].paid, undefined);
    assert.equal(W.get(`${DUEL_OPS}/open/${id}`), acc + FISH_UNTIL);
    const fish = async (sub, z) => (await as(W, sub, 'duelFish', { id, z })).body;
    assert.deepEqual(await fish('u1', 30.5), { ok: true });
    assert.deepEqual(await fish('u1', 20), { ok: true });
    assert.equal(W.root.duel[id].fa, 30.5, '더 작은 값으로 내려가지 않는다');
    assert.deepEqual(await fish('u2', 41), { ok: true });
    for (const z of [0, -1, 100000, '50', NaN]) assert.equal((await fish('u1', z)).code, 'bad', String(z));
    assert.equal((await fish('u3', 99)).code, 'bad', '낀 사람만 적는다');
    assert.equal((await as(W, 'u1', 'duelEnd', { id })).body.end, 'wait');
    W.serverNow = acc + DU.DUEL_FISH_MS + 4000;
    assert.deepEqual(await fish('u1', 40), { ok: true }, '여유 시간 안에는 마지막 기록을 받는다');
    assert.equal((await as(W, 'u1', 'duelEnd', { id })).body.end, 'wait');
    W.serverNow = acc + FISH_UNTIL + 1;
    assert.equal((await fish('u1', 99)).code, 'late');
    const ends = (await Promise.all([as(W, 'u1', 'duelEnd', { id }), as(W, 'u2', 'duelEnd', { id })])).map((r) => r.body.end).sort();
    assert.deepEqual(ends, ['b', 'done']);
    assert.deepEqual(W.root.wallet.u2, { c: 2000 + 1900, e: 3000 + 1900, sp: 1000 });
    assert.deepEqual(W.root.wallet.u1, { c: 4000, e: 5000, sp: 1000 });
    assert.deepEqual([W.root.duel[id].fa, W.root.duel[id].fb, W.root.duel[id].paid], [40, 41, true]);
    assert.equal((await fish('u1', 99)).code, 'late', '끝난 내기에는 적지 못한다');

    // 둘 다 못 잡았다: 비김
    W.serverNow += 31000;
    const id2 = await openDuel(W, 'fish', 500);
    await as(W, 'u2', 'duelAnswer', { id: id2, yes: true });
    W.serverNow += FISH_UNTIL + 1;
    assert.equal((await as(W, 'u2', 'duelEnd', { id: id2 })).body.end, 'tie');
    assert.deepEqual([W.root.duel[id2].ra, W.root.duel[id2].rb, W.root.duel[id2].paid], [true, true, true]);
    assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u2.c], [4000, 3900], '각자 낸 돈을 돌려받는다');
  });
});

test('내기: 돈을 주는 쓰기가 실패하면 끝났다는 표시를 되돌려 다음에 다시 준다', async () => {
  fresh();
  const W = duelWorld();
  await quiet(async () => {
    const id = await openDuel(W);
    W.serverNow += ACCEPT_UNTIL + 1;
    W.patchFails = 3;
    const r = await as(W, 'u1', 'duelEnd', { id });
    assert.deepEqual([r.status, r.body.code], [500, 'server']);
    assert.equal(W.root.duel[id].paid, undefined);
    assert.equal(W.root.wallet.u1.c, 4000);
    assert.equal((await as(W, 'u1', 'duelEnd', { id })).body.end, 'back');
    assert.equal(W.root.wallet.u1.c, 5000);
  });
});

test('예약 실행: 둘 다 나간 내기를 마무리하고, 끝난 지 하루 지난 내기를 지운다', async () => {
  fresh();
  const W = duelWorld();
  await quiet(async () => {
    const lost = await openDuel(W);                 // 수락되지 않은 채 둘 다 나갔다
    W.serverNow += 31000;
    const fishId = await openDuel(W, 'fish');       // 낚시 내기 도중에 둘 다 나갔다
    await as(W, 'u2', 'duelAnswer', { id: fishId, yes: true });
    await as(W, 'u1', 'duelFish', { id: fishId, z: 12 });
    assert.deepEqual((await cron(ENV, W.deps)), { signup: 'off', sweep: 'ok' });
    assert.equal(W.root.duel[lost].paid, true, '수락 시간이 지난 것은 돌려줬다');
    assert.equal(W.root.duel[fishId].paid, undefined, '도는 낚시 내기는 건드리지 않는다');
    assert.equal(W.root.wallet.u1.c, 5000 - 1000);
    W.serverNow += FISH_UNTIL + 1;
    await cron(ENV, W.deps);
    assert.equal(W.root.duel[fishId].paid, true);
    assert.equal(W.root.wallet.u1.c, 4000 + 1900, '큰 쪽이 받았다');
    assert.deepEqual(Object.keys(W.get(`${DUEL_OPS}/open`) || {}), []);
    const before = W.root.wallet.u1.c;
    await cron(ENV, W.deps);
    assert.equal(W.root.wallet.u1.c, before, '또 돌아도 다시 주지 않는다');
    // 하루 뒤: 끝난 내기와 색인을 지운다
    W.serverNow += DU.DUEL_KEEP_MS + 1;
    await cron(ENV, W.deps);
    assert.deepEqual(Object.keys(W.root.duel || {}), []);
    assert.deepEqual(Object.keys(W.get(`${DUEL_OPS}/done`) || {}), []);
  });
});

test('예약 실행: 옮기기 전의 방식으로 남은 내기도 같은 식으로 끝낸다', async () => {
  fresh();
  const O = NOW - 3600000;
  const old = { a: 'u1', b: 'u2', an: '가나', bn: '다라', s: 1000, o: O };
  const W = duelWorld({
    duel: {
      dice1: { ...old, k: 'dice', acc: O + 5000 },                                  // 수락됐는데 이긴 사람이 아직 안 받았다
      fish1: { ...old, k: 'fish', acc: O + 5000, fa: 10, fb: 10, ra: true },        // 비겼고 신청한 쪽만 돌려받았다
      wait1: { ...old, k: 'dice' },                                                 // 수락되지 않았고 돌려받지 않았다
    },
    ops: { duel: { open: { dice1: 1, fish1: 1, wait1: 1 } } },
  });
  await quiet(async () => {
    await cron(ENV, W.deps);
    const win = DU.duelWinner(O + 5000) === 'a' ? 'u1' : 'u2';
    const got = { u1: W.root.wallet.u1.c - 5000, u2: W.root.wallet.u2.c - 3000 };
    assert.equal(got[win], 1900 + (win === 'u1' ? 1000 : 1000), '주사위의 이긴 쪽 1,900 + (신청한 쪽이면 미수락 환불, 수락한 쪽이면 비긴 판 환불) 1,000');
    assert.equal(got.u1 + got.u2, 1900 + 1000 + 1000, '이미 돌려받은 쪽(ra)에는 또 주지 않는다');
    for (const id of ['dice1', 'fish1', 'wait1']) assert.equal(W.root.duel[id].paid, true, id);
  });
});

// ───────────── 거래소 ─────────────
const ST = await import('../src/shared/stock.ts');
const OLD = NOW - ST.TICK_MS - 1000;   // 굴릴 때가 지난 시각
const stockWorld = (over = {}) => world({
  approved: { u1: true, u2: true },
  wallet: { u1: { c: 3000000, e: 0 }, u2: { c: 100 } },
  stock: { p: { a: { v: 1000, at: OLD, sa: OLD }, b: { v: 2000, at: NOW - 10000, sa: NOW - 10000 }, c: { v: 500, at: OLD, sa: OLD } } },
  ...over,
});

test('거래소 굴리기: 5분이 지난 종목만, 서버의 난수로 다음 가격을 정해 반영까지 한 번에 한다', async () => {
  fresh();
  const W = stockWorld();
  await quiet(async () => {
    W.rands = [111, 222];
    const r = await as(W, 'u1', 'stockRoll', {});
    assert.deepEqual(r.body, { ok: true, n: 2 });
    const va = ST.stepPrice(1000, 111, 'a'), vc = ST.stepPrice(500, 222, 'c');
    assert.deepEqual(W.root.stock.p, { a: { v: va, at: NOW, sa: NOW }, b: { v: 2000, at: NOW - 10000, sa: NOW - 10000 }, c: { v: vc, at: NOW, sa: NOW } });
    const i = ST.histIndex(NOW);
    assert.deepEqual(W.root.stock.hist, { a: { [i % ST.HIST_SLOTS]: { i, v: va } }, c: { [i % ST.HIST_SLOTS]: { i, v: vc } } }, '그래프용 기록');
    // 요청이 닿은 시각으로 정하지 않는다: 같은 시각에 굴려도 난수가 다르면 값이 다르다
    assert.notEqual(ST.stepPrice(1000, 111, 'c'), ST.stepPrice(1000, 900, 'c'));
    assert.deepEqual((await as(W, 'u1', 'stockRoll', {})).body, { ok: true, n: 0 }, '바로 또 청하면 아무것도 굴리지 않는다');
    assert.equal(W.root.stock.p.a.v, va);
    // 여럿이 같이 청해도 종목마다 한 번만 굴린다
    W.serverNow += ST.TICK_MS;
    const rs = await Promise.all([1, 2, 3, 4, 5].map((k) => as(W, k % 2 ? 'u1' : 'u2', 'stockRoll', {})));
    assert.equal(rs.reduce((s, x) => s + x.body.n, 0), 3, '세 종목이 한 번씩');
    assert.deepEqual(Object.values(W.root.stock.p).map((x) => [x.at, x.sa]), [[W.serverNow, W.serverNow], [W.serverNow, W.serverNow], [W.serverNow, W.serverNow]]);
  });
  // 없는 종목은 만들지 않고, 옮기기 전의 방식으로 굴려 놓고 반영하지 못한 값은 그때의 식대로 반영만 한다
  fresh();
  const V = stockWorld({ stock: { p: { a: { v: 1000, at: NOW - 5000, sa: OLD } } } });
  await quiet(async () => {
    assert.equal((await as(V, 'u1', 'stockTrade', { y: 'a', s: 'b', n: 1 })).body.code, 'wait');
    assert.deepEqual((await as(V, 'u1', 'stockRoll', {})).body, { ok: true, n: 1 });
    assert.deepEqual(V.root.stock.p, { a: { v: ST.stepPrice(1000, NOW - 5000, 'a'), at: NOW - 5000, sa: NOW - 5000 } });
  });
});

test('거래소 사기: 값 × 수량 + 수수료만큼 코인이 빠지고 보유가 는다. 본 가격이 달라졌으면 거래하지 않는다', async () => {
  fresh();
  const W = stockWorld();
  await quiet(async () => {
    const buy = async (body, sub = 'u1') => (await as(W, sub, 'stockTrade', { s: 'b', ...body })).body;
    for (const body of [{ y: 'z', n: 1 }, { y: 'a', n: 0 }, { y: 'a', n: 1.5 }, { y: 'a', n: '3' }, { y: 'a', n: 1001 }, { y: 'a', n: 1, i: 2 }, { y: 'a', n: 1, s: 'x' }]) assert.equal((await buy(body)).code, 'bad', JSON.stringify(body));
    assert.equal((await buy({ y: 'b', n: 10, v: 1999 })).code, 'changed');
    assert.equal((await buy({ y: 'b', n: 1 }, 'u2')).code, 'coins');
    assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u2.c, W.root.stock.h], [3000000, 100, undefined]);

    const cost = ST.buyCost(10, 2000);
    assert.equal(cost, 20400);
    assert.deepEqual(await buy({ y: 'b', n: 10, v: 2000 }), { ok: true, paid: cost });
    assert.deepEqual(W.root.wallet.u1, { c: 3000000 - cost, e: 0 }, '살 때는 코인만 준다');
    assert.deepEqual(W.root.stock.h.u1.b, { q: 10, a: cost });
    // 하락 상품: 값은 1,000,000 ÷ 가격
    const icost = ST.buyCost(4, ST.invPrice(2000));
    assert.deepEqual(await buy({ y: 'b', n: 4, i: 1 }), { ok: true, paid: icost });
    assert.deepEqual(W.root.stock.h.u1.b, { q: 10, a: cost, iq: 4, ia: icost });
    assert.equal(W.root.wallet.u1.c, 3000000 - cost - icost);
    // 한도: 보통 종목 1,000주
    assert.equal((await buy({ y: 'b', n: ST.STOCK_CAP - 9 })).code, 'cap');
    assert.equal((await buy({ y: 'b', n: ST.STOCK_CAP - 10 })).ok, true);
    assert.equal(W.root.stock.h.u1.b.q, ST.STOCK_CAP);
    assert.equal((await buy({ y: 'b', n: 1 })).code, 'cap');
  });
});

test('거래소 팔기: 보유가 줄고 값 × 수량 − 수수료가 들어온다. 실현 손익을 같이 적는다', async () => {
  fresh();
  const W = stockWorld({ stock: { p: { a: { v: 1200, at: NOW, sa: NOW } }, h: { u1: { a: { q: 10, a: 10200, iq: 3, ia: 3060, r: 50 } } } } });
  await quiet(async () => {
    const sell = async (body) => (await as(W, 'u1', 'stockTrade', { y: 'a', s: 's', ...body })).body;
    assert.equal((await sell({ n: 11 })).code, 'none');
    assert.equal((await sell({ n: 4, i: 1 })).code, 'none');
    assert.equal((await sell({ n: 4, v: 1000 })).code, 'changed');
    const net = ST.sellNet(4, 1200);
    assert.deepEqual(await sell({ n: 4, v: 1200 }), { ok: true, got: net });
    assert.deepEqual(W.root.wallet.u1, { c: 3000000 + net, e: net }, '판 돈은 누적 획득에도 든다');
    assert.deepEqual(W.root.stock.h.u1.a, { q: 6, a: 6120, iq: 3, ia: 3060, r: 50 + ST.sellGain(4, 1200, 10, 10200) });
    // 하락 상품을 전부 판다: 산 값이 0 이 된다
    const inet = ST.sellNet(3, ST.invPrice(1200));
    assert.deepEqual(await sell({ n: 3, i: 1 }), { ok: true, got: inet });
    const h = W.root.stock.h.u1.a;
    assert.deepEqual([h.q, h.a, h.iq, h.ia], [6, 6120, 0, 0]);
    assert.equal(W.root.wallet.u1.c, 3000000 + net + inet);
  });
});

test('거래소: 한꺼번에 사도 한도를 넘지 않고 코인은 산 만큼만 빠진다. 판 돈을 못 주면 보유를 되돌린다', async () => {
  fresh();
  const W = stockWorld({ stock: { p: { a: { v: 1000, at: NOW, sa: NOW } }, h: { u1: { a: { q: 990, a: 1000000 } } } } });
  await quiet(async () => {
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => as(W, 'u1', 'stockTrade', { y: 'a', s: 'b', n: 5 })));
    const ok = rs.filter((r) => r.body.ok).length;
    assert.ok(ok >= 1 && ok <= 2, `성공 ${ok}`);
    assert.equal(W.root.stock.h.u1.a.q, 990 + 5 * ok);
    assert.equal(W.root.wallet.u1.c, 3000000 - ok * ST.buyCost(5, 1000), '한도에 걸린 요청은 뺀 돈을 도로 넣었다');
    // 한꺼번에 팔기: 가진 만큼만 팔린다
    const have = W.root.stock.h.u1.a.q, before = W.root.wallet.u1.c;
    const ss = await Promise.all([1, 2, 3].map(() => as(W, 'u1', 'stockTrade', { y: 'a', s: 's', n: 400 })));
    const sold = ss.filter((r) => r.body.ok).length;
    assert.equal(sold, 2);
    assert.equal(W.root.stock.h.u1.a.q, have - 800);
    assert.equal(W.root.wallet.u1.c, before + 2 * ST.sellNet(400, 1000));
    // 판 돈을 주는 쓰기가 실패: 보유가 그대로 돌아온다
    const left = W.root.stock.h.u1.a.q, coins = W.root.wallet.u1.c, snap = JSON.stringify(W.root.stock.h.u1.a);
    W.patchFails = 3;
    const r = await as(W, 'u1', 'stockTrade', { y: 'a', s: 's', n: 10 });
    assert.deepEqual([r.status, r.body.code], [500, 'server']);
    assert.equal(JSON.stringify(W.root.stock.h.u1.a), snap);
    assert.deepEqual([W.root.stock.h.u1.a.q, W.root.wallet.u1.c], [left, coins]);
  });
});

// ───────────── 인디언 포커 ─────────────
const cardSeed = (n) => seedWhere((h) => h % 10 === n - 1); // 그 카드(1~10)가 나오는 씨앗
const pokerWorld = (over = {}) => world({
  approved: { u1: true, u2: true, u3: true },
  players: { u1: { n: '가나' }, u2: { n: '다라' }, u3: { n: '마' } },
  wallet: { u1: { c: 5000, e: 0 }, u2: { c: 3000, e: 0 }, u3: { c: 150, e: 0 } },
  ...over,
});
// 판을 열고(u1) 들어온다(by). 카드: a 는 ca, b 는 cb
const dealt = async (W, ca, cb, by = 'u2', A = 100, t = 't1') => {
  const hid = (await as(W, 'u1', 'pokerOpen', { t, A })).body.h;
  W.rands = [cardSeed(ca), cardSeed(cb)];
  const j = await as(W, by, 'pokerJoin', { h: hid });
  assert.deepEqual(j.body, { ok: true }, JSON.stringify(j.body));
  return hid;
};
const pact = async (W, sub, h, k, by) => (await as(W, sub, 'pokerAct', by === undefined ? { h, k } : { h, k, by })).body;

test('포커 열기·참가: 참가비를 빼고 판을 테이블에 올린다. 들어오면 두 장을 나누고 나중에 들어온 쪽부터 베팅한다', async () => {
  fresh();
  const W = pokerWorld();
  await quiet(async () => {
    for (const body of [{ t: 't3', A: 100 }, { t: 't1', A: 150 }, { t: 't1' }, { t: 't1', A: '100' }]) assert.equal((await as(W, 'u1', 'pokerOpen', body)).body.code, 'bad', JSON.stringify(body));
    assert.equal((await as(W, 'u3', 'pokerOpen', { t: 't1', A: 1000 })).body.code, 'coins');
    assert.equal(W.root.pkh, undefined);
    const r = await as(W, 'u1', 'pokerOpen', { t: 't1', A: 100 });
    const hid = r.body.h;
    assert.match(hid, /^p[a-z0-9]{8,}$/);
    assert.deepEqual(W.root.pkh[hid], { t: 't1', A: 100, a: 'u1', an: '가나', pa: 100, pb: 0, st: 'wait', o: NOW });
    assert.deepEqual(W.root.pkt, { t1: { hid } });
    assert.deepEqual(W.root.wallet.u1, { c: 4900, e: 0, sp: 100 });
    assert.equal(typeof W.get(`${POKER_OPS}/open/${hid}`), 'number');
    assert.equal((await as(W, 'u2', 'pokerOpen', { t: 't1', A: 100 })).body.code, 'taken', '판이 도는 테이블에는 못 연다');
    assert.equal((await as(W, 'u1', 'pokerOpen', { t: 't2', A: 100 })).body.code, 'busy', '낀 판이 있으면 다른 판을 못 연다');
    assert.equal((await as(W, 'u1', 'pokerJoin', { h: hid })).body.code, 'bad', '제 판에 들어갈 수 없다');
    assert.equal((await as(W, 'u2', 'pokerJoin', { h: 'nope' })).body.code, 'taken');
    assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u2.c], [4900, 3000]);

    W.rands = [cardSeed(9), cardSeed(3)];
    assert.deepEqual((await as(W, 'u2', 'pokerJoin', { h: hid })).body, { ok: true });
    const h = W.root.pkh[hid];
    assert.deepEqual(h, { t: 't1', A: 100, a: 'u1', an: '가나', pa: 100, pb: 100, st: 'bet', o: NOW, b: 'u2', bn: '다라', tj: NOW, turn: 'b', n: 0, ta: NOW });
    assert.deepEqual([PK.pokerCard(W.root.pkc[hid].a.at), PK.pokerCard(W.root.pkc[hid].b.at)], [9, 3]);
    assert.deepEqual(W.root.wallet.u2, { c: 2900, e: 0, sp: 100 });
    assert.equal((await as(W, 'u3', 'pokerJoin', { h: hid })).body.code, 'taken');
    assert.equal(W.root.wallet.u3.c, 150);
  });
});

test('포커 베팅: 체크 → 레이즈 → 콜이면 공개하고, 그 자리에서 두 사람의 몫을 준다', async () => {
  fresh();
  const W = pokerWorld();
  await quiet(async () => {
    const hid = await dealt(W, 9, 3);
    assert.equal((await pact(W, 'u1', hid, 'call')).code, 'late', '차례가 아니다');
    assert.equal((await pact(W, 'u3', hid, 'call')).code, 'bad', '낀 사람이 아니다');
    assert.deepEqual(await pact(W, 'u2', hid, 'call'), { ok: true });                 // b 체크: 차례만 넘어간다
    assert.deepEqual([W.root.pkh[hid].turn, W.root.pkh[hid].n, W.root.pkh[hid].st], ['a', 1, 'bet']);
    for (const by of [0, 50, -100, 150, '200', 100 * PK.POKER_CAP_MULT]) assert.equal((await pact(W, 'u1', hid, 'raise', by)).code, 'bad', String(by));
    assert.deepEqual(await pact(W, 'u1', hid, 'raise', 200), { ok: true });           // a 레이즈: 300
    assert.deepEqual([W.root.pkh[hid].pa, W.root.pkh[hid].turn, W.root.pkh[hid].n, W.root.wallet.u1.c], [300, 'b', 2, 4700]);
    assert.deepEqual(await pact(W, 'u2', hid, 'call'), { ok: true, done: true });     // b 콜: 공개
    const h = W.root.pkh[hid];
    assert.deepEqual([h.st, h.w, h.why, h.pa, h.pb, h.xa, h.xb], ['done', 'a', 'show', 300, 300, true, true]);
    assert.equal(PK.pokerPayout(h, 'a', 5), 570);
    assert.deepEqual(W.root.wallet.u1, { c: 4700 + 570, e: 570, sp: 300 }, '건 돈 300 + 겨룬 돈 300 − 수수료 30');
    assert.deepEqual(W.root.wallet.u2, { c: 3000 - 300, e: 0, sp: 300 });
    assert.equal(W.get(`${POKER_OPS}/open/${hid}`), null);
    assert.equal(typeof W.get(`${POKER_OPS}/done/${hid}`), 'number');
    for (const k of ['call', 'fold', 'cancel', 'time']) assert.equal((await pact(W, 'u1', hid, k)).code, 'late', k);
    assert.equal(W.root.wallet.u1.c, 5270, '끝난 판에서는 돈이 다시 나가지 않는다');
    // 끝난 테이블에는 새 판을 열 수 있다
    assert.equal((await as(W, 'u2', 'pokerOpen', { t: 't1', A: 1000 })).status, 200);
  });
});

test('포커: 다이는 상대가 이기고, 콜이 모자라면 가진 만큼만 내고 겨룬 돈만큼만 오간다', async () => {
  fresh();
  const W = pokerWorld();
  await quiet(async () => {
    const hid = await dealt(W, 2, 8);
    assert.deepEqual(await pact(W, 'u2', hid, 'fold'), { ok: true, done: true });
    assert.deepEqual([W.root.pkh[hid].w, W.root.pkh[hid].why], ['a', 'fold']);
    assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u2.c], [4900 + 190, 2900], '참가비 100 + 100 − 수수료 10');
  });
  // 올인: u3 는 참가비를 내고 50 이 남는다. 500 을 올려도 50 만 따라가고, 이기면 겨룬 150 만 가져간다
  fresh();
  const V = pokerWorld();
  await quiet(async () => {
    const hid = await dealt(V, 4, 7, 'u3');
    await pact(V, 'u3', hid, 'call');
    assert.deepEqual(await pact(V, 'u1', hid, 'raise', 500), { ok: true });
    assert.deepEqual(await pact(V, 'u3', hid, 'call'), { ok: true, done: true });
    const h = V.root.pkh[hid];
    assert.deepEqual([h.pa, h.pb, h.w, h.why], [600, 150, 'b', 'show']);
    assert.deepEqual(V.root.wallet.u3, { c: 0 + 150 + 150 - 15, e: 285, sp: 150 });
    assert.deepEqual(V.root.wallet.u1, { c: 5000 - 600 + 450, e: 450, sp: 600 }, '상대가 못 따라온 450 은 돌려받는다');
  });
  // 비기면 각자 건 돈을 돌려받는다
  fresh();
  const T = pokerWorld();
  await quiet(async () => {
    const hid = await dealt(T, 5, 5);
    await pact(T, 'u2', hid, 'call');
    assert.deepEqual(await pact(T, 'u1', hid, 'call'), { ok: true, done: true }, '둘째 차례의 체크는 공개다');
    assert.equal(T.root.pkh[hid].w, 'tie');
    assert.deepEqual([T.root.wallet.u1.c, T.root.wallet.u2.c], [5000, 3000]);
  });
});

test('포커: 기다리던 판은 연 사람이 취소하고, 시간이 지난 차례는 서버 도우미의 시각으로 진다', async () => {
  fresh();
  const W = pokerWorld();
  await quiet(async () => {
    const hid = (await as(W, 'u1', 'pokerOpen', { t: 't2', A: 1000 })).body.h;
    assert.equal((await pact(W, 'u2', hid, 'cancel')).code, 'bad');
    assert.equal((await pact(W, 'u1', hid, 'fold')).code, 'late');
    assert.deepEqual(await pact(W, 'u1', hid, 'cancel'), { ok: true, done: true });
    assert.deepEqual([W.root.pkh[hid].w, W.root.pkh[hid].why, W.root.wallet.u1.c], ['void', 'cancel', 5000]);

    const h2 = await dealt(W, 6, 2);                       // b(u2)의 차례
    W.serverNow += PK.POKER_TURN_MS - 1000;
    assert.equal((await pact(W, 'u2', h2, 'time')).code, 'late', '아직 시간이 남았다');
    W.serverNow += 2000;
    assert.equal((await pact(W, 'u1', h2, 'time')).code, 'late', '상대는 여유 5초를 더 기다려야 한다');
    W.serverNow += PK.POKER_TURN_GRACE_MS;
    assert.deepEqual(await pact(W, 'u1', h2, 'time'), { ok: true, done: true });
    assert.deepEqual([W.root.pkh[h2].w, W.root.pkh[h2].why], ['a', 'time']);

    // 차례인 사람이 접속해 있지 않으면 3초만 기다린다
    const h3 = await dealt(W, 6, 2);
    delete W.root.players.u2;
    W.serverNow += 2000;
    assert.equal((await pact(W, 'u1', h3, 'time')).code, 'late');
    W.serverNow += 1500;
    assert.deepEqual(await pact(W, 'u1', h3, 'time'), { ok: true, done: true });
    W.root.players.u2 = { n: '다라' };

    // 제 차례를 넘긴 사람이 스스로 알려도 진다
    const h4 = await dealt(W, 6, 2);
    W.serverNow += PK.POKER_TURN_MS + 1;
    assert.deepEqual(await pact(W, 'u2', h4, 'time'), { ok: true, done: true });
    assert.equal(W.root.pkh[h4].w, 'a');
  });
});

test('포커: 둘이 같이 들어와도 한 명만 앉고, 연달아 눌러도 한 번만 처리한다', async () => {
  fresh();
  const W = pokerWorld({ wallet: { u1: { c: 5000 }, u2: { c: 3000 }, u3: { c: 3000 } } });
  await quiet(async () => {
    const hid = (await as(W, 'u1', 'pokerOpen', { t: 't1', A: 100 })).body.h;
    const js = await Promise.all([as(W, 'u2', 'pokerJoin', { h: hid }), as(W, 'u3', 'pokerJoin', { h: hid })]);
    assert.deepEqual(js.map((r) => r.body.ok === true).sort(), [false, true]);
    const b = W.root.pkh[hid].b, out = b === 'u2' ? 'u3' : 'u2';
    assert.equal(W.root.wallet[b].c, 2900);
    assert.equal(W.root.wallet[out].c, 3000, '못 앉은 사람의 참가비는 돌아왔다');
    assert.equal(W.root.pkh[hid].st, 'bet');
    // b 가 체크를 두 번 보냈다: 한 번만 넘어간다
    const cs = await Promise.all([pact(W, b, hid, 'call'), pact(W, b, hid, 'call')]);
    assert.deepEqual(cs.map((r) => r.ok === true).sort(), [false, true]);
    assert.deepEqual([W.root.pkh[hid].turn, W.root.pkh[hid].n], ['a', 1]);
    // a 가 레이즈를 두 번 보냈다: 한 번만 낸다
    const rs = await Promise.all([pact(W, 'u1', hid, 'raise', 100), pact(W, 'u1', hid, 'raise', 100)]);
    assert.deepEqual(rs.map((r) => r.ok === true).sort(), [false, true]);
    assert.deepEqual([W.root.pkh[hid].pa, W.root.wallet.u1.c], [200, 4800]);
    // b 가 콜을 두 번 보냈다: 한 번만 내고 한 번만 받는다
    const before = W.root.wallet.u1.c + W.root.wallet[b].c;
    const fs = await Promise.all([pact(W, b, hid, 'call'), pact(W, b, hid, 'call')]);
    assert.deepEqual(fs.map((r) => r.ok === true).sort(), [false, true]);
    const h = W.root.pkh[hid];
    assert.deepEqual([h.st, h.pa, h.pb], ['done', 200, 200]);
    const fee = h.w === 'tie' ? 0 : PK.pokerFee(200, 5);
    assert.equal(W.root.wallet.u1.c + W.root.wallet[b].c, before - 100 + 400 - fee, '판돈 400 에서 수수료만 빠졌다');
  });
});

test('포커: 몫을 주는 쓰기가 실패하면 판을 되돌려 다음에 다시 끝낸다', async () => {
  fresh();
  const W = pokerWorld();
  await quiet(async () => {
    const hid = await dealt(W, 2, 8);
    W.patchFails = 3;
    const r = await as(W, 'u2', 'pokerAct', { h: hid, k: 'fold' });
    assert.deepEqual([r.status, r.body.code], [500, 'server']);
    assert.equal(W.root.pkh[hid].st, 'bet');
    assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u2.c], [4900, 2900]);
    assert.deepEqual(await pact(W, 'u2', hid, 'fold'), { ok: true, done: true });
    assert.equal(W.root.wallet.u1.c, 4900 + 190);
  });
});

test('예약 실행: 둘 다 나가 멈춘 포커 판을 끝내고, 끝난 지 하루 지난 판과 카드를 지운다', async () => {
  fresh();
  const W = pokerWorld();
  await quiet(async () => {
    const waitId = (await as(W, 'u1', 'pokerOpen', { t: 't1', A: 100 })).body.h;   // 연 사람이 나가 버린 판
    W.root.pkh.stuck = { t: 't2', A: 100, a: 'u2', an: '다라', b: 'u3', bn: '마', pa: 100, pb: 100, st: 'deal', o: NOW, tj: NOW }; // 카드를 나누다 멈춘 판
    W.root.ops.poker.open.stuck = NOW;
    await cron(ENV, W.deps);
    assert.equal(W.root.pkh[waitId].st, 'wait', '연 사람이 접속해 있고 1분이 안 지났으면 두 판 다 그대로');
    delete W.root.players.u1;
    W.serverNow += 61000;
    await cron(ENV, W.deps);
    assert.deepEqual([W.root.pkh[waitId].st, W.root.pkh[waitId].w, W.root.wallet.u1.c], ['done', 'void', 5000]);
    assert.deepEqual([W.root.pkh.stuck.st, W.root.pkh.stuck.w, W.root.pkh.stuck.why], ['done', 'void', 'deal']);
    assert.deepEqual([W.root.wallet.u2.c, W.root.wallet.u3.c], [3100, 250], '각자 건 돈을 돌려받았다');
    // 베팅 중에 둘 다 나갔다: 차례인 쪽이 진다
    W.root.players.u1 = { n: '가나' };
    const betId = await dealt(W, 3, 9);
    W.serverNow += 61000;
    await cron(ENV, W.deps);
    assert.deepEqual([W.root.pkh[betId].st, W.root.pkh[betId].w, W.root.pkh[betId].why], ['done', 'a', 'time']);
    assert.deepEqual(Object.keys(W.get(`${POKER_OPS}/open`) || {}), []);
    const coins = JSON.stringify(W.root.wallet);
    await cron(ENV, W.deps);
    assert.equal(JSON.stringify(W.root.wallet), coins, '또 돌아도 다시 주지 않는다');
    W.serverNow += PK.POKER_KEEP_MS + 1;
    await cron(ENV, W.deps);
    assert.deepEqual(Object.keys(W.root.pkh || {}), []);
    assert.deepEqual(Object.keys(W.root.pkc || {}), []);
    assert.deepEqual(Object.keys(W.get(`${POKER_OPS}/done`) || {}), []);
  });
});

// ───────────── 경마공원 ─────────────
const ALL_DAY = { on: true, d: Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k, { s: 0, e: 1440 }])) };
const N0 = DB.raceNo(NOW);                       // NOW 는 경주가 시작하는 시각이다 (발매 4분)
const derbyWorld = (over = {}) => world({
  approved: { u1: true, u2: true, u3: true },
  config: { raceHours: ALL_DAY },
  players: { u1: { n: '가나', m: 'race-park', x: 3, y: 3 }, u2: { n: '다라', r: 'casino', x: 36, y: 7 }, u3: { n: '마', x: 10, y: 10 } },
  wallet: { u1: { c: 50000, e: 0 }, u2: { c: 50000, e: 0 }, u3: { c: 50000, e: 0 } },
  ...over,
});
const buy = async (W, sub, lines, n = N0) => (await as(W, sub, 'derbyBuy', { n, lines })).body;
const W8 = [0, 1, 2, 3, 4, 5, 6, 7].map((s) => ({ t: 'W', s1: s, s2: -1, a: 100 })); // 단승 여덟 장: 꼭 하나가 맞는다
const afterClose = (W, n = N0) => { W.serverNow = DB.cycleStart(n) + DB.DERBY_SALE_MS + 1500; };
const afterFinish = (W, n = N0) => { W.serverNow = DB.cycleStart(n) + DB.DERBY_FINISH_MS + 2000; };

test('경마 자료: 서버 도우미에 실은 자료 묶음으로 계산한 배당·결과가 화면의 계산과 같은 모양이다', () => {
  // (값이 그 자리에서 계산한 것과 같은지는 tests/derby-core.test.mjs 가 본다. 여기서는 서버 도우미가 자료를 읽어 쓰는지만)
  const od = DB.raceOdds(N0, 'E', 0, 1);
  assert.ok(Number.isInteger(od) && od >= 10);
  const r = DB.derbyResolve(N0, '0123456');
  assert.match(r.res.a + r.res.b + r.res.c, /^[0-7]{3}$/);
  assert.equal(new Set(r.order).size, 8);
});

test('마권 사기: 발매 중인 경주·자리·한도·코인을 보고, 배당은 서버 도우미가 적는다', async () => {
  fresh();
  const W = derbyWorld();
  await quiet(async () => {
    for (const body of [{ n: N0 }, { n: N0, lines: [] }, { n: 'x', lines: W8 }, { n: -1, lines: W8 }, { n: N0, lines: 'x' }]) assert.equal((await as(W, 'u1', 'derbyBuy', body)).body.code, 'bad', JSON.stringify(body));
    assert.deepEqual((await buy(W, 'u1', W8, N0 + 1)).res.map((r) => r.why), Array(8).fill('closed'), '다음 경주는 아직 못 산다');
    assert.deepEqual((await buy(W, 'u3', W8)).res.map((r) => r.why), Array(8).fill('denied'), '공원·분점이 아닌 자리');
    assert.equal(W.root.race, undefined, '거절된 요청은 아무것도 적지 않는다');
    const r = await buy(W, 'u1', [
      { t: 'W', s1: 2, s2: -1, a: 300 },
      { t: 'Q', s1: 5, s2: 1, a: 200 },     // 복승은 작은 순위가 앞으로
      { t: 'E', s1: 5, s2: 1, a: 100 },
      { t: 'W', s1: 2, s2: 3, a: 100 },     // 단승에 둘째 말
      { t: 'Q', s1: 4, s2: 4, a: 100 },     // 같은 말 두 번
      { t: 'P', s1: 0, s2: -1, a: 150 },    // 100 단위가 아님
      { t: 'X', s1: 0, s2: -1, a: 100 },
    ]);
    assert.deepEqual(r.res.map((x) => (x.ok ? x.nn : x.why)), ['00', '01', '02', 'line', 'line', 'line', 'line']);
    assert.deepEqual(W.root.race.t[N0].u1, {
      '00': { t: 'W', s1: '2', a: 300, od: DB.raceOdds(N0, 'W', 2) },
      '01': { t: 'Q', s1: '1', s2: '5', a: 200, od: DB.raceOdds(N0, 'Q', 1, 5) },
      '02': { t: 'E', s1: '5', s2: '1', a: 100, od: DB.raceOdds(N0, 'E', 5, 1) },
    });
    assert.deepEqual(W.root.race.u.u1[N0], { i: true, s: 600, c: 3 });
    assert.deepEqual(W.root.wallet.u1, { c: 49400, e: 0, sp: 600, kd: String(N0), kb: '02', kt: 600 });
    // 한도(공원 10,000): 넘는 줄만 빠진다
    const big = await buy(W, 'u1', [{ t: 'W', s1: 0, s2: -1, a: 9000 }, { t: 'W', s1: 1, s2: -1, a: 500 }, { t: 'W', s1: 1, s2: -1, a: 400 }]);
    assert.deepEqual(big.res.map((x) => (x.ok ? x.nn : x.why)), ['03', 'cap', '04']);
    assert.deepEqual([W.root.race.u.u1[N0].s, W.root.wallet.u1.c, W.root.wallet.u1.kb], [10000, 40000, '04']);
    // 분점(경마분점 방 안): 한도 5,000 · 관리자 설정이 있으면 그 값
    assert.deepEqual((await buy(W, 'u2', [{ t: 'W', s1: 0, s2: -1, a: 5100 }])).res[0], { ok: false, why: 'cap' });
    W.root.config.raceMax = { branch: 300 };
    resetSlots();
    assert.deepEqual((await buy(W, 'u2', [{ t: 'W', s1: 0, s2: -1, a: 300 }, { t: 'W', s1: 1, s2: -1, a: 100 }])).res.map((x) => x.ok || x.why), [true, 'cap']);
    // 코인: 살 수 있는 줄까지만
    W.root.wallet.u2.c = 250;
    W.root.config.raceMax = { branch: 5000 };
    resetSlots();
    assert.deepEqual((await buy(W, 'u2', [{ t: 'W', s1: 0, s2: -1, a: 200 }, { t: 'W', s1: 1, s2: -1, a: 100 }])).res.map((x) => x.ok || x.why), [true, 'coins']);
    assert.equal(W.root.wallet.u2.c, 50);
    // 마감 뒤 · 휴장
    W.serverNow = NOW + DB.DERBY_SALE_MS;
    assert.deepEqual((await buy(W, 'u2', W8)).res.map((x) => x.why), Array(8).fill('closed'));
    W.serverNow = NOW + DB.DERBY_CYCLE_MS + 1000;
    W.root.config.raceHours = { on: false, d: ALL_DAY.d };
    resetSlots();
    assert.deepEqual((await buy(W, 'u1', W8, N0 + 1)).res.map((x) => x.why), Array(8).fill('denied'), '운영 시간이 아니면 못 산다');
    assert.equal(W.root.race.t[N0 + 1], undefined);
  });
});

test('마권 사기: 두 곳에서 같이 사도 번호가 겹치지 않고 한도·코인이 맞는다', async () => {
  fresh();
  const W = derbyWorld({ wallet: { u1: { c: 8000, e: 0 } } });
  await quiet(async () => {
    const line = (a) => [{ t: 'W', s1: 0, s2: -1, a }, { t: 'P', s1: 1, s2: -1, a }];
    const rs = await Promise.all([buy(W, 'u1', line(3000)), buy(W, 'u1', line(3000))]);
    const tk = W.root.race.t[N0].u1, sum = Object.values(tk).reduce((s, x) => s + x.a, 0);
    assert.deepEqual(Object.keys(tk).sort(), Object.keys(tk).map((_, i) => String(i).padStart(2, '0')), '번호가 00 부터 이어진다');
    assert.ok(sum <= 8000 && sum <= 10000, `산 금액 ${sum}`);
    assert.equal(W.root.wallet.u1.c, 8000 - sum, '산 만큼만 나갔다');
    assert.equal(rs.flatMap((r) => r.res).filter((x) => x.ok).reduce((s, x) => s + x.a, 0), sum, '응답이 말한 것과 적힌 마권이 같다');
    assert.equal(W.root.race.u.u1[N0].i, true);
  });
});

test('경마 결과: 마감 전에는 뽑지 않고, 마감 뒤 처음 청한 요청이 한 번만 뽑는다', async () => {
  fresh();
  const W = derbyWorld();
  await quiet(async () => {
    assert.equal((await as(W, 'u1', 'derbyDraw', { n: N0 })).body.code, 'early');
    assert.equal((await as(W, 'u1', 'derbyDraw', { n: N0 + 1 })).body.code, 'bad');
    assert.equal(W.root.race, undefined);
    afterClose(W);
    W.rands = [4071935];
    const a = (await as(W, 'u3', 'derbyDraw', { n: N0 })).body;
    const want = DB.derbyResolve(N0, '4071935').res;
    assert.deepEqual(a.x, { at: W.serverNow, o: DB.derbySecretEntry(N0, '4071935'), ...want });
    assert.deepEqual(W.root.race.x[N0], a.x);
    assert.deepEqual(DB.parseDerbyDraw(a.x), { at: W.serverNow, digits: '4071935', res: want });
    W.rands = [1234567];
    W.serverNow += 5000;
    assert.deepEqual((await as(W, 'u1', 'derbyDraw', { n: N0 })).body.x, a.x, '다시 청해도 같은 결과');
    // 한꺼번에 청해도 결과는 하나
    const n2 = N0 + 1;
    afterClose(W, n2);
    W.rands = [111, 222, 333, 444];
    const rs = await Promise.all([0, 1, 2, 3].map((i) => as(W, `u${(i % 3) + 1}`, 'derbyDraw', { n: n2 })));
    assert.equal(new Set(rs.map((r) => JSON.stringify(r.body.x))).size, 1);
    assert.deepEqual(rs[0].body.x, W.root.race.x[n2]);
    // 옛 방식으로 시각만 적힌 칸은 그 시각을 두고 결과를 채운다
    const n3 = N0 + 2;
    afterClose(W, n3);
    W.root.race.x[n3] = { at: 777 };
    W.rands = [42];
    assert.deepEqual((await as(W, 'u1', 'derbyDraw', { n: n3 })).body.x, { at: 777, o: DB.derbySecretEntry(n3, '0000042'), ...DB.derbyResolve(n3, '0000042').res });
  });
});

test('경마 환급: 결승 뒤에 맞힌 마권만큼 한 번만 준다 (결과가 없으면 뽑는다)', async () => {
  fresh();
  const W = derbyWorld();
  await quiet(async () => {
    await buy(W, 'u1', [...W8, ...[0, 1, 2, 3, 4, 5, 6, 7].map((s) => ({ t: 'P', s1: s, s2: -1, a: 200 }))]);
    assert.equal(W.root.wallet.u1.c, 50000 - 800 - 1600);
    afterClose(W);
    assert.deepEqual((await as(W, 'u1', 'derbySettle', { n: N0 })).body, { ok: true, paid: 0, tickets: 0, pending: 1 }, '결승 전에는 받지 않는다');
    assert.equal(W.root.race.x, undefined, '결승 전의 환급 요청은 결과를 뽑지도 않는다');
    afterFinish(W);
    W.rands = [9000000];
    const before = W.root.wallet.u1.c;
    const r = (await as(W, 'u1', 'derbySettle', { n: N0 })).body;
    const res = DB.derbyResolve(N0, '9000000').res;
    const want = 10 * DB.raceOdds(N0, 'W', Number(res.a)) + [res.a, res.b, res.c].reduce((s, k) => s + 20 * DB.raceOdds(N0, 'P', Number(k)), 0);
    assert.deepEqual(r, { ok: true, paid: want, tickets: 16, pending: 0 });
    assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u1.e], [before + want, want]);
    const led = W.root.race.u.u1[N0];
    assert.equal(led.i, undefined, '다 받은 경주는 표시를 내린다');
    assert.equal(Object.keys(led).filter((k) => /^\d\d$/.test(k) && led[k] === true).length, 16);
    assert.deepEqual((await as(W, 'u1', 'derbySettle', { n: N0 })).body, { ok: true, paid: 0, tickets: 0, pending: 0 }, '또 청해도 다시 주지 않는다');
    assert.equal(W.root.wallet.u1.c, before + want);
    // 마권이 없는데 표시만 남은 경주: 표시를 내린다
    W.root.race.u.u2 = { [N0]: { i: true } };
    assert.deepEqual((await as(W, 'u2', 'derbySettle', { n: N0 })).body, { ok: true, paid: 0, tickets: 0, pending: 0 });
    assert.equal(W.get(`race/u/u2/${N0}/i`), null);
    assert.equal((await as(W, 'u1', 'derbySettle', { n: N0 + 5 })).body.code, 'bad');
  });
});

test('경마 환급: 두 기기가 같이 청해도 한 번만 나가고, 못 줬으면 영수증을 되돌린다. 옛 방식으로 일부만 받은 경주는 남은 것만 준다', async () => {
  fresh();
  const W = derbyWorld();
  await quiet(async () => {
    await buy(W, 'u1', W8);
    afterFinish(W);
    W.rands = [5, 6, 7];
    const base = W.root.wallet.u1.c;
    const rs = await Promise.all([as(W, 'u1', 'derbySettle', { n: N0 }), as(W, 'u1', 'derbySettle', { n: N0 }), as(W, 'u1', 'derbySettle', { n: N0 })]);
    const win = 10 * DB.raceOdds(N0, 'W', Number(W.root.race.x[N0].a));
    assert.deepEqual(rs.map((r) => r.body.paid).sort((a, b) => a - b), [0, 0, win]);
    assert.equal(W.root.wallet.u1.c, base + win);

    // 못 준 경우
    const n2 = N0 + 1;
    W.serverNow = DB.cycleStart(n2) + 1000;
    await buy(W, 'u1', W8, n2);
    afterFinish(W, n2);
    const c0 = W.root.wallet.u1.c;
    W.patchFails = 3;
    const bad = await as(W, 'u1', 'derbySettle', { n: n2 });
    assert.deepEqual([bad.status, bad.body.code], [500, 'server']);
    assert.equal(W.root.wallet.u1.c, c0);
    assert.equal(W.root.race.u.u1[n2].i, true, '영수증을 되돌려 다음에 다시 받는다');
    const ok = (await as(W, 'u1', 'derbySettle', { n: n2 })).body;
    assert.equal(ok.paid, 10 * DB.raceOdds(n2, 'W', Number(W.root.race.x[n2].a)));
    assert.equal(W.root.wallet.u1.c, c0 + ok.paid);

    // 옛 방식: 결과가 이미 있고 영수증이 일부 있는 경주
    const n3 = N0 - 10, res = DB.derbyResolve(n3, '0000001').res;
    W.root.race.x[n3] = { at: 5, o: DB.derbySecretEntry(n3, '0000001'), ...res };
    W.root.race.t[n3] = { u2: { '00': { t: 'W', s1: res.a, a: 100, od: 25 }, '01': { t: 'W', s1: res.a, a: 300, od: 25 }, '02': { t: 'E', s1: res.b, s2: res.a, a: 100, od: 400 } } };
    W.root.race.u.u2 = { [n3]: { i: true, s: 500, c: 3, '00': true } };
    const c2 = W.root.wallet.u2.c;
    assert.deepEqual((await as(W, 'u2', 'derbySettle', { n: n3 })).body, { ok: true, paid: 750, tickets: 2, pending: 0 });
    assert.equal(W.root.wallet.u2.c, c2 + 750);
    assert.deepEqual(W.root.race.u.u2[n3], { s: 500, c: 3, '00': true, '01': true, '02': true });
  });
});

// ───────────── 관리자의 비밀번호 초기화 (2026-12-21) ─────────────
const KEY = 'a'.repeat(64);
test('비밀번호 초기화: 관리자만, 값의 모양이 맞을 때만. 구글에는 uid 와 새 값만 가고 그 사람의 접속을 끊는다', async () => {
  fresh();
  const W = world({ approved: { u1: true, adm: true }, admins: { adm: true }, users: { u1: { id: 'tester', nick: '시험' } }, sessions: { u1: 's-old' } });
  const { value: r, out } = await quiet(async () => {
    const o = {};
    o.user = await call(W, 'adminSetPassword', { token: await mint(), body: { uid: 'u1', key: KEY } });
    o.badKey = await call(W, 'adminSetPassword', { token: await mint({ sub: 'adm' }), body: { uid: 'u1', key: 'short' } });
    o.rawPw = await call(W, 'adminSetPassword', { token: await mint({ sub: 'adm' }), body: { uid: 'u1', key: 'my new password 1234' } });
    o.badUid = await call(W, 'adminSetPassword', { token: await mint({ sub: 'adm' }), body: { uid: 'a/b', key: KEY } });
    o.ghost = await call(W, 'adminSetPassword', { token: await mint({ sub: 'adm' }), body: { uid: 'nobody', key: KEY } });
    assert.equal(W.calls.auth.length, 0, '거절된 요청은 구글에 닿지 않는다');
    assert.equal(W.root.sessions.u1, 's-old');
    o.ok = await call(W, 'adminSetPassword', { token: await mint({ sub: 'adm' }), body: { uid: 'u1', key: KEY } });
    return o;
  });
  assert.deepEqual([r.user.status, r.user.body.code], [403, 'admin']);
  assert.deepEqual([r.badKey.status, r.badKey.body.code], [400, 'bad']);
  assert.deepEqual([r.rawPw.status, r.rawPw.body.code], [400, 'bad'], '비밀번호 글자 그대로는 받지 않는다 (화면이 만든 64자리 값만)');
  assert.deepEqual([r.badUid.status, r.badUid.body.code], [400, 'bad']);
  assert.deepEqual([r.ghost.status, r.ghost.body.code], [404, 'nouser']);
  assert.deepEqual([r.ok.status, r.ok.body], [200, { ok: true }]);
  assert.equal(W.calls.auth.length, 1);
  const c = W.calls.auth[0];
  assert.equal(c.url, `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`);
  assert.deepEqual(c.body, { localId: 'u1', password: KEY });
  assert.match(c.auth, /^Bearer tok\d+$/);
  assert.equal(W.root.sessions.u1, `reset-${NOW}`, '열려 있던 화면이 스스로 나가게 접속 칸을 바꾼다');
  // 로그인 계정 관리용 토큰은 DB 용과 따로 받는다 (범위가 다르다)
  assert.deepEqual(W.scopes.sort(), [AUTH_SCOPE, SCOPES].sort());
  assert.ok(!out.join(' ').includes(KEY) && !out.join(' ').includes('u1'), '기록에 값도 uid 도 남지 않는다');
});

test('비밀번호 초기화: 역할이 없으면 perm, 로그인 계정이 없으면 nouser. 실패하면 접속을 끊지 않는다', async () => {
  fresh();
  const W = world({ approved: { adm: true }, admins: { adm: true }, users: { u1: { id: 'tester' } }, sessions: { u1: 's-old' } });
  const { value: r, out } = await quiet(async () => {
    const o = {};
    W.authReply = { status: 403, body: { error: { code: 403, message: 'Caller does not have required permission', status: 'PERMISSION_DENIED' } } };
    o.perm = await call(W, 'adminSetPassword', { token: await mint({ sub: 'adm' }), body: { uid: 'u1', key: KEY } });
    W.authReply = { status: 400, body: { error: { code: 400, message: 'USER_NOT_FOUND' } } };
    o.gone = await call(W, 'adminSetPassword', { token: await mint({ sub: 'adm' }), body: { uid: 'u1', key: KEY } });
    W.authReply = { status: 500, body: { error: { message: 'secret detail' } } };
    o.down = await call(W, 'adminSetPassword', { token: await mint({ sub: 'adm' }), body: { uid: 'u1', key: KEY } });
    return o;
  });
  assert.deepEqual([r.perm.status, r.perm.body.code], [503, 'perm']);
  assert.deepEqual([r.gone.status, r.gone.body.code], [404, 'nouser']);
  assert.deepEqual([r.down.status, r.down.body.code], [500, 'server']);
  assert.equal(W.root.sessions.u1, 's-old');
  assert.ok(out.some((l) => l.includes('로그인 계정 관리 실패: HTTP 500')) && !out.join(' ').includes('secret detail'), '기록에는 우리 글만');
});

test('비밀번호 초기화: 에뮬레이터 모드에서는 이 PC 의 로그인 에뮬레이터로만 간다. 배포 설정에서는 그 주소를 보지 않는다', async () => {
  fresh();
  assert.equal(confOf(EMU_ENV).authBase, 'http://127.0.0.1:9099/identitytoolkit.googleapis.com');
  assert.equal(confOf({ ...EMU_ENV, FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9199' }).authBase, 'http://localhost:9199/identitytoolkit.googleapis.com');
  assert.throws(() => confOf({ ...EMU_ENV, FIREBASE_AUTH_EMULATOR_HOST: 'evil.example:9099' }), ConfigError);
  assert.equal(confOf({ ...ENV, FIREBASE_AUTH_EMULATOR_HOST: 'evil.example:9099' }).authBase, 'https://identitytoolkit.googleapis.com', '에뮬레이터 모드가 아니면 보지 않는다');
  assert.equal(buildSecrets({ WORKER_FIREBASE_SA: JSON.stringify(SA), FIREBASE_PROJECT_ID: PROJECT, DATABASE_URL: DB_URL, FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' }).FIREBASE_AUTH_EMULATOR_HOST, undefined);
});
// ───────────── 채팅 지우기 (2026-12-22, v106. worker/src/chat.ts) ─────────────
const chatWorld = () => world({
  approved: { u1: true, u2: true, boss: true }, admins: { boss: true },
  chat: { public: { K1: { u: 'u1', n: '하나', t: '비밀', c: 'near', x: 1, y: 2, ts: 5 }, K2: { u: 'u2', n: '둘', t: '남의 글', c: 'near', x: 1, y: 2, ts: 6 } }, whisper: { u2: { W2: { f: 'u1', fn: '하나', t: '아직 못 받은 귓속말', ts: 8 } } } },
  logs: { chat: {
    K1: { u: 'u1', n: '하나', c: 'near', t: '비밀', ts: 5 }, K2: { u: 'u2', n: '둘', c: 'near', t: '남의 글', ts: 6 }, OLD: { u: 'u1', n: '하나', c: 'near', t: '이미 치운 글', ts: 1 },
    W1: { u: 'u1', n: '하나', c: 'w', to: 'u2', toNick: '둘', t: '속닥', ts: 7 }, W2: { u: 'u1', n: '하나', c: 'w', to: 'u2', toNick: '둘', t: '아직 못 받은 귓속말', ts: 8 },
  } },
});
const marks = (W, path) => Object.entries(W.get(path) || {}).filter(([, v]) => v.del).map(([, v]) => v); // 지웠다는 표시
const patches = (W) => W.calls.db.filter((c) => c.method === 'PATCH').length;
const erase = async (W, uid, k) => { const r = await call(W, 'chatDelete', { token: await mint({ sub: uid, user_id: uid }), body: { k } }); return [r.status, r.body.ok ? 'ok' : r.body.code]; };

test('채팅 지우기: 내가 보낸 글은 쓰기 한 번으로 없애고, 쓴 사람을 적은 표시를 같은 목록에 남긴다', async () => {
  fresh(); const W = chatWorld();
  await quiet(async () => {
    assert.deepEqual(await erase(W, 'u1', 'K1'), [200, 'ok']);
    assert.equal(W.get('chat/public/K1'), null);
    assert.deepEqual(marks(W, 'chat/public'), [{ u: 'u1', n: '하나', t: '삭제된 메시지입니다.', c: 'near', ts: NOW, del: 'K1' }], '관리자 표시(a)는 없다');
    assert.deepEqual(W.get('logs/chat/K1'), { u: 'u1', n: '하나', c: 'near', t: '비밀', ts: 5, x: 1 }, '기록은 남고 지운 표시만 붙는다');
    assert.ok(W.get('chat/public/K2') && patches(W) === 1, '다른 글은 그대로, 쓰기는 한 번');
    // 또 누른 것 (응답만 못 받은 경우): 된 것으로 답하고 아무것도 적지 않는다
    assert.deepEqual(await erase(W, 'u1', 'K1'), [200, 'ok']); assert.equal(patches(W), 1);
    // 두 시간이 지나 이미 치운 글: 남의 채팅창에는 떠 있을 수 있으므로 표시를 보낸다
    assert.deepEqual(await erase(W, 'u1', 'OLD'), [200, 'ok']);
    assert.deepEqual([marks(W, 'chat/public').at(-1).del, marks(W, 'chat/public').at(-1).u, W.get('logs/chat/OLD/x')], ['OLD', 'u1', 1]);
  });
});

test('채팅 지우기: 남의 글은 관리자만. 표시에는 지운 관리자가 아니라 쓴 사람을 적는다', async () => {
  fresh(); const W = chatWorld();
  await quiet(async () => {
    assert.deepEqual(await erase(W, 'u1', 'K2'), [403, 'notmine']); assert.ok(W.get('chat/public/K2')); assert.equal(patches(W), 0);
    assert.deepEqual(await erase(W, 'boss', 'K2'), [200, 'ok']);
    assert.deepEqual(marks(W, 'chat/public'), [{ u: 'u2', n: '둘', t: '관리자가 삭제한 메시지입니다.', c: 'near', ts: NOW, del: 'K2', a: 1 }]);
    assert.equal(W.get('logs/chat/K2/x'), 2);
    assert.deepEqual(await erase(W, 'boss', 'OLD'), [200, 'ok']); assert.equal(marks(W, 'chat/public').at(-1).u, 'u1'); // 관리자 페이지에서 지난 글을 지울 때
  });
});

test('채팅 지우기: 기록만 제 이름으로 남겨서 남의 글을 제 것이라고 우길 수 없다', async () => {
  fresh(); const W = chatWorld();
  W.root.logs.chat.K2 = { u: 'u1', n: '하나', c: 'near', t: '내 글인 척', ts: 6 };
  await quiet(async () => {
    assert.deepEqual(await erase(W, 'u1', 'K2'), [403, 'notmine']); assert.equal(patches(W), 0);
    // 기록이 다른 사람 것이면 관리자가 지울 때도 그 기록은 건드리지 않는다. 기록이 없는 글(옛 화면이 보낸 것)도 지운다: 빈 기록을 만들지 않는다
    assert.deepEqual(await erase(W, 'boss', 'K2'), [200, 'ok']); assert.equal(W.get('logs/chat/K2/x'), null); assert.equal(marks(W, 'chat/public')[0].u, 'u2');
    W.root.chat.public.K3 = { u: 'u1', n: '하나', t: '옛 화면의 글', c: 'near', ts: 9 };
    assert.deepEqual(await erase(W, 'u1', 'K3'), [200, 'ok']); assert.equal(W.get('logs/chat/K3'), null);
  });
});

test('귓속말 지우기: 보낸 사람만. 받는 사람의 칸에 표시를 보내고, 아직 못 받은 것은 거기서도 없앤다', async () => {
  fresh(); const W = chatWorld();
  await quiet(async () => {
    assert.deepEqual(await erase(W, 'u2', 'W1'), [404, 'gone'], '받은 사람'); assert.deepEqual(await erase(W, 'boss', 'W1'), [404, 'gone'], '관리자'); assert.equal(patches(W), 0);
    assert.deepEqual(await erase(W, 'u1', 'W1'), [200, 'ok']);
    assert.deepEqual(marks(W, 'chat/whisper/u2'), [{ f: 'u1', fn: '하나', t: '삭제된 메시지입니다.', ts: NOW, del: 'W1' }]);
    assert.equal(W.get('logs/chat/W1/x'), 1); assert.equal(marks(W, 'chat/public').length, 0, '모두에게 가는 목록에는 아무것도 남기지 않는다');
    assert.deepEqual(await erase(W, 'u1', 'W1'), [200, 'ok']); assert.equal(patches(W), 1, '또 눌러도 표시는 하나');
    assert.deepEqual(await erase(W, 'u1', 'W2'), [200, 'ok']); assert.equal(W.get('chat/whisper/u2/W2'), null);
  });
});

test('채팅 지우기: 틀린 열쇠·없는 글·지웠다는 표시는 거절하고, 기록의 받는 사람이 이상하면 쓰지 않는다', async () => {
  fresh(); const W = chatWorld();
  W.root.logs.chat.BAD1 = { u: 'u1', n: '하나', c: 'w', to: 'u2/../../wallet/u2', toNick: '둘', t: 'x', ts: 9 };
  W.root.logs.chat.BAD2 = { u: 'u1', n: '하나', c: 'w', t: 'x', ts: 9 };
  W.root.logs.chat.DJ = { u: 'u1', n: '하나', c: 'dj', t: '예약', ts: 9 };
  await quiet(async () => {
    for (const k of [undefined, null, 5, '', 'a/b', '../x', 'a.b', 'a'.repeat(65), ['K1'], { k: 'K1' }]) assert.deepEqual(await erase(W, 'u1', k), [400, 'bad'], JSON.stringify(k));
    for (const k of ['NOPE', 'BAD1', 'BAD2', 'DJ']) assert.deepEqual(await erase(W, 'u1', k), [404, 'gone'], k);
    assert.deepEqual(await erase(W, 'u1', 'K1'), [200, 'ok']);
    const mark = Object.entries(W.get('chat/public')).find(([, v]) => v.del)[0];
    assert.deepEqual(await erase(W, 'u1', mark), [404, 'gone']); assert.deepEqual(await erase(W, 'boss', mark), [404, 'gone'], '표시는 글이 아니다');
    assert.equal(patches(W), 1); assert.equal(W.get('wallet'), null);
  });
});

test('채팅 지우기: 승인되지 않은 사람은 못 하고, 쓰기가 실패하면 아무것도 바뀌지 않는다', async () => {
  fresh(); const W = chatWorld(); W.root.approved.u1 = null;
  await quiet(async () => {
    assert.deepEqual(await erase(W, 'u1', 'K1'), [403, 'unapproved']); W.root.approved.u1 = true; fresh();
    W.patchDown = true; assert.deepEqual(await erase(W, 'u1', 'K1'), [500, 'server']);
    assert.ok(W.get('chat/public/K1') && W.get('logs/chat/K1/x') === null && !marks(W, 'chat/public').length);
  });
});

// ───────────── 강태공: 낚시 누적 1등 한 명 (2026-12-23) ─────────────
const { crownKing, KING_WINDOW_MIN } = await import('../worker/src/king.ts');
const MID = at('2026-12-26T00:02:00');                                            // 밤 12시가 막 지났다
const DAY = 86400000, DAYNO = Math.floor((MID + 9 * 3600000) / DAY);
const book = (n) => ({ carp: { c: n - 5, m: 10, f: 1 }, boot: { c: 5, m: 0, f: 1 } }); // 꽝 다섯 마리도 센다
const kingWorld = (over = {}) => {
  const W = world({
    approved: { u1: true, u2: true, u3: true },
    users: { u1: { nick: '가', own: { straw: true } }, u2: { nick: '나' }, u3: { nick: '다' } },
    players: { u1: { n: '가', x: 1, tt: 'tt-pink' } },
    fish: { book: { u1: book(300), u2: book(200), u3: book(100) }, defs: { a: 1 } },
    ...over,
  });
  W.serverNow = MID;
  return W;
};
const dbW = (W) => makeDb(confOf(ENV), async () => 'tok1', W.fetch);
const crown = (W, force) => crownKing(dbW(W), W.deps.now, force);
const paths = (W) => W.calls.db.map((c) => c.path);

test('강태공: 밤 12시가 지나면 도감을 세어 1등의 보관함에 넣는다', async () => {
  const W = kingWorld();
  assert.equal(await crown(W), 'new');
  assert.deepEqual(W.get('fish/king'), { u: 'u1', c: 300, d: DAYNO, at: MID });
  assert.deepEqual(W.get('users/u1/own'), { straw: true, 'tt-fisher': true }, '다른 품목은 그대로');
  assert.equal(W.get('users/u2/own'), null);
  assert.equal(W.get('players/u1/tt'), 'tt-pink', '달고 있던 칭호는 바꾸지 않는다 (다는 것은 본인 마음이다)');
  assert.equal(JSON.stringify(W.get('fish/king')).includes('가'), false, '닉네임은 적지 않는다');
});

test('강태공: 0시대가 아니면 DB 를 읽지 않고, 하루에 한 번만 센다', async () => {
  const W = kingWorld();
  for (const t of ['01:00:00', '10:00:00', '23:59:59']) {
    W.serverNow = at(`2026-12-26T${t}`);
    assert.equal(await crown(W), 'skip', t);
  }
  assert.equal(W.calls.db.length, 0);
  assert.equal(KING_WINDOW_MIN, 60);
  W.serverNow = MID;
  await crown(W);
  W.calls.db.length = 0;
  W.root.fish.book.u2 = book(9999);
  W.serverNow = MID + 5 * 60000;
  assert.equal(await crown(W), 'skip', '5분 뒤');
  assert.deepEqual(paths(W), ['fish/king'], '오늘 셌으면 도감을 또 받지 않는다');
  W.serverNow = MID + DAY;
  assert.equal(await crown(W), 'new', '다음 날');
  assert.equal(W.get('fish/king').u, 'u2');
  W.serverNow = at('2026-12-27T15:00:00');
  assert.equal(await crown(W, true), 'same', '시각을 보지 않고 세기 (배포하고 처음 한 번)');
});

test('강태공: 1등이 바뀌면 전 사람 것은 내리고, 달고 있었으면 벗긴다. 다른 칭호는 건드리지 않는다', async () => {
  for (const worn of ['tt-fisher', 'tt-pink']) {
    const W = kingWorld();
    await crown(W);
    W.root.users.u1.eq = { tt: worn, h: 'straw' };
    W.root.players = { u1: { n: '가', x: 1, tt: worn } };
    W.root.fish.book.u2 = book(301);
    W.serverNow = MID + DAY;
    assert.equal(await crown(W), 'new');
    assert.deepEqual(W.get('users/u1/own'), { straw: true, 'tt-fisher': false }, '지우지 않고 false 로 내린다');
    assert.equal(W.get('users/u2/own/tt-fisher'), true);
    assert.equal(W.get('users/u1/eq/tt'), worn === 'tt-fisher' ? null : worn);
    assert.equal(W.get('players/u1/tt'), worn === 'tt-fisher' ? null : worn);
    assert.equal(W.get('users/u1/eq/h'), 'straw');
    assert.equal(W.get('players/u1/x'), 1);
    // 다시 뒤집으면 돌아온다
    W.root.fish.book.u1 = book(500);
    W.serverNow = MID + 2 * DAY;
    await crown(W);
    assert.deepEqual([W.get('users/u1/own/tt-fisher'), W.get('users/u2/own/tt-fisher')], [true, false]);
  }
});

test('강태공: 마릿수가 같으면 지금 1등이 지킨다', async () => {
  const W = kingWorld({ fish: { book: { u1: book(200), u2: book(200) }, king: { u: 'u2', c: 150, d: DAYNO - 1 } } });
  assert.equal(await crown(W), 'same');
  assert.deepEqual([W.get('fish/king').u, W.get('fish/king').c, W.get('fish/king').d], ['u2', 200, DAYNO]);
});

test('강태공: 승인되지 않았거나 차단된 사람은 건너뛴다. 관리자는 승인 표시가 없어도 된다', async () => {
  const W = kingWorld({ approved: { u2: true, u3: true }, bans: { u2: { at: 1, reason: 'x' } } });
  assert.equal(await crown(W), 'new');
  assert.equal(W.get('fish/king').u, 'u3');
  assert.equal(W.get('users/u1/own/tt-fisher'), null);
  const A = kingWorld({ approved: { u2: true }, admins: { u1: true } });
  await crown(A);
  assert.equal(A.get('fish/king').u, 'u1');
  const N = kingWorld({ approved: {} });
  assert.equal(await crown(N), 'none');
  assert.equal(N.get('fish/king'), null);
  assert.equal(await crown(kingWorld({ fish: {} })), 'none', '아무도 낚지 않았다');
});

test('강태공: 전 1등이 탈퇴했으면 지워진 프로필을 되살리지 않는다', async () => {
  const W = kingWorld({ fish: { book: { u2: book(200) }, king: { u: 'gone', c: 900, d: DAYNO - 1 } } });
  assert.equal(await crown(W), 'new');
  assert.equal(W.get('users/gone'), null);
  assert.equal(W.get('players/gone'), null);
  assert.equal(W.get('fish/king').u, 'u2');
});

test('강태공: 쓰기가 실패하면 아무것도 바뀌지 않고, 다음 5분에 다시 한다', async () => {
  const W = kingWorld({ fish: { book: { u1: book(300), u2: book(400) }, king: { u: 'u1', c: 100, d: DAYNO - 1 } } });
  W.root.users.u1.own['tt-fisher'] = true;
  W.patchFails = 1;
  await assert.rejects(crown(W));
  assert.deepEqual([W.get('fish/king').u, W.get('users/u1/own/tt-fisher'), W.get('users/u2/own/tt-fisher')], ['u1', true, null]);
  W.serverNow += 5 * 60000;
  assert.equal(await crown(W), 'new');
  assert.deepEqual([W.get('fish/king').u, W.get('users/u1/own/tt-fisher'), W.get('users/u2/own/tt-fisher')], ['u2', false, true]);
});

test('강태공: 예약 실행이 부르고, 기록에는 uid 도 마릿수도 남지 않는다', async () => {
  fresh();
  const W = kingWorld();
  const { value, out } = await quiet(() => cron(ENV, W.deps));
  assert.deepEqual(value, { signup: 'off', sweep: 'ok' });
  assert.equal(W.get('fish/king').u, 'u1');
  assert.equal(W.get('users/u1/own/tt-fisher'), true);
  assert.equal(W.get(CRON_PATH).w, 'ok');
  assert.deepEqual(out, []);
  W.calls.db.length = 0;
  W.serverNow = at('2026-12-26T12:00:00');
  await quiet(() => cron(ENV, W.deps));
  assert.ok(!paths(W).some((p) => p.startsWith('fish')), '낮에는 낚시 기록을 읽지 않는다');
});

// ───────────── 확성기 (worker/src/mega.ts) ─────────────
const MG = await import('../src/shared/mega.ts');
const megaWorld = (over = {}) => world({ approved: { u1: true, u2: true }, users: { u1: { nick: '하마와' }, u2: { nick: '둘째' } }, wallet: { u1: { c: 100000, e: 9000, sp: 100, b: 'rod2' }, u2: { c: MG.MEGA_PRICE, e: 1 } }, ...over });
const shout = async (W, body, sub = 'u1') => call(W, 'megaShout', { token: await mint({ sub, user_id: sub }, { now: W.serverNow }), body });

test('확성기: 값을 빼고 접속한 모두가 보는 자리에 대사·목소리·닉네임을 적는다', async () => {
  fresh();
  const W = megaWorld();
  await quiet(async () => {
    const r = await shout(W, { l: 6, v: 3 });
    assert.deepEqual([r.status, r.body.ok, r.body.at], [200, true, W.serverNow]);
  });
  assert.deepEqual(W.get(MG.MEGA_PATH), { at: W.serverNow, u: 'u1', n: '하마와', l: 6, v: 3, q: { u1: W.serverNow } });
  assert.deepEqual(MG.megaOf(W.get(MG.MEGA_PATH)), { at: W.serverNow, u: 'u1', n: '하마와', l: 6, v: 3 }, '화면이 읽는 모양과 같다');
  assert.deepEqual(W.root.wallet.u1, { c: 100000 - MG.MEGA_PRICE, e: 9000, sp: 100 + MG.MEGA_PRICE, b: 'rod2' }, '누적 획득과 다른 칸은 그대로');
});

test('확성기: 한 사람이 10분에 한 번. 기다리는 동안에는 돈이 나가지 않고, 다른 사람은 바로 쓸 수 있다', async () => {
  fresh();
  const W = megaWorld();
  await quiet(async () => {
    await shout(W, { l: 0, v: 0 });
    W.serverNow += MG.MEGA_GAP_MS - 1000;
    const again = await shout(W, { l: 1, v: 0 });
    assert.deepEqual([again.status, again.body], [429, { ok: false, code: 'wait' }]);
    assert.equal(W.root.wallet.u1.c, 100000 - MG.MEGA_PRICE);
    const other = await shout(W, { l: 2, v: 1 }, 'u2');
    assert.equal(other.body.ok, true);
    assert.deepEqual(Object.keys(W.get(MG.MEGA_PATH).q), ['u1', 'u2']);
    W.serverNow += 1000;
    assert.equal((await shout(W, { l: 3, v: 2 })).body.ok, true, '10분이 지나면 다시 된다');
  });
  assert.deepEqual([W.get(MG.MEGA_PATH).l, W.root.wallet.u1.c, W.root.wallet.u2.c], [3, 100000 - 2 * MG.MEGA_PRICE, 0]);
  W.serverNow += MG.MEGA_GAP_MS;
  W.root.wallet.u2.c = MG.MEGA_PRICE;
  await quiet(() => shout(W, { l: 4, v: 0 }, 'u2'));
  assert.deepEqual(Object.keys(W.get(MG.MEGA_PATH).q), ['u2'], '지난 기록은 걷어 낸다');
});

test('확성기: 번호가 이상하거나 돈이 모자라면 거절하고 아무것도 바뀌지 않는다. 값은 가격표를 따른다', async () => {
  fresh();
  const W = megaWorld();
  await quiet(async () => {
    for (const body of [{}, { l: 0 }, { l: 20, v: 0 }, { l: -1, v: 0 }, { l: 0.5, v: 0 }, { l: '0', v: 0 }, { l: 0, v: 4 }, { l: 0, v: null }]) assert.deepEqual((await shout(W, body)).body, { ok: false, code: 'bad' }, JSON.stringify(body));
    W.root.wallet.u1.c = MG.MEGA_PRICE - 1;
    assert.deepEqual((await shout(W, { l: 0, v: 0 })).body, { ok: false, code: 'coins' });
  });
  assert.deepEqual([W.get(MG.MEGA_PATH), W.root.wallet.u1], [null, { c: MG.MEGA_PRICE - 1, e: 9000, sp: 100, b: 'rod2' }]);
  fresh();
  const P = megaWorld({ config: { prices: { megaphone: 500 } } });
  await quiet(() => shout(P, { l: 0, v: 0 }));
  assert.equal(P.root.wallet.u1.c, 99500);
});

test('확성기: 같은 사람이 한꺼번에 여러 번 눌러도 한 번만 나가고, 나머지는 돈을 돌려받는다', async () => {
  fresh();
  const W = megaWorld();
  const token = await mint({}, { now: W.serverNow });
  const { value: rs } = await quiet(() => Promise.all(Array.from({ length: 3 }, (_, i) => call(W, 'megaShout', { token, body: { l: i, v: 0 } }))));
  assert.equal(rs.filter((r) => r.body.ok).length, 1);
  assert.ok(rs.filter((r) => !r.body.ok).every((r) => r.body.code === 'wait'), JSON.stringify(rs.map((r) => r.body)));
  assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u1.e], [100000 - MG.MEGA_PRICE, 9000], '한 번 값만 나갔고 누적 획득은 그대로다');
});

test('확성기: 방송 자리에 끝내 못 적으면 뺀 돈을 도로 넣는다', async () => {
  fresh();
  const W = megaWorld();
  let n = 0;
  W.beforeWrite = (p) => { if (p === MG.MEGA_PATH) W.root.srv = { pub: { mega: { n: ++n } } }; }; // 쓸 때마다 누가 먼저 고친다
  const { value: r } = await quiet(() => shout(W, { l: 0, v: 0 }));
  assert.equal(r.body.ok, false);
  assert.ok(n >= 5, `${n}번 다시 해 봤다`);
  assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u1.sp], [100000, 100]);
});

test('확성기: 두 사람이 한꺼번에 외치면 둘 다 나가고 둘 다 기록에 남는다', async () => {
  fresh();
  const W = megaWorld();
  const { value: rs } = await quiet(() => Promise.all([shout(W, { l: 0, v: 0 }), shout(W, { l: 1, v: 1 }, 'u2')]));
  assert.deepEqual(rs.map((r) => r.body.ok), [true, true]);
  assert.deepEqual(Object.keys(W.get(MG.MEGA_PATH).q).sort(), ['u1', 'u2']);
  assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u2.c], [100000 - MG.MEGA_PRICE, 0]);
});

// ───────────── 자동 낚시·자동 채집 채우기 (worker/src/auto.ts) ─────────────
const SHOP = await import('../src/shared/shop.ts');
const MIN = 60000;
const fillWorld = (wallet, over = {}) => world({ approved: { u1: true }, config: { prices: { autoreel: 100, autobug: 100 } }, wallet: { u1: { c: 5000, e: 9000, sp: 100, b: 'autoreel', bait: 3, ...wallet } }, ...over });
const fill = async (W, body) => call(W, 'autoFill', { token: await mint({}, { now: W.serverNow }), body });

test('채우기 계산: 모자란 분(자투리는 1분으로)과 그만큼의 값', () => {
  assert.deepEqual([0, 23, 59, 60, 61].map((m) => SHOP.autoFillMin(m * MIN)), [60, 37, 1, 0, 0]);
  assert.deepEqual([SHOP.autoFillMin(23 * MIN + 1), SHOP.autoFillMin(22.5 * MIN), SHOP.autoFillMin(-5)], [37, 38, 60]);
  assert.deepEqual([SHOP.autoFillCost(37, 100), SHOP.autoFillCost(60, 100), SHOP.autoFillCost(1, 100), SHOP.autoFillCost(7, 25)], [370, 600, 10, 18], '10분 값의 10분의 1씩. 나누어떨어지지 않으면 올린다');
  assert.equal(SHOP.autoFillCost(60, SHOP.itemById('autoreel').price), SHOP.itemById('autoreel60').price, '처음부터 채우는 값은 1시간짜리와 같다');
  assert.deepEqual([59 * MIN + 1, 59.5 * MIN, 60 * MIN - 1].map(SHOP.autoFillMin), [0, 0, 0], '1분도 안 모자라면 꽉 찬 것으로 본다');
  for (const left of [0, 1, 23 * MIN + 1, 58.5 * MIN, 59 * MIN]) assert.ok(SHOP.autoFillOk(left, SHOP.autoFillMin(left)), `화면이 보여 준 분은 언제나 받는다: ${left}`);
  assert.deepEqual([SHOP.autoFillOk(60 * MIN, 1), SHOP.autoFillOk(50 * MIN, 12), SHOP.autoFillOk(0, 61), SHOP.autoFillOk(0, 0), SHOP.autoFillOk(0, 1.5)], [false, false, false, false, false]);
});

test('채우기: 보여 준 분만큼 값을 빼고 1시간까지 늘린다. 자동 채집은 제 칸만', async () => {
  fresh();
  const W = fillWorld({ ar: NOW + 23 * MIN, ab: NOW + 5 * MIN });
  await quiet(async () => {
    const r = await fill(W, { k: 'fish', n: 37 });
    assert.deepEqual([r.status, r.body.ok, r.body.until], [200, true, NOW + 60 * MIN]);
  });
  assert.deepEqual(W.root.wallet.u1, { c: 5000 - 370, e: 9000, sp: 470, b: 'autoreel', bait: 3, ar: NOW + 60 * MIN, ab: NOW + 5 * MIN }, '누적 획득과 다른 칸은 그대로');
  await quiet(() => fill(W, { k: 'bug', n: 55 }));
  assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u1.ab, W.root.wallet.u1.ar], [5000 - 370 - 550, NOW + 60 * MIN, NOW + 60 * MIN]);
  // 꺼져 있거나 지난 시각이 남아 있으면 지금부터. 자투리로 1시간을 넘지 않는다
  for (const [ar, n, until] of [[undefined, 60, 60], [NOW - 9 * MIN, 60, 60], [NOW + 59.5 * MIN, 1, 60], [NOW + 10 * MIN, 20, 30]]) {
    const P = fillWorld(ar === undefined ? {} : { ar });
    await quiet(() => fill(P, { k: 'fish', n }));
    assert.deepEqual([P.root.wallet.u1.ar, P.root.wallet.u1.c], [NOW + until * MIN, 5000 - n * 10], `${ar} + ${n}분`);
  }
});

test('채우기: 틀린 값 · 이미 찬 것 · 모자란 돈은 거절하고 아무것도 바뀌지 않는다. 값은 가격표를 따른다', async () => {
  fresh();
  const W = fillWorld({ ar: NOW + 50 * MIN });
  const before = structuredClone(W.root.wallet.u1);
  await quiet(async () => {
    for (const body of [{}, { k: 'fish' }, { k: 'fish', n: 0 }, { k: 'fish', n: 61 }, { k: 'fish', n: 1.5 }, { k: 'fish', n: '10' }, { k: 'c', n: 10 }, { k: 'fish', n: -10 }]) assert.deepEqual((await fill(W, body)).body, { ok: false, code: 'bad' }, JSON.stringify(body));
    assert.deepEqual((await fill(W, { k: 'fish', n: 37 })).body, { ok: false, code: 'full' }, '그 사이에 다른 화면이 채웠다');
    assert.deepEqual(W.root.wallet.u1, before);
    W.root.wallet.u1.c = 99;
    assert.deepEqual((await fill(W, { k: 'fish', n: 10 })).body, { ok: false, code: 'coins' });
  });
  assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u1.ar, W.root.wallet.u1.sp], [99, NOW + 50 * MIN, 100]);
  fresh();
  const P = fillWorld({ ar: NOW + 40 * MIN }, { config: { prices: { autoreel: 250 } } });
  await quiet(() => fill(P, { k: 'fish', n: 20 }));
  assert.equal(P.root.wallet.u1.c, 5000 - 500);
  fresh();
  const Q = fillWorld({}, { config: {} });
  await quiet(() => fill(Q, { k: 'bug', n: 60 }));
  assert.equal(Q.root.wallet.u1.c, 5000 - SHOP.itemById('autobug60').price, '가격표에 값이 없으면 처음 값');
});

test('채우기: 한꺼번에 여러 번 눌러도 한 번만 나가고, 끝내 못 적으면 돈을 도로 넣는다', async () => {
  fresh();
  const W = fillWorld({ ar: NOW + 23 * MIN });
  const token = await mint({}, { now: W.serverNow });
  const { value: rs } = await quiet(() => Promise.all(Array.from({ length: 3 }, () => call(W, 'autoFill', { token, body: { k: 'fish', n: 37 } }))));
  assert.deepEqual([rs.filter((r) => r.body.ok).length, rs.filter((r) => r.body.code === 'full').length], [1, 2]);
  assert.deepEqual([W.root.wallet.u1.c, W.root.wallet.u1.e, W.root.wallet.u1.ar], [5000 - 370, 9000, NOW + 60 * MIN], '한 번 값만 나갔고 누적 획득은 그대로다');
  fresh();
  const P = fillWorld({ ar: NOW + 23 * MIN });
  let n = 0;
  P.beforeWrite = (path) => { if (path === 'wallet/u1/ar') P.root.wallet.u1.ar = NOW + 23 * MIN + ++n; }; // 쓸 때마다 다른 화면이 먼저 고친다
  const { value: r } = await quiet(() => fill(P, { k: 'fish', n: 37 }));
  assert.equal(r.body.ok, false);
  assert.ok(n >= 5, `${n}번 다시 해 봤다`);
  assert.deepEqual([P.root.wallet.u1.c, P.root.wallet.u1.sp], [5000, 100]);
});

// ───────────── 생일 파티 (worker/src/bday.ts) ─────────────
const BD = await import('../src/shared/birthday.ts');
const { openBirthdays, BDAY_HID, BDAY_MARK } = await import('../worker/src/bday.ts');
const { dayNumberOf } = await import('../src/shared/hours.ts');
const MAY8 = at('2027-05-08T00:03:00'), D8 = dayNumberOf('2027-05-08');
const bdayWorld = (over = {}) => {
  const W = world({
    approved: { u1: true, u2: true, u3: true, u4: true }, admins: { boss: true },
    users: { u1: { nick: '하나', bday: { md: '0508' } }, u2: { nick: '둘' }, u3: { nick: '셋', bday: { md: '0509' } }, u4: { nick: '넷' }, boss: { nick: '관리자' } },
    wallet: { u1: { c: 500, e: 700, b: 'rod2' }, u2: { c: 1, e: 1 } }, ...over,
  });
  W.serverNow = MAY8;
  return W;
};
const dbFor = (W) => makeDb(confOf(ENV), async () => 'tok1', W.fetch);
const night = (W) => openBirthdays(dbFor(W), () => W.serverNow);
const act = async (W, action, body = {}, sub = 'u2') => (await call(W, action, { token: await mint({ sub, user_id: sub }, { now: W.serverNow }), body })).body;

test('생일 계산: 있는 날짜만 받고, 2월 29일생은 그날이 없는 해에 28일에 축하한다', () => {
  assert.deepEqual([BD.mdOf(5, 8), BD.mdOf(12, 31), BD.mdOf(2, 29), BD.mdOf(2, 30), BD.mdOf(13, 1), BD.mdOf(0, 1), BD.mdOf(4, 31), BD.mdOf(1.5, 1)], ['0508', '1231', '0229', null, null, null, null, null]);
  for (const bad of ['508', '0230', '1301', '05-08', '', null, 508, '05080']) assert.equal(BD.isMd(bad), false, String(bad));
  assert.equal(BD.mdText('0508'), '5월 8일');
  assert.deepEqual([BD.mdsOn(dayNumberOf('2027-02-28')), BD.mdsOn(dayNumberOf('2028-02-28')), BD.mdsOn(dayNumberOf('2028-02-29')), BD.mdsOn(D8)], [['0228', '0229'], ['0228'], ['0229'], ['0508']]);
  assert.equal(BD.dayText(D8), '5월 8일');
  assert.deepEqual([BD.partyDue({ md: '0508' }, D8), BD.partyDue({ md: '0508', d: D8 }, D8), BD.partyDue({ md: '0508', d: D8 - 365 }, D8), BD.partyDue({ md: '0509' }, D8), BD.partyDue({}, D8)], [true, false, true, false, false], '1년에 한 번');
  assert.deepEqual([BD.cleanWish('  생일\n\t축하해  '), BD.cleanWish('가'.repeat(80)).length, BD.cleanWish(' \n '), BD.cleanWish(5)], ['생일 축하해', 60, '', '']);
  assert.deepEqual([BD.namesText(['가']), BD.namesText(['가', '나']), BD.namesText(['가', '나', '다', '라'])], ['가 님', '가 · 나 님', '가 · 나 외 2명']);
});

test('생일 등록: 한 번만 된다. 다시 부르거나 한꺼번에 불러도 먼저 적힌 날짜 하나만 남는다', async () => {
  fresh();
  const W = bdayWorld();
  await quiet(async () => {
    for (const md of [undefined, null, '0230', '5월 8일', 508, { a: 1 }]) assert.deepEqual(await act(W, 'bdaySet', { md }), { ok: false, code: 'bad' }, String(md));
    assert.deepEqual(await act(W, 'bdaySet', { md: '0615' }), { ok: true, open: false });
    assert.deepEqual(W.get('users/u2/bday'), { md: '0615' });
    for (const md of ['0616', '0615', '0508']) assert.deepEqual(await act(W, 'bdaySet', { md }), { ok: false, code: 'set' });
    assert.deepEqual([W.get('users/u2/bday'), W.get('users/u2/nick'), W.get(BD.BDAY_PUB)], [{ md: '0615' }, '둘', null]);
    const rs = await Promise.all(['0101', '0302', '0903'].map((md) => act(W, 'bdaySet', { md }, 'u4')));
    assert.equal(rs.filter((r) => r.ok).length, 1, JSON.stringify(rs));
  });
});

test('생일 공개: 본인이 켜고 끈다. 등록하면서 켤 수도 있고, 등록하지 않았으면 켤 수 없다', async () => {
  fresh();
  const W = bdayWorld(), list = () => W.get(BD.BDAY_LIST);
  await quiet(async () => {
    for (const on of [undefined, null, 1, 'true']) assert.deepEqual(await act(W, 'bdayShow', { on }, 'u1'), { ok: false, code: 'bad' }, String(on));
    assert.deepEqual([await act(W, 'bdayShow', { on: true }), list()], [{ ok: false, code: 'bad' }, null], '등록한 생일이 없다');
    assert.deepEqual([await act(W, 'bdayShow', { on: true }, 'u1'), list()], [{ ok: true }, { u1: '0508' }]);
    assert.deepEqual([await act(W, 'bdayShow', { on: true, uid: 'u3', md: '0101' }, 'u1'), list()], [{ ok: true }, { u1: '0508' }], '남의 것이나 다른 날짜는 적지 못한다');
    assert.deepEqual([await act(W, 'bdayShow', { on: false }, 'u1'), W.get(`${BD.BDAY_LIST}/u1`), W.get('users/u1/bday')], [{ ok: true }, null, { md: '0508' }]);
    assert.deepEqual([await act(W, 'bdaySet', { md: '0615', show: true }), list()], [{ ok: true, open: false, show: true }, { u2: '0615' }]);
    assert.deepEqual([await act(W, 'bdaySet', { md: '0616', show: true }), list()], [{ ok: false, code: 'set' }, { u2: '0615' }], '이미 등록했으면 공개하는 날짜도 바뀌지 않는다');
    assert.deepEqual([await act(W, 'bdaySet', { md: '0616', show: 'yes' }, 'u4'), list()], [{ ok: true, open: false }, { u2: '0615' }]);
  });
});

test('생일 공개: 다가오는 순서와 남은 날. 탈퇴한 사람은 밤 12시에 목록에서 빠진다 (프로필의 열쇠만 한 번에 읽는다)', async () => {
  assert.deepEqual(BD.openDaysOf({ a: '0507', b: '0510', c: '0508', d: '0230', e: 5 }, D8), [{ uid: 'c', md: '0508', left: 0 }, { uid: 'b', md: '0510', left: 2 }, { uid: 'a', md: '0507', left: 365 }], '2028년 2월은 29일까지 있다');
  assert.deepEqual([BD.daysLeft('0229', dayNumberOf('2027-02-27')), BD.daysLeft('0229', dayNumberOf('2028-02-27')), BD.daysLeft('0301', dayNumberOf('2027-02-28')), BD.openDaysOf(null, D8)], [1, 2, 1, []]);
  assert.deepEqual([0, 1, 2, 364].map(BD.leftText), ['오늘', '내일', '2일 뒤', '364일 뒤']);
  const W = bdayWorld({ srv: { pub: { bdayList: { u1: '0508', u3: '0509', left1: '0101', left2: '0102' } } } });
  assert.equal(await night(W), 'open');
  assert.deepEqual(W.get(BD.BDAY_LIST), { u1: '0508', u3: '0509' });
  assert.equal(W.calls.db.filter((c) => c.path === 'users' && c.q.shallow === 'true').length, 1);
  const X = bdayWorld();
  await night(X);
  assert.equal(X.calls.db.filter((c) => c.path === 'users' && c.q.shallow === 'true').length, 0, '공개한 사람이 없으면 프로필의 열쇠도 읽지 않는다');
});

test('생일 등록: 오늘이 생일이면 바로 파티가 열린다. 촛불을 끄고 다시 열 수는 없다', async () => {
  fresh();
  const W = bdayWorld();
  await quiet(async () => {
    assert.deepEqual(await act(W, 'bdaySet', { md: '0508' }), { ok: true, open: true });
    assert.deepEqual([W.get(`${BD.BDAY_PUB}/u2`), W.get('users/u2/bday')], [{ n: '둘', d: D8, c: 0 }, { md: '0508', d: D8 }]);
    assert.equal((await act(W, 'bdayBlow')).ok, true);
    assert.deepEqual(await act(W, 'bdayOpen'), { ok: true, open: false }, '같은 해에 다시 열리지 않는다');
    assert.deepEqual(await act(W, 'bdayBlow'), { ok: false, code: 'done' });
  });
  assert.equal(W.root.wallet.u2.c, 1 + BD.BDAY_GIFT, '선물은 한 번');
});

test('생일 파티 열기: 밤 12시가 지나면 오늘이 생일인 사람을 찾아 연다. 하루에 한 번, 그 사람의 프로필만 받는다', async () => {
  const W = bdayWorld();
  W.root.users.u4.bday = { md: '0508', d: D8 - 100 }; // 1년이 안 됐다
  W.root.users.gone = { nick: '미승인', bday: { md: '0508' } };
  assert.equal(await night(W), 'open');
  assert.deepEqual(W.get(BD.BDAY_PUB), { u1: { n: '하나', d: D8, c: 0 } });
  assert.deepEqual([W.get('users/u1/bday'), W.get('users/u4/bday/d'), W.get(BDAY_MARK)], [{ md: '0508', d: D8 }, D8 - 100, D8]);
  const q = W.calls.db.find((c) => c.path === 'users');
  assert.deepEqual([q.q.orderBy, q.q.equalTo], ['"bday/md"', '"0508"']);
  assert.ok(JSON.parse(read('../database.rules.json')).rules.users['.indexOn'].includes('bday/md'), '규칙에 이 칸의 색인이 있어야 거를 수 있다');
  W.calls.db.length = 0; W.serverNow += 5 * 60000;
  assert.equal(await night(W), 'skip');
  assert.deepEqual(W.calls.db.map((c) => c.path), [BDAY_MARK], '오늘 찾아봤으면 더 읽지 않는다');
  W.calls.db.length = 0; W.serverNow = at('2027-05-08T01:00:00');
  assert.equal(await night(W), 'skip');
  assert.equal(W.calls.db.length, 0, '0시대가 아니면 읽지 않는다');
  W.serverNow = at('2027-05-09T00:00:10');
  assert.equal(await night(W), 'open');
  assert.deepEqual(Object.keys(W.get(BD.BDAY_PUB)), ['u1', 'u3'], '어제의 파티는 남아 있다 (촛불을 아직 끌 수 있다)');
  W.serverNow = at('2027-05-12T00:00:10');
  assert.equal(await night(W), 'none');
});

test('생일 파티 열기: 7일이 지난 파티와 탈퇴한 사람의 파티를 숨은 축하 글까지 치운다', async () => {
  const W = bdayWorld({ srv: { pub: { bday: { u1: { n: '하나', d: D8, c: 1 }, u4: { n: '넷', d: D8 + 6, c: 0 }, left: { n: '떠난이', d: D8 + 6, c: 0 } }, mega: { at: 1 } }, bday: { u1: { u2: { n: '둘', t: '축하', at: 1 } }, left: { u2: { n: '둘', t: 'x', at: 1 } } } } });
  W.serverNow = MAY8 + 6 * 86400000;
  await night(W);
  assert.deepEqual(Object.keys(W.get(BD.BDAY_PUB)).sort(), ['u1', 'u4'], '7일째까지는 둔다');
  W.serverNow = MAY8 + 7 * 86400000;
  await night(W);
  assert.deepEqual([Object.keys(W.get(BD.BDAY_PUB)), W.get(`${BDAY_HID}/u1`), W.get(`${BDAY_HID}/left`), W.get('srv/pub/mega')], [['u4'], null, null, { at: 1 }]);
});

test('축하 글: 촛불을 끄기 전에는 몇 개인지만 보이고, 끄면 글과 선물을 한꺼번에 받는다', async () => {
  fresh();
  const W = bdayWorld();
  await night(W);
  await quiet(async () => {
    assert.deepEqual(await act(W, 'bdayWish', { to: 'u1', t: '  생일\n축하해! ' }), { ok: true });
    assert.deepEqual(await act(W, 'bdayWish', { to: 'u1', t: '두 번째 사람' }, 'u3'), { ok: true });
    assert.deepEqual(await act(W, 'bdayWish', { to: 'u1', t: '고쳐 쓴 글' }), { ok: true });
    assert.deepEqual(W.get(`${BD.BDAY_PUB}/u1`), { n: '하나', d: D8, c: 2 }, '모두가 보는 곳에는 글이 없다. 고쳐 써도 한 사람에 하나');
    assert.deepEqual(W.get(`${BDAY_HID}/u1/u2`), { n: '둘', t: '고쳐 쓴 글', at: MAY8 });
    for (const [body, sub, code] of [[{ to: 'u1', t: ' ' }, 'u2', 'bad'], [{ to: 'u1', t: 5 }, 'u2', 'bad'], [{ to: '../x', t: 'a' }, 'u2', 'bad'], [{ t: 'a' }, 'u2', 'bad'], [{ to: 'u1', t: '나에게' }, 'u1', 'self'], [{ to: 'u4', t: '생일 아님' }, 'u2', 'over']]) assert.deepEqual(await act(W, 'bdayWish', body, sub), { ok: false, code }, JSON.stringify(body));
    assert.deepEqual(await act(W, 'bdayBlow', {}, 'u2'), { ok: false, code: 'over' }, '남의 촛불은 못 끈다');
    assert.deepEqual(await act(W, 'bdayBlow', {}, 'u1'), { ok: true, gift: 100000 });
  });
  const p = BD.partyOf('u1', W.get(`${BD.BDAY_PUB}/u1`));
  assert.deepEqual([p.b, p.c, p.w.map((w) => [w.n, w.t])], [MAY8, 2, [['둘', '고쳐 쓴 글'], ['셋', '두 번째 사람']]]);
  assert.deepEqual(W.root.wallet.u1, { c: 100500, e: 100700, b: 'rod2' });
  // 끈 뒤에 온 글은 바로 보인다
  await quiet(async () => { await act(W, 'bdayWish', { to: 'u1', t: '늦었지만 축하!' }, 'u4'); await act(W, 'bdayWish', { to: 'u1', t: '또 고침' }); });
  const q = BD.partyOf('u1', W.get(`${BD.BDAY_PUB}/u1`));
  assert.deepEqual([q.c, q.w.map((w) => w.t).sort()], [3, ['늦었지만 축하!', '두 번째 사람', '또 고침'].sort()]);
});

test('촛불 끄기: 한꺼번에 여러 번 눌러도 선물은 한 번. 못 줬으면 다시 끌 수 있게 되돌린다', async () => {
  fresh();
  const W = bdayWorld();
  await night(W);
  const { value: rs } = await quiet(() => Promise.all(Array.from({ length: 4 }, () => act(W, 'bdayBlow', {}, 'u1'))));
  assert.deepEqual([rs.filter((r) => r.ok).length, rs.filter((r) => r.code === 'done').length, W.root.wallet.u1.c], [1, 3, 100500]);
  const P = bdayWorld();
  await night(P);
  P.patchFails = 1;
  const { value: r } = await quiet(() => act(P, 'bdayBlow', {}, 'u1'));
  assert.deepEqual([r.ok, P.root.wallet.u1.c, P.get(`${BD.BDAY_PUB}/u1/b`)], [false, 500, null]);
  assert.equal((await quiet(() => act(P, 'bdayBlow', {}, 'u1'))).value.ok, true);
  assert.equal(P.root.wallet.u1.c, 100500);
});

test('촛불 끄기: 그날 못 들어왔어도 7일 안에는 끌 수 있다. 축하 글은 그날에만 남긴다', async () => {
  fresh();
  const W = bdayWorld();
  await night(W);
  W.serverNow = MAY8 + 6 * 86400000;
  await quiet(async () => {
    assert.deepEqual(await act(W, 'bdayWish', { to: 'u1', t: '지난 생일 축하' }), { ok: false, code: 'over' });
    assert.equal((await act(W, 'bdayBlow', {}, 'u1')).ok, true);
  });
  const P = bdayWorld();
  await night(P);
  P.serverNow = MAY8 + 7 * 86400000;
  assert.deepEqual((await quiet(() => act(P, 'bdayBlow', {}, 'u1'))).value, { ok: false, code: 'over' });
});

test('축하 글: 촛불을 끄는 순간에 적은 글도 빠지지 않는다', async () => {
  fresh();
  const W = bdayWorld();
  await night(W);
  // 글쓴이가 파티를 읽은 뒤(아직 안 껐다) 적기 직전에 촛불이 꺼지고 숨은 글도 이미 옮겨졌다
  const real = W.fetch;
  let once = true;
  W.deps.fetch = async (url, init = {}) => {
    if (once && init.method === 'PATCH' && String(init.body).includes(`${BDAY_HID}/u1/u2`)) { once = false; W.root.srv.pub.bday.u1.b = MAY8; }
    return real(url, init);
  };
  const { value: r } = await quiet(() => act(W, 'bdayWish', { to: 'u1', t: '아슬아슬' }));
  assert.deepEqual([r.ok, W.get(`${BD.BDAY_PUB}/u1/w/u2/t`)], [true, '아슬아슬']);
  // 껐다고 적은 뒤 옮기기 전에 바로 적힌 글을 덮지 않는다
  const P = bdayWorld();
  await night(P);
  await quiet(() => act(P, 'bdayWish', { to: 'u1', t: '먼저 쓴 글' }));
  const back = P.fetch;
  P.deps.fetch = async (url, init = {}) => {
    if (init.method === 'PATCH' && String(init.body).includes('wallet/u1/c')) P.root.srv.pub.bday.u1.w = { u3: { n: '셋', t: '방금', at: MAY8 } };
    return back(url, init);
  };
  await quiet(() => act(P, 'bdayBlow', {}, 'u1'));
  assert.deepEqual(BD.partyOf('u1', P.get(`${BD.BDAY_PUB}/u1`)).w.map((w) => w.t).sort(), ['먼저 쓴 글', '방금']);
});

test('축하 글 지우기: 쓴 사람 · 생일인 사람 · 관리자만. 끄기 전의 글도 지운다', async () => {
  fresh();
  const W = bdayWorld();
  await night(W);
  await quiet(async () => {
    await act(W, 'bdayWish', { to: 'u1', t: '하나' }); await act(W, 'bdayWish', { to: 'u1', t: '둘' }, 'u3'); await act(W, 'bdayWish', { to: 'u1', t: '셋' }, 'u4');
    assert.deepEqual(await act(W, 'bdayDrop', { to: 'u1', w: 'u3' }), { ok: false, code: 'admin' }, '남의 글');
    assert.deepEqual(await act(W, 'bdayDrop', { to: 'u1', w: 'u2' }), { ok: true });
    assert.deepEqual([W.get(`${BD.BDAY_PUB}/u1/c`), W.get(`${BDAY_HID}/u1/u2`)], [2, null]);
    await act(W, 'bdayDrop', { to: 'u1', w: 'u2' });
    assert.equal(W.get(`${BD.BDAY_PUB}/u1/c`), 2, '없는 글을 또 지워도 수는 그대로');
    await act(W, 'bdayBlow', {}, 'u1');
    assert.equal((await act(W, 'bdayDrop', { to: 'u1', w: 'u3' }, 'boss')).ok, true);
    assert.equal((await act(W, 'bdayDrop', { to: 'u1', w: 'u4' }, 'u1')).ok, true);
  });
  assert.deepEqual([W.get(`${BD.BDAY_PUB}/u1/c`), BD.partyOf('u1', W.get(`${BD.BDAY_PUB}/u1`)).w], [0, []]);
});

test('생일: 예약 실행이 부르고 기록에 아무것도 남지 않는다. 놓쳤으면 본인의 화면이 연다', async () => {
  fresh();
  const W = bdayWorld();
  const { value, out } = await quiet(() => cron({ ...ENV }, W.deps));
  assert.deepEqual([value.sweep, !!W.get(`${BD.BDAY_PUB}/u1`), out.join('')], ['ok', true, '']);
  const P = bdayWorld();
  P.serverNow = at('2027-05-08T09:30:00');
  assert.deepEqual((await quiet(() => act(P, 'bdayOpen', {}, 'u1'))).value, { ok: true, open: true });
  assert.deepEqual((await quiet(() => act(P, 'bdayOpen', {}, 'u3'))).value, { ok: true, open: false }, '내일이 생일');
  assert.deepEqual(Object.keys(P.get(BD.BDAY_PUB)), ['u1']);
});

test('생일: 화면이 받은 값의 모양이 이상하면 뺀다', () => {
  assert.deepEqual(BD.partiesOf({ a: null, b: 'x', c: { n: '', d: 1 }, d: { n: '가', d: 1.5 }, e: { n: '나', d: 3, c: -2, b: 'x', w: { q: { n: '다', t: 5, at: 1 }, r: { n: '라', t: '글', at: 2 }, s: null } } }),
    [{ uid: 'e', n: '나', d: 3, c: 0, b: 0, w: [{ uid: 'r', n: '라', t: '글', at: 2 }] }]);
  assert.deepEqual([BD.partiesOf(null), BD.partiesOf('x'), BD.bdayOf({ md: '9999', d: 'x' })], [[], [], {}]);
  const p = { uid: 'e', n: '나', d: 10, c: 0, b: 0, w: [] };
  assert.deepEqual([9, 10, 11, 16, 17].map((d) => [BD.partyOn(p, d), BD.partyKept(p, d)]), [[false, false], [true, true], [false, true], [false, true], [false, false]]);
});

// ───────────── 일일 · 주간 미션 (worker/src/mission.ts) · 첫걸음 (worker/src/first.ts) · 치우기 (worker/src/tidy.ts) ─────────────
const MI = await import('../src/shared/mission.ts');
const FS = await import('../src/shared/first.ts');
const RL = await import('../src/shared/roulette.ts');
const { ITEM_CAP } = await import('../worker/src/mission.ts');
const { tidyGone, TIDY_MARK } = await import('../worker/src/tidy.ts');
const WED20 = at('2026-12-30T20:00:00'), MDAY = MI.missionDay(WED20), MIDS = MI.dailyOf(MDAY).map((m) => m.id);
const misWorld = (over = {}, now = WED20) => {
  const W = world({ approved: { u1: true, u2: true }, users: { u1: { nick: '하나', createdAt: now - 1000 }, u2: { nick: '둘', createdAt: 5 } }, wallet: { u2: { c: 100, e: 100, b: 'rod2' } }, ...over });
  W.serverNow = now;
  return W;
};
const mi = (W, uid = 'u2') => W.get(MI.missionPath(uid));

test('미션 보상: 오늘의 미션만 한 번씩 받는다. 셋을 다 하면 룰렛 한 번이 같이 쌓인다', async () => {
  fresh();
  const W = misWorld(), D = MI.dailyOf(MDAY);
  await quiet(async () => {
    const other = MI.DAILY_POOL.flat().find((m) => !MIDS.includes(m.id)).id;
    for (const id of [other, 'wdaily', 'nope', '', null, 5, 'x'.repeat(99)]) assert.deepEqual(await act(W, 'missionDone', { id, d: MDAY }), { ok: false, code: 'bad' }, String(id));
    assert.equal(mi(W), null);
    assert.deepEqual(await act(W, 'missionDone', { id: MIDS[0], d: MDAY }), { ok: true, ids: [MIDS[0]] });
    assert.deepEqual([W.get('wallet/u2/bait'), W.get('wallet/u2/c')], [D[0].gift.bait, 100]);
    assert.deepEqual(await act(W, 'missionDone', { id: MIDS[0], d: MDAY }), { ok: false, code: 'done' });
    assert.deepEqual(await act(W, 'missionDone', { id: MIDS[1], d: MDAY }), { ok: true, ids: [MIDS[1]] });
    assert.equal(W.get('wallet/u2/bt'), D[1].gift.bat);
    assert.deepEqual(await act(W, 'missionDone', { id: MIDS[2], d: MDAY }), { ok: true, ids: [MIDS[2], 'all'] });
    assert.deepEqual([W.get('wallet/u2/c'), W.get('wallet/u2/e'), mi(W).sp, mi(W).n], [100 + D[2].gift.c, 100 + D[2].gift.c, 1, 3]);
  });
});

test('미션 보상: 한꺼번에 여러 번 와도 한 번만 나가고, 지갑이 없던 사람도 와 칸이 있는 지갑이 생긴다', async () => {
  fresh();
  const W = misWorld();
  await quiet(async () => {
    const rs = await Promise.all([0, 0, 0, 1].map((i) => act(W, 'missionDone', { id: MIDS[i], d: MDAY }, 'u1')));
    assert.equal(rs.filter((r) => r.ok).length, 2, JSON.stringify(rs));
    assert.deepEqual(W.get('wallet/u1'), { c: 0, e: 0, bait: 10, bt: 1 });
    assert.deepEqual(mi(W, 'u1').dd.split(',').sort(), MIDS.slice(0, 2).sort());
  });
});

test('미션 보상: 미끼·빠따는 999개를 넘지 않고, 주는 쓰기가 실패하면 받은 기록을 되돌려 다시 받을 수 있다', async () => {
  fresh();
  const W = misWorld({ wallet: { u2: { c: 1, e: 1, bait: ITEM_CAP - 3, bt: ITEM_CAP } } });
  await quiet(async () => {
    for (const id of MIDS.slice(0, 2)) assert.equal((await act(W, 'missionDone', { id, d: MDAY })).ok, true);
    assert.deepEqual([W.get('wallet/u2/bait'), W.get('wallet/u2/bt')], [ITEM_CAP, ITEM_CAP]);
    W.patchFails = 1; // 와를 주는 쓰기 한 번이 실패한다
    assert.equal((await act(W, 'missionDone', { id: MIDS[2], d: MDAY })).ok, false);
    assert.deepEqual([W.get('wallet/u2/c'), mi(W).dd, mi(W).n, mi(W).sp ?? 0], [1, MIDS.slice(0, 2).join(','), 2, 0]);
    assert.deepEqual(await act(W, 'missionDone', { id: MIDS[2], d: MDAY }), { ok: true, ids: [MIDS[2], 'all'] });
    assert.deepEqual([W.get('wallet/u2/c'), mi(W).sp], [1001, 1]);
  });
});

test('미션 보상: 밤 12시가 지나면 새 미션이다. 직전에 끝낸 것은 5분까지 어제 것으로 받는다', async () => {
  fresh();
  const NIGHT = at('2026-12-31T00:03:00'), LATE = at('2026-12-31T00:06:00'), W = misWorld();
  await quiet(() => act(W, 'missionDone', { id: MIDS[0], d: MDAY }));
  W.serverNow = NIGHT;
  await quiet(async () => {
    assert.deepEqual(await act(W, 'missionDone', { id: MIDS[1], d: MDAY }), { ok: true, ids: [MIDS[1]] }, '어제 것');
    const T = MI.dailyOf(MDAY + 1);
    assert.deepEqual(await act(W, 'missionDone', { id: T[0].id, d: MDAY + 1 }), { ok: true, ids: [T[0].id] });
    assert.deepEqual([mi(W).d, mi(W).dd, mi(W).n], [MDAY + 1, T[0].id, 3], '같은 주라 끝낸 수는 이어진다');
    assert.equal((await act(W, 'missionDone', { id: MIDS[2], d: MDAY })).ok, false, '새 날의 기록이 적힌 뒤에는 어제 것을 받지 않는다');
  });
  const L = misWorld({}, LATE);
  await quiet(async () => { const y = MIDS.find((id) => !MI.dailyOf(MDAY + 1).some((m) => m.id === id)); assert.deepEqual(await act(L, 'missionDone', { id: y, d: MDAY }), { ok: false, code: 'bad' }); });
});

test('주간 미션: 일일 미션 열둘째를 끝내면 같이 끝나고, 월요일에는 새로 시작한다. 남은 룰렛은 그대로다', async () => {
  fresh();
  const wk = MI.missionWeek(MDAY), W = misWorld({ srv: { u: { u2: { mi: { d: MDAY - 1, dd: 'dfish', w: wk, n: 11, sp: 2 } } } } });
  await quiet(async () => {
    assert.deepEqual(await act(W, 'missionDone', { id: MIDS[0], d: MDAY }), { ok: true, ids: [MIDS[0], 'wdaily'] });
    assert.deepEqual([mi(W).wd, mi(W).sp, mi(W).n], ['wdaily', 5, 12]);
    const w = MI.weeklyOf(wk)[1];
    assert.deepEqual(await act(W, 'missionDone', { id: w.id, d: MDAY }), { ok: true, ids: [w.id] }); assert.equal(W.get('wallet/u2/bt'), 5);
  });
  const MON = at('2027-01-04T09:30:00'), d = MI.missionDay(MON);
  W.serverNow = MON;
  await quiet(async () => {
    assert.equal(MI.missionWeek(d), wk + 1);
    assert.equal((await act(W, 'missionDone', { id: MI.dailyOf(d)[0].id, d })).ok, true);
    assert.deepEqual([mi(W).wd ?? null, mi(W).sp, mi(W).n], [null, 5, 1]);
  });
});

test('룰렛 한 번 더: 남은 만큼만 돌리고, 결과는 룰렛의 칸이다. 못 주면 표를 돌려준다', async () => {
  fresh();
  const W = misWorld({ srv: { u: { u2: { mi: { sp: 3 } } } } });
  await quiet(async () => {
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => act(W, 'bonusSpin')));
    const ok = rs.filter((r) => r.ok); assert.equal(ok.length, 3, JSON.stringify(rs));
    for (const r of ok) assert.equal(RL.ROULETTE[r.i].v, r.v);
    const sum = ok.reduce((a, r) => a + r.v, 0);
    assert.deepEqual([W.get('wallet/u2/c'), W.get('wallet/u2/e'), mi(W)?.sp ?? 0], [100 + sum, 100 + sum, 0]);
    assert.deepEqual(rs.find((r) => !r.ok), { ok: false, code: 'none' });
    W.root.srv = { u: { u2: { mi: { sp: 1 } } } }; W.patchFails = 1;
    assert.equal((await act(W, 'bonusSpin')).ok, false); assert.deepEqual([W.get('wallet/u2/c'), mi(W).sp], [100 + sum, 1]);
  });
});

test('첫걸음 보상: 처음 온 사람만, 한 가지에 한 번. 일곱째에 끝난 보상과 칭호가 같이 온다', async () => {
  fresh();
  const W = misWorld(), S = FS.STEPS.map((s) => s.id);
  await quiet(async () => {
    assert.deepEqual(await act(W, 'firstStep', { s: 'walk' }), { ok: false, code: 'old' }, '전부터 있던 사람');
    for (const s of ['nope', null, 7]) assert.deepEqual(await act(W, 'firstStep', { s }, 'u1'), { ok: false, code: 'bad' });
    const two = await Promise.all([1, 2].map(() => act(W, 'firstStep', { s: 'bug' }, 'u1'))); // 어느 것부터 해도 된다
    assert.deepEqual(two.map((r) => r.ok).sort(), [false, true]); assert.equal(W.get('wallet/u1/c'), 1000);
    W.patchFails = 1; assert.equal((await act(W, 'firstStep', { s: 'walk' }, 'u1')).ok, false); assert.deepEqual(FS.stepsDone(W.get(FS.firstPath('u1'))), ['bug']);
    for (const s of S.filter((x) => x !== 'bug')) assert.deepEqual(await act(W, 'firstStep', { s }, 'u1'), s === 'trip' ? { ok: true, c: 11000, fin: true } : { ok: true, c: 1000, fin: false });
    assert.deepEqual([W.get('wallet/u1/c'), W.get('wallet/u1/e'), W.get(`users/u1/own/${FS.FIRST_TITLE_ID}`)], [17000, 17000, true]);
    for (const s of S) assert.deepEqual(await act(W, 'firstStep', { s }, 'u1'), { ok: false, code: 'done' });
  });
});

test('첫걸음 2단계 보상: 넷을 하나에 1,000와씩, 마지막에 10,000와를 더. 칭호는 다시 주지 않고, 못 줬으면 무른다', async () => {
  fresh();
  const seven = FS.STEPS.map((s) => s.id).join(','), W = misWorld({ srv: { u: { u1: { st: { s: seven } } } } }), G = FS.GEAR.map((s) => s.id);
  const c0 = W.get('wallet/u1/c') ?? 0;
  await quiet(async () => {
    assert.deepEqual(await act(W, 'firstStep', { s: 'auto' }), { ok: false, code: 'old' }, '전부터 있던 사람');
    const two = await Promise.all([1, 2].map(() => act(W, 'firstStep', { s: 'armor' }, 'u1'))); assert.deepEqual(two.map((r) => r.ok).sort(), [false, true]);
    W.patchFails = 1; assert.equal((await act(W, 'firstStep', { s: 'auto' }, 'u1')).ok, false); assert.deepEqual(FS.stepsDone(W.get(FS.firstPath('u1'))), [...FS.STEPS.map((s) => s.id), 'armor'], '첫걸음의 기록은 그대로다');
    for (const s of G.filter((x) => x !== 'armor')) assert.deepEqual(await act(W, 'firstStep', { s }, 'u1'), s === 'bat' ? { ok: true, c: 11000, fin: true } : { ok: true, c: 1000, fin: false });
    assert.deepEqual([W.get('wallet/u1/c') - c0, W.get(`users/u1/own/${FS.FIRST_TITLE_ID}`)], [14000, null]);
    for (const s of [...FS.STEPS, ...FS.GEAR]) assert.deepEqual(await act(W, 'firstStep', { s: s.id }, 'u1'), { ok: false, code: 'done' });
  });
});

test('밤 12시의 치우기: 탈퇴한 사람의 받은 기록만 지우고, 하루에 한 번만 본다. 사람 목록이 비어 오면 지우지 않는다', async () => {
  const NIGHT = at('2026-12-31T00:03:00'), W = misWorld({ srv: { u: { u1: { st: { s: 'walk' } }, gone: { mi: { sp: 1 } } }, pub: { mega: 1 } } }, NIGHT), run = (t) => tidyGone(dbFor(W), () => t);
  assert.equal(await run(at('2026-12-31T01:00:00')), -1); assert.ok(W.get('srv/u/gone'));
  assert.equal(await run(NIGHT), 1);
  assert.deepEqual([W.get('srv/u/gone'), W.get('srv/u/u1'), W.get('srv/pub/mega'), W.get(TIDY_MARK)], [null, { st: { s: 'walk' } }, 1, MI.missionDay(NIGHT)]);
  assert.equal(await run(NIGHT + 60000), -1);
  W.root.users = null; assert.equal(await run(NIGHT + 86400000), 0); assert.ok(W.get('srv/u/u1'));
});
