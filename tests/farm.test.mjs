// 앞마당 농장 시험 (src/shared/farm.ts, src/game/farm.ts, 집 안 앞마당 맵, database.rules.json 의 farms 블록). 실행: node --test tests/farm.test.mjs
// 규칙은 에뮬레이터 없이도 볼 수 있게 .validate 식을 그대로 실행해 본다 (아래 simulate). 실제 허용·거부는 tests/rules-gate.test.mjs 의 "앞마당 농장" 구간(에뮬레이터)이 다시 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Firebase 대신 기록만 하는 가짜: 쓰기는 FB.updates 에 { path, upd } 로 쌓인다
const FB = (globalThis.__fbFarm = { updates: [], fail: false, now: 1_800_000_000_000 });
globalThis.window = globalThis;
const visibility = new Set();
globalThis.document = {
  hidden: false,
  addEventListener: (type, fn) => { if (type === 'visibilitychange') visibility.add(fn); },
  removeEventListener: (type, fn) => { if (type === 'visibilitychange') visibility.delete(fn); },
};
// 탭이 가려졌다/보인다: 타이머는 돌지 않고 이벤트만 온다
const setHidden = (hidden) => { globalThis.document.hidden = hidden; [...visibility].forEach((fn) => fn()); };
const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
const STUBS = {
  'firebase/database': `
    const FB = globalThis.__fbFarm;
    export const ref = (_db, path) => ({ path: path ?? '' });
    export const update = async (r, upd) => { const hold = FB.hold; if (hold) await hold; if (FB.fail) throw new Error('PERMISSION_DENIED'); FB.updates.push({ path: r.path, upd }); };
    export const onValue = () => () => {};
    export const increment = (n) => ({ inc: n });
    export const serverTimestamp = () => '__ts';`,
  '../firebase/app': 'export const db = {};',
  '../firebase/db': 'export const serverNow = () => globalThis.__fbFarm.now;',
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

const F = await import('../src/shared/farm.ts');
const { HOME_TIERS } = await import('../src/shared/home.ts');
const { KICK_SPEND_POINTS, KICK_EMOTE, kickUpdate } = await import('../src/shared/flyingkick.ts');
const { kickCoinPrice } = await import('../src/shared/shop.ts');
const { buildHomeMap, O_FARM_PLOT, HOME_EXIT_ZONE, isWalkable, objectAt, portalNear } = await import('../src/game/map.ts');
const { FarmMgr } = await import('../src/game/farm.ts');
const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8')).rules;

const NOW = 1_800_000_000_000, H = F.HOUR_MS;
const [POTATO, STRAWBERRY, LETTUCE] = [1, 2, 3].map((id) => F.cropById(id));

test('작물 표: 감자 20시간 공짜, 딸기 44시간 4P, 상추 1시간 공짜', () => {
  assert.deepEqual([POTATO.growMs / H, POTATO.needPoints, POTATO.coins, POTATO.points], [20, 0, 1600, 4]);
  assert.deepEqual([STRAWBERRY.growMs / H, STRAWBERRY.needPoints, STRAWBERRY.coins, STRAWBERRY.points], [44, 4, 2750, 2]);
  assert.deepEqual([STRAWBERRY.care.fromMs / H, STRAWBERRY.care.toMs / H, STRAWBERRY.care.coins, STRAWBERRY.care.points], [12, 36, 4500, 8]);
  assert.deepEqual([LETTUCE.growMs / H, LETTUCE.needPoints, LETTUCE.coins, LETTUCE.points], [1, 0, 400, 2]);
  assert.equal(STRAWBERRY.mastery, true);
  assert.equal(POTATO.mastery || LETTUCE.mastery, false);
  assert.deepEqual(F.harvestReward(STRAWBERRY, false), { coins: 2750, points: 2 });
  assert.deepEqual(F.harvestReward(STRAWBERRY, true), { coins: 4500, points: 8 });
  assert.deepEqual(F.harvestReward(POTATO, true), { coins: 1600, points: 4 }, '물주기는 딸기만');
});

test('밭 수: 집 단계마다 2칸 (2·4·6), 벽돌집만 확장 세 번으로 12칸까지, 확장 값은 250k·500k·1m', () => {
  assert.deepEqual(HOME_TIERS.map((t) => F.plotCount(t.tier)), [2, 4, 6]);
  assert.equal(F.plotCount(0), 0);
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => F.plotCount(3, n)), [6, 8, 10, 12, 12], '확장은 세 번까지');
  assert.deepEqual([F.plotCount(1, 3), F.plotCount(2, 3)], [2, 4], '벽돌집이 아니면 확장이 없다');
  assert.deepEqual([...F.PLOT_EXPAND_COSTS], [250000, 500000, 1000000]);
  assert.equal(F.PLOT_MAX, 12);
  assert.deepEqual([0, 1, 2, 3].map((n) => F.nextExpansion(3, { xn: n })?.cost ?? null), [250000, 500000, 1000000, null]);
  assert.deepEqual(F.nextExpansion(3, { xn: 1 }), { cost: 500000, plots: 10 });
  assert.equal(F.nextExpansion(2, null), null, '통나무집은 확장이 없다');
  assert.equal(F.expansionsOf({ xn: 99 }), 3);
  assert.equal(F.expansionsOf({ ps: 30, pa: 7 }), 0, '옛 쟁기 칸은 읽지 않는다');
  assert.deepEqual([5, 6, 7, 11].map((i) => F.plotUsable(3, { xn: 1 }, i)), [true, true, true, false], '산 자리만 쓴다');
  assert.equal(F.plotUsable(3, { xn: 3 }, 12), false);
  assert.equal(F.plotUsable(2, { xn: 3 }, 4), false);
  assert.deepEqual(F.rawPlots({ xn: 1, pl: { 6: { t: NOW } } }, 3), [0, 1, 2, 3, 4, 5, 7], '확장으로 산 밭도 갈아야 하는 밭');
  assert.deepEqual(F.rawPlots({ pl: {} }, 3), [0, 1, 2, 3, 4, 5], '확장 전에는 6칸');
});

