// 크리스마스 트리 시험 (src/shared/christmas.ts, src/game/christmas.ts). 실행: node --test tests/christmas.test.mjs
// Firebase 는 가짜로 바꾼다: 구독 콜백은 시험이 직접 부르고 update 로 나간 쓰기를 모아 본다. 보안 규칙의 동작은 에뮬레이터가 있어야 증명된다 (여기서는 보내는 쪽 계약만 본다)
import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FB = (globalThis.__fb = { now: 0, listeners: {}, subs: [], unsubs: [], updates: [], onUpdate: null, data: {}, gets: [], modals: [] });
const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
const STUBS = {
  'firebase/database': `
    const FB = globalThis.__fb;
    export const ref = (_db, path) => ({ path });
    export const serverTimestamp = () => '__ts';
    export const increment = (n) => ({ inc: n });
    export const orderByChild = (k) => ({ order: k });
    export const limitToLast = (n) => ({ limit: n });
    export const query = (r, ...c) => ({ path: r.path, c });
    export const onValue = (r, cb) => { FB.listeners[r.path] = cb; FB.subs.push(r.path); return () => { FB.unsubs.push(r.path); if (FB.listeners[r.path] === cb) delete FB.listeners[r.path]; }; };
    export const update = async (_r, map) => { FB.updates.push(map); if (FB.onUpdate) await FB.onUpdate(map); };
    export const get = async (q) => {
      FB.gets.push(q.path);
      const v = FB.data[q.path] ?? null;
      const lim = q.c?.find((x) => 'limit' in x)?.limit;
      const rows = lim && v ? Object.entries(v).sort((a, b) => a[1].t - b[1].t).slice(-lim) : null;
      return { val: () => v, forEach: (cb) => { for (const [key, x] of rows ?? []) cb({ key, val: () => x }); } };
    };`,
  '../firebase/app': 'export const db = {};',
  '../firebase/db': `
    const FB = globalThis.__fb;
    export const serverNow = () => FB.now;
    export const serverTimeReady = async () => {};`,
  // 넣기 창(christmasui.ts) 시험용 가짜 DOM: 속성·자식·onclick 만 흉내 낸다
  '../shared/util': `
    export function el(tag, attrs = {}, children = []) {
      const e = { tag, className: attrs.class ?? '', textContent: attrs.text ?? '', value: attrs.value ?? '', max: attrs.max ?? '', disabled: false, onclick: null, onkeydown: null, children: [],
        append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; } };
      e.append(...children);
      return e;
    }`,
  './ui': `
    const FB = globalThis.__fb;
    export function modal(title, body, actions, wide, onClose) {
      const m = { title, body, actions, closed: false, root: { append() {} }, close() { if (m.closed) return; m.closed = true; onClose?.(); } };
      FB.modals.push(m);
      return m;
    }
    export const withCloseX = () => {};`,
};
registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return stub(STUBS[spec]);
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, ctx);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});

const C = await import('../src/shared/christmas.ts');
const { ChristmasMgr, dropChristmasMaterial } = await import('../src/game/christmas.ts');
const { treeSpotProblem } = await import('../src/game/christmas.ts');
const { openChristmasPanel } = await import('../src/game/christmasui.ts');
const M = await import('../src/game/map.ts');
const MAPS = { main: M.buildDefaultMap(), 'portal-garden': M.buildPortalGarden(), 'gold-mine': M.buildGoldMine(), winter: M.buildWinterMap() };

const S = C.CHRISTMAS_SEASONS[0];
const T0 = S.startsAt + 5 * 86_400_000;
const INV = `christmas/${S.id}/inv/me`;
const reset = (now = T0) => { Object.assign(FB, { now, listeners: {}, subs: [], unsubs: [], updates: [], onUpdate: null, data: {}, gets: [], modals: [] }); };
const made = [];
afterEach(() => { for (const m of made.splice(0)) m.stop(); mock.timers.reset(); }); // 시즌 경계 타이머가 남지 않게
const emit = (path, val) => FB.listeners[path]({ val: () => val });

// ---- 순수 규칙 ----
test('트리 단계: 500·1500·3000·6000·10000 합계에서 오르고 10000 을 넘어도 모양은 5단계, 표시는 10000 에서 멈춘다', () => {
  const at = [[0, 0], [499, 0], [500, 1], [1499, 1], [1500, 2], [2999, 2], [3000, 3], [5999, 3], [6000, 4], [9999, 4], [10000, 5], [50000, 5]];
  for (const [total, stage] of at) assert.equal(C.treeStage(total), stage, `total ${total}`);
  assert.deepEqual(C.treeProgress(1200), { stage: 1, shown: 1200, cap: 10000, next: 1500 });
  assert.deepEqual(C.treeProgress(15000), { stage: 5, shown: 10000, cap: 10000, next: null });
  assert.deepEqual(C.treeFeatures(0), []);
  assert.equal(C.treeFeatures(3).length, 3);
  assert.equal(C.treeFeatures(9).length, 5);
});

