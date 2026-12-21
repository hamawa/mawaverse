// 코인 주기 시험 (src/shared/give.ts · src/game/give.ts GiveMgr). Firebase 를 가짜로 바꿔 돌린다. 허용·거부는 tests/rules-gate.test.mjs(에뮬레이터)가 본다. 실행: node --test tests/give.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

globalThis.window = globalThis;
globalThis.__fb = { watch: {}, keys: 0, now: Date.UTC(2026, 11, 17, 3), sounds: [] };
const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
const STUBS = {
  'firebase/database': `
    const F = globalThis.__fb;
    export const ref = (_db, path) => ({ path: path ?? '' });
    export const push = () => ({ key: 'k' + (++F.keys) });
    export const onValue = (r, f) => { F.watch[r.path] = f; return () => { delete F.watch[r.path]; }; };
    export const serverTimestamp = () => '__ts';`,
  '../firebase/app': 'export const db = {};',
  '../firebase/db': 'export const serverNow = () => globalThis.__fb.now;',
  './audio': 'export const sfx = (n) => { globalThis.__fb.sounds.push(n); };',
};
registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return stub(STUBS[spec]);
    try { return next(spec, ctx); } catch (e) { if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) return next(`${spec}.ts`, ctx); throw e; }
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, ctx);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});
const FB = globalThis.__fb;
const G = await import('../src/shared/give.ts');
const { GiveMgr } = await import('../src/game/give.ts');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const DAY = G.giveDay(FB.now);
const settle = () => new Promise((r) => setTimeout(r, 5));

function setup({ balance = 1_000_000, gv = null } = {}) {
  FB.watch = {}; FB.keys = 0; FB.now = Date.UTC(2026, 11, 17, 3); FB.sounds = [];
  const toasts = [], logs = [], gave = [], took = [];
  const w = {
    uid: 'me', profile: { nick: '나', gv }, toast: (m) => toasts.push(m), events: { emit: (_k, e) => logs.push(e) },
    wallet: { balance, fail: false, async giveCoins(n, x) { gave.push([n, x]); return !this.fail; }, async takeCoins(n, x) { took.push([n, x]); return !this.fail; } },
  };
  const mgr = new GiveMgr(w); mgr.start();
  return { mgr, w, toasts, logs, gave, took, arrive: (v) => FB.watch['give/me']({ val: () => v }) };
}

test('금액 읽기: 쉼표·빈칸·"와"(옛 이름 "코인"도)는 봐주고 나머지는 거른다', () => {
  for (const [s, n] of [['10000', 10000], ['10,000', 10000], [' 1 000 ', 1000], ['500와', 500], ['500코인', 500], ['0', 0]]) assert.equal(G.parseGive(s), n, s);
  for (const s of ['', '만', '-100', '1.5', '1e5', '1234567890', '100원']) assert.equal(G.parseGive(s), null, s);
});

test('줄 수 있는 금액: 100와부터, 가진 만큼, 하루 50만까지', () => {
  assert.equal(G.GIVE_DAY_CAP, 500_000);
  assert.equal(G.giveProblem(100, 100, G.GIVE_DAY_CAP), null);
  assert.equal(G.giveProblem(500_000, 900_000, 500_000), null);
  assert.match(G.giveProblem(null, 1000, 1000), /숫자/);
  assert.match(G.giveProblem(99, 1000, 1000), /100와부터/);
  assert.match(G.giveProblem(1001, 1000, 500_000), /모자랍니다/);
  assert.match(G.giveProblem(500_001, 900_000, 500_000), /500,000와까지/);
  assert.match(G.giveProblem(100, 900_000, 50), /밤 12시/);
});

test('하루 한도는 한국 날짜가 바뀌면 다시 찬다', () => {
  const mark = { d: DAY, s: 480_000, k: 'x' };
  assert.equal(G.giveLeft(mark, DAY), 20_000);
  assert.equal(G.giveLeft(null, DAY), 500_000);
  assert.equal(G.giveLeft(mark, G.giveDay(Date.UTC(2026, 11, 17, 14, 59))), 20_000, '밤 11시 59분');
  assert.equal(G.giveLeft(mark, G.giveDay(Date.UTC(2026, 11, 17, 15, 0))), 500_000, '밤 12시');
});

