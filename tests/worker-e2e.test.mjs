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
const { crownKing } = await import('../worker/src/king.ts');
const { openBirthdays, BDAY_HID, BDAY_MARK } = await import('../worker/src/bday.ts');
const BD = await import('../src/shared/birthday.ts');
const { kstParts } = await import('../src/shared/hours.ts');
const { resetGate } = await import('../worker/src/gate.ts');
const SL = await import('../src/shared/slots.ts');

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

// ───────────── 슬롯·홀짝 (실제 DB 에 코인이 맞게 적히는지) ─────────────
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
// 응답 뒤에 적는 집계는 조금 늦을 수 있다 (wrangler dev 로 보낼 때): 그 값이 될 때까지 잠깐 기다린다
const settled = async (path, want, ms = 4000) => {
  const end = Date.now() + ms;
  for (;;) { const v = await peek(path); if (v === want || Date.now() > end) return v; await sleep(100); }
};
const expectWin = (kind, r, bet, pick, pool) => (kind === 's' && SL.slotResult(r, bet).jackpot ? pool + SL.jackpotAdd(bet) : SL.instantPayout(kind, r, bet, pick, 0));

test('슬롯: 건 돈을 빼고 딴 돈을 더한 값이 코인에 적히고, 집계와 잭팟 3% 가 따라온다 (다른 칸은 그대로)', async () => {
  const W = `wallet/${user.uid}`;
  // 옛 방식의 칸이 남아 있는 지갑 (옮기기 전에 돌리던 사람)
  await seed(W, { c: 5000, e: 100, sp: 40, rs: 3, b: 'rod2', ik: 's', ib: 300, it: 1700000000000, ic: 1700000000000 });
  await seed('slot/jp', 12000);
  const r = await quiet(() => api('/api/slotPlay', { token: user.token, body: { k: 's', b: 500 } }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(Number.isSafeInteger(r.body.r) && r.body.r >= 0, '씨앗');
  const win = expectWin('s', r.body.r, 500, -1, 12000);
  assert.equal(r.body.win, win, '돌려준 딴 돈이 씨앗에서 나온 값과 같다');
  assert.equal(await peek(`${W}/c`), 5000 - 500 + win);
  assert.equal(await settled(`${W}/sp`, 540), 540);
  const w = await peek(W);
  assert.deepEqual(w, { c: 5000 - 500 + win, e: 100 + win, sp: 540, rs: 3, b: 'rod2', ik: 's', ib: 300, it: 1700000000000, ic: 1700000000000 });
  assert.equal(await peek('slot/jp'), r.body.jp ? SL.JACKPOT_SEED : 12015);
});

test('홀짝: 씨앗의 홀짝대로 1.9배 또는 0 이고, 잭팟에는 쌓지 않는다', async () => {
  const W = `wallet/${user.uid}`;
  await sleep(SL.INSTANT_GAP_MS + 100);
  const before = await peek(W), pool = await peek('slot/jp');
  const r = await quiet(() => api('/api/slotPlay', { token: user.token, body: { k: 'o', b: 1000, p: 1 } }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const win = SL.oddEvenParity(r.body.r) === 1 ? 1900 : 0;
  assert.deepEqual([r.body.win, r.body.jp], [win, false]);
  assert.equal(await peek(`${W}/c`), before.c - 1000 + win);
  assert.equal(await settled(`${W}/sp`, before.sp + 1000), before.sp + 1000);
  assert.equal(await peek(`${W}/e`), before.e + win);
  assert.equal(await peek('slot/jp'), pool);
});

test('슬롯: 너무 빨리·한도 초과·코인 부족·틀린 값은 거절하고 지갑을 건드리지 않는다', async () => {
  const W = `wallet/${user.uid}`;
  const before = await peek(W);
  const r = await quiet(async () => {
    const fast = await api('/api/slotPlay', { token: user.token, body: { k: 's', b: 100 } }); // 바로 앞 시험에서 1초가 안 지났다
    await sleep(SL.INSTANT_GAP_MS + 100);
    return {
      fast,
      bad: await api('/api/slotPlay', { token: user.token, body: { k: 's', b: 150 } }),
      pick: await api('/api/slotPlay', { token: user.token, body: { k: 'o', b: 100 } }),
      max: await api('/api/slotPlay', { token: user.token, body: { k: 's', b: 10100 } }),
      coins: await api('/api/slotPlay', { token: user.token, body: { k: 's', b: 9900 } }),
      stranger: await api('/api/slotPlay', { token: stranger.token, body: { k: 's', b: 100 } }),
      none: await api('/api/slotPlay', { body: { k: 's', b: 100 } }),
    };
  });
  assert.deepEqual([r.fast.status, r.fast.body.code], [429, 'fast']);
  assert.deepEqual([r.bad.status, r.bad.body.code], [400, 'bad']);
  assert.deepEqual([r.pick.status, r.pick.body.code], [400, 'bad']);
  assert.deepEqual([r.max.status, r.max.body.code], [400, 'max']);
  assert.deepEqual([r.coins.status, r.coins.body.code], [400, 'coins']);
  assert.deepEqual([r.stranger.status, r.stranger.body.code], [403, 'unapproved']);
  assert.deepEqual([r.none.status, r.none.body.code], [401, 'auth']);
  assert.deepEqual(await peek(W), before);
});

test('슬롯: 세 사람이 한꺼번에 돌려도 각자의 코인과 잭팟에 쌓인 금액이 정확하다', async () => {
  const third = await signUp();
  await seed(`approved/${third.uid}`, true);
  const people = [user, boss, third];
  await sleep(SL.INSTANT_GAP_MS + 100);
  for (const p of people) await seed(`wallet/${p.uid}`, { c: 20000, e: 0 });
  await seed('slot/jp', 50000);
  const rs = await quiet(() => Promise.all(people.map((p) => api('/api/slotPlay', { token: p.token, body: { k: 's', b: 2000 } }))));
  assert.deepEqual(rs.map((r) => r.status), [200, 200, 200], JSON.stringify(rs.map((r) => r.body)));
  const jackpots = rs.filter((r) => r.body.jp).length;
  for (const [i, p] of people.entries()) {
    const b = rs[i].body;
    if (!b.jp) assert.equal(b.win, SL.instantPayout('s', b.r, 2000, -1, 0));
    assert.equal(await peek(`wallet/${p.uid}/c`), 20000 - 2000 + b.win);
    assert.equal(await settled(`wallet/${p.uid}/sp`, 2000), 2000);
    assert.equal((await peek(`wallet/${p.uid}/e`)) ?? 0, b.win);
  }
  if (!jackpots) assert.equal(await settled('slot/jp', 50000 + 3 * 60), 50000 + 3 * 60);
  // 같은 사람이 한꺼번에 여러 번: 받아들여진 판만큼만 바뀐다
  await sleep(SL.INSTANT_GAP_MS + 100);
  await seed(`wallet/${user.uid}`, { c: 20000, e: 0 });
  const burst = await quiet(() => Promise.all(Array.from({ length: 6 }, () => api('/api/slotPlay', { token: user.token, body: { k: 'o', b: 1000, p: 0 } }))));
  const ok = burst.filter((r) => r.status === 200);
  assert.ok(ok.length >= 1);
  assert.ok(burst.every((r) => r.status === 200 || ['fast', 'busy'].includes(r.body.code)), JSON.stringify(burst.map((r) => r.body)));
  const won = ok.reduce((n, r) => n + r.body.win, 0);
  assert.equal(await peek(`wallet/${user.uid}/c`), 20000 - 1000 * ok.length + won);
  assert.equal(await settled(`wallet/${user.uid}/sp`, 1000 * ok.length), 1000 * ok.length);
  await seed('wallet', null);
  await seed('slot', null);
});

// ───────────── 1:1 내기 · 거래소 · 인디언 포커 · 경마공원 (2026-12-21 에 서버 도우미로 옮겼다) ─────────────
const DU = await import('../src/shared/duel.ts');
const ST = await import('../src/shared/stock.ts');
const PK = await import('../src/shared/poker.ts');
const DB2 = await import('../src/shared/derby.ts');
const mate = await signUp();
await seed(`approved/${mate.uid}`, true);
const call = (who, action, body) => quiet(() => api(`/api/${action}`, { token: who.token, body }));
const both = async (c = 50000) => {
  await seed(`wallet/${user.uid}`, { c, e: 0 });
  await seed(`wallet/${mate.uid}`, { c, e: 0 });
  await seed(`players/${user.uid}`, { n: '시험1', x: 3, y: 3, m: 'race-park' });
  await seed(`players/${mate.uid}`, { n: '시험2', x: 4, y: 3, m: 'race-park' });
};
const coins = async () => [await peek(`wallet/${user.uid}/c`), await peek(`wallet/${mate.uid}/c`)];

test('1:1 내기: 신청하면 판돈이 빠지고, 거절하면 돌아오고, 수락하면 이긴 쪽이 수수료를 뺀 판돈을 받는다', async () => {
  await both();
  const no = await call(user, 'duelOpen', { to: mate.uid, k: 'dice', s: 1000 });
  assert.equal(no.status, 200, JSON.stringify(no.body));
  assert.deepEqual(await coins(), [49000, 50000]);
  assert.equal((await peek(`duelInv/${mate.uid}`)).id, no.body.id);
  assert.equal((await call(mate, 'duelAnswer', { id: no.body.id, yes: false })).status, 200);
  assert.deepEqual(await coins(), [50000, 50000]);
  assert.equal(await peek(`duelInv/${mate.uid}`), null);

  const open = await call(user, 'duelOpen', { to: mate.uid, k: 'dice', s: 1000 });
  const ans = await call(mate, 'duelAnswer', { id: open.body.id, yes: true });
  assert.equal(ans.status, 200, JSON.stringify(ans.body));
  const d = await peek(`duel/${open.body.id}`);
  assert.deepEqual([d.paid, d.r], [true, ans.body.r]);
  const win = DU.duelWinner(d.r), pay = DU.duelPayout(1000, 5);
  assert.deepEqual(await coins(), win === 'a' ? [49000 + pay, 49000] : [49000, 49000 + pay]);
  assert.equal((await call(mate, 'duelAnswer', { id: open.body.id, yes: true })).body.code !== undefined, true, '끝난 내기는 다시 수락되지 않는다');
  assert.equal((await coins()).reduce((s, x) => s + x, 0), 100000 - (2000 - pay));
});

test('거래소: 때가 된 가격을 굴리고, 사고판 금액이 화면의 식과 같다', async () => {
  await both(100000);
  const old = Date.now() - ST.TICK_MS - 5000;
  await seed('stock', { p: Object.fromEntries(ST.STOCKS.map((s) => [s.sym, { v: 1000, at: old, sa: old }])) });
  const roll = await call(user, 'stockRoll', {});
  assert.equal(roll.status, 200, JSON.stringify(roll.body));
  const p = await peek('stock/p');
  for (const s of ST.STOCKS) { assert.equal(p[s.sym].sa, p[s.sym].at, `${s.sym} 반영`); assert.ok(p[s.sym].at > old && p[s.sym].v >= ST.STOCK_MIN && p[s.sym].v <= ST.STOCK_MAX); }
  assert.equal((await call(mate, 'stockRoll', {})).status, 200, '방금 굴린 가격은 다시 굴리지 않는다');
  assert.deepEqual((await peek('stock/p')).a, p.a);
  const sym = ST.STOCKS[0].sym, v = p[sym].v;
  const buy = await call(user, 'stockTrade', { y: sym, s: 'b', n: 10 });
  assert.equal(buy.status, 200, JSON.stringify(buy.body));
  assert.equal(buy.body.paid, ST.buyCost(10, v));
  assert.equal(await peek(`wallet/${user.uid}/c`), 100000 - buy.body.paid);
  assert.equal((await peek(`stock/h/${user.uid}/${sym}`)).q, 10);
  const sell = await call(user, 'stockTrade', { y: sym, s: 's', n: 10 });
  assert.equal(sell.body.got, ST.sellNet(10, v));
  assert.equal(await peek(`wallet/${user.uid}/c`), 100000 - buy.body.paid + sell.body.got);
  assert.equal((await call(user, 'stockTrade', { y: sym, s: 's', n: 1 })).body.code, 'none');
  await seed('stock', null);
});

test('인디언 포커: 열고 들어오면 카드가 나뉘고, 체크·체크로 공개되어 두 사람의 몫이 바로 들어온다', async () => {
  await both();
  await seed('pkt', null); await seed('pkh', null); await seed('pkc', null);
  const open = await call(user, 'pokerOpen', { t: 't1', A: 1000 });
  assert.equal(open.status, 200, JSON.stringify(open.body));
  const hid = open.body.h;
  assert.equal((await peek('pkt/t1')).hid, hid);
  assert.equal((await call(mate, 'pokerJoin', { h: hid })).status, 200);
  const cards = await peek(`pkc/${hid}`);
  assert.ok(Number.isInteger(cards.a.at) && Number.isInteger(cards.b.at));
  assert.deepEqual(await coins(), [49000, 49000]);
  assert.equal((await call(user, 'pokerAct', { h: hid, k: 'call' })).body.code, 'late', '차례가 아니다');
  assert.equal((await call(mate, 'pokerAct', { h: hid, k: 'call' })).status, 200);
  const end = await call(user, 'pokerAct', { h: hid, k: 'call' });
  assert.deepEqual([end.status, end.body.done], [200, true]);
  const h = await peek(`pkh/${hid}`);
  assert.deepEqual([h.st, h.why, h.xa, h.xb], ['done', 'show', true, true]);
  assert.equal(h.w, PK.pokerWinner(PK.pokerCard(cards.a.at), PK.pokerCard(cards.b.at)));
  assert.deepEqual(await coins(), [49000 + PK.pokerPayout(h, 'a', 5), 49000 + PK.pokerPayout(h, 'b', 5)]);
  await seed('pkt', null); await seed('pkh', null); await seed('pkc', null);
});

test('경마공원: 발매 중이면 마권을 사고, 마감이 지난 경주는 결과를 한 번만 뽑고, 맞힌 마권만큼 한 번만 준다', async () => {
  await both();
  await seed('race', null);
  await seed('config/raceHours', { on: true, d: Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k, { s: 0, e: 1440 }])) });
  const now = Date.now(), n = DB2.raceNo(now), selling = now - DB2.cycleStart(n) < DB2.DERBY_SALE_MS - 5000;
  const buy = await call(user, 'derbyBuy', { n, lines: [{ t: 'W', s1: 0, s2: -1, a: 300 }, { t: 'Q', s1: 4, s2: 2, a: 200 }] });
  assert.equal(buy.status, 200, JSON.stringify(buy.body));
  if (selling) {
    assert.deepEqual(buy.body.res.map((x) => [x.ok, x.nn]), [[true, '00'], [true, '01']]);
    assert.deepEqual(await peek(`race/t/${n}/${user.uid}`), { '00': { t: 'W', s1: '0', a: 300, od: DB2.raceOdds(n, 'W', 0) }, '01': { t: 'Q', s1: '2', s2: '4', a: 200, od: DB2.raceOdds(n, 'Q', 2, 4) } });
    assert.equal(await peek(`wallet/${user.uid}/c`), 49500);
    assert.equal(await settled(`wallet/${user.uid}/kt`, 500), 500);
    assert.deepEqual(await peek(`race/u/${user.uid}/${n}`), { i: true, s: 500, c: 2 });
  } else {
    console.log('  (지금은 발매 4분이 지난 때라 사는 길은 거절만 본다)');
    assert.ok(buy.body.res.every((x) => x.ok === false));
    assert.equal(await peek(`wallet/${user.uid}/c`), 50000);
  }
  // 지난 경주: 결과를 청하면 한 번만 뽑힌다
  const m = n - 1;
  const rs = await Promise.all([call(user, 'derbyDraw', { n: m }), call(mate, 'derbyDraw', { n: m }), call(user, 'derbyDraw', { n: m })]);
  assert.deepEqual(rs.map((r) => r.status), [200, 200, 200], JSON.stringify(rs.map((r) => r.body)));
  assert.equal(new Set(rs.map((r) => JSON.stringify(r.body.x))).size, 1);
  const x = DB2.parseDerbyDraw(await peek(`race/x/${m}`));
  assert.deepEqual(x.res, DB2.derbyResolve(m, x.digits).res, '결과가 뽑은 숫자에서 나온 값과 같다');
  assert.equal((await call(user, 'derbyDraw', { n: n + 3 })).body.code, 'bad');
  // 지난 경주의 마권: 단승 여덟 장 가운데 맞힌 한 장만큼
  const tk = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((s) => [`0${s}`, { t: 'W', s1: String(s), a: 100, od: DB2.raceOdds(m, 'W', s) }]));
  await seed(`race/t/${m}/${mate.uid}`, tk);
  await seed(`race/u/${mate.uid}/${m}`, { i: true, s: 800, c: 8 });
  const before = await peek(`wallet/${mate.uid}/c`);
  const pays = await Promise.all([call(mate, 'derbySettle', { n: m }), call(mate, 'derbySettle', { n: m })]);
  const want = 10 * DB2.raceOdds(m, 'W', Number(x.res.a));
  assert.deepEqual(pays.map((r) => r.body.paid).sort((a, b) => a - b), [0, want]);
  assert.equal(await peek(`wallet/${mate.uid}/c`), before + want);
  assert.equal((await peek(`race/u/${mate.uid}/${m}`)).i, undefined);
  await seed('race', null); await seed('config/raceHours', null);
});