test('rollMaterial: 15% 경계(0.15 는 꽝)와 세 재료 균등 분할, 꽝이면 두 번째 난수를 쓰지 않는다', () => {
  const seq = (...v) => { let i = 0; const f = () => v[i++]; f.calls = () => i; return f; };
  assert.equal(C.rollMaterial(seq(0.15)), null);
  assert.equal(C.rollMaterial(seq(0.999)), null);
  const miss = seq(0.5, 0.1); C.rollMaterial(miss); assert.equal(miss.calls(), 1);
  assert.equal(C.rollMaterial(seq(0.1499, 0)), 'lights');
  assert.equal(C.rollMaterial(seq(0, 0.3333)), 'lights');
  assert.equal(C.rollMaterial(seq(0, 0.3334)), 'bells');
  assert.equal(C.rollMaterial(seq(0, 0.6666)), 'bells');
  assert.equal(C.rollMaterial(seq(0, 0.6667)), 'ribbon');
  assert.equal(C.rollMaterial(seq(0, 0.9999999)), 'ribbon');
});

test('rollMaterial: 많이 굴리면 약 15% 가 나오고 세 재료가 고르게 나뉜다', () => {
  let s = 12345;
  const rand = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const n = 30000, got = { lights: 0, bells: 0, ribbon: 0 };
  let hit = 0;
  for (let i = 0; i < n; i++) { const m = C.rollMaterial(rand); if (m) { hit++; got[m]++; } }
  assert.ok(Math.abs(hit / n - 0.15) < 0.01, `hit ${hit / n}`);
  for (const k of Object.keys(got)) assert.ok(Math.abs(got[k] / hit - 1 / 3) < 0.04, `${k} ${got[k] / hit}`);
});

test('시즌: 시작은 포함·끝은 미포함, 밖이면 null', () => {
  assert.equal(C.seasonAt(S.startsAt - 1), null);
  assert.equal(C.seasonAt(S.startsAt)?.id, S.id);
  assert.equal(C.seasonAt(S.endsAt - 1)?.id, S.id);
  assert.equal(C.seasonAt(S.endsAt), null);
  assert.equal(S.startsAt, Date.parse('2026-12-01T00:00:00+09:00'));
  assert.equal(S.endsAt, Date.parse('2026-12-26T00:00:00+09:00')); // 12/25 까지 (조명·캐롤·한정 판매와 같은 기간)
});

test('nextSeasonEdge: 지금 이후 처음 오는 시작·끝 시각, 더 없으면 null', () => {
  assert.equal(C.nextSeasonEdge(S.startsAt - 5), S.startsAt);
  assert.equal(C.nextSeasonEdge(S.startsAt), S.endsAt);
  assert.equal(C.nextSeasonEdge(S.endsAt - 1), S.endsAt);
  assert.equal(C.nextSeasonEdge(S.endsAt), null);
});

test('checkDeposit: 1 이상 정수이고 가진 만큼만, 알 수 없는 재료·NaN 은 거절', () => {
  const inv = { l: 5, b: 0, r: 2 };
  assert.equal(C.checkDeposit(inv, 'lights', 5), null);
  assert.equal(C.checkDeposit(inv, 'ribbon', 1), null);
  for (const bad of [0, -1, 1.5, NaN, Infinity, '2', null, undefined]) assert.notEqual(C.checkDeposit(inv, 'lights', bad), null, String(bad));
  assert.notEqual(C.checkDeposit(inv, 'lights', 6), null);
  assert.notEqual(C.checkDeposit(inv, 'bells', 1), null);
  assert.notEqual(C.checkDeposit(inv, 'gold', 1), null);
});

test('christmasUserPaths: 개인정보 경로(내 재료·맵별 기여 칸)만, 맵 합계는 포함하지 않는다', () => {
  const p = C.christmasUserPaths('u1');
  assert.ok(p.includes(`christmas/${S.id}/inv/u1`));
  for (const m of ['main', 'portal-garden', 'gold-mine', 'winter']) assert.ok(p.includes(`christmas/${S.id}/contrib/${m}/u1`), m);
  assert.equal(p.length, 5);
  assert.ok(p.every((x) => x.endsWith('/u1')));
});

test('트리 자리: 네 맵 모두 빈 평지 한 칸이고 포탈·표지판·금덩어리·연못·빙판·시작 자리와 겹치지 않는다', () => {
  const maps = { main: M.buildDefaultMap(), 'portal-garden': M.buildPortalGarden(), 'gold-mine': M.buildGoldMine(), winter: M.buildWinterMap() };
  assert.deepEqual(Object.keys(maps).sort(), [...C.CHRISTMAS_MAP_IDS].sort());
  assert.deepEqual(C.treeSpot('winter'), { x: 18, y: 10 });
  for (const [id, m] of Object.entries(maps)) {
    const { x, y } = C.treeSpot(id);
    assert.ok(M.isWalkable(m, x, y), `${id} 걸을 수 있는 칸`);
    assert.equal(M.objectAt(m, x, y), 0, `${id} 물건 없음`);
    const g = M.groundAt(m, x, y);
    assert.ok(![M.G.WATER, M.G.SAND, M.G_GOLD, M.G_ICE, M.G_ICE_HOLE].includes(g), `${id} 연못·모래·금·빙판 아님`);
    assert.notDeepEqual({ x, y }, m.spawn, `${id} 시작 자리`);
    assert.equal(treeSpotProblem(m, id), null, `${id} 로드 시 검사 통과`);
    for (const z of m.zones.filter((z) => z.kind !== 'label')) assert.ok(!M.nearZone(z, x, y, 1), `${id} ${z.id} 옆이 아님`);
  }
});