test('밭 자리: 집 단계마다 2칸 (2·4·6), 벽돌집은 확장 자리까지 12자리가 늘 있고 앞마당 맵과 맞고 손님이 걸어서 닿는다', () => {
  for (const t of HOME_TIERS) {
    const m = buildHomeMap('h-x', t.tier, '시험');
    const spots = F.plotSpots(t.tier);
    assert.equal(spots.length, t.tier === 3 ? F.PLOT_MAX : t.tier * 2);
    assert.equal(new Set(spots.map((s) => `${s.x},${s.y}`)).size, spots.length, '자리가 겹치지 않는다');
    const door = Math.floor(m.w / 2);
    // 방에서 걸어 나가 앞마당을 지나 출입구까지 이어진다: 방 문에서 퍼져 나가 모든 밭 곁(네 방향 중 하나)에 닿는다
    const seen = new Set([`${m.spawn.x},${m.spawn.y}`]), q = [[m.spawn.x, m.spawn.y]];
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${x + dx},${y + dy}`; if (!seen.has(k) && isWalkable(m, x + dx, y + dy)) { seen.add(k); q.push([x + dx, y + dy]); } } }
    assert.ok(seen.has(`${door},${t.ih + 1}`), `${t.name}: 방 문까지 걸어갈 수 있다`);
    for (const s of spots) {
      assert.equal(objectAt(m, s.x, s.y), O_FARM_PLOT, `${t.name} ${s.i}번 밭`);
      assert.equal(isWalkable(m, s.x, s.y), false, '밭은 막혀 있다');
      assert.notEqual(s.x, door, '문 앞 길은 비어 있다');
      assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has(`${s.x + dx},${s.y + dy}`)), `${t.name} ${s.i}번 밭 곁에 설 수 있다`);
      assert.equal(F.plotAtTile(t.tier, s.x, s.y), s.i);
    }
    assert.equal(F.plotAtTile(t.tier, door, m.h - 2), -1);
    assert.equal(portalNear(m, m.spawn.x, m.spawn.y)?.id, HOME_EXIT_ZONE, '앞마당 출입구에서 F 로 나간다');
  }
  assert.equal(F.plotSpots(1)[0].y, HOME_TIERS[0].ih + 2 + 1, '앞마당은 방 바로 아래에서 시작');
});

test('밭 한 칸의 한살이: 안 간 땅 → 갈기 → 빈 밭 → 자람 → 수확 가능 → 수확하면 다시 안 간 땅. 다 자란 작물은 시들지 않는다', () => {
  assert.equal(F.plotView(null, 0, NOW).kind, 'raw');
  assert.equal(F.plotView({ pl: { 0: { t: NOW - H } } }, 0, NOW).kind, 'empty');
  const grow = { pl: { 0: { t: NOW - H, c: 1, at: NOW } } };
  const v = F.plotView(grow, 0, NOW + 5 * H);
  assert.equal(v.kind, 'growing'); assert.equal(v.leftMs, 15 * H); assert.equal(v.progress, 0.25);
  assert.equal(F.plotView(grow, 0, NOW + 20 * H).kind, 'ready');
  for (const later of [21 * H, 400 * 24 * H]) assert.equal(F.plotView(grow, 0, NOW + later).kind, 'ready', '시간이 한참 지나도 그대로');
  const done = { pl: { 0: { t: NOW - H, c: 1, at: NOW, d: NOW + 21 * H } } };
  assert.equal(F.plotView(done, 0, NOW + 22 * H).kind, 'raw', '수확한 밭은 다시 갈아야 심을 수 있다');
  assert.equal(F.plotView({ pl: { 0: { ...done.pl[0], t: NOW + 21 * H + 1000 } } }, 0, NOW + 22 * H).kind, 'empty', '다시 갈면 빈 밭');
  const again = { pl: { 0: { t: NOW + 21 * H + 1000, c: 3, at: NOW + 22 * H, d: NOW + 21 * H } } };
  assert.equal(F.plotView(again, 0, NOW + 22 * H + 10).kind, 'growing', '옛 수확 시각은 새 작물에 영향이 없다');
  assert.equal(F.plotView({ pl: { 0: { t: NOW - H, c: 7, at: NOW } } }, 0, NOW).kind, 'raw', '모르는 작물은 심은 것으로 치지 않는다');
});

test('딸기 물주기: 심고 12~36시간 사이 한 번, 준 딸기만 정성 보상', () => {
  const at = NOW, pl = (w) => ({ pl: { 0: { t: at - H, c: 2, at, ...(w === undefined ? {} : { w }) } } });
  assert.equal(F.plotView(pl(), 0, at + 11 * H).canWater, false);
  assert.equal(F.plotView(pl(), 0, at + 12 * H).canWater, true);
  assert.equal(F.plotView(pl(), 0, at + 36 * H).canWater, true);
  assert.equal(F.plotView(pl(), 0, at + 36 * H + 1).canWater, false);
  assert.equal(F.plotView(pl(at + 13 * H), 0, at + 14 * H).canWater, false, '한 번만');
  assert.equal(F.plotView(pl(at + 13 * H), 0, at + 44 * H).cared, true);
  assert.equal(F.plotView(pl(), 0, at + 44 * H).cared, false);
  assert.equal(F.plotView(pl(at + 11 * H), 0, at + 44 * H).cared, false, '창 밖의 물은 쳐 주지 않는다');
  assert.equal(F.plotView({ pl: { 0: { t: at - H, c: 1, at, w: at + 13 * H } } }, 0, at + 20 * H).cared, false, '감자는 물과 상관없다');
  const second = { pl: { 0: { t: at + 47 * H, c: 2, at: at + 50 * H, d: at + 46 * H, w: at + 20 * H } } };
  assert.equal(F.plotView(second, 0, at + 63 * H).canWater, true, '지난 딸기 때의 물은 다음 딸기에 영향이 없다');
  assert.equal(F.plotView(second, 0, at + 95 * H).cared, false);
});

test('심기 조건: 간 빈 밭만, 딸기는 숙련(수확 10번)과 필요 농사 포인트 4P', () => {
  const tilled = (extra = {}) => ({ pl: { 0: { t: NOW - H } }, ...extra });
  assert.equal(F.plantBlock(null, 0, POTATO, NOW), 'untilled');
  assert.equal(F.plantBlock(tilled(), 0, POTATO, NOW), 'ok');
  assert.equal(F.plantBlock(tilled(), 0, LETTUCE, NOW), 'ok');
  assert.equal(F.plantBlock({ pl: { 0: { t: NOW - 3 * H, c: 1, at: NOW - 2 * H, d: NOW - H } } }, 0, POTATO, NOW), 'untilled', '수확한 밭은 다시 갈아야 한다');
  assert.equal(F.plantBlock({ pl: { 0: { t: NOW - 3 * H, c: 1, at: NOW } } }, 0, LETTUCE, NOW), 'busy');
  assert.equal(F.plantBlock(tilled({ fp: 10, fh: 9 }), 0, STRAWBERRY, NOW), 'mastery');
  assert.equal(F.plantBlock(tilled({ fp: 3, fh: 10 }), 0, STRAWBERRY, NOW), 'points');
  assert.equal(F.plantBlock(tilled({ fp: 4, fh: 10 }), 0, STRAWBERRY, NOW), 'ok');
  assert.deepEqual(F.rawPlots({ pl: { 1: { t: NOW } } }, 1), [0]);
  assert.deepEqual(F.rawPlots({ pl: { 1: { t: NOW } } }, 2), [0, 2, 3]);
  assert.deepEqual(F.rawPlots({ pl: { 1: { t: NOW - 3 * H, c: 1, at: NOW - 2 * H, d: NOW - H } } }, 2), [0, 1, 2, 3], '수확한 밭도 갈아야 하는 밭');
  assert.deepEqual(F.rawPlots(null, 3), [0, 1, 2, 3, 4, 5]);
});

// ---- 규칙: .validate 식을 그대로 실행 (Firebase 규칙 식은 이 쓰임에서 JS 와 같이 읽힌다) ----
const snap = (tree, segs) => {
  const val = () => segs.reduce((n, s) => (n !== null && typeof n === 'object' && s in n ? n[s] : null), tree) ?? null;
  return { val, exists: () => val() !== null, isNumber: () => typeof val() === 'number', isString: () => typeof val() === 'string', hasChild: (p) => snap(tree, [...segs, p]).exists(), hasChildren: (ps) => ps.every((p) => snap(tree, [...segs, p]).exists()), child: (p) => snap(tree, [...segs, ...String(p).split('/')]), parent: () => snap(tree, segs.slice(0, -1)) };
};
function applyUpdate(tree, upd, now) {
  const out = structuredClone(tree);
  for (const [p, v0] of Object.entries(upd)) {
    const segs = p.split('/'); let cur = out;
    for (const s of segs.slice(0, -1)) { if (cur[s] === null || typeof cur[s] !== 'object') cur[s] = {}; cur = cur[s]; }
    const last = segs[segs.length - 1];
    const v = v0 && v0.inc !== undefined ? (typeof cur[last] === 'number' ? cur[last] : 0) + v0.inc : v0 === '__ts' ? now : v0 && typeof v0 === 'object' ? JSON.parse(JSON.stringify(v0), (_k, x) => (x === '__ts' ? now : x)) : v0;
    if (v === null) delete cur[last]; else cur[last] = v;
  }
  return out;
}
function ruleAt(path) {
  let node = rules; const vars = {};
  for (const seg of path.split('/')) {
    const wild = Object.keys(node).find((k) => k.startsWith('$'));
    if (seg in node) node = node[seg]; else if (wild) { vars[wild] = seg; node = node[wild]; } else return null;
  }
  return node['.validate'] === undefined ? null : { rule: node['.validate'], vars };
}
// 쓰기 묶음이 farms 규칙(쓴 칸마다의 .validate)을 모두 통과하는가. 지갑 칸은 지갑 규칙의 몫이라 여기서는 보지 않는다
function allowed(tree, upd, now = NOW) {
  const next = applyUpdate(tree, upd, now);
  return Object.keys(upd).filter((p) => p.startsWith('farms/') || p.startsWith('players/')).every((p) => {
    const r = ruleAt(p);
    if (!r) return true;
    const names = Object.keys(r.vars);
    return !!new Function('root', 'data', 'newData', 'now', 'auth', ...names, `return (${r.rule});`)(snap(tree, []), snap(tree, p.split('/')), snap(next, p.split('/')), now, { uid: 'me' }, ...names.map((n) => r.vars[n]));
  });
}
const world = (farm = {}, extra = {}) => ({ homes: { me: { t: 2 } }, wallet: { me: { c: 100000, e: 100000 } }, farms: { me: farm }, ...extra });
const pl = (i, k) => `farms/me/pl/${i}/${k}`;
const harvestUpd = (i, coins, points) => ({ [pl(i, 'd')]: '__ts', 'farms/me/fp': { inc: points }, 'farms/me/fh': { inc: 1 }, 'wallet/me/c': { inc: coins }, 'wallet/me/e': { inc: coins } });

test('규칙: 값이 코드 상수와 같고, 손님은 읽기만 하며, 모르는 칸은 막는다', () => {
  assert.ok(!rules.farms.$uid['.read'].includes('$uid'), '손님도 읽는다');
  assert.equal(rules.farms.$uid.$other['.validate'], false);
  assert.equal(rules.farms.$uid.pl.$i.$other['.validate'], false);
  assert.equal(rules.farms.$uid.ps, undefined, '쟁기 규칙은 없다');
  assert.equal(rules.farms.$uid.pa, undefined);
  const xn = rules.farms.$uid.xn['.validate'];
  F.PLOT_EXPAND_COSTS.forEach((c) => assert.ok(xn.includes(String(c)), `확장 값 ${c}`));
  assert.ok(xn.includes(`<= ${F.PLOT_EXPAND_COSTS.length}`));
  const tillRule = rules.farms.$uid.pl.$i.t['.validate'], waterRule = rules.farms.$uid.pl.$i.w['.validate'];
  for (const r of [tillRule, waterRule]) assert.ok(r.includes(`+ ${F.WORK_MS}`) && r.includes(`+ ${F.WORK_MAX_AGE_MS}`), '일 시간');
  assert.equal(rules.farms.$uid.j.$other['.validate'].includes('$other'), true);
  assert.equal(allowed(world(), { 'farms/me/zzz': 1 }), false);
  assert.equal(allowed(world(), { 'farms/me/ps': 5 }), false, '쟁기 칸은 새로 못 쓴다');
  assert.equal(allowed(world(), { 'farms/me/pa': 1 }), false);
});

// 쓰기 권한(.write): 쓰는 칸에서 루트까지 .write 가 하나라도 허락하면 통과 (Firebase 의 cascade). 노드 전체를 쓰는 것은 지우기만 허락된다
function chain(path) {
  let node = rules; const vars = {}, segs = path.split('/'), out = [];
  for (let n = 0; n < segs.length; n++) {
    const wild = Object.keys(node).find((k) => k.startsWith('$'));
    if (segs[n] in node) node = node[segs[n]]; else if (wild) { vars[wild] = segs[n]; node = node[wild]; } else break;
    if (node['.write'] !== undefined) out.push({ rule: node['.write'], at: segs.slice(0, n + 1), vars: { ...vars } });
  }
  return out;
}
function writable(tree, upd, uid = 'me', now = NOW) {
  const next = applyUpdate(tree, upd, now);
  return Object.keys(upd).every((p) => chain(p).some((c) => {
    const names = Object.keys(c.vars);
    return !!new Function('root', 'data', 'newData', 'now', 'auth', ...names, `return (${c.rule});`)(snap(tree, []), snap(tree, c.at), snap(next, c.at), now, { uid }, ...names.map((n) => c.vars[n]));
  }));
}

test('규칙: 쓰기는 주인만, 밭 칸·표식을 지우는 쓰기는 막고 농장 통째로 지우기(탈퇴)만 허락한다', () => {
  const grown = () => world({ fp: 3, fh: 1, ps: 2, pa: 2, pl: { 0: { t: NOW - 50 * H, c: 1, at: NOW - 30 * H, d: NOW - 10 * H, w: NOW - 20 * H, x: NOW - 30 * H } } });
  assert.equal(writable(grown(), { 'farms/me/fp': 7 }), true);
  assert.equal(writable(grown(), { 'farms/me/fp': 7 }, 'other'), false, '남의 농장');
  for (const k of ['t', 'c', 'at', 'w', 'd', 'x']) assert.equal(writable(grown(), { [pl(0, k)]: null }), false, `밭 칸 ${k} 지우기 (수확 표시를 지워 또 수확하는 길)`);
  assert.equal(writable(grown(), { 'farms/me/pl/0': null }), false, '밭 통째로 지우기');
  assert.equal(writable(grown(), { 'farms/me/pl': null }), false);
  assert.equal(writable(grown(), { 'farms/me/pl/0': { t: NOW } }), false, '밭을 다른 값으로 통째로 덮어쓰기');
  assert.equal(writable(grown(), { 'farms/me': { fp: 999 } }), false, '농장 통째로 덮어쓰기');
  assert.equal(writable(grown(), { [pl(0, 'd')]: '__ts' }), true, '칸 하나를 바꾸는 쓰기는 .validate 가 판단한다');
  assert.equal(writable(grown(), { 'farms/me': null }), true, '탈퇴: 내 농장 지우기');
  assert.equal(writable(grown(), { 'farms/me': null }, 'other'), false);
  assert.equal(writable(grown(), { 'farms/me': null }, 'ADMIN'), false, '관리자가 아닌 사람');
  assert.equal(writable(world({}, { admins: { ADMIN: true } }), { 'farms/me': null }, 'ADMIN'), true, '관리자 삭제');
});

// 일(갈기·물주기)은 farms/{uid}/j 를 서버 시각으로 쓰고 30초 뒤에 끝내는 쓰기가 j 를 지우며 t 또는 w 를 쓴다
const SEC = 1000;
const job = (i, k, ago, extra = {}) => ({ j: { i: String(i), k, s: NOW - ago, ...extra } });
const tillDone = (i) => ({ [pl(i, 't')]: '__ts', 'farms/me/j': null });
const waterDone = (i) => ({ [pl(i, 'w')]: '__ts', 'farms/me/j': null });

test('규칙: 일 시작은 서버 시각으로 한 번에 하나, 모르는 칸·거짓 시각은 거부', () => {
  const start = (i, k) => ({ 'farms/me/j': { i: String(i), k, s: '__ts' } });
  assert.equal(allowed(world(), start(0, 't')), true);
  assert.equal(allowed(world(), start(3, 'w')), true);
  assert.equal(allowed(world(job(0, 't', 5 * SEC)), start(1, 't')), true, '새 일은 옛 일을 덮어쓴다 (시작 시각이 다시 서버 시각)');
  assert.equal(allowed(world(), { 'farms/me/j': { i: '0', k: 't', s: NOW - 60 * SEC } }), false, '시작 시각을 과거로');
  assert.equal(allowed(world(), { 'farms/me/j': { i: '0', k: 'x', s: '__ts' } }), false, '모르는 일');
  assert.equal(allowed(world(), { 'farms/me/j': { i: 0, k: 't', s: '__ts' } }), false, '번호는 글자');
  assert.equal(allowed(world(), { 'farms/me/j': { i: '0', s: '__ts' } }), false, '일 종류 없이');
  assert.equal(allowed(world(job(0, 't', 5 * SEC)), { 'farms/me/j': null }), true, '접기');
  assert.equal(writable(world(), start(0, 't')), true);
  assert.equal(writable(world(), start(0, 't'), 'other'), false, '남의 농장');
});

test('규칙: 갈기는 30초 일을 마친 뒤에만, 일 하나가 밭 하나, 일은 쓰면 사라진다', () => {
  assert.equal(allowed(world(job(0, 't', 30 * SEC)), tillDone(0)), true, '정확히 30초');
  assert.equal(allowed(world(job(0, 't', 29 * SEC)), tillDone(0)), false, '1초 일찍');
  assert.equal(allowed(world(job(0, 't', 1)), tillDone(0)), false, '시작하자마자');
  assert.equal(allowed(world(), { [pl(0, 't')]: '__ts' }), false, '일 없이 바로 갈기');
  assert.equal(allowed(world(job(0, 't', 60 * SEC)), { [pl(0, 't')]: '__ts' }), false, '일을 지우지 않고 갈기 (한 일로 여러 번 갈기)');
  assert.equal(allowed(world(job(0, 't', 60 * SEC)), tillDone(1)), false, '다른 밭 번호로');
  assert.equal(allowed(world(job(0, 'w', 60 * SEC)), tillDone(0)), false, '물주기 일로 갈기');
  assert.equal(allowed(world(job(0, 't', 301 * SEC)), tillDone(0)), false, '버려진 일 (5분 넘음)');
  assert.equal(allowed(world(job(0, 't', 300 * SEC)), tillDone(0)), true);
  assert.equal(allowed(world(job(0, 't', 60 * SEC)), { ...tillDone(0), [pl(1, 't')]: '__ts' }), false, '한 일로 두 밭');
  assert.equal(allowed(world(job(0, 't', 60 * SEC, { s: NOW + 5 * SEC })), tillDone(0)), false, '미래 시작 시각');
  assert.equal(allowed(world(job(0, 't', 60 * SEC)), { ...tillDone(0), [pl(0, 't')]: NOW - 5 }), false, '간 시각을 마음대로');
  assert.equal(allowed(world({ ps: 30, pa: 9, ...job(0, 't', 60 * SEC) }), tillDone(0)), true, '옛 쟁기 칸이 남은 농장도 그대로 갈 수 있다');
  assert.equal(allowed(world({ ps: 30, ...job(0, 't', 60 * SEC) }), { ...tillDone(0), [pl(1, 't')]: '__ts' }), false, '옛 30성도 한 번에 한 밭');
  assert.equal(allowed(world({}, { homes: {} }), tillDone(0)), false, '집이 없으면 못 간다');
});

test('규칙: 밭 자리는 집 단계와 산 확장 안에서만 (벽돌집 6칸, 확장마다 2칸)', () => {
  const till = (i, tier, xn, ago = 60 * SEC) => allowed(world({ ...(xn === undefined ? {} : { xn }), ...job(i, 't', ago) }, { homes: { me: { t: tier } } }), tillDone(i));
  assert.equal(till(1, 1), true);
  assert.equal(till(2, 1), false, '초가집은 셋째 밭이 없다');
  assert.equal(till(3, 2), true);
  assert.equal(till(4, 2), false, '통나무집(4칸)에 다섯째 밭은 없다');
  assert.equal(till(5, 3), true);
  assert.equal(till(6, 3), false, '확장 전 일곱째 밭');
  assert.equal(till(6, 3, 1), true);
  assert.equal(till(7, 3, 1), true);
  assert.equal(till(8, 3, 1), false, '확장 한 번이면 8칸까지');
  assert.equal(till(8, 3, 2), true);
  assert.equal(till(9, 3, 2), true);
  assert.equal(till(10, 3, 2), false);
  assert.equal(till(10, 3, 3), true);
  assert.equal(till(11, 3, 3), true);
  assert.equal(till(12, 3, 3), false, '열두 칸이 끝');
  assert.equal(till(6, 2, 3), false, '통나무집은 xn 이 있어도 확장 밭이 없다');
});

test('규칙: 확장은 벽돌집에서만, 값이 정확히 줄면서 한 단계씩 (250k · 500k · 1m)', () => {
  const buy = (c, xn) => ({ 'wallet/me/c': { inc: -c }, 'farms/me/xn': xn });
  const rich = (farm = {}, tier = 3, c = 5_000_000) => world(farm, { homes: { me: { t: tier } }, wallet: { me: { c, e: c } } });
  assert.equal(allowed(rich(), buy(250000, 1)), true, '첫 확장');
  assert.equal(allowed(rich({ xn: 1 }), buy(500000, 2)), true);
  assert.equal(allowed(rich({ xn: 2 }), buy(1000000, 3)), true);
  assert.equal(allowed(rich(), buy(249999, 1)), false, '덜 내기');
  assert.equal(allowed(rich(), buy(250001, 1)), false, '더 내기');
  assert.equal(allowed(rich(), buy(500000, 1)), false, '다음 단계 값으로 첫 확장');
  assert.equal(allowed(rich({ xn: 1 }), buy(250000, 2)), false, '둘째를 첫째 값으로');
  assert.equal(allowed(rich(), { 'farms/me/xn': 1 }), false, '코인을 안 내고');
  assert.equal(allowed(rich(), { 'wallet/me/c': { inc: 250000 }, 'farms/me/xn': 1 }), false, '코인이 늘면서');
  assert.equal(allowed(rich(), buy(750000, 2)), false, '두 단계를 한 번에');
  assert.equal(allowed(rich({ xn: 3 }), buy(1000000, 4)), false, '네 번째');
  assert.equal(allowed(rich({ xn: 1 }), buy(250000, 1)), false, '같은 값을 다시');
  assert.equal(allowed(rich({}, 2), buy(250000, 1)), false, '통나무집');
  assert.equal(allowed(rich({}, 1), buy(250000, 1)), false, '초가집');
  assert.equal(allowed(rich({ xn: 1 }), { 'wallet/me/c': { inc: -250000 }, 'farms/me/xn': 1 }), false, '이미 산 값으로 다시 쓰기');
  assert.equal(writable(rich(), { 'farms/me/xn': 1 }), true);
  assert.equal(writable(rich(), { 'farms/me/xn': 1 }, 'other'), false, '남의 농장');
});

test('규칙: 수확한 밭은 다시 갈아야 하고, 이미 갈았거나 자라는 밭은 다시 갈 수 없다', () => {
  const harvested = world({ pl: { 0: { t: NOW - 30 * H, c: 1, at: NOW - 25 * H, d: NOW - H } }, ...job(0, 't', 60 * SEC) });
  assert.equal(allowed(harvested, tillDone(0)), true, '수확한 밭을 다시 갈기');
  assert.equal(allowed(harvested, { [pl(0, 'c')]: 3, [pl(0, 'at')]: '__ts' }), false, '갈지 않고 심기');
  const retilled = applyUpdate(harvested, tillDone(0), NOW);
  assert.equal(allowed(retilled, { [pl(0, 'c')]: 3, [pl(0, 'at')]: '__ts' }, NOW + 1000), true, '갈고 나서 심기');
  const again = applyUpdate(retilled, { 'farms/me/j': { i: '0', k: 't', s: NOW } }, NOW);
  assert.equal(allowed(again, tillDone(0), NOW + 40 * SEC), false, '이미 간 밭을 또 갈기');
  assert.equal(allowed(world({ pl: { 0: { t: NOW - 3 * H, c: 1, at: NOW - 2 * H } }, ...job(0, 't', 60 * SEC) }), tillDone(0)), false, '자라는 작물을 갈아엎기');
  assert.equal(allowed(world({ pl: { 0: { t: NOW - 30 * H, c: 1, at: NOW - 25 * H, d: NOW - H } }, ...job(0, 't', 60 * SEC) }), { ...tillDone(0), [pl(0, 'c')]: 2, [pl(0, 'at')]: '__ts' }), false, '같은 쓰기에서 갈고 심기');
  const planted = applyUpdate(world({ pl: { 0: { t: NOW - H } } }), { [pl(0, 'c')]: 1, [pl(0, 'at')]: '__ts' }, NOW);
  assert.equal(allowed(planted, { [pl(0, 'c')]: 3 }, NOW + 1000), false, '심은 뒤 작물 종류 바꾸기');
  assert.equal(allowed(planted, { [pl(0, 'at')]: '__ts' }, NOW + 1000), false, '심은 시각을 다시 쓰기');
});

test('규칙: 심기는 서버 시각으로, 수확한 밭이나 빈 밭에만. 딸기는 숙련과 4P', () => {
  const tilled = { pl: { 0: { t: NOW - H }, 1: { t: NOW - H } } };
  assert.equal(allowed(world(tilled), { [pl(0, 'c')]: 3, [pl(0, 'at')]: '__ts' }), true);
  assert.equal(allowed(world(tilled), { [pl(0, 'c')]: 1, [pl(0, 'at')]: NOW - 99 * H }), false, '심은 시각을 마음대로');
  assert.equal(allowed(world(tilled), { [pl(0, 'at')]: '__ts' }), false, '작물 없이 심은 시각만');
  assert.equal(allowed(world(tilled), { [pl(0, 'c')]: 4, [pl(0, 'at')]: '__ts' }), false, '없는 작물');
  assert.equal(allowed(world({ pl: { 0: { t: NOW - 2 * H, c: 1, at: NOW - H } } }), { [pl(0, 'c')]: 3, [pl(0, 'at')]: '__ts' }), false, '자라는 밭에 덮어 심기');
  assert.equal(allowed(world({ pl: { 0: { t: NOW - 22 * H, c: 1, at: NOW - 21 * H } } }), { [pl(0, 'c')]: 3, [pl(0, 'at')]: '__ts' }), false, '수확하지 않은 밭에 덮어 심기');
  assert.equal(allowed(world({}), { [pl(0, 'c')]: 1, [pl(0, 'at')]: '__ts' }), false, '안 간 밭');
  assert.equal(allowed(world(tilled), { [pl(0, 'c')]: 1, [pl(0, 'at')]: '__ts', 'farms/me/fp': 99 }), false, '심으며 포인트 올리기');
  assert.equal(allowed(world(tilled), { [pl(0, 'c')]: 1, [pl(0, 'at')]: '__ts', [pl(0, 't')]: '__ts' }), false, '심으며 간 시각 고치기');
  const rich = (fh) => world({ fp: 10, fh, pl: { 0: { t: NOW - H } } });
  assert.equal(allowed(rich(9), { [pl(0, 'c')]: 2, [pl(0, 'at')]: '__ts', 'farms/me/fp': { inc: -4 } }), false, '숙련 전');
  assert.equal(allowed(rich(10), { [pl(0, 'c')]: 2, [pl(0, 'at')]: '__ts' }), false, '포인트를 안 내고');
  assert.equal(allowed(rich(10), { [pl(0, 'c')]: 2, [pl(0, 'at')]: '__ts', 'farms/me/fp': { inc: -3 } }), false, '포인트를 덜 내고');
  assert.equal(allowed(rich(10), { [pl(0, 'c')]: 2, [pl(0, 'at')]: '__ts', 'farms/me/fp': { inc: -4 } }), true);
});

test('규칙: 물주기는 딸기만, 심고 12~36시간 사이 한 번, 30초 일을 마친 뒤에만', () => {
  const at = NOW - 13 * H, J = job(0, 'w', 40 * SEC);
  const base = { pl: { 0: { t: at - H, c: 2, at } }, ...J };
  assert.equal(allowed(world(base), waterDone(0)), true);
  assert.equal(allowed(world({ pl: { 0: { t: at - H, c: 2, at } }, ...job(0, 'w', 30 * SEC) }), waterDone(0)), true, '정확히 30초');
  assert.equal(allowed(world({ pl: { 0: { t: at - H, c: 2, at } }, ...job(0, 'w', 29 * SEC) }), waterDone(0)), false, '1초 일찍');
  assert.equal(allowed(world({ pl: { 0: { t: at - H, c: 2, at } } }), { [pl(0, 'w')]: '__ts' }), false, '일 없이 바로 물주기');
  assert.equal(allowed(world(base), { [pl(0, 'w')]: '__ts' }), false, '일을 지우지 않고 (한 일로 여러 번)');
  assert.equal(allowed(world({ pl: { 0: { t: at - H, c: 2, at } }, ...job(0, 't', 40 * SEC) }), waterDone(0)), false, '갈기 일로 물주기');
  assert.equal(allowed(world({ pl: { 0: { t: at - H, c: 2, at } }, ...job(1, 'w', 40 * SEC) }), waterDone(0)), false, '다른 밭의 일로');
  assert.equal(allowed(world({ pl: { 0: { t: at - H, c: 2, at } }, ...job(0, 'w', 301 * SEC) }), waterDone(0)), false, '버려진 일');
  assert.equal(allowed(world({ pl: { 0: { t: NOW - 12 * H, c: 2, at: NOW - 11 * H } }, ...J }), waterDone(0)), false, '너무 일찍');
  assert.equal(allowed(world({ pl: { 0: { t: NOW - 38 * H, c: 2, at: NOW - 37 * H } }, ...J }), waterDone(0)), false, '너무 늦게');
  assert.equal(allowed(world({ pl: { 0: { t: at - H, c: 2, at, w: NOW - H } }, ...J }), waterDone(0)), false, '두 번째');
  assert.equal(allowed(world({ pl: { 0: { t: at - H, c: 1, at } }, ...J }), waterDone(0)), false, '감자');
  assert.equal(allowed(world(base), { [pl(0, 'w')]: NOW - 5 * H, 'farms/me/j': null }), false, '물 준 시각을 마음대로');
  assert.equal(allowed(world({ pl: { 0: { t: at - 5 * H, c: 2, at: at - 4 * H, d: at - H } }, ...J }), waterDone(0)), false, '수확한 밭에 물주기');
  assert.equal(allowed(world(base), { ...waterDone(0), [pl(0, 'at')]: '__ts' }), false, '물주며 심은 시각 고치기');
  assert.equal(allowed(world({ pl: { 0: { t: NOW - 20 * H, c: 2, at: NOW - 13 * H, w: NOW - 60 * H } }, ...J }), waterDone(0)), true, '지난 작물 때의 물이 남아 있어도');
});

test('규칙: 수확은 다 자란 뒤 한 번, 보상 숫자와 지갑이 는 만큼이 한 쓰기에서 맞아야 한다', () => {
  const farm = () => world({ fp: 0, fh: 0, pl: {
    0: { t: NOW - 21 * H, c: 1, at: NOW - 20 * H }, 1: { t: NOW - 21 * H, c: 1, at: NOW - 20 * H + 1000 }, 2: { t: NOW - 2 * H, c: 3, at: NOW - H },
    3: { t: NOW - 45 * H, c: 2, at: NOW - 44 * H, w: NOW - 30 * H }, 4: { t: NOW - 45 * H, c: 2, at: NOW - 44 * H },
  } }, { homes: { me: { t: 3 } } });
  assert.equal(allowed(farm(), harvestUpd(0, 1600, 4)), true, '감자 1600 + 4P');
  assert.equal(allowed(farm(), harvestUpd(1, 1600, 4)), false, '아직 1초 모자란 감자');
  assert.equal(allowed(farm(), harvestUpd(2, 400, 2)), true, '상추 400 + 2P');
  assert.equal(allowed(farm(), harvestUpd(3, 4500, 8)), true, '정성 딸기 4500 + 8P');
  assert.equal(allowed(farm(), harvestUpd(4, 2750, 2)), true, '기본 딸기 2750 + 2P');
  assert.equal(allowed(farm(), harvestUpd(4, 4500, 8)), false, '물 안 준 딸기가 정성 보상');
  assert.equal(allowed(farm(), harvestUpd(3, 2750, 2)), false, '물 준 딸기가 기본 보상만 받는 쓰기도 규칙은 숫자가 정확해야 받는다');
  assert.equal(allowed(farm(), harvestUpd(0, 9999, 4)), false, '코인을 더');
  assert.equal(allowed(farm(), harvestUpd(0, 1600, 40)), false, '포인트를 더');
  const noWallet = harvestUpd(0, 1600, 4); delete noWallet['wallet/me/c']; delete noWallet['wallet/me/e'];
  assert.equal(allowed(farm(), noWallet), false, '코인 없이 포인트만 (지갑이 안 늘면 한 묶음이 아니다)');
  const noCount = harvestUpd(0, 1600, 4); delete noCount['farms/me/fh'];
  assert.equal(allowed(farm(), noCount), false, '횟수 없이');
  const twice = applyUpdate(farm(), harvestUpd(0, 1600, 4), NOW);
  assert.equal(allowed(twice, harvestUpd(0, 1600, 4), NOW + 1), false, '같은 작물을 두 번');
  assert.equal(allowed(farm(), { 'farms/me/fp': 500 }), false, '포인트만 올리기');
  assert.equal(allowed(farm(), { 'farms/me/fh': 50 }), false, '횟수만 올리기');
  assert.equal(allowed(farm(), { [pl(0, 'd')]: '__ts' }), false, '보상 없이 수확 표시만 (포인트·횟수·지갑이 안 맞는다)');
  // 수확하면서 그 밭의 다른 칸을 바꾸는 쓰기: 보상 계산의 근거(작물·심은 시각·물 준 시각·간 시각)를 같이 못 바꾼다
  assert.equal(allowed(farm(), { ...harvestUpd(4, 4500, 8), [pl(4, 'w')]: '__ts' }), false, '수확하며 물 준 것으로 만들기 (너무 늦은 물)');
  assert.equal(allowed(farm(), { ...harvestUpd(0, 400, 2), [pl(0, 'c')]: 3 }), false, '수확하며 작물 바꾸기');
  assert.equal(allowed(farm(), { ...harvestUpd(0, 1600, 4), [pl(0, 'at')]: '__ts' }), false, '수확하며 심은 시각 바꾸기');
  assert.equal(allowed(farm(), { ...harvestUpd(0, 1600, 4), [pl(0, 't')]: '__ts' }), false, '수확하며 간 시각 바꾸기');
  const second = { ...harvestUpd(0, 1600, 4), [pl(2, 'd')]: '__ts' };
  assert.equal(allowed(farm(), second), false, '한 쓰기에서 감자와 상추 두 밭 (코인 합계가 어느 쪽과도 안 맞는다)');
  assert.equal(allowed(farm(), { ...harvestUpd(0, 1600, 4), [pl(1, 'd')]: '__ts' }), false, '덜 자란 밭을 끼워 넣기');
  assert.equal(allowed(farm(), { ...harvestUpd(0, 1600, 4), 'farms/me/fp': { inc: -1 } }), false, '수확하며 포인트를 덜 받기: 규칙은 정확한 숫자만');
  assert.equal(allowedDeep(farm(), { ...harvestUpd(0, 1600, 4), 'farms/me/k': { t: '__ts', u: 'T' } }), false, '수확과 킥 표식을 한 쓰기에');
  assert.equal(allowed(farm(), { ...harvestUpd(0, 1600, 4), [pl(3, 'c')]: 1 }), false, '수확하며 다른 밭 작물 바꾸기');
  const afterHarvest = applyUpdate(farm(), harvestUpd(0, 1600, 4), NOW);
  assert.equal(allowed(afterHarvest, { [pl(0, 'c')]: 3, [pl(0, 'at')]: '__ts' }, NOW + 1000), false, '수확 직후 갈지 않고 바로 심기');
});

test('규칙: 한 쓰기에는 실제 심기 한 번, 실제 수확 한 번만 (두 밭의 같은 값 차이가 서로를 통과시키지 못한다)', () => {
  const tilled = (extra = {}) => world({ fp: 10, fh: 10, pl: { 0: { t: NOW - H }, 1: { t: NOW - H }, 2: { t: NOW - H } }, ...extra });
  const plant = (i, c) => ({ [pl(i, 'c')]: c, [pl(i, 'at')]: '__ts' });
  assert.equal(allowed(tilled(), { ...plant(0, 2), 'farms/me/fp': { inc: -4 } }), true, '딸기 한 밭 4P');
  assert.equal(allowed(tilled(), { ...plant(0, 2), ...plant(1, 2), 'farms/me/fp': { inc: -4 } }), false, '딸기 두 밭을 4P 한 번으로');
  assert.equal(allowed(tilled(), { ...plant(0, 2), ...plant(1, 2), 'farms/me/fp': { inc: -8 } }), false, '두 밭에 8P 를 내도 한 쓰기에는 한 번');
  assert.equal(allowed(tilled(), { ...plant(0, 1), ...plant(1, 1) }), false, '감자 두 밭');
  assert.equal(allowed(tilled(), { ...plant(0, 3), ...plant(1, 3), ...plant(2, 3) }), false, '상추 세 밭');
  assert.equal(allowed(tilled(), { ...plant(1, 3) }), true, '다른 칸 하나');
  assert.equal(allowed(tilled(), { ...plant(0, 2), ...plant(1, 3), 'farms/me/fp': { inc: -4 } }), false, '딸기와 상추를 한 쓰기에');
  const ripe = () => world({ fp: 0, fh: 0, pl: {
    0: { t: NOW - 22 * H, c: 1, at: NOW - 21 * H }, 1: { t: NOW - 22 * H, c: 1, at: NOW - 21 * H }, 2: { t: NOW - 3 * H, c: 3, at: NOW - 2 * H }, 3: { t: NOW - 3 * H, c: 3, at: NOW - 2 * H },
  } }, { homes: { me: { t: 3 } } });
  assert.equal(allowed(ripe(), harvestUpd(0, 1600, 4)), true, '감자 한 밭');
  assert.equal(allowed(ripe(), { ...harvestUpd(0, 1600, 4), [pl(1, 'd')]: '__ts' }), false, '같은 감자 두 밭을 보상 한 번으로');
  assert.equal(allowed(ripe(), { ...harvestUpd(2, 400, 2), [pl(3, 'd')]: '__ts' }), false, '같은 상추 두 밭을 보상 한 번으로');
  assert.equal(allowed(ripe(), { ...harvestUpd(0, 6400, 8), 'farms/me/fh': { inc: 2 }, [pl(1, 'd')]: '__ts' }), false, '두 밭 몫을 한 번에 받아도 한 쓰기에는 한 번');
  assert.equal(allowed(ripe(), harvestUpd(2, 400, 2)), true, '상추 한 밭');
  const planted = applyUpdate(tilled(), plant(0, 3), NOW);
  assert.equal(allowed(planted, plant(1, 3), NOW + 1000), true, '앞선 쓰기에서 심은 밭이 있어도 다음 쓰기의 한 번은 통한다');
});

// 심기 취소: x 에 지금 심겨 있는 작물의 at 을 적는 쓰기 한 번. 보상·환불 없음
const cancelUpd = (i, at, extra = {}) => ({ [pl(i, 'x')]: at, ...extra });
const cancelOk = (tree, upd, uid = 'me') => writable(tree, upd, uid) && allowed(tree, upd);
const AT = NOW - 5 * H;
const crop = (extra = {}) => ({ t: NOW - 6 * H, c: 1, at: AT, ...extra });

test('규칙: 심기 취소는 주인이 지금 심겨 있는 작물(자라는 중·다 자란)에만, 보상·환불·다른 칸 변경 없이', () => {
  const farm = (p, f = {}) => world({ fp: 5, fh: 2, pl: { 0: p }, ...f });
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT)), true, '자라는 중 (감자 20시간 중 5시간)');
  assert.equal(cancelOk(farm(crop({ t: NOW - 60 * H, at: NOW - 50 * H })), cancelUpd(0, NOW - 50 * H)), true, '다 자란 작물도');
  assert.equal(cancelOk(farm(crop({ c: 2, w: AT + 13 * H })), cancelUpd(0, AT)), true, '물 준 딸기도 보상 없이');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT), 'other'), false, '남의 밭');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT + 1)), false, '지금의 심은 시각이 아닌 값');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, '__ts')), false, '서버 시각으로 쓰기 (심은 시각과 다르다)');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, true)), false);
  assert.equal(cancelOk(farm({ t: NOW - H }), cancelUpd(0, NOW - H)), false, '심지 않은 빈 밭');
  assert.equal(cancelOk(farm({}), cancelUpd(0, AT)), false, '안 간 땅');
  assert.equal(cancelOk(farm(crop({ d: AT + 21 * H })), cancelUpd(0, AT)), false, '이미 수확한 밭');
  assert.equal(cancelOk(farm(crop({ x: AT })), cancelUpd(0, AT)), false, '같은 취소를 되풀이 (replay)');
  assert.equal(writable(farm(crop({ x: AT })), { [pl(0, 'x')]: null }), false, '취소 표시를 지워 되살리기');
  // 지연·되풀이된 취소가 다른 작물을 지우지 못한다: 수확 → 갈기 → 새로 심기 뒤에는 옛 at 으로 못 취소한다
  const replanted = crop({ t: NOW - 2 * H, at: NOW - H, d: NOW - 3 * H });
  assert.equal(cancelOk(farm(replanted), cancelUpd(0, AT)), false, '수확하고 다시 심은 밭에 옛 취소');
  assert.equal(cancelOk(farm({ ...replanted, x: AT }), cancelUpd(0, AT)), false, '취소하고 다시 심은 밭에 옛 취소');
  assert.equal(cancelOk(farm({ ...replanted, x: AT }), cancelUpd(0, NOW - H)), true, '새 작물은 새 심은 시각으로 취소된다');
  // 보상·환불을 끼워 넣을 수 없다
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT, { 'farms/me/fp': { inc: 4 } })), false, '포인트를 받으며');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT, { 'farms/me/fp': { inc: -1 } })), false, '포인트를 내리며');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT, { 'farms/me/fh': { inc: 1 } })), false, '수확 횟수를 올리며');
  assert.equal(allowed(farm(crop()), cancelUpd(0, AT, { 'wallet/me/c': { inc: 100 } })), false, '코인 환불을 받으며');
  assert.equal(allowed(farm(crop()), cancelUpd(0, AT, { 'wallet/me/e': { inc: 100 } })), false, '누적 코인을 올리며');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT, { [pl(0, 'd')]: '__ts' })), false, '수확 표시와 함께');
  assert.equal(allowed(farm(crop()), { ...harvestUpd(0, 1600, 4), ...cancelUpd(0, AT) }, NOW + 20 * H), false, '수확과 취소를 한 쓰기에');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT, { [pl(0, 'c')]: 3 })), false, '작물을 바꾸며');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT, { [pl(0, 'w')]: '__ts' })), false, '물을 준 것으로 만들며');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT, { [pl(0, 'at')]: '__ts' })), false, '심은 시각을 바꾸며');
  assert.equal(cancelOk(farm(crop()), cancelUpd(0, AT, { [pl(0, 't')]: '__ts' })), false, '간 시각을 바꾸며');
});

test('규칙: 취소와 수확·물주기·갈기가 겹쳐도 한쪽만 이긴다', () => {
  const ripeAt = NOW - 25 * H, ripe = () => world({ fp: 0, fh: 0, pl: { 0: { t: ripeAt - H, c: 1, at: ripeAt } } });
  assert.equal(allowed(ripe(), harvestUpd(0, 1600, 4)), true, '취소가 없으면 수확된다');
  const cancelled = applyUpdate(ripe(), cancelUpd(0, ripeAt), NOW);
  assert.equal(allowed(cancelled, harvestUpd(0, 1600, 4), NOW + 1000), false, '취소한 뒤 수확 (보상 없음)');
  const harvested = applyUpdate(ripe(), harvestUpd(0, 1600, 4), NOW);
  assert.equal(cancelOk(harvested, cancelUpd(0, ripeAt)), false, '수확한 뒤 취소');
  assert.equal(allowed(cancelled, { [pl(0, 'd')]: '__ts' }, NOW + 1000), false, '취소한 밭에 수확 표시만');
  // 취소한 밭은 수확한 밭처럼 안 간 땅: 갈아야 심을 수 있다
  assert.equal(F.plotView(cancelled.farms.me, 0, NOW).kind, 'raw');
  const plantUpd = { [pl(0, 'c')]: 3, [pl(0, 'at')]: '__ts' };
  assert.equal(allowed(cancelled, plantUpd, NOW + 1000), false, '갈지 않고 심기');
  assert.equal(allowed(world({ pl: { 0: { t: ripeAt - H, c: 1, at: ripeAt } }, ...job(0, 't', 60 * SEC) }), { ...cancelUpd(0, ripeAt), ...tillDone(0) }), false, '같은 쓰기에서 취소하고 갈기');
  const tilling = applyUpdate(cancelled, { 'farms/me/j': { i: '0', k: 't', s: NOW - 60 * SEC } }, NOW);
  assert.equal(allowed(tilling, tillDone(0)), true, '취소한 밭을 다시 갈기');
  const retilled = applyUpdate(tilling, tillDone(0), NOW);
  assert.equal(allowed(retilled, plantUpd, NOW + 1000), true, '갈고 나서 심기');
  assert.equal(allowed(tilling, { ...tillDone(0), ...plantUpd }, NOW + 1000), false, '같은 쓰기에서 갈고 심기');
  assert.equal(allowed(applyUpdate(retilled, { 'farms/me/j': { i: '0', k: 't', s: NOW - 60 * SEC } }, NOW), tillDone(0), NOW + 1), false, '취소한 뒤 갈아 둔 밭을 또 갈기');
  assert.equal(allowed(world({ pl: { 0: { t: ripeAt - H, c: 1, at: ripeAt } }, ...job(0, 't', 60 * SEC) }), tillDone(0)), false, '취소 없이 자라는 작물을 갈아엎기는 여전히 막힌다');
  // 취소한 딸기에는 물을 줄 수 없다
  const wAt = NOW - 13 * H, berry = world({ pl: { 0: { t: wAt - H, c: 2, at: wAt } }, ...job(0, 'w', 40 * SEC) });
  assert.equal(allowed(berry, waterDone(0)), true);
  const dropped = applyUpdate(berry, cancelUpd(0, wAt), NOW);
  assert.equal(allowed(dropped, waterDone(0)), false, '취소한 밭에 물주기 끝내기');
  assert.equal(allowed(berry, { ...waterDone(0), ...cancelUpd(0, wAt) }), false, '물주기를 끝내며 취소');
  assert.equal(cancelOk(berry, cancelUpd(0, wAt, { 'farms/me/j': null })), true, '물주기 일을 같이 접으며 취소');
});

test('규칙: 포인트는 줄기만 한다 (킥)', () => {
  assert.equal(allowed(world({ fp: 12 }), { 'farms/me/fp': { inc: -5 } }), true, '포인트가 줄기만 하는 쓰기');
  assert.equal(allowed(world({ fp: 4 }), { 'farms/me/fp': { inc: -5 } }), false, '모자라면 음수');
  assert.equal(allowed(world({ fp: 12 }), { 'farms/me/fp': { inc: 1 } }), false, '늘리기');
});

test('탈퇴·거절·삭제: 세 곳 모두 farms/{uid} 를 같이 지운다', () => {
  for (const f of ['../src/firebase/auth.ts', '../src/admin/main.ts', '../tools/admin-cli.mjs']) assert.ok(readFileSync(new URL(f, import.meta.url), 'utf8').includes('`farms/${uid}`'), f);
});

// ---- 화면 쪽 쓰기 ----
const toasts = [];
const mgr = ({ farm = null, tier = 2, mine = true, balance = 1_000_000 } = {}) => {
  const home = { inMine: () => mine, inHome: () => true, tier, here: () => ({ t: tier }) };
  // 밭 0번은 (x 1, y ih+3) 에 있고 플레이어는 그 바로 위 칸에서 아래를 보고 선다
  const spot = F.plotSpots(tier)[0], me = { x: spot.x, y: spot.y - 1, dir: 0, moving: false, locked: false };
  const ctx = { uid: 'me', wallet: { balance }, me, switching: false, mapId: 'home-me', map: buildHomeMap('h-me', tier, '시험'), toast: (t) => toasts.push(t) };
  const m = new FarmMgr(ctx, home);
  m.data = farm;
  m.ctx = ctx;
  FB.updates.length = 0; FB.fail = false; FB.hold = null; FB.now = NOW; toasts.length = 0; visibility.clear(); globalThis.document.hidden = false;
  return m;
};
const last = () => FB.updates[FB.updates.length - 1];
const WORK_END = F.WORK_MS + F.WORK_SLACK_MS;

test('일: 갈기는 시작하면 j 를 쓰고 30초 동안 진행이 오르며, 30초가 차야 갈기 쓰기가 나가고 j 가 지워진다', async () => {
  const m = mgr({ farm: { pl: {} } });
  try {
    assert.equal(await m.startWork(0, 't'), 'ok');
    assert.deepEqual(last(), { path: '', upd: { 'farms/me/j': { i: '0', k: 't', s: '__ts' } } });
    assert.deepEqual(m.work, { i: 0, kind: 't' });
    assert.equal(m.workProgress(NOW), 0);
    assert.equal(m.workProgress(NOW + 15000), 0.5, '진행이 보인다');
    FB.now = NOW + 15000;
    assert.match(m.hintText(0), /15\/30초/, '화면 안내에도 진행');
    m.tick();
    assert.equal(FB.updates.length, 1, '절반에는 갈기 쓰기가 없다');
    FB.now = NOW + F.WORK_MS; m.tick();
    assert.equal(FB.updates.length, 1, '30초 정각에도 서버 시각 어림의 여유가 지나기 전에는 안 보낸다');
    FB.now = NOW + WORK_END; m.tick();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(last(), { path: '', upd: { 'farms/me/pl/0/t': '__ts', 'farms/me/j': null } });
    assert.equal(m.work, null);
    assert.ok(toasts.some((t) => t.includes('갈았어요')));
  } finally { m.stop(); }
});

test('일: 딸기 물주기도 30초 일이다 (w 와 j 삭제가 한 쓰기)', async () => {
  const at = NOW - 13 * H, m = mgr({ farm: { pl: { 0: { t: at - H, c: 2, at } } } });
  try {
    assert.equal(await m.startWork(0, 'w'), 'ok');
    assert.deepEqual(last().upd, { 'farms/me/j': { i: '0', k: 'w', s: '__ts' } });
    FB.now = NOW + WORK_END - 1; m.tick();
    assert.equal(FB.updates.length, 1);
    FB.now = NOW + WORK_END; m.tick();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(last().upd, { 'farms/me/pl/0/w': '__ts', 'farms/me/j': null });
  } finally { m.stop(); }
});

test('일: 움직이거나 돌아서거나 탭이 가려지거나 맵을 나가면 접고 j 를 지운다 (끝내기 쓰기는 안 나간다)', async () => {
  const cases = {
    '한 칸 이동': (m) => { m.ctx.me.x += 1; },
    '이동 중': (m) => { m.ctx.me.moving = true; },
    '돌아서기': (m) => { m.ctx.me.dir = 1; },
    '탭 가려짐': () => { globalThis.document.hidden = true; },
    '맵 이동 중': (m) => { m.ctx.switching = true; },
    '다른 맵': (m) => { m.ctx.mapId = 'main'; },
    '밀려남': (m) => { m.ctx.me.y -= 1; },
  };
  for (const [name, act] of Object.entries(cases)) {
    const m = mgr({ farm: { pl: {} } });
    try {
      assert.equal(await m.startWork(0, 't'), 'ok', name);
      act(m);
      FB.now = NOW + 10 * 60000; m.tick();
      assert.equal(m.work, null, `${name}: 일이 접힌다`);
      assert.deepEqual(last(), { path: '', upd: { 'farms/me/j': null } }, `${name}: j 를 지운다`);
      assert.ok(!FB.updates.some((u) => 'farms/me/pl/0/t' in u.upd), `${name}: 갈지 않았다`);
      assert.ok(toasts.length > 0, `${name}: 알린다`);
    } finally { m.stop(); }
  }
});

test('일: 맵을 나가거나 창을 정리하면 접는다, 시작 전에 움직였으면 시작하지 않은 것과 같다', async () => {
  let m = mgr({ farm: { pl: {} } });
  assert.equal(await m.startWork(0, 't'), 'ok');
  m.entered('main');
  assert.equal(m.work, null);
  assert.deepEqual(last().upd, { 'farms/me/j': null });
  m = mgr({ farm: { pl: {} } });
  assert.equal(await m.startWork(0, 't'), 'ok');
  m.stop();
  assert.equal(m.work, null);
  m = mgr({ farm: { pl: {} } });
  const p = m.startWork(0, 't'); m.ctx.me.x += 1;
  assert.equal(await p, 'fail', '쓰기가 나가는 동안 움직였다');
  assert.equal(m.work, null);
  assert.deepEqual(last().upd, { 'farms/me/j': null });
});

test('일: 한 번에 하나, 안 된 상태·아직 안 산 밭·손님·밭 앞이 아닌 자리는 시작하지 않는다', async () => {
  const m = mgr({ farm: { pl: {} } });
  try {
    assert.equal(await m.startWork(0, 't'), 'ok');
    FB.updates.length = 0;
    assert.equal(await m.startWork(1, 't'), 'busy', '일 중에 다른 밭');
    assert.equal(FB.updates.length, 0);
  } finally { m.stop(); }
  const tilled = mgr({ farm: { pl: { 0: { t: NOW - H } } } });
  assert.equal(await tilled.startWork(0, 't'), 'state', '이미 간 밭');
  assert.equal(await tilled.startWork(0, 'w'), 'state', '물줄 수 없는 밭');
  assert.equal(await mgr({ farm: { pl: {} }, mine: false }).startWork(0, 't'), 'fail', '손님');
  const brick = mgr({ farm: { pl: {} }, tier: 3 });
  assert.equal(await brick.startWork(6, 't'), 'locked', '확장 전 밭');
  assert.equal(FB.updates.length, 0);
  const far = mgr({ farm: { pl: {} } }); far.ctx.me.x += 3;
  assert.equal(await far.startWork(0, 't'), 'fail', '그 밭 앞이 아니다');
  const denied = mgr({ farm: { pl: {} } }); FB.fail = true;
  assert.equal(await denied.startWork(0, 't'), 'fail', '규칙이 거부하면 일이 시작되지 않았다');
  assert.equal(denied.work, null);
});

test('일: 밭 상태가 중간에 바뀌면(다른 화면에서 갈았다) 접는다, 끝내기가 거부되면 알리고 j 를 지운다', async () => {
  const m = mgr({ farm: { pl: {} } });
  try {
    assert.equal(await m.startWork(0, 't'), 'ok');
    m.data = { pl: { 0: { t: NOW + 1000 } } };
    FB.now = NOW + WORK_END; m.tick();
    assert.equal(m.work, null);
    assert.ok(!FB.updates.some((u) => 'farms/me/pl/0/t' in u.upd));
  } finally { m.stop(); }
  const d = mgr({ farm: { pl: {} } });
  try {
    assert.equal(await d.startWork(0, 't'), 'ok');
    FB.now = NOW + WORK_END; FB.updates.length = 0; FB.fail = true; d.tick();
    await new Promise((r) => setImmediate(r));
    assert.equal(d.work, null);
    assert.ok(toasts.some((t) => t.includes('마치지 못했습니다')));
  } finally { d.stop(); }
});

test('일: 탭이 가려지면 타이머 없이 visibilitychange 만으로 바로 접고 j 를 지운다', async () => {
  const m = mgr({ farm: { pl: {} } });
  try {
    assert.equal(await m.startWork(0, 't'), 'ok');
    assert.equal(visibility.size, 1, '일하는 동안 가시성 감시');
    FB.updates.length = 0;
    setHidden(true); // tick 은 부르지 않는다
    assert.equal(m.work, null);
    assert.deepEqual(last(), { path: '', upd: { 'farms/me/j': null } });
    assert.ok(toasts.length > 0);
    assert.equal(visibility.size, 0, '접으면 감시도 푼다');
  } finally { m.stop(); setHidden(false); }
});

test('일: 시작 쓰기가 나가는 동안 탭이 가려졌다 보여도 일은 시작되지 않고 j 를 지운다', async () => {
  const m = mgr({ farm: { pl: {} } });
  let release;
  FB.hold = new Promise((r) => { release = r; });
  const p = m.startWork(0, 't');
  setHidden(true); setHidden(false);
  FB.hold = null; release();
  try {
    assert.equal(await p, 'fail');
    assert.equal(m.work, null);
    assert.deepEqual(FB.updates.map((u) => u.upd), [{ 'farms/me/j': { i: '0', k: 't', s: '__ts' } }, { 'farms/me/j': null }], '시작 쓰기 뒤 곧바로 지운다 (같은 쓰기를 되풀이하지 않는다)');
    assert.equal(visibility.size, 0);
    FB.now = NOW + 10 * 60000; m.tick();
    assert.ok(!FB.updates.some((u) => 'farms/me/pl/0/t' in u.upd), '갈지 않았다');
  } finally { m.stop(); }
  const hiddenMgr = mgr({ farm: { pl: {} } });
  globalThis.document.hidden = true;
  assert.equal(await hiddenMgr.startWork(0, 't'), 'fail', '이미 가려진 탭에서는 시작하지 않는다');
  assert.equal(FB.updates.length, 0);
  globalThis.document.hidden = false;
});

test('일: 시작 쓰기가 거부되면 되풀이하지 않고 감시를 푼다', async () => {
  const m = mgr({ farm: { pl: {} } });
  FB.fail = true;
  assert.equal(await m.startWork(0, 't'), 'fail');
  assert.equal(FB.updates.length, 0, '다시 보내지 않았다');
  assert.equal(visibility.size, 0);
  assert.equal(m.work, null);
});

test('물주기 시작: 남은 창이 30초 일과 끝내기 여유(31초)에 못 미치면 시작하지 않고 안내도 물주기가 아니다', async () => {
  const waterFarm = (leftMs) => ({ pl: { 0: { t: NOW - 40 * H, c: 2, at: NOW - 36 * H + leftMs } } });
  assert.equal(F.plotView(waterFarm(31000), 0, NOW).canStartWater, true, '정확히 31초 남음');
  assert.equal(F.plotView(waterFarm(30999), 0, NOW).canWater, true);
  assert.equal(F.plotView(waterFarm(30999), 0, NOW).canStartWater, false, '1ms 모자람');
  assert.equal(F.plotView(waterFarm(5000), 0, NOW).canStartWater, false);
  assert.equal(F.plotView({ pl: { 0: { t: NOW - 40 * H, c: 2, at: NOW - 13 * H } } }, 0, NOW).canStartWater, true, '창 한가운데');
  let m = mgr({ farm: waterFarm(30999) });
  assert.equal(await m.startWork(0, 'w'), 'state');
  assert.equal(FB.updates.length, 0, '아무것도 쓰지 않는다');
  assert.ok(!m.hintText(0).includes('물 주기'));
  m = mgr({ farm: waterFarm(31000) });
  try {
    assert.ok(m.hintText(0).includes('물 주기'));
    assert.equal(await m.startWork(0, 'w'), 'ok');
  } finally { m.stop(); }
});

test('물주기 일: 하던 일은 지금 창 안인지만 본다 (창이 31초보다 좁아져도 끝낸다), 창이 닫히면 접는다', async () => {
  const farm = { pl: { 0: { t: NOW - 40 * H, c: 2, at: NOW - 36 * H + 31000 } } }, m = mgr({ farm });
  try {
    assert.equal(await m.startWork(0, 'w'), 'ok');
    FB.now = NOW + 15000; m.tick();
    assert.equal(F.plotView(farm, 0, FB.now).canStartWater, false, '지금 새로 시작할 수는 없지만');
    assert.deepEqual(m.work, { i: 0, kind: 'w' }, '하던 일은 그대로');
    FB.updates.length = 0;
    FB.now = NOW + 31000; m.tick();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(last().upd, { 'farms/me/pl/0/w': '__ts', 'farms/me/j': null }, '창이 닫히는 순간에도 끝낸다');
  } finally { m.stop(); }
  const closed = mgr({ farm });
  try {
    assert.equal(await closed.startWork(0, 'w'), 'ok');
    FB.now = NOW + 31001; closed.tick();
    assert.equal(closed.work, null, '창이 닫히면 접는다');
    assert.deepEqual(last().upd, { 'farms/me/j': null });
  } finally { closed.stop(); }
});

test('일: 끝내기 쓰기가 나가는 동안의 다른 쓰기는 일을 접지도 끝내기를 막지도 않는다', async () => {
  const m = mgr({ tier: 3, farm: { pl: {} } });
  try {
    assert.equal(await m.startWork(0, 't'), 'ok');
    FB.now = NOW + WORK_END;
    let release; FB.hold = new Promise((r) => { release = r; });
    const exp = m.expand(); // 다른 쓰기가 나가는 중
    m.tick();
    assert.deepEqual(m.work, { i: 0, kind: 't' }, '끝내기를 미루고 접지는 않는다');
    FB.hold = null; release(); await exp;
    m.tick();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(last().upd, { 'farms/me/pl/0/t': '__ts', 'farms/me/j': null });
  } finally { m.stop(); }
});

test('딸기 안내: 수확 10회 전에는 심을 수 없다 (규칙 숫자는 그대로)', () => {
  assert.equal(F.MASTERY_HARVESTS, 10);
  assert.equal(F.plantBlock({ pl: { 0: { t: NOW - H } }, fp: 10, fh: 9 }, 0, STRAWBERRY, NOW), 'mastery');
  assert.equal(F.plantBlock({ pl: { 0: { t: NOW - H } }, fp: 10, fh: 10 }, 0, STRAWBERRY, NOW), 'ok');
  assert.equal('mastery' in mgr({ farm: null }), false, '쓰이지 않는 mastery getter 는 없다');
});

test('밭 늘리기: 벽돌집만, 코인과 xn 이 한 쓰기, 코인이 모자라거나 다 샀으면 쓰지 않는다', async () => {
  const ok = mgr({ tier: 3, farm: { xn: 1 } });
  assert.equal(await ok.expand(), 'ok');
  assert.deepEqual(last(), { path: '', upd: { 'wallet/me/c': { inc: -500000 }, 'farms/me/xn': 2 } });
  assert.equal(await mgr({ tier: 3, farm: null }).expand(), 'ok');
  assert.deepEqual(last().upd, { 'wallet/me/c': { inc: -250000 }, 'farms/me/xn': 1 });
  assert.equal(await mgr({ tier: 3, farm: { xn: 2 } }).expand(), 'ok');
  assert.deepEqual(last().upd, { 'wallet/me/c': { inc: -1000000 }, 'farms/me/xn': 3 });
  FB.updates.length = 0;
  assert.equal(await mgr({ tier: 3, farm: { xn: 3 } }).expand(), 'max');
  assert.equal(await mgr({ tier: 2, farm: null }).expand(), 'tier');
  assert.equal(await mgr({ tier: 3, farm: { xn: 1 }, balance: 499999 }).expand(), 'coins');
  assert.equal(await mgr({ tier: 3, farm: null, mine: false }).expand(), 'fail');
  assert.equal(FB.updates.length, 0);
  const denied = mgr({ tier: 3, farm: null }); FB.fail = true;
  assert.equal(await denied.expand(), 'fail');
});

test('밭 확장 화면: 산 밭만 쓸 수 있고 아직 안 산 밭은 안내만 한다, 옛 쟁기 데이터는 무시한다', () => {
  const m = mgr({ tier: 3, farm: { xn: 1, ps: 30, pa: 9, pl: {} } });
  assert.deepEqual([5, 6, 7, 8].map((i) => m.usable(i)), [true, true, true, false]);
  assert.match(m.hintText(8), /🔒 F 밭 늘리기/);
  assert.match(m.hintText(6), /F 밭 갈기/);
  assert.match(mgr({ tier: 3, farm: null, mine: false }).hintText(6), /아직 열지 않은 밭/);
  assert.equal(m.views(NOW).length, 12, '12자리 모두 그려진다 (안 산 자리는 갈지 않은 빈 터)');
  assert.ok(m.views(NOW).slice(8).every((v) => !v.tilled));
});

test('쓰기: 딸기는 포인트가 같은 쓰기에서 줄고, 조건이 모자라면 아무것도 쓰지 않는다', async () => {
  const farm = (extra) => ({ pl: { 0: { t: NOW - H } }, ...extra });
  let m = mgr({ farm: farm({ fp: 10, fh: 9 }) });
  assert.equal(await m.plant(0, STRAWBERRY), 'mastery'); assert.equal(FB.updates.length, 0);
  m = mgr({ farm: farm({ fp: 3, fh: 10 }) });
  assert.equal(await m.plant(0, STRAWBERRY), 'points'); assert.equal(FB.updates.length, 0);
  m = mgr({ farm: farm({ fp: 10, fh: 10 }) });
  assert.equal(await m.plant(0, STRAWBERRY), 'ok');
  assert.deepEqual(last(), { path: '', upd: { 'farms/me/pl/0/c': 2, 'farms/me/pl/0/at': '__ts', 'farms/me/fp': { inc: -4 } } });
  m = mgr({ farm: farm({}) });
  assert.equal(await m.plant(0, POTATO), 'ok');
  assert.deepEqual(last().upd, { 'farms/me/pl/0/c': 1, 'farms/me/pl/0/at': '__ts' }, '감자는 포인트가 안 든다');
  m = mgr({ farm: { pl: { 0: { t: NOW - 3 * H, c: 1, at: NOW - 2 * H, d: NOW - H } } } });
  assert.equal(await m.plant(0, POTATO), 'untilled', '수확한 밭에는 갈기 전에 못 심는다');
  assert.equal(FB.updates.length, 0);
  assert.equal(await mgr({ farm: farm({}), mine: false }).plant(0, POTATO), 'fail');
});

test('쓰기: 수확은 수확 시각·포인트·횟수·지갑 코인을 쓰기 한 번에', async () => {
  const m = mgr({ farm: { pl: { 0: { t: NOW - 46 * H, c: 2, at: NOW - 45 * H, w: NOW - 30 * H }, 1: { t: NOW - 2 * H, c: 1, at: NOW - H } } } });
  assert.equal(await m.harvest(1), null, '덜 자랐다');
  assert.equal(FB.updates.length, 0);
  const r = await m.harvest(0);
  assert.deepEqual([r.coins, r.points, r.name], [4500, 8, '딸기']);
  assert.equal(FB.updates.length, 1);
  assert.deepEqual(last(), { path: '', upd: { 'farms/me/pl/0/d': '__ts', 'farms/me/fp': { inc: 8 }, 'farms/me/fh': { inc: 1 }, 'wallet/me/c': { inc: 4500 }, 'wallet/me/e': { inc: 4500 } } });
  const denied = mgr({ farm: { pl: { 0: { t: NOW - 22 * H, c: 1, at: NOW - 21 * H } } } });
  FB.fail = true;
  assert.equal(await denied.harvest(0), null, '규칙이 거부하면 수확하지 않은 것');
});

test('쓰기: 심기 취소는 x 에 본 작물의 심은 시각만 쓰고, 다른 작물이 된 밭·빈 밭·손님은 쓰지 않는다', async () => {
  const farm = () => ({ pl: { 0: { t: NOW - 6 * H, c: 1, at: NOW - 5 * H }, 1: { t: NOW - H } } });
  const m = mgr({ farm: farm() });
  assert.equal(await m.cancelCrop(0, NOW - 5 * H), 'ok');
  assert.deepEqual(FB.updates, [{ path: '', upd: { 'farms/me/pl/0/x': NOW - 5 * H } }], '코인·포인트·수확 칸은 쓰지 않는다');
  FB.updates.length = 0;
  assert.equal(await m.cancelCrop(0, NOW - 99 * H), 'state', '묻는 사이에 다른 작물이 된 밭');
  assert.equal(await m.cancelCrop(1, NOW - H), 'state', '빈 밭');
  assert.equal(await m.cancelCrop(2, 0), 'state', '안 간 땅');
  assert.equal(await mgr({ farm: farm(), mine: false }).cancelCrop(0, NOW - 5 * H), 'fail', '손님');
  const done = mgr({ farm: { pl: { 0: { t: NOW - 30 * H, c: 1, at: NOW - 25 * H, d: NOW - H } } } });
  assert.equal(await done.cancelCrop(0, NOW - 25 * H), 'state', '수확한 밭');
  const cancelled = mgr({ farm: { pl: { 0: { t: NOW - 6 * H, c: 1, at: NOW - 5 * H, x: NOW - 5 * H } } } });
  assert.equal(await cancelled.cancelCrop(0, NOW - 5 * H), 'state', '이미 취소한 밭');
  assert.deepEqual(FB.updates, []);
  const denied = mgr({ farm: farm() });
  FB.fail = true;
  assert.equal(await denied.cancelCrop(0, NOW - 5 * H), 'fail', '규칙이 거부하면 취소하지 않은 것');
  assert.equal(denied.working, false);
  FB.fail = false;
  let release;
  const slow = mgr({ farm: farm() });
  FB.hold = new Promise((r) => { release = r; });
  const first = slow.cancelCrop(0, NOW - 5 * H);
  assert.equal(await slow.cancelCrop(0, NOW - 5 * H), 'busy', '쓰기가 나가는 중의 되풀이');
  release(); assert.equal(await first, 'ok');
  assert.equal(FB.updates.length, 1);
});

test('쓰기: 그 밭의 물주기 일을 하던 중에 취소하면 같은 쓰기에서 j 를 접고 일도 끝난다, 다른 밭의 일은 그대로', async () => {
  const at = NOW - 13 * H, farm = { pl: { 0: { t: at - H, c: 2, at }, 1: { t: NOW - 3 * H, c: 1, at: NOW - 2 * H } } };
  const m = mgr({ farm });
  try {
    assert.equal(await m.startWork(0, 'w'), 'ok');
    assert.equal(await m.cancelCrop(1, NOW - 2 * H), 'ok');
    assert.deepEqual(last().upd, { 'farms/me/pl/1/x': NOW - 2 * H }, '다른 밭의 취소는 일을 건드리지 않는다');
    assert.deepEqual(m.work, { i: 0, kind: 'w' });
    assert.equal(await m.cancelCrop(0, at), 'ok');
    assert.deepEqual(last().upd, { 'farms/me/pl/0/x': at, 'farms/me/j': null });
    assert.equal(m.work, null, '물주기 막대가 사라진다');
    FB.now = NOW + WORK_END; m.tick();
    assert.equal(FB.updates.filter((u) => 'farms/me/pl/0/w' in u.upd).length, 0, '끝내기 쓰기는 나가지 않는다');
  } finally { m.stop(); }
});

// ---- 밭 보기 창의 취소 단추: DOM 을 가짜로 바꿔 실제 farmui 를 돌린다 ----
const UI = (globalThis.__uiFarm = { modals: [], confirms: [], answer: true, beforeAnswer: null });
STUBS['../shared/util'] = `export const el = (tag, attrs = {}, kids = []) => ({ tag, attrs, text: attrs.text ?? '', kids: [...kids], onclick: null, disabled: false, set innerHTML(v) { this.kids = []; }, append(...c) { this.kids.push(...c); } });`;
STUBS['./ui'] = `
  const UI = globalThis.__uiFarm;
  export const modal = (title, body, actions, wide, onClose) => { const m = { title, body, root: { append() {} }, closed: false, close() { if (this.closed) return; this.closed = true; onClose && onClose(); } }; UI.modals.push(m); return m; };
  export const withCloseX = () => {};
  export const confirmModal = async (msg, label) => { UI.confirms.push({ msg, label }); if (UI.beforeAnswer) await UI.beforeAnswer(); return UI.answer; };`;
const { farmInteract } = await import('../src/game/farmui.ts');
const textsOf = (n) => [n.text, ...n.kids.flatMap((k) => (typeof k === 'object' ? textsOf(k) : []))].filter(Boolean);
const findBtn = (n, re) => (n.tag === 'button' && re.test(n.text) ? n : n.kids.map((k) => (typeof k === 'object' ? findBtn(k, re) : null)).find(Boolean) ?? null);
const uiWorld = (m) => ({ ...m.ctx, farm: m, home: m.home, toast: m.ctx.toast, wallet: m.ctx.wallet });
const openView = (m, i = 0) => { UI.modals.length = 0; UI.confirms.length = 0; UI.answer = true; UI.beforeAnswer = null; farmInteract(uiWorld(m), i); return UI.modals[UI.modals.length - 1]; };
const tick = () => new Promise((r) => setImmediate(r));

test('밭 보기 창: 내 자라는 작물에 "심기 취소" 단추, 묻고 나서 보상 없이 취소하고 창이 닫힌다', async () => {
  const at = NOW - 5 * H, m = mgr({ farm: { pl: { 0: { t: NOW - 6 * H, c: 1, at } } } });
  const view = openView(m);
  try {
    assert.ok(view, '자라는 중인 밭은 밭 보기 창이 뜬다');
    const b = findBtn(view.body, /감자 심기 취소/);
    assert.ok(b, '취소 단추');
    UI.answer = false;
    b.onclick(); await tick();
    assert.equal(UI.confirms.length, 1);
    assert.match(UI.confirms[0].msg, /수확도 환불도 없이/, '보상·환불이 없다고 알린다');
    assert.deepEqual(FB.updates, [], '묻고 "취소"를 고르면 아무것도 쓰지 않는다');
    assert.equal(view.closed, false);
    UI.answer = true;
    b.onclick(); await tick(); await tick();
    assert.deepEqual(FB.updates, [{ path: '', upd: { 'farms/me/pl/0/x': at } }]);
    assert.ok(toasts.some((t) => t.includes('심기를 취소했어요')));
    assert.equal(view.closed, true, '취소하면 창이 닫힌다');
    m.data = { pl: { 0: { t: NOW - 6 * H, c: 1, at, x: at } } };
    assert.equal(m.action(0), 'till', '취소한 밭은 안 간 땅이라 F 가 밭 갈기');
    assert.equal(m.hintText(0).startsWith('F 밭 갈기'), true);
  } finally { view.close(); }
});

test('밭 보기 창: 묻는 사이에 다른 작물이 된 밭은 취소하지 않고 알린다, 다 자란 작물도 취소할 수 있다', async () => {
  const at = NOW - 5 * H, m = mgr({ farm: { pl: { 0: { t: NOW - 6 * H, c: 1, at } } } });
  let view = openView(m);
  try {
    const b = findBtn(view.body, /감자 심기 취소/);
    UI.beforeAnswer = async () => { m.data = { pl: { 0: { t: NOW - 2 * H, c: 3, at: NOW - H, d: NOW - 3 * H } } }; };
    b.onclick(); await tick(); await tick();
    assert.deepEqual(FB.updates, [], '다른 작물을 취소하지 않는다');
    assert.ok(toasts.some((t) => t.includes('이미 바뀌어서')));
    view.close();
    FB.updates.length = 0; toasts.length = 0;
    const growing = mgr({ farm: { pl: { 0: { t: NOW - 60 * H, c: 1, at: NOW - 10 * H } } } });
    view = openView(growing);
    FB.now = NOW + 15 * H; growing.listeners.forEach((f) => f());
    assert.ok(findBtn(view.body, /수확하기/), '열어 둔 창에서 익은 작물을 수확할 수 있다');
    const rb = findBtn(view.body, /감자 심기 취소/);
    assert.ok(rb, '창을 연 채로 다 자라도 취소 단추가 남는다');
    assert.ok(textsOf(view.body).some((t) => t.includes('다 자랐어요')));
    rb.onclick(); await tick(); await tick();
    assert.deepEqual(FB.updates, [{ path: '', upd: { 'farms/me/pl/0/x': NOW - 10 * H } }]);
  } finally { FB.now = NOW; UI.modals.forEach((v) => v.close()); }
});

test('밭 보기 창: 손님과 빈 밭에는 취소 단추가 없다', () => {
  const guest = mgr({ farm: { pl: { 0: { t: NOW - 6 * H, c: 1, at: NOW - 5 * H } } }, mine: false });
  const gv = openView(guest);
  try { assert.equal(findBtn(gv.body, /심기 취소/), null); } finally { gv.close(); }
  const empty = mgr({ farm: { pl: { 0: { t: NOW - H } } } });
  assert.equal(empty.action(0), 'plant', '빈 밭은 작물 고르기');
});

// ---- 날라차기: 5P·코인과 맞힌 한 사람·충격파 대상의 이벤트가 쓰기 하나로 묶인다 (shared/flyingkick.ts kickUpdate) ----
// 지갑 칸은 지갑 규칙(wallet/$uid 의 .validate 전체 식)으로, 농장·접속 표시 칸은 각 .validate 로 본다
const kickWorld = (farm = {}, extra = {}, wallet = {}) => ({ farms: { me: { fp: 12, ...farm } }, wallet: { me: { c: 20000, e: 20000, sp: 0, ...wallet } }, players: { me: { x: 1, y: 1 }, T: { x: 2, y: 1 }, U: { x: 1, y: 2 }, V: { x: 2, y: 2 } }, ...extra });
const PRICE = 3000;
const sentinels = (target, wave = [], price = PRICE) => kickUpdate('me', target, '__ts', (n) => ({ inc: n }), price, wave);
const hit = (uid) => ({ uid, dx: 1, dy: 0 });
const ev = { f: 'me', dx: 1, dy: 0, t: '__ts' };
const walletOk = (tree, upd, now = NOW) => {
  const next = applyUpdate(tree, upd, now);
  return !!new Function('root', 'data', 'newData', 'now', 'auth', `return (${rules.wallet.$uid['.validate']});`)(snap(tree, []), snap(tree, ['wallet', 'me']), snap(next, ['wallet', 'me']), now, { uid: 'me' });
};
String.prototype.matches = function (re) { return re.test(this); }; // Firebase 규칙 식의 문자열 메서드 (이 파일 안에서만)
String.prototype.beginsWith = function (s) { return this.startsWith(s); };
// Firebase 는 쓴 노드와 그 아래 모든 노드의 .validate 를 본다: 통째로 쓴 표식(farms/me/k)은 t·u·w 칸 규칙까지 따로 본다
function allowedDeep(tree, upd, now = NOW) {
  const next = applyUpdate(tree, upd, now), paths = [];
  const walk = (path, v) => { paths.push(path); if (v && typeof v === 'object') for (const [k, c] of Object.entries(v)) walk(`${path}/${k}`, c); };
  for (const p of Object.keys(upd).filter((q) => q.startsWith('farms/') || q.startsWith('players/'))) walk(p, p.split('/').reduce((n, s) => (n && typeof n === 'object' ? n[s] : undefined), next));
  return paths.every((p) => {
    const r = ruleAt(p);
    if (!r) return true;
    const names = Object.keys(r.vars);
    return !!new Function('root', 'data', 'newData', 'now', 'auth', ...names, `return (${r.rule});`)(snap(tree, []), snap(tree, p.split('/')), snap(next, p.split('/')), now, { uid: 'me' }, ...names.map((n) => r.vars[n]));
  });
}
const kickOk = (tree, upd) => allowedDeep(tree, upd) && (!Object.keys(upd).some((p) => p.startsWith('wallet/')) || walletOk(tree, upd));

test('날라차기: 5P 와 코인을 같은 쓰기에 낸 발동만 통하고, 맞힌 발동도 빗나간 발동도 똑같이 낸다', () => {
  assert.equal(KICK_SPEND_POINTS, 5);
  assert.equal(sentinels(hit('T'))['farms/me/fp'].inc, -KICK_SPEND_POINTS);
  assert.equal(kickOk(kickWorld(), sentinels(hit('T'))), true, '맞힌 발동');
  assert.equal(kickOk(kickWorld(), sentinels(null)), true, '빗나간 발동도 5P 와 코인을 낸다');
  assert.equal(kickOk(kickWorld({ fp: 5 }), sentinels(hit('T'))), true, '딱 5P 로도');
  assert.equal(kickOk(kickWorld({ fp: 4 }), sentinels(hit('T'))), false, '포인트가 모자라면 거부');
  assert.equal(kickOk(kickWorld({}, {}, { c: 3000 }), sentinels(hit('T'))), true, '딱 3000코인으로도');
  assert.equal(kickOk(kickWorld({}, {}, { c: 2999 }), sentinels(hit('T'))), false, '코인이 모자라면 거부');
});

test('날라차기: 코인은 어둠의 빠따 가격표 칸(없으면 3000)과 정확히 같아야 하고, 다른 칸을 끼워 넣지 못한다', () => {
  const priced = (p) => kickWorld({}, { config: { prices: { darkbat: p } } });
  assert.equal(kickOk(kickWorld(), sentinels(hit('T'), [], 2999)), false, '덜 냄');
  assert.equal(kickOk(kickWorld(), sentinels(hit('T'), [], 3001)), false, '더 냄');
  assert.equal(kickOk(priced(1200), sentinels(hit('T'), [], 1200)), true, '가격표대로');
  assert.equal(kickOk(priced(1200), sentinels(hit('T'), [], 3000)), false, '가격표가 있으면 기본값은 안 통한다');
  const w = (upd) => ({ ...sentinels(hit('T')), ...upd });
  assert.equal(kickOk(kickWorld(), w({ 'wallet/me/bd': { inc: 1 } })), false, '어둠의 빠따를 끼워 늘림');
  assert.equal(kickOk(kickWorld(), w({ 'wallet/me/bt': { inc: 1 } })), false, '빠따를 끼워 늘림');
  assert.equal(kickOk(kickWorld(), w({ 'wallet/me/bait': 5 })), false, '미끼를 끼워 늘림');
  assert.equal(kickOk(kickWorld(), w({ 'wallet/me/es': 3 })), false, '주문서를 끼워 늘림');
  assert.equal(kickOk(kickWorld(), w({ 'wallet/me/gt': 'U' })), false, '선물 표시');
  assert.equal(kickOk(kickWorld(), w({ 'wallet/me/b': 'bait' })), false, '결제 표시가 kick 이 아니면 표식이 거부');
});

test('날라차기: 가격표 칸이 0·음수·소수·글자면 기본 3000 으로 (0 때문에 발동이 막히지 않는다). 화면·표식 규칙·지갑 규칙이 같은 값', () => {
  for (const bad of [0, -5, 1200.5, 0.5, '1200']) {
    const priced = kickWorld({}, { config: { prices: { darkbat: bad } } });
    assert.equal(kickCoinPrice({ darkbat: bad }), 3000, `화면 ${JSON.stringify(bad)}`);
    assert.equal(kickOk(priced, sentinels(hit('T'), [], 3000)), true, `3000 으로 낸 발동 ${JSON.stringify(bad)}`);
    assert.equal(kickOk(priced, sentinels(null, [], 3000)), true, `빗나가도 ${JSON.stringify(bad)}`);
    for (const p of [0, 1, 1200]) assert.equal(kickOk(priced, sentinels(hit('T'), [], p)), false, `기본값이 아닌 ${p} 는 거부 ${JSON.stringify(bad)}`);
  }
  assert.equal(kickCoinPrice(undefined), 3000);
  assert.equal(kickCoinPrice({}), 3000);
  assert.equal(kickCoinPrice({ darkbat: 1 }), 1);
  assert.equal(kickCoinPrice({ darkbat: 1200 }), 1200);
  assert.equal(kickOk(kickWorld({}, { config: { prices: { darkbat: 1 } } }), sentinels(hit('T'), [], 1)), true, '1 코인도 가격표대로');
});

test('날라차기: 동작(이모트 16)은 접속 표시 규칙에 막히지 않고, 받는 쪽은 밀치기 자세로 읽는다', () => {
  assert.equal(rules.players.$uid.e, undefined, '이모트 칸에 별도 규칙이 없다');
  assert.equal(rules.players.$uid.$other, undefined, '모르는 칸을 막는 규칙도 없다');
  const emote = { 'players/me/e': { t: KICK_EMOTE, at: '__ts' } };
  assert.equal(writable(kickWorld(), emote), true, '내 접속 표시에 쓸 수 있다');
  assert.equal(writable(kickWorld(), emote, 'T'), false, '남의 접속 표시에는 못 쓴다');
  assert.equal(allowedDeep(kickWorld(), emote), true);
  assert.equal(allowedDeep(kickWorld(), { 'players/me/e': { t: KICK_EMOTE, at: '__ts' }, ...sentinels(hit('T')) }), true, '발동 쓰기와 같은 판에서도');
});

test('날라차기: 이벤트·표식만 따로 보내거나 코인 없이 보낸 쓰기는 거부', () => {
  const noCoin = (target) => Object.fromEntries(Object.entries(sentinels(target)).filter(([p]) => !p.startsWith('wallet/')));
  assert.equal(allowedDeep(kickWorld({}, { wallet: { me: { c: 20000, e: 20000, sp: 0, b: 'kick' } } }), noCoin(hit('T'))), false, '이전 결제 표시 b 만 남은 채 코인을 안 냄');
  assert.equal(allowedDeep(kickWorld(), noCoin(hit('T'))), false, '코인 없이 표식');
  assert.equal(allowedDeep(kickWorld(), { 'players/T/push': { ...ev, k: 1 } }), false, '이벤트만');
  const loose = { 'farms/me/k/t': '__ts', 'farms/me/k/u': 'T', 'farms/me/fp': { inc: -5 }, 'players/T/push': { ...ev, k: 1 } };
  assert.equal(allowedDeep(kickWorld(), loose), false, '표식을 한 칸씩 쪼개 써서 코인 검사를 비켜 가기');
  assert.equal(allowedDeep(kickWorld(), { ...loose, 'wallet/me/b': 'kick' }), false, '결제 표시만 쓰고 코인은 안 냄');
  assert.equal(allowedDeep(kickWorld(), { ...loose, 'wallet/me/b': 'kick', 'wallet/me/c': 17000 }), true, '코인을 정확히 내면 쪼개 써도 같다 (표식 칸이 지갑을 직접 본다)');
  assert.equal(allowedDeep(kickWorld(), { ...loose, 'wallet/me/b': 'kick', 'wallet/me/c': 17001 }), false, '코인을 덜 냄');
});

test('날라차기: 같은 순간(ms)에 남은 표식으로 코인 없이 이벤트만 더 보내는 길도 막힌다', () => {
  const stale = kickWorld({ k: { t: NOW, u: 'T' } }, {}, { b: 'kick' });
  assert.equal(allowed(stale, { 'players/T/push': { ...ev, k: 1 } }), false, '값을 안 내고');
  assert.equal(allowed(stale, { 'farms/me/fp': { inc: -5 }, 'players/T/push': { ...ev, k: 1 } }), false, '5P 만 내고 (코인 없이 두 번째 이벤트)');
  assert.equal(allowed(stale, { 'farms/me/fp': { inc: -4 }, 'players/T/push': { ...ev, k: 1 } }), false);
});

test('날라차기: 충격파는 표식에 적힌 칸의 사람에게만, 맞힌 사람이 있을 때만, 한 칸에 한 사람씩 나간다', () => {
  const wv = (ws, target = hit('T')) => sentinels(target, ws);
  assert.equal(kickOk(kickWorld(), wv(['U', 'V'])), true, '맞힌 사람 + 충격파 둘');
  assert.equal(kickOk(kickWorld(), wv(['U'])), true);
  assert.deepEqual(Object.keys(wv(['U', 'V'])).filter((p) => p.endsWith('/push')).sort(), ['players/T/push', 'players/U/push', 'players/V/push']);
  assert.equal(kickOk(kickWorld(), wv(['U', 'V'], null)), true, '빗나가면 충격파를 싣지 않는다 (싣지 않은 쓰기가 통한다)');
  assert.equal(Object.keys(wv(['U'], null)).some((p) => p.endsWith('/push')), false);
  const w2 = (u, over = {}) => ({ ...sentinels(hit('T'), ['U']), [`players/${u}/push`]: { ...ev, k: 2, p: 'T', i: '0', ...over } });
  assert.equal(kickOk(kickWorld(), w2('V')), false, '표식에 없는 사람(V)에게');
  assert.equal(kickOk(kickWorld(), { ...sentinels(hit('T'), ['U']), 'players/V/push': { ...ev, k: 2, p: 'T', i: '0' } }), false, '칸 0 은 U 의 것');
  assert.equal(kickOk(kickWorld(), w2('U', { i: '1' })), false, '다른 칸 번호');
  assert.equal(kickOk(kickWorld(), w2('U', { i: 0 })), false, '칸 번호는 글자');
  assert.equal(kickOk(kickWorld(), w2('U', { p: 'V' })), false, '맞힌 사람이 표식과 다름');
  assert.equal(kickOk(kickWorld(), w2('U', { i: undefined })), false, '칸 번호 없음');
  assert.equal(kickOk(kickWorld(), w2('U', { n: 2 })), false, '장풍 칸과 섞임');
  assert.equal(kickOk(kickWorld(), w2('U', { b: 1 })), false, '빠따 칸과 섞임');
  assert.equal(kickOk(kickWorld(), w2('U', { r: true })), false, '되받기 칸과 섞임');
  assert.equal(kickOk(kickWorld(), w2('U', { k: 1 })), false, '충격파 대상에게 맞힌 사람 종류로');
  assert.equal(kickOk(kickWorld(), { ...sentinels(hit('T')), 'players/U/push': { ...ev, k: 2, p: 'T', i: '0' } }), false, '표식에 충격파가 없는데 보냄');
  assert.equal(kickOk(kickWorld(), { ...sentinels(null), 'players/U/push': { ...ev, k: 2, p: '-', i: '0' } }), false, '빗나간 발동에 충격파');
  assert.equal(kickOk(kickWorld({ k: { t: NOW - 5000, u: 'T' } }), { 'farms/me/k/w/0': 'U', 'farms/me/fp': { inc: -5 }, 'players/U/push': { ...ev, k: 2, p: 'T', i: '0' } }), false, '새 표식(값) 없이 칸만 적어서 충격파');
  const slots = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`farms/me/k/w/${i}`, `X${i}`]));
  assert.equal(kickOk(kickWorld(), { ...sentinels(hit('T')), 'farms/me/k/w/6': 'U' }), false, '칸은 0~5');
  assert.equal(kickOk(kickWorld(), { ...sentinels(hit('T')), ...slots(6) }), true, '여섯 칸까지');
  assert.equal(kickOk(kickWorld(), { ...sentinels(hit('T')), 'farms/me/k/w/0': 'T' }), false, '맞힌 사람을 충격파에 또');
  assert.equal(kickOk(kickWorld(), { ...sentinels(hit('T')), 'farms/me/k/w/0': 'me' }), false, '나에게');
});

test('날라차기: 포인트 없이 보낸 이벤트·두 사람에게 보낸 이벤트·낸 값이 다른 쓰기·지난 표식 재사용은 거부', () => {
  assert.equal(allowedDeep(kickWorld(), { 'farms/me/fp': { inc: -5 }, 'players/T/push': { ...ev, k: 1 } }), false, '표식 없이 포인트만 내고 보냄');
  assert.equal(allowedDeep(kickWorld(), { ...sentinels(hit('T')), 'players/U/push': { ...ev, k: 1 } }), false, '한 번 낸 값으로 두 번째 사람에게');
  assert.equal(allowedDeep(kickWorld(), { ...sentinels(hit('T')), 'players/U/push': { ...ev, k: 1, dx: 0, dy: 1 } }), false, '방향이 달라도 마찬가지');
  assert.equal(allowedDeep(kickWorld(), { ...sentinels(hit('U')), 'players/T/push': { ...ev, k: 1 } }), false, '표식의 사람과 다른 사람');
  assert.equal(allowedDeep(kickWorld(), { ...sentinels(hit('T')), 'farms/me/fp': { inc: -4 } }), false, '덜 냄');
  assert.equal(allowedDeep(kickWorld(), { ...sentinels(hit('T')), 'farms/me/fp': { inc: -6 } }), false, '더 냄');
  assert.equal(allowedDeep(kickWorld({ k: { t: NOW - 1000, u: 'T' } }), { 'players/T/push': { ...ev, k: 1 } }), false, '지난 발동의 표식으로 다시');
  assert.equal(allowedDeep(kickWorld({ k: { t: NOW, u: 'T' } }), { 'players/T/push': { ...ev, k: 1 } }), false, '같은 순간(ms)에 남은 지난 표식으로 값을 안 내고 이벤트만');
  assert.equal(allowedDeep(kickWorld({ k: { t: NOW, u: 'T' } }), { 'farms/me/fp': { inc: -4 }, 'players/T/push': { ...ev, k: 1 } }), false, '같은 순간의 표식과 4P');
  assert.equal(allowedDeep(kickWorld({ k: { t: NOW, u: 'T' } }), { 'farms/me/fp': { inc: -5 }, 'players/T/push': { ...ev, k: 1 } }), false, '같은 순간이어도 5P 만 내서는 안 된다 (표식을 이 쓰기에서 새로 써야 코인도 낸다)');
  assert.equal(allowedDeep(kickWorld(), { ...sentinels(hit('T')), 'farms/me/k/x': 1 }), false, '표식에 다른 칸');
});

test('날라차기: 장풍·빠따·되받기 칸과 섞이지 않고, 보통 밀치기는 그대로 통한다', () => {
  for (const extra of [{ n: 2 }, { b: 1 }, { r: true }]) assert.equal(allowedDeep(kickWorld({}, { users: { me: { own: { wave: true } } } }), { ...sentinels(hit('T')), 'players/T/push': { ...ev, k: 1, ...extra } }), false, JSON.stringify(extra));
  assert.equal(allowedDeep(kickWorld(), { 'players/T/push': ev }), true, '보통 밀치기');
  assert.equal(allowedDeep(kickWorld(), { 'players/T/push': { ...ev, k: 2 } }), false, '모르는 종류');
});

// ---- 밭 앞에서 F 한 번에 하는 일 (2026-12-01 저장소 주인 요청: 어느 밭이든 같은 창이 떠서 불편했다) ----
test('밭 F: 잠긴 밭은 늘리기 · 안 간 밭은 갈기 · 간 밭은 심기 · 다 자라면 수확 · 자라는 중과 손님은 보기', async () => {
  const pl = {
    0: { t: NOW - H - 1000 },                                   // 갈아 둔 빈 밭
    1: { t: NOW - H - 1000, c: 3, at: NOW - H },                // 상추: 한 시간 전에 심어 다 자랐다
    2: { t: NOW - 1000, c: 3, at: NOW - 500 },                  // 상추: 방금 심었다
    3: { t: NOW - 13 * H - 1000, c: 2, at: NOW - 13 * H },      // 딸기: 물 줄 때(12~36시간)
  };
  const brick = mgr({ tier: 3, farm: { pl } });
  assert.deepEqual([0, 1, 2, 3, 4, 6].map((i) => brick.action(i)), ['plant', 'harvest', 'view', 'view', 'till', 'buy']);
  const guest = mgr({ tier: 3, farm: { pl }, mine: false });
  assert.deepEqual([0, 1, 4, 6].map((i) => guest.action(i)), ['view', 'view', 'view', 'view'], '손님은 보기만');
  // 순수 판정 (shared/farm.ts plotAction): 내 밭이 아니면 무엇이든 보기, 그 밭의 일을 하는 중이면 아무것도 안 한다
  const raw = F.plotView(null, 0, NOW);
  assert.equal(F.plotAction(false, true, raw, false), 'view');
  assert.equal(F.plotAction(true, true, raw, true), 'none');
  assert.equal(F.plotAction(true, false, raw, false), 'buy');
  assert.equal(F.plotAction(true, true, raw, false), 'till');
});

test('밭 F: 일을 시작하면 머리 위 막대가 차고, 그 밭의 F 는 쉬며, 접으면 막대가 사라진다', async () => {
  const m = mgr({ farm: { pl: {} } });
  try {
    assert.equal(m.progress(), undefined, '일을 안 하면 막대가 없다');
    assert.equal(m.action(0), 'till');
    assert.equal(await m.startWork(0, 't'), 'ok');
    assert.deepEqual(m.progress(NOW), { p: 0, parts: 6 });
    assert.deepEqual(m.progress(NOW + 15000), { p: 0.5, parts: 6 }, '30초 일의 절반');
    assert.equal(m.action(0), 'none', '하는 중인 밭의 F 는 아무것도 하지 않는다');
    assert.equal(m.action(1), 'till', '다른 밭은 그대로');
  } finally { m.cancelWork(); }
  assert.equal(m.progress(), undefined);
});

test('밭 F: 화면은 밭의 상태에 맞는 일을 바로 하고, 누르고 있어 반복된 F 로는 하지 않으며, 일의 진행을 머리 위 막대로 넘긴다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').split('\r').join('');
  const world = read('../src/game/world.ts'), ui = read('../src/game/farmui.ts');
  assert.ok(world.includes("if (fm && !this.input.interactRepeat) { this.input.releaseAll(); farmInteract(this, fm.i); }"));
  assert.ok(world.includes('this.home.chopProgress(now) ?? this.mine.progress(now) ?? this.farm.progress()'));
  for (const s of ["if (a === 'buy') openPlotShop(w);", "else if (a === 'till') void startWork(w, i, 't');", "else if (a === 'plant') openPlantPicker(w, i);"]) assert.ok(ui.includes(s), s);
  assert.equal(/갈기 \(\$\{WORK_MS \/ 1000\}초\)`, 't'\)/.test(ui), false, '창 안의 갈기 단추는 없다');
});
