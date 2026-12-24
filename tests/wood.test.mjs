// 캔 나무 세기와 식목일 시험 (src/game/home.ts HomeMgr · shared/home.ts woodPast · shared/season.ts arborDay). Firebase 를 가짜로 바꿔 돌린다. 실행: node --test tests/wood.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

globalThis.window = globalThis;
globalThis.__fb = { updates: [], sets: [], now: Date.UTC(2026, 11, 16, 3), watch: {}, fail: false };
const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
const STUBS = {
  'firebase/database': `
    const F = globalThis.__fb;
    export const ref = (_db, path) => ({ path: path ?? '' });
    export const update = async (r, v) => { if (F.fail) throw new Error('denied'); F.updates.push([r.path, v]); };
    export const set = async (r, v) => { F.sets.push([r.path, v]); };
    export const remove = async () => {}; export const get = async () => ({ val: () => null });
    export const onValue = (r, f) => { F.watch[r.path] = f; return () => {}; };
    export const increment = (n) => ({ inc: n });
    export const serverTimestamp = () => '__ts';`,
  '../firebase/app': 'export const db = {};',
  '../firebase/db': 'export const serverNow = () => globalThis.__fb.now;',
  './audio': 'export const sfx = () => {};',
};
registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return stub(STUBS[spec]);
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) { try { return next(`${spec}.ts`, ctx); } catch { return next(`${spec}/index.ts`, ctx); } }
      throw e;
    }
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, ctx);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});
const FB = globalThis.__fb;
const H = await import('../src/shared/home.ts');
const { arborDay } = await import('../src/shared/season.ts');
const { O } = await import('../src/game/map.ts');
const { HomeMgr } = await import('../src/game/home.ts');

// (3, 3) 에 서서 위(3)의 나무 (3, 2) 를 보는 사람
function setup(profile = {}) {
  FB.updates.length = 0; FB.sets.length = 0; FB.watch = {}; FB.fail = false; FB.now = Date.UTC(2026, 11, 16, 3);
  const toasts = [], objects = new Array(49).fill(0); objects[2 * 7 + 3] = O.TREE;
  const w = {
    uid: 'me', profile: { nick: '나', ...profile }, mapId: 'main', map: { id: 'main', w: 7, h: 7, objects, ground: new Array(49).fill(0), zones: [] },
    me: { x: 3, y: 3, dir: 3, moving: false, locked: false, roomId: null }, switching: false, wallet: { pickLevel: 0 },
    toast: (m) => toasts.push(m), note: () => {}, catchNote: () => {}, events: { emit: () => {} },
  };
  const trees = { isCut: () => false, cutAt: () => undefined, unmark: () => {}, markUpdate: (x, y) => ({ [`trees/main/${x}_${y}`]: '__ts' }) };
  const mgr = new HomeMgr(w, { setHomeMarks: () => {} }, { leave: async () => {}, swing: () => {}, refresh: () => {}, trees });
  return { mgr, w, toasts };
}

test('지금까지 캔 나무의 처음 값: 가진 나무 + 집 + 나무로 만든 가구', () => {
  assert.equal(H.woodPast(null), 0);
  assert.equal(H.woodPast({ w: 17 }), 17, '집이 없는 사람');
  assert.equal(H.woodPast({ t: 1, w: 5 }), 35);
  assert.equal(H.woodPast({ t: 4, w: 293 }), 293 + 30 + 300 + 1000 + 2000);
  assert.equal(H.woodPast({ t: 1, w: 0, fu: { 6: true, 36: true, 23: true } }), 30 + 20 + 100, '코인으로 사는 가구는 나무가 들지 않는다');
});

test('세기 시작: 프로필에 값이 없을 때만 처음 한 번 적는다', () => {
  let { mgr, w } = setup();
  mgr.start();
  assert.deepEqual(FB.sets, [], '집 자료를 받기 전에는 적지 않는다');
  FB.watch['homes/me']({ val: () => ({ t: 1, w: 70 }) });
  FB.watch['homes/me']({ val: () => ({ t: 1, w: 80 }) });
  assert.deepEqual(FB.sets, [['users/me/wc', 100]]);
  assert.equal(mgr.woodTotal, 110, '적은 값이 돌아오기 전에는 어림한 값을 보여 준다');
  w.profile.wc = 100; assert.equal(mgr.woodTotal, 100);
  mgr.stop();
  ({ mgr } = setup({ wc: 0 }));
  mgr.start(); FB.watch['homes/me']({ val: () => ({ t: 3, w: 900 }) });
  assert.deepEqual(FB.sets, [], '이미 세고 있다 (0 도 값이다)');
  assert.equal(mgr.woodTotal, 0);
  mgr.stop();
});