test('주기: 받는 사람의 줄 · 오늘 합계 · 관리자 기록이 같은 열쇠로 한 쓰기에 간다', async () => {
  const { mgr, w, gave } = setup({ gv: { d: DAY, s: 100_000, k: 'old' } });
  assert.equal(await mgr.send('you', '너', 30_000), 'ok');
  assert.equal(gave.length, 1);
  const [n, x] = gave[0];
  assert.equal(n, 30_000);
  assert.deepEqual(x['give/you/k1'], { f: 'me', n: '나', a: 30_000, at: '__ts' });
  assert.deepEqual(x['users/me/gv'], { d: DAY, s: 130_000, k: 'k1' });
  const log = x['logs/chat/k1'];
  assert.deepEqual([log.u, log.c, log.to, log.toNick, log.a], ['me', 'gv', 'you', '너', 30_000]);
  assert.equal(mgr.left(), 370_000, '바로 남은 한도에 반영된다');
  assert.equal(await mgr.send('you', '너', 370_001), 'fail', '한도를 넘으면 쓰기를 보내지 않는다');
  assert.equal(await mgr.send('me', '나', 1000), 'fail', '나에게는 못 준다');
  assert.equal(gave.length, 1);
  w.wallet.fail = true;
  assert.equal(await mgr.send('you', '너', 1000), 'fail');
  assert.equal(mgr.left(), 370_000, '거부되면 한도도 그대로');
});

test('주기: 쓰기가 가는 중에 또 누른 것은 받지 않는다', async () => {
  const { mgr, gave } = setup();
  const r = await Promise.all([mgr.send('you', '너', 1000), mgr.send('you', '너', 1000)]);
  assert.deepEqual(r, ['ok', 'busy']);
  assert.equal(gave.length, 1);
});

test('받기: 온 것을 하나씩 받고 알린다 (접속해 있지 않을 때 온 것도)', async () => {
  const { took, toasts, logs, arrive } = setup();
  arrive({ a: { f: 'x', n: '철수', a: 10_000, at: 1 }, b: { f: 'y', n: '영희', a: 500, at: 2 } });
  await settle();
  assert.deepEqual(took, [[10_000, { 'give/me/a': null }], [500, { 'give/me/b': null }]]);
  assert.deepEqual(toasts, ['💰 철수 님이 10,000와를 줬어요!', '💰 영희 님이 500와를 줬어요!']);
  assert.deepEqual(logs.map((l) => l.channel), ['notice', 'notice']);
  assert.deepEqual(FB.sounds, ['coin', 'coin']);
  arrive(null); await settle();
  assert.equal(took.length, 2);
});

test('받기: 막히면 알리지 않고, 나간 뒤에는 받지 않는다', async () => {
  const { mgr, w, took, toasts, arrive } = setup();
  w.wallet.fail = true;
  arrive({ a: { f: 'x', n: '철수', a: 10_000, at: 1 } });
  await settle();
  assert.equal(took.length, 1); assert.deepEqual(toasts, []);
  w.wallet.fail = false;
  arrive({ a: { f: 'x', n: '철수', a: 10_000, at: 1 } }); await settle();
  assert.equal(toasts.length, 1, '다시 되면 받는다');
  mgr.stop();
  assert.equal(FB.watch['give/me'], undefined);
});

test('규칙과 화면의 숫자가 같고, 개인 데이터를 지우는 세 곳이 온 줄도 지운다', () => {
  const r = JSON.parse(read('database.rules.json')).rules;
  assert.ok(r.users.$uid.gv['.validate'].includes(`newData.child('s').val() <= ${G.GIVE_DAY_CAP}`));
  assert.ok(r.give.$to.$key['.validate'].includes(`newData.child('a').val() >= ${G.GIVE_MIN}`));
  assert.ok(r.logs.chat['.indexOn'].includes('c'), '관리자 화면이 종류로 찾는다');
  for (const f of ['src/firebase/auth.ts', 'src/admin/main.ts', 'tools/admin-cli.mjs']) assert.ok(read(f).includes('[`give/${uid}`]: null'), f);
  const world = read('src/game/world.ts');
  assert.ok(world.includes('this.give.start()') && world.includes('this.give.stop()'));
});