test('로드 시 트리 자리 검사: 물건·걸을 수 없는 칸·물·빙판·시설 옆·도착 자리·트리 없는 맵은 모두 거절한다', () => {
  const at = (m, x, y) => y * m.w + x;
  const winter = () => M.buildWinterMap();
  let m = winter(); m.objects[at(m, 18, 10)] = M.O.TREE;
  assert.notEqual(treeSpotProblem(m, 'winter'), null, '물건');
  m = winter(); m.ground[at(m, 18, 10)] = M.G.WATER;
  assert.notEqual(treeSpotProblem(m, 'winter'), null, '물');
  m = winter(); m.ground[at(m, 18, 10)] = M.G_ICE_HOLE;
  assert.notEqual(treeSpotProblem(m, 'winter'), null, '빙판 구멍');
  m = winter(); m.zones.push({ id: 'p', kind: 'portal', x: 19, y: 10, w: 2, h: 1, targetMap: 'main' });
  assert.notEqual(treeSpotProblem(m, 'winter'), null, '포탈 바로 옆');
  m = winter(); m.zones.push({ id: 'b', kind: 'board', x: 18, y: 10, w: 1, h: 1 });
  assert.notEqual(treeSpotProblem(m, 'winter'), null, '표지판 위');
  m = winter(); m.zones.push({ id: 'l', kind: 'label', x: 15, y: 8, w: 8, h: 6, label: '이름표' });
  assert.equal(treeSpotProblem(m, 'winter'), null, '이름표(label)는 시설이 아니다');
  assert.notEqual(treeSpotProblem(winter(), 'winter', [{ x: 18, y: 10 }]), null, '도착 자리');
  assert.equal(treeSpotProblem(winter(), 'winter', [{ x: 18, y: 11 }]), null);
  m = winter(); m.spawn = { x: 18, y: 10 };
  assert.notEqual(treeSpotProblem(m, 'winter'), null, '시작 자리');
  assert.notEqual(treeSpotProblem(winter(), 'custom1'), null, '트리 자리가 없는 맵');
  // 라이브 기본 맵(main)이 편집돼 그 칸이 막혀 있어도: 맵 id 는 main 이고 검사에서 걸러진다
  m = M.buildDefaultMap(); m.objects[at(m, 32, 20)] = M.O.BENCH;
  assert.notEqual(treeSpotProblem(m, 'main'), null);
});

test('도착·시작 자리: 목적지 맵과 서버 시각으로 정한다 (시즌 중에는 트리 칸에 내려놓지 않고, 시즌 밖·트리를 못 두는 맵에서는 그 칸을 그대로 쓴다)', async () => {
  const { treeTaken } = await import('../src/game/christmas.ts');
  const { arrivalTile } = await import('../src/game/portal.ts');
  const IN = S.startsAt + 86_400_000, OUT = S.endsAt + 1;
  for (const [id, m] of Object.entries(MAPS)) {
    const spot = C.treeSpot(id);
    const land = (map, mapId, now) => arrivalTile(map, spot, treeTaken(map, mapId, now));
    const inSeason = land(m, id, IN);
    assert.ok(inSeason, `${id} 도착 칸이 있다`);
    assert.notDeepEqual(inSeason, spot, `${id} 시즌 중에는 트리 칸이 아니다`);
    assert.ok(Math.abs(inSeason.x - spot.x) <= 1 && Math.abs(inSeason.y - spot.y) <= 1, `${id} 가까운 빈 칸`);
    assert.deepEqual(land(m, id, OUT), spot, `${id} 시즌 밖에는 그 칸을 쓴다`);
    assert.deepEqual(land(m, 'custom1', IN), spot, `${id} 트리 자리가 없는 맵 id`);
    const noTree = structuredClone(m); noTree.spawn = { ...spot };
    assert.deepEqual(land(noTree, id, IN), spot, `${id} 트리를 둘 수 없는 맵(시작 자리와 겹침)에는 트리가 없다`);
  }
});

test('트리 칸은 막히고 옆 1칸(대각선 포함)에서만 닿는다', () => {
  assert.equal(C.treeBlocks('winter', 18, 10), true);
  assert.equal(C.treeBlocks('winter', 18, 11), false);
  assert.equal(C.treeBlocks('custom1', 18, 10), false);
  assert.equal(C.nearTree('winter', 19, 11), true);
  assert.equal(C.nearTree('winter', 20, 10), false);
  assert.equal(C.nearTree('custom1', 18, 10), false);
});

// ---- 낚시 훅 ----
const seq = (...v) => { let i = 0; const f = () => v[i++]; f.calls = () => i; return f; };

test('낚시 훅: 꽝은 난수도 쓰지 않고 쓰기도 없다', async () => {
  reset();
  const r = seq(0);
  assert.equal(await dropChristmasMaterial('me', true, r), null);
  assert.equal(r.calls(), 0);
  assert.equal(FB.updates.length, 0);
});

