// 수상한 낚시터 시험 (2026-12-24, v112): 언제 어떤 모습인지 · 철마다의 물고기와 버는 와 · 내 낚싯대가 그대로 듣는지 · 맵의 배치 ·
// 건드리면 벌칙인 것 · 그 안에 있는 동안 철이 바뀌는 순간. 뒤의 셋은 진짜 World 를 메모리 데이터베이스에 붙여 돌린다 (tests/world-lib.mjs).
// 실행: node --test tests/pond.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DB, M, field, reset, enter, pres, settle } from './world-lib.mjs';

const P = await import('../src/shared/pond.ts');
const { PONDS, POND_THEMES, POND_EVENTS, pondThemeAt, pondOfFish, pondFishById, pickPondFish, prankAt, GRUDGE_ONE_IN, isGrudge, grudgeAt, grudgeNews, grudgeCaught, grudgeHint, pondBook } = P;
const { RARITY_POINTS, MYTHIC } = await import('../src/shared/collection.ts');
const S = await import('../src/shared/shop.ts');
const { DEFAULT_FISH, fishById, setFishDefs, bobberNear, BITE_WAIT_MIN_MS, BITE_WAIT_MAX_MS } = await import('../src/shared/fish.ts');
const { SNOW_PENALTY_MS } = await import('../src/shared/snowpenalty.ts');
const { DEFAULT_BUGS } = await import('../src/shared/bugs.ts');
const { trophyChoices } = await import('../src/shared/trophy.ts');
const { SnowmenMgr, SNOWMAN_MS } = await import('../src/game/snowmen.ts');
const { G, O, G_ICE, G_ICE_HOLE, G_SNOW, fishSpots, PRANK_DONE, POND_PRANKS, POND_W, POND_H, isWalkable, isFishable, isSeatAt, isWater, objectAt, groundAt, portalNear, portalDests, validateZone } = M;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r/g, '');
const kst = (y, m, d, h = 0, mi = 0, s = 0) => Date.UTC(y, m - 1, d, h - 9, mi, s); // 한국 시각 → 서버 시각
const DAY = { spring: kst(2027, 4, 20, 20), summer: kst(2027, 7, 20, 20), autumn: kst(2027, 10, 20, 20), winter: kst(2027, 1, 20, 20) };
const DX = [0, -1, 1, 0], DY = [1, 0, 0, -1];

// ---------- 언제 어떤 모습인가 ----------
test('철은 한국 날짜 3월 · 6월 · 9월 · 12월 1일 0시에 저절로 바뀐다', () => {
  const edges = [[3, 'winter', 'spring'], [6, 'spring', 'summer'], [9, 'summer', 'autumn'], [12, 'autumn', 'winter']];
  for (const y of [2026, 2027, 2028]) for (const [m, before, after] of edges) {
    assert.equal(pondThemeAt(kst(y, m, 1) - 1), before, `${y}년 ${m}월 1일 직전`);
    assert.equal(pondThemeAt(kst(y, m, 1)), after, `${y}년 ${m}월 1일 0시`);
  }
  assert.equal(pondThemeAt(kst(2028, 2, 29, 12)), 'winter'); assert.equal(pondThemeAt(kst(2026, 12, 31, 23)), 'winter'); assert.equal(pondThemeAt(kst(2027, 1, 1)), 'winter');
  for (const t of POND_THEMES) assert.equal(pondThemeAt(DAY[t]), t);
});

test('정해 둔 기간에는 철 대신 다른 모습으로 덮고, 끝나면 저절로 철로 돌아온다 (두 날짜 모두 그날을 포함한다)', () => {
  const ev = [{ theme: 'summer', from: '2027-10-25', to: '2027-10-31' }];
  assert.equal(pondThemeAt(kst(2027, 10, 25) - 1, ev), 'autumn'); assert.equal(pondThemeAt(kst(2027, 10, 25), ev), 'summer');
  assert.equal(pondThemeAt(kst(2027, 10, 31, 23, 59, 59), ev), 'summer'); assert.equal(pondThemeAt(kst(2027, 11, 1), ev), 'autumn');
  // 실제 목록: 날짜 모양이 맞고 서로 겹치지 않는다 (지금은 비어 있다)
  const list = [...POND_EVENTS].sort((a, b) => a.from.localeCompare(b.from));
  list.forEach((e, i) => { assert.match(e.from, /^\d{4}-\d\d-\d\d$/); assert.match(e.to, /^\d{4}-\d\d-\d\d$/); assert.ok(e.from <= e.to && POND_THEMES.includes(e.theme)); if (i) assert.ok(list[i - 1].to < e.from); });
});

// ---------- 물고기 ----------
test('물고기: 철마다 열한 종과 꽝 넷, 자리마다의 등급과 확률이 네 철 모두 같고 다른 종과 이름이 겹치지 않는다', () => {
  const ids = new Set(), names = new Set([...DEFAULT_FISH, ...DEFAULT_BUGS].map((f) => f.name));
  for (const t of POND_THEMES) {
    const list = PONDS[t].fish;
    assert.deepEqual(list.map((f) => [f.rarity, !!f.junk, f.w]), PONDS.winter.fish.map((f) => [f.rarity, !!f.junk, f.w]), t);
    assert.equal(list.filter((f) => !f.junk).length, 11); assert.equal(list.filter((f) => f.junk).length, 4);
    for (const f of list) {
      assert.ok(f.id.startsWith(PONDS[t].prefix) && !ids.has(f.id), f.id); ids.add(f.id);
      assert.ok(!names.has(f.name), `이름이 겹친다: ${f.name}`); names.add(f.name);
      assert.equal(f.time, undefined); assert.ok(f.desc.length >= 3 && f.icon);
      if (f.junk) assert.deepEqual([f.min, f.max], [0, 0]); else assert.ok(f.min > 0 && f.max > f.min, f.id);
      assert.equal(pondOfFish(f.id), t); assert.equal(pondFishById(f.id), f); assert.equal(fishById(f.id), undefined, '일반 목록에는 없다');
    }
  }
  for (const f of DEFAULT_FISH) { assert.equal(pondOfFish(f.id), null, f.id); assert.equal(pondFishById(f.id), undefined); }
  assert.equal(new Set(POND_THEMES.map((t) => PONDS[t].prefix)).size, POND_THEMES.length);
  const bung = pondFishById('ice-bungeoppang');
  assert.ok(bung && !bung.junk && bung.rarity === 3 && RARITY_POINTS[bung.rarity] === 100); // 2026-11-16 건의의 붕어빵은 그대로 전설
});