test('나무를 받는 쓰기 한 번에 캔 수도 같이 오른다 (첫 도끼질은 벤 나무 표시도 함께)', async () => {
  const { mgr } = setup({ wc: 10 });
  assert.equal(await mgr.writeWood(2, { x: 3, y: 2 }), true);
  assert.equal(await mgr.writeWood(1), true);
  assert.deepEqual(FB.updates, [
    ['', { 'homes/me/w': { inc: 2 }, 'homes/me/wa': '__ts', 'users/me/wc': { inc: 2 }, 'trees/main/3_2': '__ts' }],
    ['', { 'homes/me/w': { inc: 1 }, 'homes/me/wa': '__ts', 'users/me/wc': { inc: 1 } }],
  ]);
  FB.fail = true; FB.updates.length = 0;
  assert.equal(await mgr.writeWood(2), false);
  assert.deepEqual(FB.updates, [], '나무를 못 받으면 세지도 않는다');
});

test('식목일(4월 5일, 한국 날짜)에는 나무를 캘 수 없다', () => {
  const kst = (y, m, d, h, mi = 0) => Date.UTC(y, m - 1, d, h - 9, mi);
  assert.equal(arborDay(kst(2027, 4, 4, 23, 59)), false); assert.equal(arborDay(kst(2027, 4, 5, 0)), true);
  assert.equal(arborDay(kst(2027, 4, 5, 23, 59)), true); assert.equal(arborDay(kst(2027, 4, 6, 0)), false);
  assert.equal(arborDay(kst(2028, 4, 5, 12)), true, '해마다');
  const { mgr, toasts } = setup();
  assert.equal(mgr.beginChop(), true, '평소에는 캔다');
  mgr.chop = null; FB.now = kst(2027, 4, 5, 12);
  assert.equal(mgr.beginChop(), false);
  assert.equal(mgr.chopping, false); assert.equal(toasts.length, 1); assert.ok(toasts[0].includes('식목일'));
  assert.ok(readFileSync(new URL('../src/game/world.ts', import.meta.url), 'utf8').includes("arborDay(serverNow()) ? '🌱 오늘은 식목일'"), '나무 앞의 안내 글자도 바뀐다');
});

// 곤충 박제 (2026-12-24)
test('박제: 고른 것을 그대로 적고, 그 자리의 사진은 같은 쓰기에서 내린다. 집에 없는 자리에는 적지 않는다', async () => {
  const { mgr } = setup({ wc: 0 });
  mgr.start();
  try {
    FB.watch['homes/me']({ val: () => ({ t: 2, w: 0, ph: { 1: { k: 1, at: 5 } } }) });
    const bug = { id: 'goldbug', s: 8, b: 1 }, fish = { id: 'dragonking', s: 150 };
    assert.equal(await mgr.setTrophy(0, bug), true); assert.equal(await mgr.setTrophy(1, fish), true); assert.equal(await mgr.setTrophy(0, null), true);
    assert.equal(await mgr.setTrophy(2, bug), false, '통나무집은 두 자리다');
    assert.deepEqual(FB.updates, [
      ['', { 'homes/me/tr/0': bug }],
      ['', { 'homes/me/tr/1': fish, 'homes/me/ph/1': null, 'homepic/me/1': null }],
      ['', { 'homes/me/tr/0': null }],
    ]);
    FB.fail = true; assert.equal(await mgr.setTrophy(0, bug), false, '거부되면 화면이 알린다');
  } finally { mgr.stop(); }
});

// 창고 물고기 수 (2026-12-21, 저장소 주인 요청: 낚은 것이 집 창의 숫자에 바로 보이게). 넣는 쓰기는 모아서 한다
test('창고: 방금 낚은 것이 바로 세어지고, 넣는 쓰기 뒤에도 수가 같다', async () => {
  const { mgr } = setup({ wc: 0 });
  mgr.start();
  try {
  FB.watch['homes/me']({ val: () => ({ t: 1 }) });
  const cap = mgr.capacity; // 초가집 창고의 크기
  FB.watch['homes/me']({ val: () => ({ t: 1, f: cap - 3 }) });
  let seen = 0; const off = mgr.listen(() => { seen++; });
  mgr.onCatch(); mgr.onCatch();
  assert.deepEqual([mgr.fish, mgr.stored, mgr.waiting], [cap - 3, cap - 1, 2], '서버의 수는 그대로이고 보이는 수만 오른다');
  assert.equal(seen, 2, '낚을 때마다 열려 있는 창에 알린다');
  mgr.onCatch(); mgr.onCatch(); mgr.onCatch();
  assert.equal(mgr.stored, cap, '창고의 크기를 넘겨 세지 않는다');
  FB.updates.length = 0;
  mgr.flushSoon();
  await Promise.resolve();
  assert.deepEqual(FB.updates.map(([p, v]) => [p, v.f]), [['homes/me', { inc: 3 }]], '넣는 쓰기 한 번에 모은 것을 넣는다');
  FB.watch['homes/me']({ val: () => ({ t: 1, f: cap }) });
  assert.deepEqual([mgr.fish, mgr.stored, mgr.waiting], [cap, cap, 0]);
  mgr.flushSoon();
  await Promise.resolve();
  assert.equal(FB.updates.length, 1, '넣을 것이 없으면 쓰지 않는다');
  off();
  } finally { mgr.stop(); } // 시험이 떨어져도 1초 타이머를 남기지 않는다
});