test('낚시 훅: 시즌 밖(시작 전·끝난 뒤)에는 굴리지도 쓰지도 않는다', async () => {
  for (const now of [S.startsAt - 1, S.endsAt]) {
    reset(now);
    const r = seq(0, 0);
    assert.equal(await dropChristmasMaterial('me', false, r), null);
    assert.equal(r.calls(), 0);
    assert.equal(FB.updates.length, 0);
  }
});

test('낚시 훅: 안 걸리면 쓰기 없음, 걸리면 내 보관함 한 칸 +1 과 획득 시각을 쓰기 한 번에', async () => {
  reset();
  const miss = seq(0.15);
  assert.equal(await dropChristmasMaterial('me', false, miss), null);
  assert.equal(miss.calls(), 1);
  assert.equal(FB.updates.length, 0);
  assert.equal(await dropChristmasMaterial('me', false, seq(0.1499, 0.7)), 'ribbon');
  assert.deepEqual(FB.updates, [{ [`${INV}/r`]: { inc: 1 }, [`${INV}/at`]: '__ts' }]);
});

test('낚시 훅: 쓰기가 실패하면 받은 것으로 치지 않고 다시 보내지도 않는다', async () => {
  reset();
  FB.onUpdate = async () => { throw new Error('PERMISSION_DENIED'); };
  const warn = console.warn; console.warn = () => {};
  try { assert.equal(await dropChristmasMaterial('me', false, seq(0, 0)), null); } finally { console.warn = warn; }
  assert.equal(FB.updates.length, 1);
});

// ---- 관리자(월드)용 매니저 ----
async function make(over = {}) {
  const log = { toasts: [], inputs: [], panels: [] };
  let n = 0;
  const mgr = new ChristmasMgr({
    uid: 'me', nick: () => '마와', toast: (m) => log.toasts.push(m), setInput: (on) => log.inputs.push(on), newOp: () => `op${++n}`,
    openPanel: (api, onClose) => {
      const h = { refreshes: 0, closed: false, close() { if (h.closed) return; h.closed = true; onClose(); }, refresh() { h.refreshes++; } };
      log.panels.push({ api, h });
      return h;
    },
    ...over,
  });
  made.push(mgr);
  return { mgr, log };
}
const TREE = (map) => `christmas/${S.id}/tree/${map}`;
const CONTRIB = (map) => `christmas/${S.id}/contrib/${map}/me`;
async function ready(map = 'winter', inv = { l: 5, b: 5, r: 5 }, tree = {}) {
  reset();
  const t = await make();
  await t.mgr.start();
  t.mgr.enterMap(map, MAPS[map]);
  emit(INV, inv);
  emit(TREE(map), tree);
  return t;
}

test('매니저: 시즌 밖이면 아무것도 구독하지 않고 넣기도 거절한다', async () => {
  for (const now of [S.startsAt - 1, S.endsAt]) {
    reset(now);
    const { mgr } = await make();
    await mgr.start();
    mgr.enterMap('winter', MAPS.winter);
    assert.deepEqual(FB.subs, []);
    assert.equal(mgr.view(), null);
    assert.equal(mgr.interact(18, 9), false);
    assert.equal(typeof (await mgr.deposit('lights', 1)), 'string');
    assert.equal(FB.updates.length, 0);
  }
});

test('매니저: 구독은 내 재료 칸 하나와 지금 맵의 트리 칸 하나뿐이고, 맵을 옮기면 옛것을 거둔다 (트리 없는 맵은 구독 없음)', async () => {
  reset();
  const { mgr } = await make();
  mgr.enterMap('winter', MAPS.winter); // start 보다 먼저 알려도 된다
  await mgr.start();
  assert.deepEqual(FB.subs, [INV, TREE('winter')]);
  mgr.enterMap('portal-garden', MAPS['portal-garden']);
  assert.deepEqual(FB.unsubs, [TREE('winter')]);
  assert.deepEqual(FB.subs, [INV, TREE('winter'), TREE('portal-garden')]);
  mgr.enterMap('custom1', MAPS.main);
  assert.deepEqual(FB.unsubs, [TREE('winter'), TREE('portal-garden')]);
  assert.equal(FB.subs.length, 3);
  assert.equal(mgr.view(), null);
  mgr.stop();
  assert.deepEqual(FB.unsubs.slice(2), [INV]);
  assert.equal(Object.keys(FB.listeners).length, 0);
});

test('매니저: view 는 맵 자리·단계·합계를 주고, 10000 을 넘어도 5단계에 표시는 10000', async () => {
  const { mgr } = await ready('winter', {}, { l: 400, b: 100, r: 0 });
  let v = mgr.view();
  assert.equal(v.x, 18); assert.equal(v.y, 10);
  assert.equal(v.stage, 1); assert.equal(v.total, 500); assert.equal(v.next, 1500);
  assert.deepEqual(v.features, ['lights']);
  assert.equal(mgr.view(), v, '바뀌지 않으면 같은 객체');
  emit(TREE('winter'), { l: 6000, b: 5000, r: 4000 });
  v = mgr.view();
  assert.equal(v.stage, 5); assert.equal(v.total, 15000); assert.equal(v.shown, 10000); assert.equal(v.next, null);
});