test('물고기: 그 철의 것만 나오고, 관리자가 고친 일반 목록과 무관하다. 미끼는 꽝과 일반을 뺀다', () => {
  setFishDefs([{ id: 'x', name: 'x', icon: 'x', rarity: 0, min: 1, max: 2, w: 1 }]);
  try { for (const t of POND_THEMES) for (let i = 0; i < 400; i++) assert.equal(pondOfFish(pickPondFish(t).id), t); } finally { setFishDefs(null); }
  for (const t of POND_THEMES) for (let i = 0; i < 400; i++) { const f = pickPondFish(t, Math.random, { noJunk: true, minRarity: 1 }); assert.ok(!f.junk && f.rarity >= 1); }
});

// 한 번 낚을 때 버는 와의 평균 (collection.ts pick 과 같은 계산: 신화는 따로 굴린 뒤 나머지에 낚싯대의 배수)
const perCast = (pool, tier, stars, bait) => {
  const junk = S.ROD_JUNK[tier], boost = S.ROD_BOOST[tier], t = S.starFactor(stars), all = pool.reduce((s, f) => s + f.w, 0), myth = pool.filter((f) => !f.junk && f.rarity >= MYTHIC).reduce((s, f) => s + f.w, 0) / all;
  const rest = pool.filter((f) => (f.junk || f.rarity < MYTHIC) && (!bait || (!f.junk && f.rarity >= 1))), w = (f) => (f.junk ? f.w * junk : f.w * (f.rarity >= 1 ? boost * t ** f.rarity : 1)), sum = rest.reduce((s, f) => s + w(f), 0);
  return myth * RARITY_POINTS[MYTHIC] + (1 - myth) * rest.reduce((s, f) => s + (w(f) / sum) * (f.junk ? 0 : RARITY_POINTS[f.rarity]), 0);
};
test('버는 와: 어느 낚싯대로나 광장보다 조금 많고(10% 안), 수상한 낚싯대만으로는 광장의 명품 10성을 넘지 않는다', () => {
  // 광장: 2026-12-24 라이브 물고기 목록의 하루 평균 (맨손 · 미끼). 킹 낚싯대의 대회 중 값은 37.8 · 44.5
  for (const [name, tier, stars, bare, bait] of [['킹', 3, S.KING_BASE_STARS, 37.8, 45.0], ['명품 30성', 2, 30, 33.2, 41.9], ['명품 20성', 2, 20, 25.5, 35.2], ['명품 10성', 2, 10, 17.6, 27.7]]) for (const t of POND_THEMES) {
    const a = perCast(PONDS[t].fish, tier, stars, false), b = perCast(PONDS[t].fish, tier, stars, true);
    assert.ok(a > bare && a < bare * 1.1, `${name} 맨손 ${a.toFixed(1)} (광장 ${bare})`);
    assert.ok(b > bait && b < bait * 1.1, `${name} 미끼 ${b.toFixed(1)} (광장 ${bait})`);
  }
  const a = perCast(PONDS.winter.fish, S.ICE_ROD_TIER, S.ICE_ROD_STARS, false), b = perCast(PONDS.winter.fish, S.ICE_ROD_TIER, S.ICE_ROD_STARS, true);
  assert.ok(a > 15.0 && a < 17.6, `수상한 낚싯대 맨손 ${a.toFixed(1)}: 전의 얼음 낚싯대(15.0)보다 많고 광장의 명품 10성(17.6)보다 적다`);
  assert.ok(b > 19.9 && b < 27.7, `수상한 낚싯대 미끼 ${b.toFixed(1)}`);
  const all = PONDS.winter.fish.reduce((s, f) => s + f.w, 0), one = all / PONDS.winter.fish.find((f) => f.rarity >= MYTHIC).w;
  assert.ok(one > 70_000 && one < 90_000, `신화는 ${Math.round(one)}번에 한 번: 광장(7만 1천)과 비슷하게`);
  // 진짜 뽑기로 한 번 더 (킹 낚싯대, 맨손)
  let sum = 0; const N = 60_000, opt = { boost: S.ROD_BOOST[3], junkMul: S.ROD_JUNK[3], tierMul: S.starFactor(S.KING_BASE_STARS) };
  for (let i = 0; i < N; i++) { const f = pickPondFish('summer', Math.random, opt); sum += f.junk || f.rarity >= MYTHIC ? 0 : RARITY_POINTS[f.rarity]; }
  assert.ok(Math.abs(sum / N - perCast(PONDS.summer.fish, 3, S.KING_BASE_STARS, false)) < 1.2, `뽑기 평균 ${(sum / N).toFixed(1)}`);
});