test('비밀번호 초기화: 관리자가 바꾸면 새 값으로만 로그인되고 그 사람의 접속 칸이 바뀐다. 보통 사람은 못 한다', async () => {
  // 진짜 로그인 에뮬레이터에 가입한 사람의 비밀번호를 서버 도우미가 바꾼다 (화면이 보내는 것과 같은 64자리 값)
  const email = `pw${Date.now()}@example.com`;
  const made = await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'old-emulator-pw', returnSecureToken: true }) })).json();
  const target = made.localId, key = 'c0ffee'.repeat(10) + 'beef';
  assert.equal(key.length, 64);
  await seed(`users/${target}/id`, 'pwtest');
  await seed(`sessions/${target}`, 's-old');
  const signIn = async (password) => (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).status;
  const r = await quiet(async () => ({
    user: await api('/api/adminSetPassword', { token: user.token, body: { uid: target, key } }),
    ghost: await api('/api/adminSetPassword', { token: boss.token, body: { uid: 'nobody-here', key } }),
    raw: await api('/api/adminSetPassword', { token: boss.token, body: { uid: target, key: 'plain password' } }),
  }));
  assert.deepEqual([r.user.status, r.user.body.code], [403, 'admin']);
  assert.deepEqual([r.ghost.status, r.ghost.body.code], [404, 'nouser']);
  assert.deepEqual([r.raw.status, r.raw.body.code], [400, 'bad']);
  assert.equal(await signIn('old-emulator-pw'), 200, '거절된 요청은 아무것도 바꾸지 않는다');
  assert.equal(await peek(`sessions/${target}`), 's-old');
  const ok = await quiet(() => api('/api/adminSetPassword', { token: boss.token, body: { uid: target, key } }));
  assert.deepEqual([ok.status, ok.body], [200, { ok: true }]);
  assert.equal(await signIn(key), 200, '새 값으로 로그인된다');
  assert.equal(await signIn('old-emulator-pw'), 400, '옛 비밀번호로는 안 된다');
  assert.match(await peek(`sessions/${target}`), /^reset-\d+$/);
  await seed(`users/${target}`, null);
  await seed(`sessions/${target}`, null);
});