test('매니저: 단계가 오를 때만 알리고 처음 받은 값·맵 이동 직후 첫 값은 알리지 않는다', async () => {
  const { mgr, log } = await ready('winter', {}, { l: 3000 });
  assert.deepEqual(log.toasts, []);
  emit(TREE('winter'), { l: 3100 });
  assert.deepEqual(log.toasts, []);
  emit(TREE('winter'), { l: 6000 });
  assert.equal(log.toasts.length, 1);
  emit(TREE('winter'), { l: 6200 });
  assert.equal(log.toasts.length, 1);
  mgr.enterMap('portal-garden', MAPS['portal-garden']);
  emit(TREE('portal-garden'), { l: 10000 });
  assert.equal(log.toasts.length, 1);
});

test('매니저: F 는 트리 옆에서만 창을 열고 한 번에 하나만, 창이 떠 있는 동안 입력을 끈다', async () => {
  const { mgr, log } = await ready();
  assert.equal(mgr.interact(20, 10), false);
  assert.equal(log.panels.length, 0);
  assert.equal(mgr.interact(19, 11), true);
  assert.equal(mgr.interact(17, 9), true);
  assert.equal(log.panels.length, 1);
  assert.deepEqual(log.inputs, [false]);
  log.panels[0].h.close();
  assert.deepEqual(log.inputs, [false, true]);
  assert.equal(mgr.interact(17, 9), true);
  assert.equal(log.panels.length, 2);
  mgr.enterMap('portal-garden', MAPS['portal-garden']); // 맵을 옮기면 창이 닫힌다
  assert.equal(log.panels[1].h.closed, true);
  assert.deepEqual(log.inputs, [false, true, false, true]);
});

test('매니저: 트리 정보가 아직 안 왔으면 창 대신 안내만 한다', async () => {
  reset();
  const { mgr, log } = await make();
  await mgr.start();
  mgr.enterMap('winter', MAPS.winter);
  assert.equal(mgr.interact(17, 9), true);
  assert.equal(log.panels.length, 0);
  assert.equal(log.toasts.length, 1);
});

test('넣기: 내 재료 −n · 맵 합계 +n · 내 기여 +n 이 쓰기 한 번에 나가고 작업 번호가 붙는다', async () => {
  const { mgr } = await ready();
  assert.equal(await mgr.deposit('bells', 3), null);
  assert.equal(FB.updates.length, 1);
  assert.deepEqual(FB.updates[0], {
    [`${INV}/b`]: { inc: -3 },
    [`${INV}/dm`]: 'winter',
    [`${INV}/dk`]: 'b',
    [`${TREE('winter')}/b`]: { inc: 3 },
    [`${CONTRIB('winter')}/n`]: '마와',
    [`${CONTRIB('winter')}/b`]: { inc: 3 },
    [`${CONTRIB('winter')}/t`]: { inc: 3 },
    [`${CONTRIB('winter')}/o`]: 'op1',
    [`${CONTRIB('winter')}/at`]: '__ts',
  });
});

test('넣기: 잘못된 개수·재료·보유 초과는 쓰기 없이 거절하고, 다른 맵에서는 그 맵 경로로 나간다', async () => {
  const { mgr } = await ready('portal-garden', { l: 2, b: 0, r: 0 });
  for (const [mat, n] of [['lights', 0], ['lights', 1.5], ['lights', 3], ['bells', 1], ['gold', 1]]) assert.equal(typeof (await mgr.deposit(mat, n)), 'string', `${mat} ${n}`);
  assert.equal(FB.updates.length, 0);
  assert.equal(await mgr.deposit('lights', 2), null);
  assert.ok(`${TREE('portal-garden')}/l` in FB.updates[0]);
});

test('넣기: 처리 중에 또 눌러도 한 번만 나가고, 끝나면 다시 넣을 수 있다 (새 작업 번호)', async () => {
  const { mgr } = await ready();
  let release;
  FB.onUpdate = () => new Promise((r) => { release = r; });
  const first = mgr.deposit('lights', 1);
  assert.equal(typeof (await mgr.deposit('lights', 1)), 'string');
  assert.equal(FB.updates.length, 1);
  FB.onUpdate = null;
  release();
  assert.equal(await first, null);
  assert.equal(await mgr.deposit('lights', 1), null);
  assert.equal(FB.updates.length, 2);
  assert.equal(FB.updates[1][`${CONTRIB('winter')}/o`], 'op2');
});

test('넣기: 거절당하면 실패 문구를 주고 풀어 준다. 에러로 돌아왔어도 서버에 같은 작업 번호가 있으면 성공으로 본다 (이중 지급 없음)', async () => {
  const { mgr } = await ready();
  FB.onUpdate = async () => { throw new Error('PERMISSION_DENIED'); };
  FB.data[CONTRIB('winter')] = { o: 'old' };
  assert.equal(typeof (await mgr.deposit('lights', 1)), 'string');
  assert.deepEqual(FB.gets, [CONTRIB('winter')]);
  FB.data[CONTRIB('winter')] = { o: 'op2' }; // 두 번째 요청의 번호
  assert.equal(await mgr.deposit('lights', 1), null);
  assert.equal(FB.updates.length, 2);
});