test('따지러 온 신화: 철마다 하나, 신화 등급이고 크기가 없다. 저지른 시각의 철로 정해지고, 도감에서는 물고기와 꽝 사이에 놓인다', () => {
  const seen = new Set([...DEFAULT_FISH, ...DEFAULT_BUGS, ...POND_THEMES.flatMap((t) => PONDS[t].fish)].flatMap((f) => [f.id, f.name]));
  for (const t of POND_THEMES) {
    const g = PONDS[t].grudge;
    assert.deepEqual([g.rarity, RARITY_POINTS[g.rarity], g.min, g.max, g.w, g.junk, g.time], [MYTHIC, 10_000, 0, 0, 0, undefined, undefined], t);
    for (const k of [g.id, g.name]) { assert.ok(!seen.has(k), k); seen.add(k); }
    assert.equal(pondOfFish(g.id), t); assert.equal(pondFishById(g.id), g); assert.ok(isGrudge(g.id)); assert.equal(grudgeAt(DAY[t]), g);
    assert.deepEqual(pondBook(t), [...PONDS[t].fish.slice(0, 11), g, ...PONDS[t].fish.slice(11)]); assert.ok(PONDS[t].prank.after.endsWith(' 뒤'));
  }
  assert.equal(isGrudge('ice-dragon'), false); assert.equal(isGrudge('dragon'), false);
  assert.deepEqual(POND_THEMES.map((t) => grudgeNews({ n: '낚시왕' }, PONDS[t].grudge).title), ['화난 산신령이', '화난 수박밭 할머니가', '감기 걸린 허수아비가', '돌아온 눈사람이'].map((s) => `낚시왕 님에게 ${s} 따지러 왔습니다!`));
  const g = PONDS.spring.grudge, n = grudgeNews({ n: '가' }, g); assert.equal(n.sub, `👴 신화 등급 · ${g.desc}`); assert.equal(n.line, `👴 가 님에게 신화 등급 화난 산신령이 따지러 왔습니다! ${g.desc}`);
  assert.deepEqual(trophyChoices('fish', { 'ice-snowman': { c: 2, m: 0, f: 1 }, 'ice-dragon': { c: 1, m: 600, f: 1 } }).map((t) => t.trophy.id), ['ice-dragon'], '박제로 걸 수 없다');
  assert.equal(grudgeCaught(PONDS.summer.grudge), '👵 신화 등급 화난 수박밭 할머니가 따지러 올라왔다!');
  assert.equal(grudgeHint(PONDS.winter.grudge), '30분 동안 방어가 없어요. 대신 그동안 여기서 낚시하면 ⛄ 돌아온 눈사람이 따지러 올라올지도 몰라요!');
});

test('따지러 온 신화의 확률: 벌칙 30분 내내 자동 낚시를 하면 다섯 번 저질러 한 번꼴이다. 장비와 미끼는 상관없고, 벌칙이 없으면 나오지 않는다', () => {
  const g = PONDS.spring.grudge, at = (r, opt) => pickPondFish('spring', () => r, opt, g);
  for (const opt of [undefined, { noJunk: true, minRarity: 1 }, { boost: 3, tierMul: 1.05, mythMul: 3.5 }]) { assert.equal(at(0.99 / GRUDGE_ONE_IN, opt), g); assert.notEqual(at(1.01 / GRUDGE_ONE_IN, opt), g); }
  for (const who of [null, undefined]) for (let i = 0; i < 3000; i++) assert.equal(isGrudge(pickPondFish('spring', Math.random, undefined, who).id), false);
  const n = SNOW_PENALTY_MS / ((BITE_WAIT_MIN_MS + BITE_WAIT_MAX_MS) / 2 + S.AUTO_REST_MS + 800), p = 1 - (1 - 1 / GRUDGE_ONE_IN) ** n; // 0.8초: 0.5초마다 보는 타이머와 끌어올리기
  assert.ok(n > 190 && n < 225, `30분에 ${n.toFixed(0)}번`); assert.ok(p > 0.15 && p < 0.25, `${(p * 100).toFixed(1)}%`);
  const plain = n * perCast(PONDS.spring.fish, 3, S.KING_BASE_STARS, false), extra = (n / GRUDGE_ONE_IN) * RARITY_POINTS[MYTHIC];
  assert.ok(extra < plain / 3, `한 번 저지를 때 평균 ${extra.toFixed(0)}와: 그 30분 동안 낚시로 버는 ${plain.toFixed(0)}와의 3분의 1을 넘으면 저지르는 것이 늘 이득이 된다`);
});

test('낚싯대: 내 것이 수상한 낚싯대만큼 되면 내 것으로, 아니면 수상한 낚싯대로 낚는다', () => {
  const fam = (own, stars) => S.pondRodFamily(own, stars);
  assert.equal(fam({}, 0), 'ice'); assert.equal(fam(null, 0), 'ice'); assert.equal(fam({ rod1: true }, 0), 'ice');
  assert.equal(fam({ rod1: true, rod2: true }, S.ICE_ROD_STARS - 1), 'ice'); assert.equal(fam({ rod1: true, rod2: true }, S.ICE_ROD_STARS), 'normal');
  assert.equal(fam({ rod3: true }, S.KING_BASE_STARS), 'normal');
  assert.equal(fam({ rod1: true }, 30), 'ice', '부서져 좋은 낚싯대로 돌아갔는데 지갑에 성이 남은 사람');
});

// ---------- 맵 ----------
const maps = Object.fromEntries(POND_THEMES.map((t) => [t, M.buildPondMap(t)]));
test('맵: 네 철의 연못 · 벤치 · 나무 · 가로등 · 바위 · 포탈 · 시작 자리가 같고, 전의 절반 넓이다', () => {
  assert.ok(POND_W * POND_H <= 40 * 28 / 2);
  for (const y of [maps.winter.zones.find((z) => z.kind === 'portal').y, ...POND_PRANKS.map((p) => p.y)]) assert.ok(POND_H - 1 - y >= 4, '폰에서는 채팅창이 아래 네 줄을 덮는다');
  const wet = (m, i) => [G.WATER, G_ICE, G_ICE_HOLE].includes(m.ground[i]);
  for (const t of POND_THEMES) {
    const m = maps[t], w = maps.winter;
    assert.equal(m.pond, t); assert.equal(m.id, 'winter'); assert.equal(m.name, '수상한 낚시터'); assert.deepEqual([m.w, m.h], [POND_W, POND_H]); assert.deepEqual(m.spawn, w.spawn); assert.deepEqual(m.zones, w.zones);
    for (const z of m.zones) assert.ok(validateZone(z), z.id);
    assert.deepEqual(portalDests(m.zones.find((z) => z.kind === 'portal')), [{ map: 'portal-garden' }]);
    for (let i = 0; i < m.objects.length; i++) {
      if (t !== 'winter' && m.ground[i] === G.WOOD) assert.ok(wet(w, i) || groundAt(w, i % m.w, Math.floor(i / m.w)) === G_SNOW); else assert.equal(wet(m, i), wet(w, i), `${t} ${i % m.w},${Math.floor(i / m.w)}`);
      for (const o of [O.BENCH, O.LAMP, O.ROCK]) assert.equal(m.objects[i] === o, w.objects[i] === o);
      assert.equal(m.objects[i] === O.TREE || m.objects[i] === O.PINE, w.objects[i] === O.PINE);
    }
    assert.ok(!m.ground.some((g) => t === 'winter' ? [G.GRASS, G.GRASS2, G.FLOWER, G.WATER].includes(g) : [G_SNOW, G_ICE, G_ICE_HOLE].includes(g)), t);
  }
});

