import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// TS 소스를 바로 불러온다. 생성자 매개변수 속성(collection.ts)은 타입 지우기만으로는 못 읽어 transform 으로 바꾼다 (portal-runtime.test.mjs 와 같은 방식)
registerHooks({
  resolve(spec, ctx, next) {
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

const { rollGold, MINE_MS, MINE_GAP_MS, MINE_MAX, PICK_MAX, PICK_COST_UNIT, PICK_TOTAL_COST, PICK_ITEM, pickCost, pickLevelOf, pickBonus, pickAttempts, goldMax } = await import('../src/shared/mine.ts');
test('킹 도감의 완성 대상에는 겨울 어종과 꽝이 들어가지 않는다', async () => {
  const { kingEligibleFish } = await import('../src/shared/winter.ts');
  const eligible = kingEligibleFish([{ id: 'carp' }, { id: 'ice-smelt' }, { id: 'boot', junk: true }]);
  assert.deepEqual(eligible.map((f) => f.id), ['carp']);
  const book = { carp: { k: 1 } };
  assert.equal(eligible.filter((f) => book[f.id]?.k > 0).length, eligible.length);
});
const { rodTierOf, ROD_BOOST, ROD_JUNK, ROD_GOODS, isOwnItem, itemById, kingChance, enhanceChance, starFactor, ICE_ROD, ICE_ROD_ID, ICE_ROD_TIER, ICE_ROD_STARS, SCROLL, KING_ROD_ID, KING_BASE_STARS, KING_MAX_STARS, KING_CRAFT_GOLD, KING_NEED_STARS, ROD_MAX_STARS } = await import('../src/shared/shop.ts');
const { fishColl, rollSize, rollKingSize, DEFAULT_FISH } = await import('../src/shared/fish.ts');

test('채광: 한 번에 1~3개, 1개 75% · 2개 20% · 3개 5%', () => {
  assert.equal(rollGold(() => 0), 1);
  assert.equal(rollGold(() => 0.7499), 1);
  assert.equal(rollGold(() => 0.75), 2);
  assert.equal(rollGold(() => 0.9499), 2);
  assert.equal(rollGold(() => 0.95), 3);
  assert.equal(rollGold(() => 0.9999), 3);
  let sum = 0; const N = 20000; let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < N; i++) { const n = rollGold(rnd); assert.ok(n >= 1 && n <= MINE_MAX); sum += n; }
  assert.ok(Math.abs(sum / N - 1.3) < 0.03, `평균 ${sum / N}`);
  // 규칙의 최소 간격은 곡괭이질보다 조금 짧다 (통신 지연으로 정상 쓰기가 거부되지 않게)
  assert.ok(MINE_GAP_MS < MINE_MS && MINE_GAP_MS >= 2000);
});

test('규칙 생성기의 상수가 클라이언트와 같다 (채광 간격·최대 개수·제작 금덩이)', async () => {
  const gen = readFileSync(new URL('../tools/gen-rules.cjs', import.meta.url), 'utf8');
  const m = /const MINE_GAP_MS = (\d+), MINE_MAX = (\d+), KING_CRAFT_GOLD = (\d+);/.exec(gen);
  assert.ok(m, 'gen-rules.cjs 에서 상수를 찾지 못함');
  assert.deepEqual([Number(m[1]), Number(m[2]), Number(m[3])], [MINE_GAP_MS, MINE_MAX, KING_CRAFT_GOLD]);
  // 금덩이가 함께 드는 품목 (2026-11-18): 품목과 금덩이 수가 생성기와 같고, 전부 보관함 품목이며 id 가 gg 로 시작한다 (규칙이 그 접두사로 가른다)
  const { GOLD_COST, isOwnItem: own2, itemById: byId2, ALL_ITEMS: all2 } = await import('../src/shared/shop.ts');
  const gg = /const GOLD_GOODS = (\{[^}]+\});/.exec(gen);
  assert.ok(gg, 'gen-rules.cjs 에서 GOLD_GOODS 를 찾지 못함');
  assert.deepEqual(new Function(`return ${gg[1]}`)(), { ...GOLD_COST });
  for (const id of Object.keys(GOLD_COST)) { assert.ok(id.startsWith('gg') && own2(id) && byId2(id).price > 0, id); }
  assert.deepEqual(all2.filter((i) => i.id.startsWith('gg')).map((i) => i.id).sort(), Object.keys(GOLD_COST).sort(), 'gg 로 시작하는 품목은 전부 금덩이 품목이어야 한다');
  const p = /const PICK_MAX = (\d+), PICK_COST_UNIT = (\d+);/.exec(gen);
  assert.ok(p, 'gen-rules.cjs 에서 곡괭이 상수를 찾지 못함');
  assert.deepEqual([Number(p[1]), Number(p[2])], [PICK_MAX, PICK_COST_UNIT]);
});

// ---- 곡괭이 업그레이드: 코인 전용 확정, 최대 10 ----
test('곡괭이: 목표 단계 L 의 값은 정확히 1000·L², 0→10 합계 385,000, 0단계는 무료 기본', () => {
  assert.equal(PICK_MAX, 10); assert.equal(PICK_COST_UNIT, 1000); assert.equal(PICK_ITEM, 'pick');
  for (let l = 1; l <= PICK_MAX; l++) assert.equal(pickCost(l), 1000 * l * l);
  assert.equal(PICK_TOTAL_COST, 385000);
  assert.equal(pickLevelOf(undefined), 0); assert.equal(pickLevelOf(null), 0); assert.equal(pickLevelOf(0), 0); // pi 칸이 없으면 0 (옛 지갑 호환)
  assert.equal(pickLevelOf(4), 4); assert.equal(pickLevelOf(99), PICK_MAX); assert.equal(pickLevelOf(-3), 0);
  assert.equal(isOwnItem(PICK_ITEM), false);   // 보관함 품목이 아니다: 결제 표시 b 만 남는다
  assert.equal(itemById(PICK_ITEM), undefined);
});

test('곡괭이: F 한 번에 단계+1 번, 금덩이는 기본 1/2/3(75/20/5%) + floor(단계/2), 10단계는 6~8개', () => {
  assert.equal(pickAttempts(0), 1); assert.equal(pickAttempts(10), 11);
  assert.equal(pickBonus(0), 0); assert.equal(pickBonus(1), 0); assert.equal(pickBonus(2), 1); assert.equal(pickBonus(9), 4); assert.equal(pickBonus(10), 5);
  assert.equal(goldMax(0), 3); assert.equal(goldMax(10), 8);
  assert.equal(rollGold(() => 0, 10), 6); assert.equal(rollGold(() => 0.75, 10), 7); assert.equal(rollGold(() => 0.95, 10), 8);
  assert.equal(rollGold(() => 0, 0), 1); assert.equal(rollGold(() => 0.99), 3);
  for (let lv = 0; lv <= PICK_MAX; lv++) for (const r of [0, 0.5, 0.8, 0.99]) { const n = rollGold(() => r, lv); assert.ok(n >= 1 + pickBonus(lv) && n <= goldMax(lv)); }
});

// ---- 얼음 낚싯대: 단일 영구 품목, 명품 20성급 고정, 강화·킹 없음 ----
test('얼음 낚싯대: 가격표 기본 1,000 코인의 보관함 품목, 등급 2·20성 고정, 일반 낚싯대와 서로 영향 없음', () => {
  assert.equal(ICE_ROD_ID, 'iceRod'); assert.equal(ICE_ROD.id, 'iceRod'); assert.equal(ICE_ROD.name, '얼음 낚싯대');
  assert.equal(ICE_ROD.price, 1000);
  assert.equal(itemById('iceRod'), ICE_ROD); assert.equal(isOwnItem('iceRod'), true); // 일반 구매(b='iceRod')로 보관함에 들어간다
  assert.equal(ICE_ROD_TIER, 2); assert.equal(ICE_ROD_STARS, 20);
  assert.ok(ICE_ROD.desc.includes('20성급') && ICE_ROD.desc.includes('강화'));
  // 얼음 계열 등급: 보유하면 2(명품 배수), 아니면 0. 일반 낚싯대는 얼음 낚시에 영향이 없고 반대도 같다
  assert.equal(rodTierOf({}, 'ice'), 0);
  assert.equal(rodTierOf({ iceRod: true }, 'ice'), 2);
  assert.equal(rodTierOf({ rod1: true, rod2: true, rod3: true }, 'ice'), 0);
  assert.equal(rodTierOf({ iceRod: true }), 0); assert.equal(rodTierOf({ iceRod: true }, 'normal'), 0);
  assert.equal(rodTierOf({ rod1: true, rod2: true }), 2); assert.equal(rodTierOf({ rod3: true, iceRod: true }), 3);
  assert.equal(ROD_BOOST[ICE_ROD_TIER], ROD_BOOST[2]); assert.equal(ROD_JUNK[ICE_ROD_TIER], ROD_JUNK[2]);
  assert.ok(starFactor(ICE_ROD_STARS) < starFactor(ROD_MAX_STARS)); // 명품 30성보다 약하다
  // 얼음 강화 경로가 없다: 지갑 칸·주문서 문구·계열 표가 남아 있지 않다
  assert.ok(!SCROLL.desc.includes('얼음'));
  assert.equal(itemById('iceRod1'), undefined); assert.equal(itemById('iceRod2'), undefined); assert.equal(itemById('iceRod3'), undefined);
});

test('킹 낚싯대: 등급 3, 배수는 명품과 같고 확률용 성은 35로 고정, 보관함 품목', () => {
  assert.equal(rodTierOf({}), 0);
  assert.equal(rodTierOf({ rod1: true }), 1);
  assert.equal(rodTierOf({ rod1: true, rod2: true }), 2);
  assert.equal(rodTierOf({ rod1: true, rod2: true, rod3: true }), 3);
  assert.equal(ROD_BOOST.length, 4); assert.equal(ROD_JUNK.length, 4);
  assert.equal(ROD_BOOST[3], ROD_BOOST[2]); assert.equal(ROD_JUNK[3], ROD_JUNK[2]);
  assert.equal(KING_BASE_STARS, 35);
  assert.ok(starFactor(KING_BASE_STARS) > starFactor(ROD_MAX_STARS)); // 만드는 순간 명품 30성보다 조금 좋다
  assert.equal(KING_NEED_STARS, ROD_MAX_STARS);
  assert.equal(ROD_GOODS[2].id, KING_ROD_ID);
  assert.equal(isOwnItem(KING_ROD_ID), true);   // 보관함(own)에 들어간다: 부서지면 지운다
  assert.equal(itemById(KING_ROD_ID).price, 20000);
  // 강화 확률표와 상한은 명품과 같다
  assert.equal(KING_MAX_STARS, 30);
  assert.equal(enhanceChance(0), 1); assert.equal(enhanceChance(9), 1);
  assert.ok(Math.abs(enhanceChance(29) - 0.817) < 1e-9);
});

test('킹 사이즈: 확률 0성 1% → 30성 5%, 크기는 최대 크기 × 1.5~2.0 이라 보통 낚시의 최대보다 항상 크다', () => {
  assert.ok(Math.abs(kingChance(0) - 0.01) < 1e-12);
  assert.ok(Math.abs(kingChance(10) - 0.0233333) < 1e-6);
  assert.ok(Math.abs(kingChance(30) - 0.05) < 1e-12);
  assert.equal(kingChance(99), kingChance(30));
  for (const f of DEFAULT_FISH) {
    if (f.junk) { assert.equal(rollKingSize(f, () => 0.5), 0); continue; }
    const lo = rollKingSize(f, () => 0), hi = rollKingSize(f, () => 0.999999), usual = rollSize(f, () => 0.999999);
    assert.ok(lo >= f.max * 1.5 - 0.5 && hi <= f.max * 2 + 0.5, `${f.id} ${lo}~${hi}`);
    assert.ok(lo > usual, `${f.id}: 킹 사이즈 최소 ${lo} 가 보통 최대 ${usual} 보다 커야 함`);
    assert.ok(usual <= f.max);
  }
  // 큰 쪽일수록 드물다: 가운데 난수는 범위의 아래쪽에 떨어진다
  const f = DEFAULT_FISH.find((x) => !x.junk && x.max >= 100) || DEFAULT_FISH.find((x) => !x.junk);
  assert.ok(fishColl.rollKingSize(f, () => 0.5) < f.max * 1.75);
});

// ---- 빠따: 방어 깨기 (2026-11-11 밸런스 패치) ----
const { BAT, DARK_BAT, GUARD_BREAK_MS, guardedOf, guardBrokenOf, assignBats, isOwnItem: isOwnShopItem } = await import('../src/shared/shop.ts');

test('빠따: 방어 판정은 갑옷 종류별·펫 Lv8 공통, 깨져 있는 동안은 방어가 없다', () => {
  const now = 1_000_000;
  assert.equal(BAT.id, 'bat'); assert.equal(BAT.kind, 'use'); assert.equal(BAT.price, 1000);
  assert.equal(isOwnItem('bat'), false); // 소모품: 보관함이 아니라 지갑(bt)에 센다
  assert.equal(GUARD_BREAK_MS, 60000);
  assert.equal(guardedOf(undefined, 'push', now), false);
  assert.equal(guardedOf({}, 'push', now), false);
  // 철벽 갑옷은 밀치기·끌기만, 푹신 갑옷은 말랑이만
  assert.equal(guardedOf({ pa: true }, 'push', now), true);
  assert.equal(guardedOf({ pa: true }, 'toss', now), false);
  assert.equal(guardedOf({ ta: true }, 'toss', now), true);
  assert.equal(guardedOf({ ta: true }, 'push', now), false);
  // 펫 Lv8(먹이 170) 이상은 둘 다 막는다. 데리고 있을 때만
  assert.equal(guardedOf({ pt: 'petdog', pl: 170 }, 'push', now), true);
  assert.equal(guardedOf({ pt: 'petdog', pl: 170 }, 'toss', now), true);
  assert.equal(guardedOf({ pt: 'petdog', pl: 169 }, 'push', now), false);
  assert.equal(guardedOf({ pl: 300 }, 'push', now), false);
  // 깨진 상태: gb(풀리는 시각)가 지금보다 뒤면 갑옷도 펫도 없는 것으로 본다. 시간이 지나면 저절로 돌아온다
  const broken = { pa: true, ta: true, pt: 'petdog', pl: 300, gb: now + 1 };
  assert.equal(guardBrokenOf(broken, now), true);
  assert.equal(guardedOf(broken, 'push', now), false);
  assert.equal(guardedOf(broken, 'toss', now), false);
  assert.equal(guardBrokenOf(broken, now + 1), false);
  assert.equal(guardedOf(broken, 'push', now + 1), true);
  assert.equal(guardBrokenOf({ gb: null }, now), false);
});

test('빠따: 방어 중인 사람에게만 한 개씩 쓰고, 모자라면 나머지는 막힌다', () => {
  assert.deepEqual(assignBats([], 5), []);
  assert.deepEqual(assignBats([false, false], 5), [{ bat: false, blocked: false, kind: 0 }, { bat: false, blocked: false, kind: 0 }]); // 방어가 없으면 안 쓴다
  assert.deepEqual(assignBats([true, false, true, true], 2), [
    { bat: true, blocked: false, kind: 1 }, { bat: false, blocked: false, kind: 0 }, { bat: true, blocked: false, kind: 1 }, { bat: false, blocked: true, kind: 0 },
  ]);
  assert.deepEqual(assignBats([true, true], 0), [{ bat: false, blocked: true, kind: 0 }, { bat: false, blocked: true, kind: 0 }]); // 빠따가 없거나 자동 사용을 껐다
  assert.equal(assignBats([true, true, true], 99).filter((x) => x.bat).length, 3);
});

test('어둠의 빠따: 있으면 보통 빠따보다 먼저 쓰고, 다 쓰면 보통 빠따로 넘어간다', () => {
  assert.deepEqual(assignBats([true, false, true, true, true], 1, 2).map((x) => x.kind), [2, 0, 2, 1, 0]);
  assert.deepEqual(assignBats([true, true, true, true, true], 1, 2).map((x) => x.blocked), [false, false, false, true, true]);
  assert.deepEqual(assignBats([true, true], 5, 0).map((x) => x.kind), [1, 1], '먼저 쓰기를 껐거나 없으면 보통 빠따만');
  assert.deepEqual(assignBats([false], 0, 9).map((x) => x.kind), [0], '방어가 없는 사람에게는 안 쓴다');
  // 값·품목: 소모품이고 보통 빠따보다 비싸다 (2026-11-17 사용자 결정: 3,000)
  assert.equal(DARK_BAT.price, 3000);
  assert.ok(DARK_BAT.price > BAT.price);
  assert.equal(isOwnShopItem(DARK_BAT.id), false);
  // 규칙: 생성기가 bd 를 빠따와 같은 식으로 다루고, 메시지의 b=2 는 bd 가 줄 때만 받는다
  const gen = readFileSync(new URL('../tools/gen-rules.cjs', import.meta.url), 'utf8');
  assert.ok(gen.includes("const bdNoUp = `${n('bd')} <= ${d('bd')}`;") && gen.includes('${buyDark}') && gen.includes("!= 'darkbat'"));
  const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8')).rules;
  for (const k of ['push', 'pull', 'toss']) {
    const v = rules.players.$uid[k]['.validate'];
    assert.ok(v.includes("newData.child('b').val() == 2 && newData.parent().parent().parent().child('wallet/' + auth.uid + '/bd').val() < root.child('wallet/' + auth.uid + '/bd').val()"), k);
  }
  assert.ok(rules.wallet.$uid['.validate'].includes("'darkbat'"));
});

// ---- 만렙 펫: 탑승은 없앴다 (2026-12-01). 크기는 Lv10 에 1.5배, 효과(속도·방어)는 그대로 ----
test('펫: 탑승이 없고, 크기는 Lv1 1배에서 Lv10 1.5배까지 고르게 커진다', async () => {
  const shop = await import('../src/shared/shop.ts');
  const { petScale, petSpeedMul, petGuard, PET_SCALE_MAX, PET_LEVEL_XP } = shop;
  for (const gone of ['petRiding', 'petCanRide', 'PET_RIDE_XP']) assert.equal(gone in shop, false, gone);
  assert.equal(PET_SCALE_MAX, 1.5);
  assert.equal(petScale(0), 1);
  assert.equal(petScale(300), 1.5);
  assert.equal(petScale(9999), 1.5);
  let prev = 0;
  for (const xp of PET_LEVEL_XP) { const s = petScale(xp); assert.ok(s > prev && s <= 1.5, `xp ${xp}: ${s}`); prev = s; }
  assert.equal(petSpeedMul(300), 1.25);
  assert.equal(petGuard(300), true);
  // 화면 코드에 탈것 그림·그리기가 남아 있지 않다
  const cos = readFileSync(new URL('../src/game/cosmetics.ts', import.meta.url), 'utf8');
  for (const gone of ['const MOUNT_ART', 'function drawMount', 'function mountCanvas']) assert.equal(cos.includes(gone), false, gone);
});

// ---- MineMgr: F 한 번에 단계+1 번, 그다음 멈춤 ----
const { mock } = await import('node:test');
const { MineMgr } = await import('../src/game/mine.ts');
const { G_GOLD } = await import('../src/game/map.ts');

function rig(level) {
  let t = 1000;
  mock.method(performance, 'now', () => t);
  const writes = [], pending = [];
  const rigState = { hold: false, ok: true };
  const w = {
    mapId: 'gold-mine', switching: false,
    map: { w: 3, h: 3, ground: Array.from({ length: 9 }, (_, i) => (i === 7 ? G_GOLD : 0)) }, // (1,2) 가 금덩어리
    me: { x: 1, y: 1, dir: 0, moving: false, locked: false, roomId: null },
    wallet: {
      pickLevel: level, gold: 0,
      mine(n) { writes.push({ n, at: t }); if (rigState.hold) return new Promise((r) => pending.push(r)); return Promise.resolve(rigState.ok); },
    },
    notes: [], note(m) { this.notes.push(m); }, catchNote() {}, toast() {},
  };
  const marks = [];
  const mgr = new MineMgr(w, { setMining: (on) => marks.push(on), stat() {} });
  const step = async (ms) => { for (let i = 0; i < ms / 100; i++) { t += 100; mgr.tick(t); await new Promise((r) => setImmediate(r)); } };
  return { w, mgr, writes, pending, rigState, marks, step, restore: () => mock.restoreAll() };
}

test('MineMgr: 곡괭이 단계+1 번을 차례로 치고 멈춘다 (0단계 1번, 10단계 11번), 쓰기 간격은 곡괭이질 시간 이상, 끝난 뒤 자동 재시작 없음', async () => {
  for (const level of [0, 3, 10]) {
    const r = rig(level);
    try {
      assert.equal(r.mgr.nextAttempts, level + 1);
      assert.equal(r.mgr.begin(), true);
      assert.equal(r.mgr.remaining, level + 1); assert.equal(r.mgr.attempts, level + 1);
      assert.equal(r.mgr.begin(), false); // 치는 중 F 무시
      await r.step(MINE_MS);
      assert.equal(r.writes.length, 1);
      if (level > 0) assert.equal(r.mgr.begin(), false); // 아직 치는 중이라 무시
      await r.step(MINE_MS * (level + 3));
      assert.equal(r.writes.length, level + 1);
      assert.equal(r.mgr.active, false);
      for (let i = 1; i < r.writes.length; i++) assert.ok(r.writes[i].at - r.writes[i - 1].at >= MINE_GAP_MS);
      for (const x of r.writes) assert.ok(x.n >= 1 + pickBonus(level) && x.n <= goldMax(level));
      if (level === 10) assert.ok(r.writes.every((x) => x.n >= 6 && x.n <= 8));
    } finally { r.restore(); }
  }
});

test('MineMgr: 한 묶음이 끝나면 멈춘다 (다시 F 를 누르기 전에는 더 안 친다)', async () => {
  const r = rig(2);
  try {
    r.mgr.begin();
    await r.step(MINE_MS * 5);
    assert.equal(r.writes.length, 3); assert.equal(r.mgr.active, false); assert.equal(r.mgr.remaining, 0);
    await r.step(MINE_MS * 5);
    assert.equal(r.writes.length, 3);
    assert.equal(r.mgr.begin(), true); // 다시 F: 새 묶음
    assert.equal(r.mgr.remaining, 3);
  } finally { r.restore(); }
});

test('MineMgr: 이동·돌아서기·맵 이동·단계 변경은 남은 횟수를 취소하고, 저장된 보상은 남는다', async () => {
  const cases = {
    '이동': (r) => { r.w.me.x = 2; },
    '이동 중': (r) => { r.w.me.moving = true; },
    '돌아서기': (r) => { r.w.me.dir = 1; },
    '맵 이동': (r) => { r.w.mapId = 'main'; },
    '맵 전환 중': (r) => { r.w.switching = true; },
    '업그레이드로 단계 변경': (r) => { r.w.wallet.pickLevel = 5; },
  };
  for (const [name, act] of Object.entries(cases)) {
    const r = rig(4);
    try {
      r.mgr.begin();
      await r.step(MINE_MS * 2);              // 두 번 저장됨
      assert.equal(r.writes.length, 2, name);
      await r.step(MINE_MS - 300);            // 세 번째 곡괭이질 도중
      act(r);
      await r.step(MINE_MS * 5);
      assert.equal(r.writes.length, 2, `${name}: 끝나지 않은 곡괭이질은 보상 없음`);
      assert.equal(r.mgr.active, false, name);
    } finally { r.restore(); }
  }
});

test('MineMgr: 저장을 기다리는 동안 취소·새 F 가 있어도 옛 비동기 완료가 다음 곡괭이질을 시작하거나 새 묶음을 바꾸지 않는다', async () => {
  const r = rig(3);
  try {
    r.rigState.hold = true;
    r.mgr.begin();
    await r.step(MINE_MS);
    assert.equal(r.writes.length, 1); assert.equal(r.mgr.saving, true);
    assert.equal(r.mgr.begin(), false);      // 저장 중 F 무시
    r.mgr.cancel();                          // (밀림 등) 저장 중에 취소
    assert.equal(r.mgr.active, false);
    r.rigState.hold = false;
    assert.equal(r.mgr.begin(), true);       // 새 묶음
    assert.equal(r.mgr.remaining, 4);
    r.pending.shift()(true);                 // 옛 저장이 이제 끝난다
    await new Promise((x) => setImmediate(x));
    assert.equal(r.mgr.remaining, 4);        // 새 묶음은 그대로
    assert.equal(r.writes.length, 1);
    await r.step(MINE_MS);
    assert.equal(r.writes.length, 2);        // 새 묶음의 첫 곡괭이질만
    // 맵 이동(left) 뒤 옛 저장 완료도 아무것도 시작하지 않는다
    r.rigState.hold = true;
    await r.step(MINE_MS);
    assert.equal(r.writes.length, 3);
    r.mgr.left(); r.w.mapId = 'main';
    r.rigState.hold = false;
    r.pending.shift()(true);
    await r.step(MINE_MS * 5);
    assert.equal(r.writes.length, 3); assert.equal(r.mgr.active, false);
  } finally { r.restore(); }
});

test('MineMgr: 저장이 실패하면 남은 횟수를 접고 멈춘다', async () => {
  const r = rig(5);
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (f) => realSetTimeout(f, 0); // 재시도 대기(700ms)를 줄인다
  try {
    r.rigState.ok = false;
    r.mgr.begin();
    await r.step(MINE_MS);
    await new Promise((x) => realSetTimeout(x, 20));
    assert.equal(r.writes.length, 2);        // 한 번 재시도
    assert.equal(r.mgr.active, false);
    await r.step(MINE_MS * 3);
    assert.equal(r.writes.length, 2);
  } finally { globalThis.setTimeout = realSetTimeout; r.restore(); }
});

test('MineMgr: 채광 중 표시(mn)는 곡괭이질마다 쓰지 않고 처음 한 번 켠다', async () => {
  const r = rig(4);
  try {
    r.mgr.begin();
    await r.step(MINE_MS * 6);
    assert.deepEqual(r.marks, [true]);
  } finally { r.restore(); }
});

test('겨울 물고기 풀: 일반 풀과 겹치지 않고 DB 목록에 영향받지 않는다', async () => {
  const { WINTER_FISH, pickWinterFish, winterFishById, isWinterFish } = await import('../src/shared/winter.ts');
  const { DEFAULT_FISH, fishById, setFishDefs } = await import('../src/shared/fish.ts');
  const ordinary = new Set(DEFAULT_FISH.map((f) => f.id));
  for (const f of WINTER_FISH) { assert.ok(isWinterFish(f.id)); assert.ok(!ordinary.has(f.id)); assert.equal(fishById(f.id), undefined); assert.ok(!f.time); }
  for (let i = 0; i < 300; i++) { const f = pickWinterFish(); assert.ok(winterFishById(f.id)); }
  setFishDefs([{ id: 'x', name: 'x', icon: 'x', rarity: 0, min: 1, max: 2, w: 1 }]); // 관리자 DB 목록을 바꿔도
  try { assert.ok(winterFishById(pickWinterFish().id)); } finally { setFishDefs(null); }
  assert.equal(pickWinterFish(() => 0, { noJunk: true, minRarity: 1 }).junk ?? false, false);
});

// ---- 2026-11-16 건의 반영: 붕어빵·햄스터 ----
test('붕어빵: 전설 등급 100점이고, 겨울 낚시 기대값이 정해 둔 선을 넘지 않는다', async () => {
  const { WINTER_FISH, winterFishById } = await import('../src/shared/winter.ts');
  const { RARITY_POINTS, MYTHIC } = await import('../src/shared/collection.ts');
  const { ROD_BOOST, ROD_JUNK, ICE_ROD_TIER, ICE_ROD_STARS, starFactor } = await import('../src/shared/shop.ts');
  const b = winterFishById('ice-bungeoppang');
  assert.ok(b && !b.junk && b.rarity === 3 && RARITY_POINTS[b.rarity] === 100);
  // collection.ts pick 과 같은 확률 (신화는 따로 굴린 뒤 나머지에 배수)
  const probs = (pool, opt) => {
    const out = new Map(), total0 = pool.reduce((s, f) => s + f.w, 0);
    let rest = 1;
    for (const f of pool.filter((f) => !f.junk && f.rarity >= MYTHIC)) { out.set(f.id, f.w / total0); rest -= f.w / total0; }
    let p = pool.filter((f) => f.junk || f.rarity < MYTHIC);
    if (opt.noJunk) p = p.filter((f) => !f.junk && f.rarity >= 1);
    const wOf = (f) => (f.junk ? f.w * opt.junkMul : f.w * (f.rarity >= 1 ? opt.boost * Math.pow(opt.tierMul, f.rarity) : 1));
    const total = p.reduce((s, f) => s + wOf(f), 0);
    for (const f of p) out.set(f.id, rest * wOf(f) / total);
    return out;
  };
  const ev = (pool, opt) => { const pr = probs(pool, opt); return pool.reduce((s, f) => s + (pr.get(f.id) || 0) * (f.junk ? 0 : RARITY_POINTS[f.rarity]), 0); };
  const rod = (tier, stars) => ({ boost: ROD_BOOST[tier], junkMul: ROD_JUNK[tier], tierMul: starFactor(stars) });
  const ice = rod(ICE_ROD_TIER, ICE_ROD_STARS);
  const p = probs(WINTER_FISH, ice).get('ice-bungeoppang'), pBait = probs(WINTER_FISH, { ...ice, noJunk: true }).get('ice-bungeoppang');
  assert.ok(p > 1 / 40 && p < 1 / 20, `미끼 없이 ${(p * 100).toFixed(2)}%`);
  assert.ok(pBait > p && pBait < 1 / 12, `미끼 ${(pBait * 100).toFixed(2)}%`);
  // 한 번 낚을 때의 기대 점수(= 코인). 얼음 낚싯대는 1,000코인이라, 일반 맵에서 명품 낚싯대를 10성까지 올린 사람보다 많이 벌면 안 된다.
  // 2026-11-16 라이브 물고기 목록 기준 일반 맵: 기본 4.7 · 명품 0성 9.8 · 명품 10성 17.1 · 명품 20성 25.3 (미끼를 쓰면 19.7 · 19.7 · 28.0 · 35.9). 겨울은 붕어빵 전 11.6(미끼 15.6) → 지금 14.9(미끼 19.8).
  // 겨울 물고기의 가중치를 올리려면 이 선(미끼 없이 16, 미끼 21)을 넘지 않는지 볼 것
  const e0 = ev(WINTER_FISH, ice), e1 = ev(WINTER_FISH, { ...ice, noJunk: true });
  assert.ok(e0 > 13 && e0 < 16, `미끼 없이 ${e0.toFixed(2)}`);
  assert.ok(e1 > 18 && e1 < 21, `미끼 ${e1.toFixed(2)}`);
});

test('펫 목록이 규칙 생성기와 같고, 햄스터 캐릭터는 기존 캐릭터 id 를 건드리지 않는다', async () => {
  const { PET_IDS, PET_GOODS, itemById } = await import('../src/shared/shop.ts');
  const { readFileSync } = await import('node:fs');
  const gen = readFileSync(new URL('../tools/gen-rules.cjs', import.meta.url), 'utf8');
  const m = /const PET_IDS = \[([^\]]+)\];/.exec(gen);
  assert.ok(m, 'gen-rules.cjs 에서 PET_IDS 를 찾지 못함');
  assert.deepEqual(m[1].split(',').map((s) => s.trim().replace(/'/g, '')), PET_IDS);
  assert.ok(PET_IDS.includes('pethamster') && itemById('pethamster')?.kind === 'pet');
  assert.equal(new Set(PET_GOODS.filter((p) => p.id !== 'petginger').map((p) => p.price)).size, 1, '보통 펫 값은 모두 같다');
  assert.equal(itemById('petginger')?.price, 20000, '진저브레드는 크리스마스 한정이라 2만 (2026-12-01, 저장소 주인 결정)');
  const rules = readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8');
  assert.ok(rules.includes("px/pethamster"), '규칙 원본에 새 펫이 들어 있어야 한다 (node tools/gen-rules.cjs final)');
  assert.ok(PET_IDS.includes('petparrot') && rules.includes("px/petparrot"), '앵무새도 규칙 원본에 들어 있어야 한다');
  assert.ok(PET_IDS.includes('petginger') && rules.includes("px/petginger"), '진저브레드도 규칙 원본에 들어 있어야 한다');
  // 2026-12-10 건의 반영 다섯 마리: 목록 · 값(보통 펫과 같다) · 규칙 원본 · 그림(눈이 가장 어두운 빛깔이고 한 줄에 둘: 안경·모자 자리의 기준)
  const cos = readFileSync(new URL('../src/game/cosmetics.ts', import.meta.url), 'utf8').replace(/\r/g, '');
  for (const id of ['petmole', 'pethedgehog', 'petpenguin', 'petraccoon', 'petbat']) {
    assert.ok(PET_IDS.includes(id) && itemById(id)?.kind === 'pet' && itemById(id).price === 5000, id);
    assert.ok(rules.includes(`px/${id}`), `${id}: 규칙 원본에 없다 (node tools/gen-rules.cjs final)`);
    const from = cos.indexOf(`  ${id}: { pal: {`); assert.ok(from > 0, `${id}: 그림이 없다`);
    const block = cos.slice(from, cos.indexOf('  ] },', from));
    const pal = Object.fromEntries([...block.slice(0, block.indexOf('rows:')).matchAll(/(\w): '(#[0-9a-f]{6})'/g)].map((m) => [m[1], m[2]]));
    const rows = [...block.slice(block.indexOf('rows:')).matchAll(/'([^']+)'/g)].map((m) => m[1]);
    assert.equal(rows.length, 10, `${id}: 열 줄`);
    for (const r of rows) { assert.equal(r.length, 12, `${id}: 한 줄 12칸 (${r})`); for (const ch of r) assert.ok(ch === '.' || pal[ch], `${id}: 빛깔표에 없는 글자 ${ch}`); }
    const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; };
    const dark = Object.entries(pal).sort((a, b) => lum(a[1]) - lum(b[1]))[0][0];
    assert.equal(dark, 'k', `${id}: 눈(k)이 가장 어두운 빛깔이어야 한다`);
    const eyeRow = rows.findIndex((r, i) => i >= 1 && i < 7 && [...r].filter((c) => c === 'k').length >= 2);
    assert.ok(eyeRow >= 1, `${id}: 위쪽 일곱 줄 안에 눈 둘`);
    const xs = [...rows[eyeRow]].map((c, i) => (c === 'k' ? i : -1)).filter((i) => i >= 0);
    assert.ok(xs[xs.length - 1] - xs[0] >= 3, `${id}: 두 눈이 세 칸 넘게 떨어져 있다`);
  }
  const { PRESETS, presetById } = await import('../src/game/sprites/presets.ts');
  assert.ok(PRESETS.slice(0, 150).every((p) => p.params.kind !== 'creature' || p.params.species !== 'hamster'), '앞 150종은 그대로');
  assert.deepEqual(PRESETS.slice(150, 153).map((p) => [p.id, p.params.species]), [['x51', 'hamster'], ['x52', 'hamster'], ['x53', 'hamster']]);
  // 음식 캐릭터 (2026-11-17): 햄스터 뒤에 x54~x59
  assert.deepEqual(PRESETS.slice(153, 161).map((p) => [p.id, p.params.species]), [['x54', 'shrimpfry'], ['x55', 'shrimp'], ['x56', 'bungeoppang'], ['x57', 'onigiri'], ['x58', 'mandu'], ['x59', 'eggfry'], ['x60', 'boiledegg'], ['x61', 'smokedegg']]);
  // 직접 그린 캐릭터 6종 (2026-12-02 기여자 PR #8): 음식 뒤에 x62~x67. 개수 확인은 PR 이 지운 것을 되살렸다 (목록이 늘면 숫자를 고칠 것)
  // 시트로 받은 캐릭터 5종 (2026-12-03): 그 뒤에 x68~x72
  // 음식·술 캐릭터 둘째 묶음 25종 (2026-12-04): 그 뒤에 x73~x97 (자세한 시험은 tests/sprites-food.test.mjs)
  // 두더지 2종 (2026-12-10 건의 반영): 그 뒤에 x98·x99
  // 귤·오렌지 (2026-12-16 건의 반영): 그 뒤에 x100·x101 (그림 시험은 tests/sprites-food.test.mjs)
  // 가오리·두루미·고래 (2026-12-24 저장소 주인 요청): 그 뒤에 x102~x104 (그림 시험은 tests/sprites-food.test.mjs)
  assert.equal(PRESETS.length, 204);
  assert.deepEqual(PRESETS.slice(201).map((p) => [p.id, p.params.species, p.name]), [['x102', 'stingray', '가오리'], ['x103', 'crane', '두루미'], ['x104', 'whale', '고래']]);
  assert.deepEqual(PRESETS.slice(199, 201).map((p) => [p.id, p.params.species, p.name]), [['x100', 'tangerine', '귤'], ['x101', 'orange', '오렌지']]);
  assert.deepEqual(PRESETS.slice(197, 199).map((p) => [p.id, p.params.species, p.name]), [['x98', 'mole', '두더지 갈색'], ['x99', 'mole', '두더지 회색']]);
  {
    // 두더지: 모든 방향·걸음을 그리고, 눈은 앞·옆에만, 기본 그림(모르는 종)과 다르다
    const { drawCreature } = await import('../src/game/sprites/creature.ts');
    const mole = presetById('x98').params, sig = (b) => b.data.map((c) => c || '.').join('');
    for (const dir of [0, 1, 3]) for (let frame = 0; frame < 4; frame++) for (const pose of ['none', 'laugh', 'jump', 'heart']) assert.ok(drawCreature(mole, dir, frame, pose).data.filter(Boolean).length > 120);
    assert.ok(drawCreature(mole, 0, 0, 'none').data.includes('#2b2b2b') && drawCreature(mole, 1, 0, 'none').data.includes('#2b2b2b'), '앞·옆에 눈');
    assert.ok(!drawCreature(mole, 3, 0, 'none').data.includes('#2b2b2b'), '뒤에는 눈이 없다');
    assert.notEqual(sig(drawCreature(mole, 0, 0, 'none')), sig(drawCreature({ ...mole, species: '-' }, 0, 0, 'none')), '기본 그림으로 떨어지지 않는다');
    assert.notEqual(sig(drawCreature(mole, 0, 0, 'none')), sig(drawCreature({ ...mole, species: 'hamster' }, 0, 0, 'none')));
  }
  assert.deepEqual(PRESETS.slice(161, 172).map((p) => [p.id, p.params.kind, p.params.id]), [['x62', 'custom', 'armor'], ['x63', 'custom', 'diver'], ['x64', 'custom', 'post'], ['x65', 'custom', 'fox'], ['x66', 'custom', 'keeper'], ['x67', 'custom', 'croc'],
    ['x68', 'custom', 'raccoon'], ['x69', 'custom', 'shark'], ['x70', 'custom', 'sunfish'], ['x71', 'custom', 'snowman'], ['x72', 'custom', 'nugget']]);
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  // 종 목록에 끼워 넣지 않았는지: 맨 앞·맨 뒤 동물의 종이 그대로다
  assert.equal(presetById('x01').params.species, 'cat');
  assert.equal(presetById('x50').params.species, 'ghost');
});

// ---- 캔 것 팔기 (2026-12-14, v91. src/shared/sell.ts, src/game/sell.ts) ----
test('캔 것 팔기: 값·하루 한도·오늘 판 수 계산', async () => {
  const S = await import('../src/shared/sell.ts');
  const shop = await import('../src/shared/shop.ts');
  // 저장소 주인이 고른 값: 금덩이 5코인 · 나무 10코인, 하루 금덩이 3,000개 · 나무 1,500개
  assert.deepEqual([S.sellPrice('gold'), S.sellPrice('wood'), S.SELLS.gold.cap, S.SELLS.wood.cap], [5, 10, 3000, 1500]);
  assert.equal(S.SELLS.gold.cap * S.sellPrice('gold') + S.SELLS.wood.cap * S.sellPrice('wood'), 30000, '다 팔면 하루 3만 코인');
  assert.equal(S.sellPrice('gold', { sellgold: 7 }), 7, '가격표의 값이 우선 (관리자 설정에서 바꾼다)');
  // 가격표에 두려고 품목 모양으로 적은 것이다: 보관함 품목이 아니고 팔 수도 없다
  for (const it of [shop.SELL_GOLD, shop.SELL_WOOD]) assert.ok(shop.ALL_ITEMS.includes(it) && it.kind === 'use' && !shop.isOwnItem(it.id) && !shop.canSell(it), it.id);
  // 하루는 한국 날짜 (서버 시각)
  const DAY = S.sellDay(Date.UTC(2026, 11, 14, 3, 0, 0)); // 한국 시각 12/14 12:00
  assert.equal(S.sellDay(Date.UTC(2026, 11, 14, 14, 59, 59)), DAY, '한국 시각 23:59 까지 같은 날');
  assert.equal(S.sellDay(Date.UTC(2026, 11, 14, 15, 0, 0)), DAY + 86400000, '한국 시각 밤 12시에 넘어간다');
  // 오늘 판 수: 날짜가 다르면 0, 이상한 값도 0
  assert.equal(S.soldToday('gold', { d: DAY, g: 1200, w: 30 }, DAY), 1200);
  assert.equal(S.soldToday('wood', { d: DAY, g: 1200, w: 30 }, DAY), 30);
  assert.equal(S.soldToday('gold', { d: DAY - 86400000, g: 1200 }, DAY), 0);
  for (const bad of [null, undefined, {}, { d: DAY, g: -5 }, { d: DAY, g: 'x' }, { d: DAY, g: NaN }]) assert.equal(S.soldToday('gold', bad, DAY), 0);
  // 지금 팔 수 있는 수: 가진 수와 남은 한도 가운데 작은 쪽
  assert.equal(S.sellRoom('gold', 5000, null, DAY), 3000);
  assert.equal(S.sellRoom('gold', 800, null, DAY), 800);
  assert.equal(S.sellRoom('gold', 5000, { d: DAY, g: 2900 }, DAY), 100);
  assert.equal(S.sellRoom('gold', 5000, { d: DAY, g: 3000 }, DAY), 0);
  assert.equal(S.sellRoom('gold', 5000, { d: DAY, g: 9999 }, DAY), 0, '한도를 넘은 기록이어도 0 아래로 가지 않는다');
  assert.equal(S.sellRoom('wood', 2000, { d: DAY, g: 3000, w: 0 }, DAY), 1500, '금덩이 한도와 나무 한도는 따로');
  // 단추의 수량: 100 · 1,000 가운데 되는 것과 전부
  assert.deepEqual(S.sellChoices(0), []);
  assert.deepEqual(S.sellChoices(60), [60]);
  assert.deepEqual(S.sellChoices(100), [100]);
  assert.deepEqual(S.sellChoices(1000), [100, 1000]);
  assert.deepEqual(S.sellChoices(1913), [100, 1000, 1913]);
  // 파는 계획: 받는 코인과 새 기록
  assert.deepEqual(S.sellPlan('gold', 1000, 1913, null, DAY), { coins: 5000, mark: { d: DAY, g: 1000, w: 0 } });
  assert.deepEqual(S.sellPlan('wood', 200, 300, { d: DAY, g: 1000, w: 100 }, DAY), { coins: 2000, mark: { d: DAY, g: 1000, w: 300 } });
  assert.deepEqual(S.sellPlan('wood', 200, 300, { d: DAY - 86400000, g: 3000, w: 1500 }, DAY), { coins: 2000, mark: { d: DAY, g: 0, w: 200 } }, '날이 바뀌면 기록을 새로 쓴다');
  for (const n of [0, -1, 1.5, NaN, 1914]) assert.equal(S.sellPlan('gold', n, 1913, null, DAY), null, String(n));
  assert.equal(S.sellPlan('gold', 200, 1913, { d: DAY, g: 2900 }, DAY), null, '남은 한도보다 많이');
  assert.equal(S.sellPlan('gold', 100, 1913, null, DAY, { sellgold: 0 }), null, '값이 0 이면 팔지 않는다');
  assert.equal(S.sellGainText('gold', 1000, 5000), '+5,000와 · 금덩이 -1,000개');
  assert.equal(S.sellGainText('wood', 200, 2000), '+2,000와 · 나무 -200개');
});

test('캔 것 팔기: 지갑 규칙은 보통 획득에서 금덩이가 주는 것만 더 받고, 상점은 묻고 나서 쓰기 한 번으로 판다', () => {
  const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const gen = rd('../tools/gen-rules.cjs'), rules = rd('../database.rules.json');
  // 생성기: "금덩이가 늘지 않았다"는 보통 획득 갈래 한 곳에만 쓴다 (구매·강화·환급 갈래는 전처럼 "그대로")
  assert.ok(gen.includes("const gnNoUp = `${n('gn')} <= ${d('gn')}`;"));
  assert.equal(gen.split('${gnNoUp}').length - 1, 1);
  assert.ok(gen.includes('|| ${mineW} || (${esNoUp} && ${gnNoUp} && ${gaSame} && ${piSame} && ${rsKeep} && ${ksKeep})))`;'), '보통 획득 갈래');
  // 원본 규칙에도 그렇게 들어가 있다 (생성기를 고치고 final 을 돌리지 않으면 여기서 걸린다)
  const LE = "(newData.child('gn').exists() ? newData.child('gn').val() : 0) <= (data.child('gn').exists() ? data.child('gn').val() : 0)";
  assert.equal(rules.split(LE).length - 1, 1, '지갑 식에 한 번');
  assert.ok(!rules.includes(LE.replace('<=', '>=')), '금덩이가 느는 길은 채광뿐이다');
  // 화면: 지갑은 바뀐 칸만 보내고(코인·누적 획득 +, 금덩이 −), 나무와 오늘 판 수를 같은 쓰기에 싣는다
  const wallet = rd('../src/game/wallet.ts'), mgr = rd('../src/game/sell.ts'), shopui = rd('../src/game/shopui.ts');
  assert.ok(/sellMined\(coins: number, gold: number, extra: Record<string, unknown>\)/.test(wallet));
  assert.ok(wallet.includes('[`${p}/c`]: increment(coins), [`${p}/e`]: increment(coins), ...(gold > 0 ? { [`${p}/gn`]: increment(-gold) } : {}), ...extra'));
  assert.ok(mgr.includes('[`users/${uid}/sold`]: plan.mark') && mgr.includes('extra[`homes/${uid}/w`] = increment(-n)'));
  assert.equal(mgr.split('sellMined(').length - 1, 1, '쓰기는 한 곳에서 한 번');
  assert.ok(mgr.includes("if (this.busy) return { r: 'busy', coins: 0 };"), '쓰기가 가는 중이면 또 누른 것을 받지 않는다');
  // 상점: 코인이 들어오는 단추라 누르면 한 번 묻는다
  const at = shopui.indexOf('await s.sell(kind, n)');
  assert.ok(at > 0 && shopui.slice(at - 400, at).includes('await confirmModal('), '팔기 앞에 확인창');
});

// ---- 킹 낚싯대 각성 (2026-12-14, v92. shared/shop.ts 의 "킹 낚싯대 각성") ----
test('킹 낚싯대 각성: 단계는 보관함 품목으로, 신화 확률과 킹 사이즈 확률만 올린다', async () => {
  const S = await import('../src/shared/shop.ts');
  assert.equal(S.AWAKEN_MAX, 5);
  assert.deepEqual(S.AWAKEN_GOODS.map((g) => [g.id, g.price]), [['kaw1', 500000], ['kaw2', 1000000], ['kaw3', 1500000], ['kaw4', 2000000], ['kaw5', 2500000]]);
  for (const g of S.AWAKEN_GOODS) assert.ok(S.ALL_ITEMS.includes(g) && S.isOwnItem(g.id) && !S.canSell(g) && !(g.id in S.GOLD_COST), g.id);
  // 단계: 1단계부터 이어서 가진 만큼 (건너뛴 것·판 것은 세지 않는다)
  assert.equal(S.awakenLevelOf(null), 0);
  assert.equal(S.awakenLevelOf({ kaw1: true }), 1);
  assert.equal(S.awakenLevelOf({ kaw1: true, kaw2: true, kaw3: true }), 3);
  assert.equal(S.awakenLevelOf({ kaw2: true, kaw3: true }), 0);
  assert.equal(S.awakenLevelOf({ kaw1: true, kaw2: false, kaw3: true }), 1);
  assert.equal(S.awakenLevelOf({ kaw1: true, kaw2: true, kaw3: true, kaw4: true, kaw5: true, kaw6: true }), 5);
  // 효과: 신화 ×(1 + 0.5 × 단계), 킹 사이즈 +1%p × 단계
  assert.deepEqual([0, 1, 2, 5, 9, -3].map(S.awakenMythMul), [1, 1.5, 2, 3.5, 3.5, 1]);
  assert.ok(Math.abs(S.kingChance(30, 0) - 0.05) < 1e-12 && Math.abs(S.kingChance(0, 2) - 0.03) < 1e-12 && Math.abs(S.kingChance(30, 5) - 0.10) < 1e-12);
  assert.equal(S.awakenEffectText(2), '신화 확률 ×2.0 · 킹 사이즈 확률 +2%p');
});

test('킹 낚싯대 각성: 뽑기에서 신화만 배수를 타고, 그 밖의 등급의 비율은 그대로다', async () => {
  const { fishColl } = await import('../src/shared/fish.ts');
  // 정해진 순서의 난수로 뽑기를 많이 돌려 신화가 나온 수를 센다 (기본 목록: 신화 가중치 0.0015 / 전체 약 100)
  const run = (mythMul, n = 1000000) => {
    let seed = 12345, myth = 0, legend = 0;
    const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const day = new Date(2026, 5, 10, 15, 0, 0); // 상시 종만 나오는 평일 오후
    for (let i = 0; i < n; i++) { const f = fishColl.pick(rand, day, mythMul ? { mythMul } : undefined); if (f.rarity >= 4) myth++; else if (f.rarity === 3) legend++; }
    return { myth, legend };
  };
  const base = run(0), x35 = run(3.5);
  assert.ok(base.myth >= 1, '배수가 없어도 신화는 나온다');
  assert.ok(x35.myth > base.myth * 2 && x35.myth < base.myth * 6, `3.5배: ${base.myth} → ${x35.myth}`);
  assert.ok(Math.abs(x35.legend - base.legend) / base.legend < 0.05, '전설의 수는 거의 그대로');
  // 화면: 킹 낚싯대로 낚을 때만 배수를 넘기고(얼음 낚시 제외), 각성은 구매 뒤 ★0 으로 되돌린다 (킹 강화 실패와 같은 모양의 쓰기)
  const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const fishing = rd('../src/game/fishing.ts'), wallet = rd('../src/game/wallet.ts'), shopui = rd('../src/game/shopui.ts');
  assert.ok(fishing.includes("...(fam !== 'ice' && rod >= 3 ? { mythMul: awakenMythMul(wallet.awaken) } : {})"));
  assert.ok(fishing.includes('kingChance(w.wallet.kingStars, w.wallet.awaken)'));
  assert.ok(wallet.includes("[`${p}/es`]: increment(-1), [`${p}/gn`]: increment(-KING_ENHANCE_GOLD), [`${p}/ks`]: 0"));
  const a = wallet.indexOf('async awakenKing('), b = wallet.indexOf('private awakenMark(');
  const body = wallet.slice(a, b);
  assert.ok(body.indexOf('this.kingStars < KING_MAX_STARS') > 0 && body.indexOf('buyCosmetic(awakenItem(lv + 1), price)') < body.indexOf('resetKingStars()'), '★30 확인 → 구매 → ★0');
  // ★0 으로 되돌리는 쓰기의 성패를 본다 (2026-12-14 배포 전 점검): 실패했는데 "돌아갔습니다"라고 알리거나, 되돌리지 않은 ★30 으로 한 단계를 더 올리지 못하게
  assert.ok(body.includes("return (await this.resetKingStars()) ? 'ok' : 'half';"), '되돌리기가 실패하면 half');
  assert.ok(body.indexOf('await this.healAwaken()') > 0 && body.indexOf('await this.healAwaken()') < body.indexOf('this.awakenMark(lv + 1)'), '남은 되돌리기를 새 각성보다 먼저 마저 한다');
  assert.ok(shopui.includes("r === 'half'") && shopui.includes("r === 'resumed'"), '상점이 두 결과를 따로 알린다');
  const at = shopui.indexOf('await h.wallet.awakenKing(ap)');
  assert.ok(at > 0 && shopui.slice(at - 420, at).includes('await confirmModal('), '각성 앞에 확인창');
  // 상점의 킹 사이즈 확률 글은 지금 값도 다음 값도 각성을 넣어 계산한다 (에뮬레이터 화면에서 '3.0% → 다음 1.1%' 를 보고 고쳤다)
  assert.ok(!/kingChance\(ks( \+ 1)?\)/.test(shopui), '각성을 빼고 계산하는 곳이 없다');
});

// ---- 각성한 킹 낚싯대의 빛깔 (2026-12-14, v93. 저장소 주인이 시안에서 고른 차례: 금 → 초록 → 파랑 → 남색 → 보라 → 무지개) ----
test('킹 낚싯대 각성: 낚싯대·왕관의 빛깔이 단계마다 다르고, 단계는 접속 표시의 찌 칸(w)으로 오간다', async () => {
  const S = await import('../src/shared/shop.ts');
  // 빛깔표: 1~4단계 (0 은 각성 전 = 금색 그대로, 5단계는 그리는 쪽의 흐르는 무지개)
  assert.equal(S.AWAKEN_TINTS.length, S.AWAKEN_MAX);
  assert.equal(S.AWAKEN_TINTS[0], '');
  const rgb = S.AWAKEN_TINTS.slice(1).map((t) => { assert.match(t, /^\d{1,3}, \d{1,3}, \d{1,3}$/); return t.split(',').map(Number); });
  assert.equal(new Set(S.AWAKEN_TINTS).size, S.AWAKEN_TINTS.length, '단계마다 다른 빛깔');
  // 차례: 초록(초록이 가장 큼) → 파랑(파랑이 가장 크고 초록이 빨강보다 큼) → 남색(빨강·초록이 비슷하게 낮고 파랑) → 보라(빨강이 초록보다 뚜렷이 큼)
  const [g1, b2, i3, v4] = rgb;
  assert.ok(g1[1] > g1[0] && g1[1] > g1[2], '1단계 초록');
  assert.ok(b2[2] > b2[1] && b2[1] > b2[0], '2단계 파랑');
  assert.ok(i3[2] > i3[0] && Math.abs(i3[0] - i3[1]) <= 12 && i3[2] < b2[2] + 1, '3단계 남색');
  assert.ok(v4[2] > v4[0] && v4[0] > v4[1] + 50, '4단계 보라');
  // 금색(255, 216, 77)·풀빛·물빛과 헷갈리지 않게 금색과는 뚜렷이 다르다
  for (const c of rgb) assert.ok(Math.abs(c[0] - 255) + Math.abs(c[1] - 216) + Math.abs(c[2] - 77) > 150, `금색과 다르다: ${c}`);
  const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const fishing = rd('../src/game/fishing.ts'), net = rd('../src/game/net.ts'), world = rd('../src/game/world.ts'), render = rd('../src/game/render.ts');
  // 킹 낚싯대로 낚을 때만 단계를 싣는다 (얼음 낚시·부서진 동안에는 0). 찌 칸의 w 는 단계가 있을 때만
  assert.ok(fishing.includes("fam !== 'ice' && rodTierOf(this.w.profile.own, fam) >= 3 ? this.w.wallet.awaken || 0 : 0"));
  assert.ok(fishing.includes('this.net.setFishing(t, auto, rod, stars, aw)') && fishing.includes('s?.stars, s?.aw)'), '찌를 다시 쓸 때도 단계를 싣는다');
  assert.ok(net.includes('...(aw ? { w: aw } : {})'));
  assert.ok(world.includes('aw: rp.st.f.w || 0'));
  // 그리기: 낚싯대 · 끝의 왕관 · 왕관 찌가 같은 단계의 빛깔, 받은 값은 0~5 로 다듬고 킹 낚싯대가 아니면 0
  assert.ok(render.includes('const awLevel = (fv: FishingView): number => (fv.rod === 3 ? Math.max(0, Math.min(AWAKEN_MAX, Math.floor(fv.aw || 0))) : 0);'));
  assert.ok(render.includes('drawCrown(ctx, tx, ty + 1, 0.8, now, aw)') && render.includes('drawCrown(ctx, bx, by + 2, 1, now, aw)'));
  assert.ok(render.includes('rodColor = awPaint(ctx, aw, now, hx, hy, tx, ty)'));
  assert.ok(render.includes("`${lead}${lead ? ' · ' : ''}각성 ${aw}`"), '찌 위 글자');
  assert.ok(render.includes('drawRodGlow(ctx, eng.cam.x, eng.cam.y, eng.scale * eng.dpr, st.night.lamp)'), '밤에는 덧칠 뒤에 빛을 얹는다');
});