test('넣기: 10000 을 넘긴 뒤에도 기록은 계속 쌓인다', async () => {
  const { mgr } = await ready('winter', { l: 9, b: 0, r: 0 }, { l: 10000 });
  assert.equal(mgr.view().stage, 5);
  assert.equal(await mgr.deposit('lights', 9), null);
  assert.deepEqual(FB.updates[0][`${TREE('winter')}/l`], { inc: 9 });
  assert.deepEqual(FB.updates[0][`${CONTRIB('winter')}/t`], { inc: 9 });
});

test('끝난 시즌은 바뀌지 않는다: 켜 둔 탭도 끝나면 넣기·재료 얻기가 막히고 트리가 사라진다', async () => {
  const { mgr } = await ready();
  FB.now = S.endsAt;
  assert.equal(mgr.view(), null);
  assert.equal(mgr.interact(17, 9), false);
  assert.equal(typeof (await mgr.deposit('lights', 1)), 'string');
  assert.equal(await dropChristmasMaterial('me', false, seq(0, 0)), null);
  assert.equal(FB.updates.length, 0);
});

test('기여 현황: 내 기록과 상위 5명(많이 낸 순)을 한 번에 읽는다', async () => {
  const { mgr } = await ready();
  FB.data[CONTRIB('winter')] = { n: '마와', l: 2, b: 1, r: 0, t: 3 };
  FB.data[`christmas/${S.id}/contrib/winter`] = {
    a: { n: '가', t: 3 }, b: { n: '나', t: 30 }, c: { n: '다', t: 10 }, d: { n: '라', t: 1 }, e: { n: '마', t: 7 }, f: { n: '바', t: 20 },
  };
  const board = await mgr.loadBoard();
  assert.deepEqual(board.top.map((r) => [r.n, r.t]), [['나', 30], ['바', 20], ['다', 10], ['마', 7], ['가', 3]]);
  assert.deepEqual(board.mine, { l: 2, b: 1, r: 0, t: 3 });
  assert.equal(FB.gets.length, 2);
});

// ---- 열어 둔 탭이 새로고침 없이 시즌을 넘나든다 ----
test('시즌 시작 전에 켜 둔 탭: 시작 시각이 지나고 처음 부르는 view 가 시즌에 들어가 구독하고 알린다', async () => {
  reset(S.startsAt - 1000);
  const { mgr, log } = await make();
  await mgr.start();
  mgr.enterMap('winter', MAPS.winter);
  assert.deepEqual(FB.subs, []);
  assert.equal(mgr.view(), null);
  assert.equal(log.toasts.length, 0);
  FB.now = S.startsAt;
  assert.equal(mgr.view() !== null, true);
  assert.deepEqual(FB.subs, [INV, TREE('winter')]);
  assert.equal(log.toasts.length, 1);
  emit(INV, { l: 1 });
  emit(TREE('winter'), { l: 3 });
  assert.equal(mgr.inventory().l, 1);
  assert.equal(await mgr.deposit('lights', 1), null);
  assert.ok(`${INV}/l` in FB.updates[0]);
});

test('타이머: 프레임이 없어도 시작 시각에 들어가고, 끝 시각에 나오며 (먼 시각은 나눠 기다린다) 구독을 거둔다', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  reset(S.startsAt - 1000);
  const { mgr, log } = await make();
  await mgr.start();
  mgr.enterMap('winter', MAPS.winter);
  assert.deepEqual(FB.subs, []);
  FB.now = S.startsAt;
  mock.timers.tick(1001);
  assert.deepEqual(FB.subs, [INV, TREE('winter')]);
  assert.equal(log.toasts.length, 1);
  mock.timers.tick(2 ** 31 - 1); // 아직 끝 전: 같은 시즌이라 아무 일 없고 다음 타이머만 건다
  assert.equal(FB.unsubs.length, 0);
  FB.now = S.endsAt;
  mock.timers.tick(2 ** 31 - 1);
  assert.deepEqual(FB.unsubs.sort(), [INV, TREE('winter')].sort());
  assert.equal(log.toasts.length, 2);
  assert.equal(Object.keys(FB.listeners).length, 0);
});

test('시즌이 끝나면 열린 창이 닫히고 입력이 돌아오며, 그 뒤로 어떤 쓰기도 나가지 않는다', async () => {
  const { mgr, log } = await ready();
  assert.equal(mgr.interact(17, 9), true);
  assert.deepEqual(log.inputs, [false]);
  FB.now = S.endsAt;
  assert.equal(mgr.view(), null);
  assert.equal(log.panels[0].h.closed, true);
  assert.deepEqual(log.inputs, [false, true]);
  assert.equal(typeof (await mgr.deposit('lights', 1)), 'string');
  assert.equal(await dropChristmasMaterial('me', false, seq(0, 0)), null);
  assert.equal(FB.updates.length, 0);
  assert.deepEqual(mgr.inventory(), { l: 0, b: 0, r: 0 });
});