test('맵: 시작 자리에서 모든 땅에 걸어갈 수 있고, 낚시 자리가 전(34칸)만큼 있다. 겨울이 아니면 벤치에 앉아서도 낚는다', () => {
  for (const t of POND_THEMES) {
    const m = maps[t], seen = new Set([`${m.spawn.x},${m.spawn.y}`]), q = [m.spawn];
    assert.ok(isWalkable(m, m.spawn.x, m.spawn.y) && !portalNear(m, m.spawn.x, m.spawn.y));
    while (q.length) { const { x, y } = q.pop(); for (let d = 0; d < 4; d++) { const nx = x + DX[d], ny = y + DY[d], k = `${nx},${ny}`; if (!seen.has(k) && isWalkable(m, nx, ny) && !isWater(m, nx, ny)) { seen.add(k); q.push({ x: nx, y: ny }); } } }
    let spots = 0;
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      if (!isWalkable(m, x, y) || isWater(m, x, y)) continue;
      assert.ok(seen.has(`${x},${y}`), `${t} (${x},${y}) 에 걸어갈 수 없다`);
      if (DX.some((dx, d) => isFishable(m, x + dx, y + DY[d]))) spots++;
    }
    const seats = m.objects.flatMap((o, i) => (o === O.BENCH ? [[i % m.w, Math.floor(i / m.w)]] : []));
    assert.equal(seats.length, 6);
    for (const [x, y] of seats) { assert.ok(isSeatAt(m, x, y) && seen.has(`${x},${y - 1}`), '뒤에서 걸어가 앉는다'); assert.equal(isFishable(m, x, y + 1), t !== 'winter'); }
    assert.ok(spots >= 32, `${t} 낚시 자리 ${spots}칸`);
  }
});

test('봄의 꽃: 벚꽃이 절반쯤이고 다른 꽃나무 여섯 가지가 섞인다. 꽃밭은 봄에만, 걸어 다닐 수 있는 풀밭에 있다', async () => {
  const { bloomAt } = await import('../src/game/tiles.ts'), { POND_BEDS, pondBedAt } = M, m = maps.spring;
  const trees = m.objects.flatMap((o, i) => (o === O.TREE ? [{ x: i % m.w, y: Math.floor(i / m.w) }] : [])), kinds = trees.map((t) => bloomAt(t.x, t.y));
  assert.deepEqual([...new Set(kinds)].sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const cherry = kinds.filter((k) => k < 3).length / kinds.length; assert.ok(cherry > 0.35 && cherry < 0.65, `벚꽃 ${(cherry * 100).toFixed(0)}%`);
  const lone = trees.filter((t) => t.x > 0 && t.x < m.w - 1 && t.y > 0 && t.y < m.h - 3); assert.equal(lone.length, 8);
  assert.ok(new Set(lone.map((t) => Math.max(2, bloomAt(t.x, t.y)))).size >= 5, '풀밭에 따로 선 나무는 여러 가지');
  const bed = (t, x, y) => groundAt(maps[t], x, y) === G.FLOWER && pondBedAt(x, y) >= 0, seen = new Set();
  for (let y = 1; y < m.h - 3; y++) for (let x = 1; x < m.w - 1; x++) if (bed('spring', x, y)) { seen.add(pondBedAt(x, y)); if (objectAt(m, x, y) === O.NONE) assert.ok(isWalkable(m, x, y)); }
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4, 5], '여섯 가지 꽃이 다 있다'); assert.ok(POND_BEDS.every((b) => bed('spring', Math.round(b.x), Math.round(b.y))));
  for (const p of POND_PRANKS) assert.equal(pondBedAt(p.x, p.y), -1, '금도끼는 꽃에 묻히지 않는다');
  const z = m.zones.find((q) => q.kind === 'portal'); for (let dx = 0; dx < z.w; dx++) assert.equal(pondBedAt(z.x + dx, z.y), -1);
  const flowers = (t) => maps[t].ground.filter((g) => g === G.FLOWER).length; assert.deepEqual([flowers('autumn'), flowers('winter')], [0, 0]); assert.ok(flowers('spring') > flowers('summer') * 3);
});

test('맵: 건드리면 벌칙인 것은 겨울이 아닌 철에만 셋씩 있고, 앞에 설 자리가 있으며 포탈의 F 와 겹치지 않는다', () => {
  for (const t of POND_THEMES) {
    const m = maps[t], here = m.objects.flatMap((o, i) => (o in PRANK_DONE ? [{ x: i % m.w, y: Math.floor(i / m.w), o }] : []));
    assert.deepEqual(here.map(({ x, y }) => ({ x, y })), t === 'winter' ? [] : [...POND_PRANKS].sort((a, b) => a.y - b.y || a.x - b.x), t);
    for (const p of here) {
      assert.equal(p.o, here[0].o); assert.equal(isWalkable(m, p.x, p.y), false); assert.ok(!Object.values(O).includes(p.o), '편집기 팔레트에는 없다');
      const stand = DX.map((dx, d) => [p.x - dx, p.y - DY[d]]).filter(([x, y]) => isWalkable(m, x, y));
      assert.ok(stand.length >= 3); for (const [x, y] of stand) assert.equal(portalNear(m, x, y), undefined);
    }
  }
  assert.equal(new Set(['spring', 'summer', 'autumn'].map((t) => objectAt(maps[t], POND_PRANKS[0].x, POND_PRANKS[0].y))).size, 3);
});