test('채팅 지우기: 내 글과 귓속말은 보낸 사람이, 남의 글은 관리자만. 표시가 상대의 칸에 남고 기록에는 지운 표시가 붙는다', async () => {
  const log = (u, c, more = {}) => ({ u, n: '닉', c, t: '글', ts: Date.now(), ...more }), post = (u) => ({ u, n: '닉', t: '글', c: 'near', x: 1, y: 1, ts: Date.now() });
  await seed('chat', { public: { P1: post(user.uid), P2: post(boss.uid), P3: post(user.uid) } });
  await seed('logs/chat', { P1: log(user.uid, 'near'), P2: log(boss.uid, 'near'), P3: log(user.uid, 'near'), W1: log(user.uid, 'w', { to: boss.uid, toNick: '상대' }) });
  const del = (who, k) => api('/api/chatDelete', { token: who.token, body: { k } });
  const r = await quiet(async () => ({ mine: await del(user, 'P1'), other: await del(user, 'P2'), admin: await del(boss, 'P3'), wrong: await del(boss, 'W1'), whisper: await del(user, 'W1'), again: await del(user, 'W1'), none: await del(user, 'NOPE'), bad: await del(user, 'a/b') }));
  assert.deepEqual(Object.values(r).map((x) => [x.status, x.body.ok ? 'ok' : x.body.code]), [[200, 'ok'], [403, 'notmine'], [200, 'ok'], [404, 'gone'], [200, 'ok'], [200, 'ok'], [404, 'gone'], [400, 'bad']]);
  const pub = Object.values(await peek('chat/public')), wh = Object.values(await peek(`chat/whisper/${boss.uid}`)), logs = await peek('logs/chat');
  assert.deepEqual(pub.map((m) => [m.del ?? '글', m.u === user.uid ? '사용자' : '관리자', m.a ?? 0]).sort(), [['P1', '사용자', 0], ['P3', '사용자', 1], ['글', '관리자', 0]].sort());
  assert.ok(wh.length === 1 && wh[0].del === 'W1' && wh[0].f === user.uid && Math.abs(wh[0].ts - Date.now()) < 5000, '서버가 채운 시각');
  assert.deepEqual([logs.P1.x, logs.P2.x, logs.P3.x, logs.W1.x, logs.P1.t], [1, undefined, 2, 1, '글']);
  await seed('chat', null); await seed('logs/chat', null);
});