test('실제 창을 연 채 시즌 끝 시각에 재료·트리 구독 콜백이 오면 예외 없이 창이 닫히고 입력이 돌아온다', async () => {
  for (const [path, val] of [[INV, { l: 6 }], [TREE('winter'), { l: 70 }]]) {
    reset();
    const log = { inputs: [] };
    const { mgr } = await make({ setInput: (on) => log.inputs.push(on), openPanel: (api, onClose) => openChristmasPanel(api, onClose) });
    await mgr.start();
    mgr.enterMap('winter', MAPS.winter);
    emit(INV, { l: 5 });
    emit(TREE('winter'), { l: 40 });
    assert.equal(mgr.interact(17, 9), true);
    const modal = FB.modals.at(-1);
    assert.equal(modal.closed, false);
    FB.now = S.endsAt; // 구독 콜백이 시즌 경계를 넘어서 도착한다 (아직 sync 가 돌기 전)
    assert.doesNotThrow(() => emit(path, val), path);
    assert.equal(modal.closed, true);
    assert.deepEqual(log.inputs, [false, true]);
    assert.equal(mgr.view(), null);
    assert.equal(FB.updates.length, 0);
  }
});

test('시즌 경계 직전(끝 −1ms)에는 아직 그 시즌 경로로 쓰고, 끝 시각부터는 쓰지 않는다', async () => {
  const { mgr } = await ready();
  FB.now = S.endsAt - 1;
  assert.equal(await mgr.deposit('lights', 1), null);
  assert.ok(Object.keys(FB.updates[0]).every((k) => k.startsWith(`christmas/${S.id}/`)));
  FB.now = S.endsAt;
  assert.equal(typeof (await mgr.deposit('lights', 1)), 'string');
  assert.equal(FB.updates.length, 1);
});

test('로드 시 검사에서 걸러진 맵(편집으로 막힌 기본 맵)에는 트리가 없고 구독·막힘·창이 모두 없다', async () => {
  reset();
  const { mgr, log } = await make();
  await mgr.start();
  const bad = M.buildDefaultMap();
  bad.objects[20 * bad.w + 32] = M.O.BENCH;
  const warn = console.warn; console.warn = () => {};
  try { mgr.enterMap('main', bad); } finally { console.warn = warn; }
  assert.deepEqual(FB.subs, [INV]);
  assert.equal(mgr.view(), null);
  assert.equal(mgr.blocks(32, 20), false);
  assert.equal(mgr.near(32, 19), false);
  assert.equal(mgr.interact(32, 19), false);
  assert.equal(typeof mgr.spotProblem(), 'string');
  assert.equal(typeof (await mgr.deposit('lights', 1)), 'string');
  assert.equal(log.panels.length, 0);
  mgr.enterMap('main', MAPS.main); // 멀쩡한 맵이면 선다
  assert.equal(mgr.spotProblem(), null);
  assert.equal(mgr.blocks(32, 20), true);
  assert.equal(mgr.blocks(32, 21), false);
  assert.deepEqual(FB.subs, [INV, TREE('main')]);
});

// ---- 넣기 창 (가짜 DOM) ----
const walk = (n, f) => { f(n); for (const c of n.children ?? []) if (c && typeof c === 'object') walk(c, f); };
const collect = (n, pred) => { const out = []; walk(n, (x) => { if (pred(x)) out.push(x); }); return out; };
const textsOf = (n) => collect(n, (x) => x.textContent).map((x) => x.textContent);
const flush = () => new Promise((r) => setImmediate(r));
function fakeApi(inv, over = {}) {
  const api = {
    calls: [], err: null, hold: null,
    st: { view: { mapId: 'winter', x: 18, y: 10, stage: 1, total: 600, shown: 600, cap: 10000, next: 1500, mats: { l: 300, b: 200, r: 100 }, features: ['lights'], ...over }, inv, busy: false },
    state() { return this.st; },
    async deposit(mat, count) { this.calls.push([mat, count]); if (this.hold) await this.hold; return this.err; },
    async loadBoard() { return { mine: { l: 1, b: 0, r: 0, t: 1 }, top: [{ uid: 'a', n: '가', t: 9 }, { uid: 'b', n: '나', t: 4 }] }; },
  };
  return api;
}
function openUi(api) {
  let closes = 0;
  const h = openChristmasPanel(api, () => closes++);
  const m = FB.modals.at(-1);
  const btn = (label) => collect(m.body, (x) => x.tag === 'button' && x.textContent.includes(label))[0];
  return { h, m, btn, input: collect(m.body, (x) => x.tag === 'input')[0], closes: () => closes };
}

test('넣기 창: 진행도·단계 문구·맵 합계·내 재료 개수를 보여 주고 기여 현황은 불러온 뒤에 채운다', async () => {
  reset();
  const { m } = openUi(fakeApi({ l: 2, b: 0, r: 1 }));
  const t = textsOf(m.body).join('|');
  assert.ok(t.includes('전구 줄에 불이 들어왔어요'));
  assert.ok(t.includes('모인 재료 600 / 10000 ·'));
  assert.ok(t.includes('다음 단계까지 900개'));
  assert.ok(t.includes('💡 300'));
  assert.ok(t.includes('전구 ×2') && t.includes('방울 ×0') && t.includes('리본 ×1'));
  assert.ok(!t.includes('내가 단 재료'));
  await flush();
  const after = textsOf(m.body).join('|');
  assert.ok(after.includes('내가 단 재료: 1개'));
  assert.ok(after.includes('1. 가 — 9개') && after.includes('2. 나 — 4개'));
});