test('벌칙의 칭호 · 알림 · 안내는 철마다 다르고, 규칙이 받는 자리(두 자리 숫자)에 적힌다', () => {
  for (const k of ['title', 'notice', 'ask', 'doing', 'fail']) assert.equal(new Set(POND_THEMES.map((t) => PONDS[t].prank[k])).size, 4, k);
  for (const t of POND_THEMES) {
    const p = PONDS[t].prank;
    assert.ok(p.ask !== p.sure && p.ask.startsWith('F · ') && p.sure.startsWith('F · ')); assert.match(p.wait(7), /7초/); assert.match(p.notice, /^누군가 .+!!$/);
    assert.equal(prankAt(DAY[t]), p); assert.ok([...p.title].length <= 11, '이름표 위에 들어가는 길이');
  }
  assert.equal(PONDS.winter.prank.title, '눈사람 부순사람'); assert.equal(PONDS.winter.prank.notice, '누군가 눈사람을 부쉈다!!');
  const rule = read('../database.rules.json').match(/"sm": \{[\s\S]{0,900}/)[0];
  assert.match(rule, /\[0-9\]\{1,2\}_\[0-9\]\{1,2\}/); for (const p of POND_PRANKS) assert.match(`${p.x}_${p.y}`, /^[0-9]{1,2}_[0-9]{1,2}$/);
});

// ---------- 진짜 게임 화면 (World) ----------
const realNow = Date.now;
const clock = (ms) => { Date.now = () => ms; };
const come = async (uid, map, x, y, dir, opts) => {
  const w = await enter(uid, map, x, y, dir, opts);
  w.christmas = { blocks: () => false, near: () => false, enterMap() {} };
  w.snowmen = new SnowmenMgr(uid); w.snowmen.onChange = () => w.syncSnowmen(); w.snowmen.watch(w.mapId);
  w.snowPenalty.start(); w.resetWinter(); w.catchNote = (_k, t) => { w.said.push(t); };
  w.input = { interactRepeat: false, enabled: true, releaseAll() {} }; w.hud.setTvBtn = () => {};
  await settle();
  return w;
};
const told = (w, t) => w.said.filter((s) => s === t).length;

const FIXED = POND_PRANKS.map((q) => `${q.x}_${q.y}`).sort(); // 늘 놓여 있는 세 자리
const men = (w) => w.winter.views().filter((v) => v.kind === 'man').map((v) => `${v.x}_${v.y}`).sort();

test('겨울: 눈사람 셋이 늘 서 있다. 부수면 모두에게서 사라졌다가 한 시간 뒤에 다시 서고, 비어 있는 동안에도 눈덩이는 그 자리에 못 들어간다', async () => {
  reset(); clock(DAY.winter);
  try {
    const { x, y } = POND_PRANKS[0], key = `${x}_${y}`, p = PONDS.winter.prank, a = await come('a', maps.winter, x - 1, y, 2), b = await come('b', maps.winter, 13, 13, 0);
    for (const w of [a, b]) assert.deepEqual(men(w), FIXED);
    assert.equal(a.canStep(x, y), false, '길을 막는다'); assert.equal(a.canvasHint().text, p.ask);
    a.interact(); assert.equal(a.canvasHint().text, p.sure); a.interact(); await settle();
    assert.deepEqual(DB.data.winter.sm, { [key]: { u: 'a', at: DAY.winter } }, '당한 표시를 적는다'); assert.equal(DB.data.users.a.snowBrokenAt, DAY.winter);
    for (const w of [a, b]) { assert.deepEqual(men(w), FIXED.filter((k) => k !== key)); assert.equal(told(w, p.notice), 1); }
    assert.equal(a.canvasHint(), null); assert.equal(a.canStep(x, y), true);
    assert.deepEqual([told(a, grudgeHint(PONDS.winter.grudge)), told(b, grudgeHint(PONDS.winter.grudge))], [1, 0], '무엇을 노릴 수 있는지는 저지른 사람에게만');
    const wp = b.winter; wp.balls.length = 0; for (const [bx, by] of [[x - 1, y], [2, 14], [2, 16]]) wp.balls.push({ x: bx, y: by, rolls: 0, fromX: bx, fromY: by, at: -Infinity });
    assert.equal(wp.pushPlan(x - 2, y, 2, () => false), null, '곧 다시 설 자리'); assert.equal(wp.pushPlan(x - 1, y + 1, 3, () => false).kind, 'roll');
    // 내가 눈사람을 넷 만들면 가장 오래된 내 눈사람이 녹는다. 당한 표시는 내 눈사람이 아니라서 세지도 지우지도 않는다
    for (const [i, [mx, my]] of [[5, 13], [7, 13], [5, 15], [7, 15]].entries()) { clock(DAY.winter + 1000 * (i + 1)); assert.equal(await a.snowmen.add(mx, my), true); }
    await settle(); assert.deepEqual(Object.keys(DB.data.winter.sm).sort(), [key, '7_13', '5_15', '7_15'].sort()); assert.equal(a.winter.ownMen, 3);
    clock(DAY.winter + SNOWMAN_MS - 1); b.syncSnowmen(); assert.equal(men(b).includes(key), false);
    // 그 자리에 누가 서 있으면 그 사람 위에 서지 않는다: 비킨 뒤에 선다 (두 화면이 같다)
    await a.teleportTo(x, y); await settle(); clock(DAY.winter + SNOWMAN_MS); assert.deepEqual([a.me.x, a.me.y], [x, y]);
    for (const w of [a, b]) { w.syncSnowmen(); assert.equal(men(w).includes(key), false, '누가 서 있다'); }
    assert.equal(a.winter.ownMen, 3); await a.teleportTo(x, y + 1); await settle();
    for (const w of [a, b]) { w.syncSnowmen(); assert.equal(men(w).includes(key), true, '한 시간 뒤에 다시 선다'); }
    Object.assign(b.me, { x: x + 1, y, dir: 1 }); b.interact(); b.interact(); await settle(); assert.equal(DB.data.winter.sm[key].u, 'b', '이번에는 b 가 부순다');
  } finally { Date.now = realNow; }
});

test('따지러 온 신화는 저지른 그 사람에게만, 벌칙을 받는 30분 동안, 수상한 낚시터에서만 나온다. 철이 바뀌어도 당한 쪽이 온다', async () => {
  reset(); clock(DAY.winter);
  const rnd = Math.random, own = { rod1: true, rod2: true, rod3: true, iceRod: true };
  try {
    const { x, y } = POND_PRANKS[0], a = await come('a', maps.winter, x + 1, y, 1, { own }), b = await come('b', maps.winter, 12, 10, 3, { own });
    const lucky = (w) => { Math.random = () => 0.5 / GRUDGE_ONE_IN; const ok = w.fishing.cast(); Math.random = rnd; assert.equal(ok, true); const id = w.fishing.fish.id; w.fishing.cancel(); return id; }; // 이 주사위면 벌칙 중인 사람에게는 나온다
    a.interact(); a.interact(); await settle(); assert.equal(a.snowPenaltyActive(), true);
    Object.assign(a.me, { x: 12, y: 10, dir: 3 });
    assert.equal(lucky(a), 'ice-snowman'); assert.equal(isGrudge(lucky(b)), false, '저지르지 않은 사람에게는 안 나온다');
    const lake = field(); lake.ground[1 * lake.w + 2] = G.WATER; const back = a.map; a.map = lake; Object.assign(a.me, { x: 2, y: 2, dir: 3 });
    assert.ok(fishById(lucky(a)), '다른 곳에서 낚으면 그곳의 물고기'); a.map = back; Object.assign(a.me, { x: 12, y: 10, dir: 3 });
    clock(DAY.winter + SNOW_PENALTY_MS - 1); assert.equal(lucky(a), 'ice-snowman'); clock(DAY.winter + SNOW_PENALTY_MS); assert.equal(isGrudge(lucky(a)), false, '30분이 지나면 끝');
    // 11월 30일 밤에 허수아비 옷을 훔친 사람: 12월 1일 0시가 지나 얼음 구멍에서 낚아도 허수아비가 온다
    a.snowBrokenAt = kst(2026, 11, 30, 23, 50); clock(kst(2026, 12, 1, 0, 5)); assert.equal(lucky(a), 'aut-scarecrow');
  } finally { Date.now = realNow; Math.random = rnd; }
});

test('따지러 온 신화를 만나면 10,000와와 도감 한 칸, 모두에게 소식이 간다. 크기가 없어 내기 · 창고 · 최고 기록에 안 들어가고, 대회 점수에도 안 들어간다', async () => {
  reset(); clock(DAY.summer);
  let a, b;
  try {
    const g = PONDS.summer.grudge, news = grudgeNews({ n: 'a' }, g), sizes = [], board = [];
    a = await come('a', maps.summer, 11, 8, 3, { own: { rod1: true, iceRod: true } }); b = await come('b', field(), 2, 2, 0);
    for (const w of [a, b]) w.fishing.start(); await settle();
    a.fishCaught = (s) => sizes.push(s); a.contest.active = () => ({ key: '20270720' }); a.contest.multiplier = () => 2; a.contest.noteCatch = (p) => board.push(p);
    const land = async (f) => { a.fishing.fish = f; a.fishing.castPond = true; await a.fishing.catchFish(); await settle(); };
    await land(g);
    const F = DB.data.fish; assert.deepEqual([F.book.a[g.id].c, F.book.a[g.id].m], [1, 0]); assert.equal(Object.values(F.week)[0].a.p, 20_000); assert.equal(DB.data.wallet.a.c, 20_000, '와는 대회 2배를 그대로 받는다');
    assert.deepEqual([F.contest, F.best, sizes, board], [undefined, undefined, [], []]);
    assert.deepEqual(Object.values(F.feed).map((e) => [e.u, e.f, e.s]), [['a', g.id, 0]]);
    for (const w of [a, b]) { assert.equal(told(w, `${news.title} / ${news.sub}`), 1); assert.equal(w.lines.filter((e) => e.text === news.line).length, 1); }
    assert.ok(a.said.some((s) => s.startsWith(`🎣 ${grudgeCaught(g)} (+20000점`))); assert.ok(a.said.includes(`👵 도감에 새로 등록: ${g.name}`));
    await land(pondFishById('sum-seabass')); // 보통 물고기는 전처럼 전부 들어간다
    assert.equal(DB.data.fish.contest['20270720'].a.c, 1); assert.ok(DB.data.fish.best['sum-seabass'].s > 0); assert.deepEqual([sizes.length, board.length], [1, 1]);
  } finally { a?.fishing.stop(); b?.fishing.stop(); Date.now = realNow; }
});

for (const theme of ['spring', 'summer', 'autumn']) test(`${PONDS[theme].name}: F 두 번이면 당하고, 모두에게 보이고 알려진다. 한 시간 뒤에 돌아온다`, async () => {
  reset(); clock(DAY[theme]);
  try {
    const m = maps[theme], p = PONDS[theme].prank, { x, y } = POND_PRANKS[0], id = objectAt(m, x, y);
    const a = await come('a', m, x, y - 1, 0), b = await come('b', m, x - 1, y, 2);
    assert.equal(a.canvasHint().text, p.ask); assert.equal(a.objShown(x, y, id), id);
    a.input.interactRepeat = true; a.interact(); assert.equal(a.canvasHint().text, p.ask, '키를 누르고 있어 반복된 F 는 세지 않는다'); a.input.interactRepeat = false;
    a.interact(); await settle();
    assert.equal(a.canvasHint().text, p.sure); assert.equal(DB.data.winter, undefined, '첫 F 는 묻기만 한다');
    a.me.dir = 1; a.checkSmash(performance.now()); a.me.dir = 0;
    assert.equal(a.canvasHint().text, p.ask, '돌아섰다 오면 처음부터');
    a.interact(); a.interact(); await settle();
    assert.deepEqual(DB.data.winter.sm, { [`${x}_${y}`]: { u: 'a', at: DAY[theme] } });
    assert.deepEqual([DB.data.users.a.snowBrokenAt, pres('a').sn, DB.data.winter.events.a.ts], [DAY[theme], DAY[theme], DAY[theme]], '벌칙과 한 번의 쓰기');
    assert.equal(DB.writes.filter((w) => Object.keys(w).some((k) => k.startsWith('winter/sm'))).length, 1);
    for (const w of [a, b]) { assert.equal(w.objShown(x, y, id), PRANK_DONE[id], '모두의 화면에서 당한 모습'); assert.equal(told(w, p.notice), 1, '알림은 한 번씩'); assert.equal(w.canvasHint(), null, '이미 당한 것은 또 건드릴 수 없다'); }
    assert.equal(a.snowPenaltyActive(), true); assert.equal(b.snowPenaltyActive(), false); assert.equal(prankAt(pres('a').sn).title, p.title);
    b.interact(); b.interact(); await settle();
    assert.equal(DB.data.users.b?.snowBrokenAt, undefined);
    // 옆의 다른 것도 10초 안에는 못 건드린다
    const q = POND_PRANKS[1]; Object.assign(a.me, { x: q.x, y: q.y - 1, dir: 0 });
    a.interact(); assert.equal(told(a, p.wait(10)), 1); a.interact(); await settle(); assert.equal(Object.keys(DB.data.winter.sm).length, 1);
    // 한 시간 뒤: 돌아와 있고, 이번에는 b 가 할 수 있다
    clock(DAY[theme] + SNOWMAN_MS - 1); assert.equal(b.objShown(x, y, id), PRANK_DONE[id]);
    clock(DAY[theme] + SNOWMAN_MS); assert.equal(b.objShown(x, y, id), id);
    b.interact(); b.interact(); await settle();
    assert.equal(DB.data.winter.sm[`${x}_${y}`].u, 'b'); assert.equal(prankAt(pres('b').sn).title, p.title);
  } finally { Date.now = realNow; }
});

test('벌칙을 적는 쓰기가 실패하면 그대로다: 당한 모습이 되지 않고 칭호도 알림도 없다', async () => {
  reset(); clock(DAY.summer);
  try {
    const { x, y } = POND_PRANKS[2], m = maps.summer, a = await come('a', m, x, y - 1, 0), id = objectAt(m, x, y);
    const up = globalThis.__rtdb.update; a.snowPenalty.breakSnowman = async () => false; // 규칙이 거부했다
    a.interact(); a.interact(); await settle(); assert.equal(up, globalThis.__rtdb.update);
    assert.equal(a.objShown(x, y, id), id); assert.equal(told(a, PONDS.summer.prank.fail), 1); assert.equal(told(a, PONDS.summer.prank.notice), 0); assert.equal(a.snowPenaltyActive(), false);
  } finally { Date.now = realNow; }
});

test('겨울: 사람들이 만든 눈사람도 전처럼 부순다. 다른 철에 적힌 기록은 눈사람이 되지 않는다', async () => {
  reset(); clock(DAY.winter);
  try {
    DB.data.winter = { sm: { '8_14': { u: 'b', at: DAY.winter - 60_000 }, '6_15': { u: 'b', at: DAY.winter - SNOWMAN_MS }, '0_5': { u: 'b', at: DAY.winter - 60_000 } } };
    const a = await come('a', maps.winter, 7, 14, 2), p = PONDS.winter.prank;
    assert.deepEqual(men(a), [...FIXED, '8_14'].sort(), '늘 서 있는 셋과 b 가 만든 것. 녹은 것과 나무 자리의 기록은 없다');
    assert.equal(a.canvasHint().text, p.ask);
    a.interact(); assert.equal(a.canvasHint().text, p.sure); a.interact(); await settle();
    assert.equal(DB.data.winter.sm['8_14'], undefined); assert.equal(told(a, p.notice), 1); assert.equal(prankAt(pres('a').sn).title, '눈사람 부순사람');
    // 11월 30일 밤에 허수아비가 당한 자리: 12월 1일 0시부터는 눈사람으로도 보이지 않는다
    const night = kst(2026, 11, 30, 23, 50), c = new SnowmenMgr('c');
    DB.data.winter = { sm: { '21_15': { u: 'b', at: night }, '9_13': { u: 'b', at: night } } }; c.watch('winter');
    clock(night + 60_000); assert.equal(c.taken(21, 15), true);
    clock(kst(2026, 12, 1, 0, 5)); assert.equal(c.taken(21, 15), false); assert.deepEqual(c.list().map((m) => `${m.x}_${m.y}`).sort(), FIXED, '셋이 다 서 있고 다른 칸의 기록은 눈사람이 아니다');
  } finally { Date.now = realNow; }
});

test('그 안에 있는 동안 철이 바뀌면 맵이 갈아 끼워진다: 자리는 그대로, 하던 낚시는 거두고, 구멍이 된 칸에 있던 사람은 옆으로 옮긴다', async () => {
  reset(); clock(kst(2026, 11, 30, 23, 59, 50));
  try {
    const own = { rod1: true, rod2: true, rod3: true, iceRod: true };
    const a = await come('a', M.buildPondMap('autumn'), 13, 12, 3, { own }), b = await come('b', M.buildPondMap('autumn'), 9, 6, 0), c = await come('c', field(), 2, 2, 0);
    assert.ok(isWater(b.map, 9, 6), '가을에는 물이라 헤엄치고 있다');
    a.me.dir = 1; Object.assign(a.me, { x: 13, y: 11 }); assert.equal(a.fishing.cast(), true); assert.equal(pondOfFish(a.fishing.fish.id), 'autumn');
    for (const w of [a, b, c]) w.pondTick();
    assert.equal(a.map.pond, 'autumn', '아직 11월이다'); assert.equal(a.fishing.active, true);
    clock(kst(2026, 12, 1)); const cMap = c.map;
    for (const w of [a, b, c]) w.pondTick(); await settle();
    assert.deepEqual([a.map.pond, b.map.pond, c.map === cMap], ['winter', 'winter', true]);
    assert.equal(a.fishing.active, false); assert.equal(pres('a').f, undefined); assert.deepEqual([a.me.x, a.me.y], [13, 11]);
    assert.equal(a.winter.active, true, '눈덩이가 놓인다'); assert.ok(a.said.some((s) => s.includes('겨울이 왔습니다')));
    assert.notDeepEqual([b.me.x, b.me.y], [9, 6]); assert.ok(isWalkable(b.map, b.me.x, b.me.y)); assert.equal(Math.abs(b.me.x - 9) + Math.abs(b.me.y - 6), 1); assert.deepEqual([pres('b').x, pres('b').y], [b.me.x, b.me.y]);
    assert.equal(c.said.length, 0);
    const n = a.said.length; a.pondTick(); assert.equal(a.said.length, n, '한 번만');
  } finally { Date.now = realNow; }
});

test('자동 낚시를 켜 둔 사람은 연못이 얼거나 녹아도 가까운 빈 낚시 자리로 옮겨져 이어 낚는다 (한 자리에 둘이 서지 않는다). 직접 낚던 사람은 그 자리에 둔다', async () => {
  reset(); clock(kst(2026, 11, 30, 23, 59, 50));
  try {
    const own = { rod1: true, rod2: true, rod3: true, iceRod: true }, ar = kst(2028, 1, 1);
    const many = []; for (let i = 0; i < 4; i++) many.push(await come(`a${i}`, M.buildPondMap('autumn'), 14 + i, 8, 3, { own, wallet: { ar } }));
    const bench = await come('s', M.buildPondMap('autumn'), 14, 2, 0, { own, wallet: { ar } }); bench.sit({ x: 14, y: 3 }); await settle();
    const hand = await come('h', M.buildPondMap('autumn'), 11, 8, 3, { own });
    const autos = [...many, bench], all = [...autos, hand];
    for (const w of all) assert.ok(w.fishing.targetTile(), `${w.uid} 낚던 자리`);
    const turn = async (t, theme) => {
      clock(t); await Promise.all(all.map((w) => w.pondTick())); await settle();
      const at = new Set();
      for (const w of autos) {
        assert.equal(w.map.pond, theme); assert.ok(w.fishing.targetTile(), `${theme} ${w.uid} 던질 곳이 있다`); assert.ok(!isWater(w.map, w.me.x, w.me.y)); at.add(`${w.me.x},${w.me.y}`);
        assert.deepEqual([pres(w.uid).x, pres(w.uid).y, pres(w.uid).d], [w.me.x, w.me.y, w.me.dir], '서버에도 그 자리와 방향');
        w.fishing.autoNextCast = 0; w.fishing.autoTick(); assert.equal(w.fishing.active, true); assert.equal(pondOfFish(w.fishing.fish.id), theme); w.fishing.cancel();
      }
      assert.equal(at.size, autos.length, '한 자리에 한 사람');
    };
    await turn(kst(2026, 12, 1), 'winter');
    assert.equal(bench.sitAt, null, '벤치에서 일어났다'); assert.deepEqual([hand.me.x, hand.me.y, hand.fishing.targetTile()], [11, 8, null]);
    await turn(kst(2027, 3, 1), 'spring');
    const spots = autos.map((w) => [w.me.x, w.me.y, w.me.dir]); await turn(kst(2027, 6, 1), 'summer');
    assert.deepEqual(autos.map((w) => [w.me.x, w.me.y, w.me.dir]), spots, '봄에서 여름으로는 연못이 그대로라 옮기지 않는다');
  } finally { Date.now = realNow; }
});

test('수상한 낚시터의 낚시: 수상한 낚싯대가 있어야 하고, 내 낚싯대의 성능과 모습으로 그 철의 물고기를 낚는다. 킹 사이즈는 없다', async () => {
  reset(); clock(DAY.winter);
  const rnd = Math.random;
  try {
    const stand = (w) => { assert.equal(isFishable(w.map, 12, 9), true); return w; };
    const none = stand(await come('n', maps.winter, 12, 10, 3, { own: { rod1: true, rod2: true, rod3: true } }));
    assert.equal(none.fishing.cast(), false); assert.ok(none.said.some((s) => s.includes('수상한 낚싯대가 있어야')));
    const king = stand(await come('k', maps.winter, 12, 10, 3, { own: { rod1: true, rod2: true, rod3: true, iceRod: true }, wallet: { rs: 30, ks: 12 } }));
    assert.equal(king.fishing.cast(), true);
    assert.deepEqual([king.fishing.view().rod, king.fishing.view().stars, pondOfFish(king.fishing.fish.id)], [3, 12, 'winter'], '킹 낚싯대로 보인다');
    king.fishing.cancel();
    const mid = stand(await come('m', maps.winter, 12, 10, 3, { own: { rod1: true, rod2: true, iceRod: true }, wallet: { rs: S.ICE_ROD_STARS - 1 } }));
    assert.equal(mid.fishing.cast(), true); assert.deepEqual([mid.fishing.view().rod, mid.fishing.view().stars], [2, 0], '수상한 낚싯대가 더 나으면 그것으로');
    mid.fishing.cancel();
    // 킹 사이즈: 늘 당첨되는 주사위로도 여기서는 안 나온다 (다른 맵에서는 나온다)
    Math.random = () => 0;
    king.fishing.fish = pondFishById('ice-smelt'); king.fishing.castPond = true; await king.fishing.catchFish(); await settle();
    king.fishing.fish = fishById('carp') ?? DEFAULT_FISH.find((f) => !f.junk); const other = king.fishing.fish.id; king.fishing.castPond = false; await king.fishing.catchFish(); await settle();
    const book = DB.data.fish.book.k;
    assert.deepEqual([book['ice-smelt'].c, book['ice-smelt'].k, book[other].k], [1, undefined, 1]);
    assert.ok(bobberNear(12, 10, 12, 9));
  } finally { Date.now = realNow; Math.random = rnd; }
});

test('날씨와 나무와 음악: 겨울에만 언제나 눈이고 겨울 곡이다. 다른 철의 나무는 그 철의 모습', async () => {
  reset();
  try {
    const w = await come('a', maps.spring, 13, 13, 0);
    for (const [t, tint] of [['spring', 'bloom'], ['summer', null], ['autumn', 'autumn'], ['winter', null]]) {
      clock(DAY[t]); w.map = maps[t];
      assert.equal(w.outdoors(), true); w.weatherTick(); assert.equal(w.treeTint, tint, t);
      assert.equal(w.snowy(), t === 'winter'); assert.equal(w.sceneNow(), t === 'winter' ? 'winter' : 'main'); if (t === 'winter') assert.equal(w.raining(), false);
    }
    assert.equal((await w.loadMap('winter')).pond, 'winter'); clock(DAY.autumn); assert.equal((await w.loadMap('winter')).pond, 'autumn', '들어올 때마다 지금 철의 맵');
  } finally { Date.now = realNow; }
});