test('이용 시간 차단: 켜져 있어도 관리자는 통과한다 (보통 사람은 지금이 근무시간일 때만 막힌다)', async () => {
  await seed('config/hoursBlock', true);
  try {
    const r = await quiet(async () => ({ boss: await api('/api/ping', { token: boss.token }), user: await api('/api/ping', { token: user.token }) }));
    assert.equal(r.boss.status, 200);
    assert.ok(r.user.status === 200 || (r.user.status === 403 && r.user.body.code === 'hours'));
  } finally {
    await seed('config/hoursBlock', false);
    resetGate();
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

// 생일 파티 (2026-12-28, v113. worker/src/bday.ts)
test('생일: 등록은 한꺼번에 불러도 하나만 되고, 오늘이 생일이면 바로 열린다. 촛불은 한 번만 꺼지고 축하 글이 그때 보인다', async () => {
  const day = kstParts(Date.now()).day, md = BD.mdsOn(day)[0], other = md === '0615' ? '0616' : '0615';
  await seed(`users/${user.uid}/nick`, '생일자'); await seed(`users/${boss.uid}/nick`, '축하객');
  await seed(`wallet/${user.uid}`, { c: 10, e: 20 });
  const ask = (a, who, body) => api(`/api/${a}`, { token: who.token, body });
  const r = await quiet(async () => ({
    set: await ask('bdaySet', user, { md }), again: await ask('bdaySet', user, { md: other }), bad: await ask('bdaySet', boss, { md: '0230' }),
    race: await Promise.all(['0101', '0302', '0903', '1111'].map((x) => ask('bdaySet', boss, { md: x }))),
    self: await ask('bdayWish', user, { to: user.uid, t: '나' }), wish: await ask('bdayWish', boss, { to: user.uid, t: '  생일\n축하해 ' }),
  }));
  assert.deepEqual([r.set.status, r.set.body, r.again.status, r.again.body.code, r.bad.body.code], [200, { ok: true, open: true }, 409, 'set', 'bad']);
  assert.equal(r.race.filter((x) => x.body.ok).length, 1, '한꺼번에 네 번 불러도 하나만');
  const show = await quiet(async () => [await ask('bdayShow', user, { on: true }), await peek(BD.BDAY_LIST), await ask('bdayShow', user, { on: false }), await peek(BD.BDAY_LIST)]);
  assert.deepEqual([show[0].body, show[1], show[2].body, show[3]], [{ ok: true }, { [user.uid]: md }, { ok: true }, null], '공개를 켜고 끈다');
  assert.deepEqual([r.self.body.code, r.wish.body], ['self', { ok: true }]);
  assert.deepEqual(await peek(`users/${user.uid}/bday`), { md, d: day });
  assert.deepEqual(await peek(`${BD.BDAY_PUB}/${user.uid}`), { n: '생일자', d: day, c: 1 }, '끄기 전에는 글이 없다');
  assert.equal((await peek(`${BDAY_HID}/${user.uid}/${boss.uid}`)).t, '생일 축하해');
  const blow = await quiet(() => Promise.all([1, 2, 3, 4].map(() => ask('bdayBlow', user, {}))));
  assert.deepEqual(blow.map((x) => (x.body.ok ? 'ok' : x.body.code)).sort(), ['done', 'done', 'done', 'ok']);
  assert.deepEqual(await peek(`wallet/${user.uid}`), { c: 100010, e: 100020 }, '선물은 한 번');
  const p = BD.partyOf(user.uid, await peek(`${BD.BDAY_PUB}/${user.uid}`));
  assert.ok(Math.abs(p.b - Date.now()) < 5000);
  assert.deepEqual(p.w.map((w) => [w.uid, w.n, w.t]), [[boss.uid, '축하객', '생일 축하해']]);
  const drop = await quiet(async () => [await ask('bdayDrop', user, { to: user.uid, w: boss.uid }), await ask('bdayOpen', user, {})]);
  assert.deepEqual([drop.map((x) => x.body), await peek(`${BD.BDAY_PUB}/${user.uid}/c`), await peek(`${BDAY_HID}/${user.uid}`)], [[{ ok: true }, { ok: true, open: false }], 0, null]);
});

test('생일: 밤 12시에 생일인 사람만 걸러서 찾고(색인), 지난 파티를 치운다', async () => {
  const db = makeDb(confOf(ENV), async () => 'owner', DEPS.fetch), at = (s) => () => Date.parse(`${s}+09:00`);
  const people = { bdA: '0508', bdB: '0509', bdC: '0508' }; // C 는 승인되지 않은 사람
  for (const [u, md] of Object.entries(people)) await seed(`users/${u}`, { id: u, nick: u, avatar: 'm-1', losses: 0, createdAt: 1, bday: { md } });
  await seed('approved/bdA', true); await seed('approved/bdB', true); await seed('srv', null); await seed(BDAY_MARK, null);
  assert.deepEqual(Object.keys(await db.get('users', { by: ['bday/md', '0509'] })), ['bdB'], '그 사람의 프로필만 받는다');
  await seed(BD.BDAY_LIST, { bdA: '0508', gone: '0101' });
  assert.equal(await openBirthdays(db, at('2027-05-08T00:05:00')), 'open');
  assert.deepEqual(await peek(BD.BDAY_LIST), { bdA: '0508' }, '탈퇴한 사람은 공개한 생일의 목록에서 빠진다');
  assert.deepEqual(Object.keys(await peek(BD.BDAY_PUB)), ['bdA']);
  assert.equal(await openBirthdays(db, at('2027-05-08T00:10:00')), 'skip');
  assert.equal(await openBirthdays(db, at('2027-05-09T00:00:30')), 'open');
  assert.deepEqual(Object.keys(await peek(BD.BDAY_PUB)).sort(), ['bdA', 'bdB']);
  assert.equal(await openBirthdays(db, at('2027-05-15T00:00:30')), 'none');
  assert.deepEqual(Object.keys(await peek(BD.BDAY_PUB)), ['bdB'], '7일이 지난 것을 치운다');
  await db.update({ srv: null, [BDAY_MARK]: null, ...Object.fromEntries(Object.keys(people).flatMap((u) => [[`approved/${u}`, null], [`users/${u}`, null]])) });
});

// 강태공 (2026-12-23, v107. worker/src/king.ts): 밤 12시에 도는 일을 진짜 데이터베이스에 붙여 본다 (시각은 force 로 건너뛴다)
test('강태공: 누적 1등을 세어 칭호를 주고, 1등이 바뀌면 옮긴다', async () => {
  const db = makeDb(confOf(ENV), async () => 'owner', DEPS.fetch), run = () => crownKing(db, Date.now, true);
  await seed('fish/king', null);
  await seed('fish/book', { kingA: { crucian: { c: 120000, b: 30 }, junk: { c: 5 } }, kingB: { carp: { c: 90000 } }, kingX: { carp: { c: 999999 } } }); // X 는 승인되지 않은 사람
  for (const u of ['kingA', 'kingB']) { await seed(`approved/${u}`, true); await seed(`users/${u}`, { id: u, nick: u, avatar: 'm-1', losses: 0, createdAt: 1 }); }
  assert.equal(await run(), 'new');
  const first = await peek('fish/king');
  assert.deepEqual([first.u, first.c, await peek('users/kingA/own/tt-fisher'), await peek('users/kingB/own')], ['kingA', 120005, true, null]);
  assert.ok(Math.abs(first.at - Date.now()) < 5000);
  await seed('users/kingA/eq/tt', 'tt-fisher');
  await seed('players/kingA', { n: 'kingA', a: 'm-1', x: 1, y: 1, d: 0, s: 's', tt: 'tt-fisher' });
  assert.equal(await run(), 'same');
  await seed('fish/book/kingB/carp/c', 130000);
  assert.equal(await run(), 'new');
  assert.deepEqual([(await peek('fish/king')).u, await peek('users/kingB/own/tt-fisher'), await peek('users/kingA/own/tt-fisher'), await peek('users/kingA/eq/tt'), await peek('players/kingA/tt')], ['kingB', true, false, null, null]);
  assert.equal(await peek('players/kingA/n'), 'kingA', '접속 표시의 다른 칸은 그대로');
  await db.update({ 'fish/king': null, 'fish/book': null, 'players/kingA': null, ...Object.fromEntries(['kingA', 'kingB'].flatMap((u) => [[`approved/${u}`, null], [`users/${u}`, null]])) });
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