test('넣기 창: 완성된 트리는 10000 에서 멈춘 표시와 넘친 개수를 보여 준다', () => {
  reset();
  const { m } = openUi(fakeApi({ l: 1, b: 0, r: 0 }, { stage: 5, total: 12500, shown: 10000, next: null }));
  const t = textsOf(m.body).join('|');
  assert.ok(t.includes('트리가 완성됐어요'));
  assert.ok(t.includes('모인 재료 10000 / 10000 ·'));
  assert.ok(t.includes('2500개 더 모였어요'));
});

test('넣기 창: 가진 재료가 있는 첫 종류를 고르고, 개수를 정해 누르면 그 재료·개수로 한 번 넣고 결과 문구를 보인다', async () => {
  reset();
  const api = fakeApi({ l: 0, b: 3, r: 0 });
  const { btn, input, m } = openUi(api);
  assert.equal(btn('장식 달기').disabled, false);
  assert.ok(btn('방울').className.includes('primary'));
  btn('전부').onclick();
  assert.equal(input.value, '3');
  btn('장식 달기').onclick();
  await flush();
  assert.deepEqual(api.calls, [['bells', 3]]);
  assert.ok(textsOf(m.body).includes('🔔 방울 3개를 달았어요!'));
  assert.equal(input.value, '1');
});

test('넣기 창: 실패하면 안내 문구를 보이고 입력한 개수는 그대로 둔다. 가진 게 없으면 달기 버튼이 꺼진다', async () => {
  reset();
  const api = fakeApi({ l: 4, b: 0, r: 0 });
  api.err = '가지고 있는 재료가 모자라요.';
  const { btn, input, m, h } = openUi(api);
  input.value = '2';
  btn('장식 달기').onclick();
  await flush();
  assert.ok(textsOf(m.body).includes('가지고 있는 재료가 모자라요.'));
  assert.equal(input.value, '2');
  btn('방울').onclick(); // 방울은 0개
  assert.equal(btn('장식 달기').disabled, true);
  api.st.inv = { l: 0, b: 2, r: 0 };
  h.refresh();
  assert.equal(btn('장식 달기').disabled, false);
  api.st.busy = true; // 넣는 중
  h.refresh();
  assert.equal(btn('장식 달기').disabled, true);
});

test('넣기 창: Enter 로도 넣지만 처리 중에 또 눌러도 한 번만 나간다', async () => {
  reset();
  const api = fakeApi({ l: 5, b: 0, r: 0 });
  let go; api.hold = new Promise((r) => { go = r; });
  const { input } = openUi(api);
  const ev = { key: 'Enter', stopPropagation() {}, preventDefault() {} };
  input.onkeydown(ev);
  input.onkeydown(ev);
  assert.equal(api.calls.length, 1);
  go();
  await flush();
  assert.equal(api.calls.length, 1);
});

test('넣기 창: 닫으면 onClose 가 한 번만 불리고 그 뒤 refresh 는 아무 일도 하지 않는다', () => {
  reset();
  const api = fakeApi({ l: 1, b: 0, r: 0 });
  const { h, m, closes } = openUi(api);
  m.close(); m.close();
  assert.equal(closes(), 1);
  api.st.inv = { l: 9, b: 9, r: 9 };
  assert.doesNotThrow(() => h.refresh());
});

// ---- 저장소 주인이 정한 수정 (2026-12-01. PR #6 을 합치면서) ----
test('공동 트리: 재료를 얻어도 토스트를 띄우지 않고 낚시 한 줄 소식에 덧붙인다', async () => {
  const { readFileSync } = await import('node:fs');
  const fishing = readFileSync(new URL('../src/game/fishing.ts', import.meta.url), 'utf8');
  assert.ok(fishing.includes('w.note(`${caughtNote} · ${dropTag(m)}`); w.catchLog.add(\'fish\', dropText(m));'));
  assert.equal(/dropChristmasMaterial\([^\n]*w\.toast\(/.test(fishing), false, '재료마다 토스트를 띄우지 않는다 (자동 낚시에 하루 300번꼴)');
  const C = await import('../src/shared/christmas.ts');
  assert.equal(C.dropTag('bells'), '🎄 🔔 방울 +1');
  // 기간은 조명·캐롤·한정 판매의 크리스마스 철(12/1~12/25)과 같다
  const { xmasSeason } = await import('../src/shared/season.ts');
  const S = C.CHRISTMAS_SEASONS[0];
  for (const t of [S.startsAt, S.startsAt + 86400000 * 10, S.endsAt - 1]) assert.equal(xmasSeason(t), true, new Date(t).toISOString());
  for (const t of [S.startsAt - 1, S.endsAt]) assert.equal(xmasSeason(t), false, new Date(t).toISOString());
  assert.deepEqual([...C.TREE_THRESHOLDS], [500, 1500, 3000, 6000, 10000]);
  assert.equal(C.TREE_CAP, 10000);
});
