// 내 집 시험 (src/shared/home.ts, 집 안 맵, 집 맵 id). 실행: node --test tests/home.test.mjs
// 규칙(database.rules.json 의 homes 블록)에 글자로 든 숫자가 코드의 상수와 같은지도 본다. 규칙 자체의 허용·거부는 tests/rules-gate.test.mjs (에뮬레이터)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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

const H = await import('../src/shared/home.ts');
const { YARD_ROWS, yardRows, plotSpots } = await import('../src/shared/farm.ts');
const { itemById, isOwnItem, AVATAR_FEE, NICK_FEE, GOLD_COST } = await import('../src/shared/shop.ts');
const { isHomeMapId, homeMapId, homeOwnerOf, isMapId, occupancyKey } = await import('../src/shared/maps.ts');
const { mapSource, savedMapId, arrivalTile } = await import('../src/game/portal.ts');
const { buildHomeMap, homeCanPlace, HOME_EXIT_ZONE, O, G, O_BED, O_CHEST, objectAt, groundAt, isWalkable, portalNear } = await import('../src/game/map.ts');
const { MANSION_WALL_BASE, O_ROYAL_BED, O_ROYAL_CHEST, O_MDOOR, O_SHOWCAR, SHOWCAR_W, O_GUARD, O_SERVANT_L, O_SERVANT_R, O_TOPIARY, O_GATE_LAMP, G_PODIUM, G_MARBLE, TALL_OBJECTS, edgeMask } = await import('../src/game/map.ts');
const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8')).rules;
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('집 단계: 값이 오르고, 코인이 드는 단계는 보관함 품목으로 낸다', () => {
  assert.deepEqual(H.HOME_TIERS.map((t) => [t.tier, t.wood, t.coins, t.extraSlots]), [[1, 30, 0, 0], [2, 300, 10000, 3], [3, 1000, 50000, 6], [4, 2000, 500000, 6]]);
  for (const t of H.HOME_TIERS) {
    if (!t.item) { assert.equal(t.coins, 0); continue; }
    const it = itemById(t.item);
    assert.ok(it && isOwnItem(t.item), `${t.item} 은 보관함 품목이어야 한다 (기존 구매 규칙으로 값을 낸다)`);
    assert.equal(it.price, t.coins);
  }
  assert.equal(H.tierOf(null), 0);
  assert.equal(H.tierOf({ t: 2 }), 2);
  assert.equal(H.tierOf({ t: 9 }), 0);
  assert.equal(H.nextTier(null).tier, 1);
  assert.equal(H.nextTier({ t: 3 }).tier, 4);
  assert.equal(H.nextTier({ t: 4 }), null);
  // 저택 (2026-12-14): 나무 2,000개, 금덩이도 함께 든다 (gg 품목), 벽돌집의 기능은 벽돌집부터
  assert.equal(H.HOME_TIERS[3].wood, 2000);
  assert.ok(H.HOME_TIERS.every((t) => t.wood <= H.WOOD_MAX)); // 들 수 있는 것보다 많이 드는 집은 지을 수 없다
  assert.equal(H.HOME_TIERS[3].item, 'gghouse4');
  assert.equal(GOLD_COST.gghouse4, 1000);
  assert.deepEqual([H.HOME_MAX_TIER, H.HOME_SAFE_TIER], [4, 3]);
  assert.equal(H.needsWood({ t: 1, w: 299 }), true);
  assert.equal(H.needsWood({ t: 1, w: 300 }), false);
});

test('창고: 기본 4칸, 칸마다 100마리, 늘리는 값은 5,000씩 오른다', () => {
  assert.equal(H.capacityOf(null), 0, '집이 없으면 창고도 없다');
  assert.equal(H.capacityOf({ t: 1 }), 400);
  assert.equal(H.capacityOf({ t: 2, s: 3 }), 700);
  assert.equal(H.capacityOf({ t: 3, s: 6 }), 1000);
  assert.equal(H.capacityOf({ t: 3, s: 99 }), 1000, '칸은 6개까지만 센다');
  let total = 0;
  for (let n = 1; n <= H.MAX_EXTRA_SLOTS; n++) {
    const it = itemById(H.slotItem(n));
    assert.ok(it && isOwnItem(it.id));
    assert.equal(it.price, H.slotPrice(n));
    total += it.price;
  }
  assert.equal(total, 105000);
  assert.equal(itemById(H.slotItem(H.MAX_EXTRA_SLOTS + 1)), undefined);
});

test('묶음 판매: 큰 묶음일수록 한 마리 값이 높고, 그 묶음이 들어갈 칸이 있어야 한다', () => {
  let unit = 0;
  for (const b of H.BUNDLES) {
    assert.ok(b.price / b.n > unit, '단가는 묶음이 클수록 오른다');
    unit = b.price / b.n;
    assert.ok(b.n <= b.slots * H.SLOT_FISH, '그 칸 수에 묶음이 들어간다');
    assert.ok(b.slots <= H.BASE_SLOTS + H.MAX_EXTRA_SLOTS);
  }
  // 밸런스 선 (2026-11-17, 사용자 결정 "보수적으로"): 하루 2,000마리쯤 낚으니 한 마리 2코인을 넘기지 않는다
  assert.ok(unit <= 2);
  assert.equal(H.BUNDLES[0].slots <= H.BASE_SLOTS, true, '가장 작은 묶음은 기본 칸으로 팔 수 있다');
  assert.ok(H.BUNDLES.at(-1).slots > H.BASE_SLOTS + H.HOME_TIERS[1].extraSlots, '가장 큰 묶음은 벽돌집에서만');
});

test('겨울잠: 든든함 하나에 드는 물고기가 기본 창고에 들어가고, 빠따 값보다 싸지만 공짜는 아니다', () => {
  assert.ok(H.SHIELD_FISH <= H.BASE_SLOTS * H.SLOT_FISH);
  assert.equal(H.shieldOf({ sh: 5 }), H.SHIELD_MAX);
  assert.equal(H.shieldOf(null), 0);
  const worth = H.SHIELD_FISH * (H.BUNDLES.at(-1).price / H.BUNDLES.at(-1).n); // 가장 좋은 값에 팔았을 때
  assert.ok(worth >= 300 && worth < itemById('bat').price, `든든함 하나의 값 ${worth}`);
});

test('규칙에 든 숫자가 코드와 같다', () => {
  const v = rules.homes.$uid['.validate'];
  for (const t of H.HOME_TIERS) assert.ok(v.includes(` - ${t.wood})`) || v.includes(` - ${t.wood} &&`), `나무 ${t.wood}`);
  assert.ok(v.includes("/own/house2').val() == true") && v.includes("/own/house3').val() == true"));
  // 저택: 단계 4 · 나무 −2000 · 저택 짓는 값을 산 사람. 창고 칸의 상한은 벽돌집부터 6
  assert.ok(v.includes("== 4 && (newData.child('w').exists() ? newData.child('w').val() : 0) == (data.child('w').exists() ? data.child('w').val() : 0) - 2000 && root.child('users/' + $uid + '/own/gghouse4').val() == true"));
  assert.ok(v.includes(">= 3 ? 6 : (") && !v.includes("== 3 ? 6 : ("));
  assert.ok(rules.homes.$uid.t['.validate'].includes('<= 4'));
  // 나무: 한 번에 CHOP_MAX 개까지, 곡괭이 단계가 있으면 그 절반만큼 더 (2026-11-19)
  assert.ok(v.includes(` + ${H.CHOP_MAX} || (root.child('wallet/' + $uid + '/pi').isNumber()`) && v.includes(` - ${H.CHOP_MAX}) * 2 <= root.child('wallet/' + $uid + '/pi').val())) && newData.child('wa').val() == now`) && v.includes(`now - ${H.CHOP_GAP_MS}`));
  assert.deepEqual([0, 1, 2, 3, 9, 10].map((l) => H.woodBonus(l)), [0, 0, 1, 1, 4, 5]);
  assert.equal(H.rollWood(() => 0.9, 10), 7); assert.equal(H.rollWood(() => 0.1, 0), 1);
  assert.ok(v.includes(` + ${H.STORE_MAX} && `) && v.includes(`${H.SLOT_FISH} * (${H.BASE_SLOTS} + `) && v.includes(`now - ${H.STORE_GAP_MS}`));
  assert.ok(v.includes(`? ${H.HOME_TIERS[2].extraSlots} : (`) && v.includes(`? ${H.HOME_TIERS[1].extraSlots} : ${H.HOME_TIERS[0].extraSlots}`));
  assert.ok(v.includes(` - ${H.SHIELD_FISH}))`));
  assert.ok(rules.homes.$uid.w['.validate'].includes(`<= ${H.WOOD_MAX}`));
  assert.ok(rules.homes.$uid.sh['.validate'].includes(`<= ${H.SHIELD_MAX}`));
  assert.ok(rules.homes.$uid.s['.validate'].includes(`<= ${H.MAX_EXTRA_SLOTS}`));
  assert.ok(H.CHOP_GAP_MS < H.CHOP_MS && H.STORE_GAP_MS < H.STORE_FLUSH_MS, '규칙의 간격은 화면의 간격보다 짧아야 정상 쓰기가 거부되지 않는다');
  assert.ok(rules.players.$uid.m['.validate'].includes('/^h-[a-zA-Z0-9]{1,40}$/'));
});

test('집 맵 id: 주인 uid 로 만들고, 저장된 맵 id 와 따로 판정한다', () => {
  const uid = 'mWAgjEZsAo1nOPpSNYQd1mYwE3Ab';
  const id = homeMapId(uid);
  assert.equal(isHomeMapId(id), true);
  assert.equal(homeOwnerOf(id), uid);
  assert.equal(isMapId(id), false, '28자 uid 는 저장된 맵 id 길이를 넘는다');
  assert.equal(mapSource(id), 'home');
  assert.equal(savedMapId({ m: id }), id);
  assert.equal(isHomeMapId('h-'), false);
  assert.equal(isHomeMapId('h-ab_cd'), false);
  assert.equal(occupancyKey(id, 3, 4), `${id}~3_4`);
});

test('집 안 맵: 단계마다 커지고, 문 앞에 서며, 침대와 창고 상자가 있다', () => {
  let area = 0;
  for (const t of H.HOME_TIERS) {
    const m = buildHomeMap('h-x', t.tier, '시험');
    assert.equal(m.w, t.iw + 2); assert.equal(m.h, t.ih + 2 + yardRows(t.tier), '방 아래에 앞마당이 붙는다 (저택은 한 줄 더 깊다)');
    assert.ok(m.w * m.h > area); area = m.w * m.h;
    assert.ok(isWalkable(m, m.spawn.x, m.spawn.y));
    assert.deepEqual(arrivalTile(m, m.spawn, () => false), m.spawn, '들어오면 문 앞에 선다');
    assert.equal(portalNear(m, m.spawn.x, m.spawn.y)?.id, HOME_EXIT_ZONE, '문 앞에서 F 로 나간다');
    assert.equal(objectAt(m, 1, 1), t.tier >= 4 ? O_ROYAL_BED : O_BED, '저택의 침대는 그림만 다르다');
    assert.equal(objectAt(m, m.w - 2, 1), t.tier >= 4 ? O_ROYAL_CHEST : O_CHEST);
    // 침대·창고 상자 앞 칸은 걸을 수 있고, 문(포탈) 범위와 겹치지 않아 F 가 그쪽으로 간다
    for (const [x, y] of [[1, 2], [m.w - 2, 2]]) { assert.ok(isWalkable(m, x, y), `${t.name} (${x},${y})`); assert.equal(portalNear(m, x, y), undefined); }
    // 테두리는 전부 막혀 있다 (문 한 칸만 열림)
    let open = 0;
    for (let x = 0; x < m.w; x++) for (const y of [0, m.h - 1]) if (isWalkable(m, x, y)) open++;
    for (let y = 0; y < m.h; y++) for (const x of [0, m.w - 1]) if (isWalkable(m, x, y)) open++;
    assert.equal(open, 1);
  }
});

test('교환권: 선물할 수 있게 보관함 품목이고, 값은 변경 요금과 같다', async () => {
  const { AVATAR_TICKET, NICK_TICKET, ALL_ITEMS } = await import('../src/shared/shop.ts');
  assert.equal(isOwnItem(AVATAR_TICKET.id), true);
  assert.equal(isOwnItem(NICK_TICKET.id), true);
  assert.equal(AVATAR_TICKET.price, AVATAR_FEE.price);
  assert.equal(NICK_TICKET.price, NICK_FEE.price);
  for (const t of [AVATAR_TICKET, NICK_TICKET]) assert.equal(ALL_ITEMS.filter((i) => i.id === t.id).length, 1, `${t.id} 가 다른 품목 id 와 겹치지 않는다`);
});

test('변경 요금: 소모품이라 보관함에 들어가지 않는다', () => {
  assert.equal(isOwnItem(AVATAR_FEE.id), false);
  assert.equal(isOwnItem(NICK_FEE.id), false);
  assert.ok(AVATAR_FEE.price > 0 && NICK_FEE.price > AVATAR_FEE.price);
});

test('꾸미기: 가구 값이 규칙과 같고, 단계마다 놓을 수 있는 수와 박제 자리가 늘어난다', () => {
  assert.equal(H.FURNITURE.reduce((a, f) => a + f.wood, 0), 600, '나무 가구를 전부 만들면 나무 600개');
  assert.equal(new Set(H.FURNITURE.map((f) => f.o)).size, H.FURNITURE.length);
  const woodFurniture = H.FURNITURE.filter((f) => !f.item), boughtFurniture = H.FURNITURE.filter((f) => f.item);
  const fu = rules.homes.$uid.fu.$id['.validate'];
  // 규칙의 값 계산을 그대로 흉내 낸다: 적힌 id 묶음마다의 값, 나머지는 20
  const cost = (o) => { const id = String(o); return ['23', '33'].includes(id) ? 100 : ['21', '22'].includes(id) ? 60 : id === '32' ? 50 : ['10', '27'].includes(id) ? 40 : ['4', '5', '30'].includes(id) ? 30 : 20; };
  for (const f of woodFurniture) {
    assert.equal(cost(f.o), f.wood, f.name);
    assert.ok(new RegExp(`\\(([0-9]+\\|)*${f.o}(\\|[0-9]+)*\\)`).test(fu), `규칙의 가구 목록에 ${f.name}(${f.o})`);
    assert.ok(Object.values(O).includes(f.o), `${f.name} 은 맵 오브젝트여야 한다`);
  }
  // 고급 가구 (2026-11-18): 나무가 들지 않고, 품목 id 는 fn{번호}(코인) 또는 gg{번호}(코인 + 금덩이)이며 규칙이 그 품목을 가졌는지 본다
  assert.equal(boughtFurniture.length, 7); // 2026-11-21: 꼬마 트리 (크리스마스 한정)
  for (const f of boughtFurniture) {
    assert.equal(f.wood, 0, f.name);
    assert.ok(f.item === `fn${f.o}` || f.item === `gg${f.o}`, `${f.name} 의 품목 id`);
    const it = itemById(f.item);
    assert.ok(it && it.kind === 'home' && it.price >= 10000, `${f.name} 은 상점 품목이어야 한다`);
    assert.equal(f.item.startsWith('gg'), f.item in GOLD_COST, `${f.name}: 금덩이 품목 여부`);
    const group = f.item.startsWith('gg') ? /\(\$id\.matches\(\/\^\(([0-9|]+)\)\$\/\) && root\.child\('users\/' \+ \$uid \+ '\/own\/gg' \+ \$id\)/ : /\(\$id\.matches\(\/\^\(([0-9|]+)\)\$\/\) && root\.child\('users\/' \+ \$uid \+ '\/own\/fn' \+ \$id\)/;
    const m = group.exec(fu);
    assert.ok(m && m[1].split('|').includes(String(f.o)), `규칙의 고급 가구 목록에 ${f.name}(${f.o})`);
  }
  // 벽지: 품목 wall{n}, 규칙이 1~3 과 보유를 본다. 벽지 벽은 맵에서 벽으로 선다
  assert.deepEqual(H.WALLS.map((w) => [w.n, w.item]), [[1, 'wall1'], [2, 'wall2'], [3, 'wall3']]);
  assert.ok(rules.homes.$uid.wl['.validate'].includes("newData.val() >= 1 && newData.val() <= 3") && rules.homes.$uid.wl['.validate'].includes("'/own/wall' + newData.val()"));
  for (const w of H.WALLS) {
    assert.ok(itemById(w.item), w.name);
    const m = buildHomeMap('h-x', 3, '시험', { t: 3, wl: w.n });
    assert.notEqual(objectAt(m, 0, 0), O.WALL, `${w.name}: 벽이 바뀐다`);
    for (let x = 0; x < m.w; x++) assert.equal(isWalkable(m, x, 0), false, `${w.name}: 윗벽은 막혀 있다`);
  }
  assert.ok(fu.includes("? 100 : (") && fu.includes("? 60 : (") && fu.includes("? 50 : (") && fu.includes("? 40 : (") && fu.includes("? 30 : 20"));
  assert.equal((fu.match(/\(([0-9]+\|)+[0-9]+\)/)[0].match(/[0-9]+/g) || []).length, woodFurniture.length, '규칙의 목록과 나무 가구 수가 같다');
  assert.deepEqual(H.HOME_TIERS.map((t) => [t.deco, t.trophyX.length]), [[4, 1], [10, 2], [24, 4], [40, 6]]);
  assert.deepEqual(H.HOME_TIERS[3].trophyX.slice(0, 4), [...H.HOME_TIERS[2].trophyX], '저택으로 올려도 걸어 둔 박제·사진의 자리(번호와 x)가 그대로다');
  // 규칙: 박제·사진 자리 0~5 (넷째까지는 벽돌집부터, 다섯째·여섯째는 저택), 사진 파일도 0~5
  for (const k of ['tr', 'ph']) assert.ok(rules.homes.$uid[k].$slot['.validate'].includes("(($slot == '2' || $slot == '3') && newData.parent().parent().child('t').val() >= 3) || (($slot == '4' || $slot == '5') && newData.parent().parent().child('t').val() >= 4)"), k);
  assert.ok(rules.homepic.$uid.$slot['.validate'].includes('$slot.matches(/^[0-5]$/)'));
  assert.ok(rules.homes.$uid.fl['.validate'].includes(`- ${H.FLOOR_WOOD})`));
  for (const f of H.FLOORS) assert.ok(rules.homes.$uid.fl['.validate'].includes(`newData.val() == ${f.g}`), f.name);
  // 박제 자리: 벽 위(창문이 아닌 칸)이고 방 너비 안
  for (const t of H.HOME_TIERS) {
    const m = buildHomeMap('h-x', t.tier, '시험');
    for (const x of t.trophyX) assert.equal(objectAt(m, x, 0), t.tier >= 4 ? MANSION_WALL_BASE : O.WALL, `${t.name} 박제 자리 x=${x}`);
  }
  assert.equal(H.TROPHY_MIN_RARITY, 3);
});

// 2026-12-24 저장소 주인 요청: "곤충은 집에 박제가 안되더라고? 곤충류도 되게 해줘"
test('박제: 곤충도 물고기처럼 내 도감의 전설·신화를 건다. 도감과 단위가 달라 곤충이라는 표시(b)를 같이 적는다', async () => {
  const { trophyChoices, trophyView } = await import('../src/shared/trophy.ts');
  const { DEFAULT_BUGS } = await import('../src/shared/bugs.ts');
  const book = (o) => Object.fromEntries(Object.entries(o).map(([id, m]) => [id, { c: 1, m, f: 1 }]));
  assert.deepEqual(trophyChoices('bug', book({ cabbage: 55, goldbug: 8, mantis: 88, leaf: 0, snowsanta: 1800, ghostmoth: 120, nothing: 5 })), [
    { trophy: { id: 'snowsanta', s: 1800, b: 1 }, label: '🎅 산타 · 신화 · 최대 1800mm' },
    { trophy: { id: 'ghostmoth', s: 120, b: 1 }, label: '👻 유령 나방 · 전설 · 최대 120mm' },
    { trophy: { id: 'goldbug', s: 8, b: 1 }, label: '🌟 황금 무당벌레 · 전설 · 최대 8mm' },
  ], '등급이 높은 것부터, 같은 등급이면 큰 것부터. 낮은 등급·꽝·모르는 종은 없다');
  assert.deepEqual(trophyChoices('bug', book(Object.fromEntries(DEFAULT_BUGS.map((b) => [b.id, b.max])))).map((t) => t.trophy.id).sort(), ['fairy', 'ghostmoth', 'goldbug', 'snowdeer', 'snowsanta']);
  assert.deepEqual(trophyChoices('fish', book({ dragon: 600, crucian: 20, goldbug: 8 })).map((t) => t.trophy), [{ id: 'dragon', s: 600 }], '물고기는 전과 같은 모양으로 적는다');
  assert.deepEqual(trophyChoices('bug', {}), []);
  // 벽에 걸린 것의 글
  assert.deepEqual(trophyView({ id: 'goldbug', s: 8, b: 1 }), { icon: '🌟', name: '황금 무당벌레', size: '8mm' });
  assert.equal(trophyView({ id: 'dragon', s: 600 }).size, '600cm'); assert.equal(trophyView({ id: 'dragon' }).size, '', '크기를 모르면 이름만');
  assert.equal(trophyView({ id: 'goldbug', s: 8 }), null, '표시가 없으면 물고기에서 찾는다'); assert.equal(trophyView({ id: 'dragon', s: 600, b: 1 }), null);
  assert.equal(trophyView(undefined), null); assert.equal(trophyView(null), null);
  // 규칙: 표시에 따라 그 도감에 있는지 본다. 표시는 1 뿐이고 다른 칸은 없다
  const tr = rules.homes.$uid.tr.$slot;
  assert.ok(tr['.validate'].includes("root.child((newData.child('b').exists() ? 'bug' : 'fish') + '/book/' + $uid + '/' + newData.child('id').val()).exists()"));
  assert.equal(tr.b['.validate'], 'newData.val() === 1'); assert.deepEqual(Object.keys(tr).sort(), ['$other', '.validate', 'b', 'id', 's'].sort());
  // 화면: 자리마다 물고기·곤충·사진 단추, 벽과 전시 탭은 같은 글을 쓴다
  const ui = readFileSync(new URL('../src/game/homeui.ts', import.meta.url), 'utf8'), world = readFileSync(new URL('../src/game/world.ts', import.meta.url), 'utf8');
  assert.ok(ui.includes("btn('물고기', () => pickTrophy(w, i, 'fish'))") && ui.includes("btn('곤충', () => pickTrophy(w, i, 'bug'))"));
  assert.ok(ui.includes('trophyView(tr)') && world.includes('trophyView(h.tr?.[String(i)])'));
});

// 2026-12-14 저장소 주인 요청: 저택이 벽돌집을 크기만 키운 모습이라 "뭔가 부족하다". 보이는 것만 바뀌고 하는 일은 벽돌집과 같다
test('저택의 겉모습: 벽·정면·앞마당이 저택 것이고, 사람들과 전시용 차는 그 칸만 막으며, 밭은 길 왼쪽에 모여 있다', () => {
  const t = H.HOME_TIERS[3], m = buildHomeMap('h-x', 4, '시험'), door = Math.floor(m.w / 2), top = t.ih + 2;
  assert.equal(m.h, top + YARD_ROWS + 1, '저택의 앞마당은 한 줄 더 깊다');
  for (const tt of H.HOME_TIERS.slice(0, 3)) assert.equal(yardRows(tt.tier), YARD_ROWS, '다른 집의 앞마당은 그대로');
  // 벽: 벽지 빛깔마다 저택 벽 (벽면 · 옆벽 · 창). 벽지 값은 그대로 쓴다
  for (const wl of [0, 1, 2, 3]) {
    const w = buildHomeMap('h-x', 4, '시험', wl ? { t: 4, wl } : { t: 4 });
    assert.equal(objectAt(w, 0, 0), MANSION_WALL_BASE + wl * 3);
    assert.equal(objectAt(w, 2, 0), MANSION_WALL_BASE + wl * 3 + 2, '창');
    assert.equal(objectAt(w, 0, 3), MANSION_WALL_BASE + wl * 3 + 1, '옆벽');
  }
  // 테두리: 정면은 정문 한 칸, 울타리 줄은 대문 한 칸만 열린다
  for (let x = 0; x < m.w; x++) {
    assert.equal(isWalkable(m, x, 0), false);
    assert.equal(isWalkable(m, x, top - 1), x === door, `정면 x=${x}`);
    assert.equal(isWalkable(m, x, m.h - 1), x === door, `울타리 줄 x=${x}`);
  }
  for (let y = 0; y < m.h; y++) { assert.equal(isWalkable(m, 0, y), false); assert.equal(isWalkable(m, m.w - 1, y), false); }
  assert.equal(objectAt(m, door, top - 1), O_MDOOR);
  // 사람들: 정문 양옆의 집사·메이드, 대문 양옆의 등과 그 바깥의 경호원. 정면 양 끝에는 정원수
  assert.deepEqual([objectAt(m, door - 1, top), objectAt(m, door + 1, top)], [O_SERVANT_L, O_SERVANT_R]);
  assert.deepEqual([-2, -1, 1, 2].map((d) => objectAt(m, door + d, m.h - 1)), [O_GUARD, O_GATE_LAMP, O_GATE_LAMP, O_GUARD]);
  assert.deepEqual([objectAt(m, 1, top), objectAt(m, m.w - 2, top)], [O_TOPIARY, O_TOPIARY]);
  for (const o of [O_GUARD, O_SERVANT_L, O_SERVANT_R, O_TOPIARY, O_GATE_LAMP]) assert.ok(TALL_OBJECTS.has(o), '두 칸 높이로 그린다');
  // 전시대와 차: 길 오른쪽의 가로 5 · 세로 3칸, 차는 가운데 줄 (그 줄만 막힌다)
  for (let i = 0; i < SHOWCAR_W; i++) {
    const x = door + 2 + i;
    assert.equal(objectAt(m, x, top + 2), O_SHOWCAR + i);
    assert.ok(TALL_OBJECTS.has(O_SHOWCAR + i));
    for (const dy of [1, 2, 3]) assert.equal(groundAt(m, x, top + dy), G_PODIUM);
    assert.ok(isWalkable(m, x, top + 1) && isWalkable(m, x, top + 3), '차 앞뒤 줄은 걸어 다닌다');
    assert.equal(isWalkable(m, x, top + 2), false);
  }
  assert.equal(door + 2 + SHOWCAR_W - 1, m.w - 2, '전시대는 마당 오른쪽 끝(울타리 안쪽)까지');
  assert.equal(edgeMask(m, door + 2, top + 1), 2 | 4, '왼쪽 위 모서리: 오른쪽과 아래로만 이어진다 (금테는 위·왼쪽)');
  assert.equal(edgeMask(m, door + 4, top + 2), 15, '가운데 칸에는 금테가 없다');
  // 밭: 16칸이 전부 길 왼쪽이고, 맨 아랫줄의 밭과 울타리 줄(등·경호원: 두 칸 높이) 사이에 빈 줄이 있어 밭이 가려지지 않는다
  const spots = plotSpots(4);
  assert.equal(spots.length, 16);
  for (const p of spots) assert.ok(p.x >= 1 && p.x < door, `밭 ${p.i}번은 길 왼쪽`);
  assert.equal(Math.max(...spots.map((p) => p.y)), m.h - 3);
  assert.deepEqual(spots.slice(0, 6).map((p) => p.y), Array(6).fill(top + 2), '기본 6칸은 가운데 줄');
  for (const p of spots) for (const o of [objectAt(m, p.x, p.y + 1)]) assert.ok(!TALL_OBJECTS.has(o), '밭 바로 아래에 두 칸 높이의 그림이 없다');
  // 문 앞 길은 정문에서 대문까지 비어 있고, 걸어서 침대·상자 앞과 전시대 앞뒤에 닿는다
  for (let y = top - 1; y < m.h; y++) assert.ok(isWalkable(m, door, y));
  const seen = new Set([`${m.spawn.x},${m.spawn.y}`]), q = [[m.spawn.x, m.spawn.y]];
  while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${x + dx},${y + dy}`; if (!seen.has(k) && isWalkable(m, x + dx, y + dy)) { seen.add(k); q.push([x + dx, y + dy]); } } }
  for (const [x, y] of [[1, 2], [m.w - 2, 2], [door + 4, top + 1], [door + 4, top + 3], [1, top + 1]]) assert.ok(seen.has(`${x},${y}`), `(${x},${y}) 에 걸어서 닿는다`);
  assert.deepEqual(m.spawn, { x: door, y: m.h - 2 });
  // 침대·상자는 그림만 다르고, 놓아 둔 가구와 고른 바닥재는 그대로다
  assert.equal(objectAt(m, 1, 1), O_ROYAL_BED); assert.equal(objectAt(m, m.w - 2, 1), O_ROYAL_CHEST);
  const deco = buildHomeMap('h-x', 4, '시험', { t: 4, d: { '3_3': 22 }, fl: 5 });
  assert.equal(objectAt(deco, 3, 3), 22); assert.equal(groundAt(deco, 2, 2), 5);
  assert.ok(read('../src/game/home.ts').includes("o === O_BED || o === O_ROYAL_BED ? 'bed' : o === O_CHEST || o === O_ROYAL_CHEST ? 'chest'"), '저택의 침대·상자 앞에서도 F 가 된다');
  // 대리석 바닥재: 저택에서만 고르고 깔린다 (규칙도 집 단계를 본다)
  assert.deepEqual(H.floorsFor(3).map((f) => f.g), [7, 4, 5, 8]);
  assert.deepEqual(H.floorsFor(4).map((f) => f.g), [7, 4, 5, 8, G_MARBLE]);
  assert.equal(groundAt(buildHomeMap('h-x', 4, '시험', { t: 4, fl: G_MARBLE }), 2, 2), G_MARBLE);
  assert.equal(groundAt(buildHomeMap('h-x', 3, '시험', { t: 3, fl: G_MARBLE }), 1, 3), G.TILE_FLOOR, '벽돌집에 대리석 값이 있어도 깔리지 않는다');
  assert.ok(rules.homes.$uid.fl['.validate'].includes(`(newData.val() == ${G_MARBLE} && newData.parent().child('t').val() >= 4)`));
  assert.ok(read('../src/game/homeui.ts').includes('floorsFor(h.tier).map('), '집 창의 바닥 단추는 그 집이 고를 수 있는 것만');
});

test('저택의 사람들: 집사·메이드는 3초마다 숙였다 일어나고, 경호원은 가끔 옆을 본다 (서버와 무관한 화면 동작)', async () => {
  const { staffFrame, BOW_STEPS, BOW_CYCLE_MS } = await import('../src/game/tiles.ts');
  const seen = new Set(); let deep = 0;
  for (let t = 0; t < BOW_CYCLE_MS; t += 50) {
    const f = staffFrame(O_SERVANT_L, 6, t);
    assert.ok(Number.isInteger(f) && f >= 0 && f <= BOW_STEPS);
    seen.add(f); if (f === BOW_STEPS) deep++;
    assert.equal(staffFrame(O_SERVANT_R, 8, t), f, '둘이 같이 숙인다');
  }
  assert.equal(seen.size, BOW_STEPS + 1, '서 있는 모습부터 깊이 숙인 모습까지 다 거친다');
  assert.ok(deep * 50 >= BOW_CYCLE_MS / 2, '절반 넘게 숙이고 있다');
  assert.equal(staffFrame(O_SERVANT_L, 6, 123 + BOW_CYCLE_MS * 7), staffFrame(O_SERVANT_L, 6, 123), '되풀이한다');
  const line = (x) => Array.from({ length: 90 }, (_, i) => staffFrame(O_GUARD, x, i * 100)).join('');
  assert.deepEqual([...new Set(line(5))].sort(), ['0', '1', '2'], '앞 · 왼쪽 · 오른쪽');
  assert.ok(line(5).split('0').length - 1 > 54, '대부분은 앞을 본다');
  assert.notEqual(line(5), line(9), '두 경호원이 같이 돌지 않는다');
  assert.equal(staffFrame(O.TABLE, 3, 1234), 0, '다른 오브젝트는 그림이 하나다');
});

test('꾸미기: 놓은 가구가 방에 나타나고, 침대·창고 상자·문 앞은 막을 수 없다', () => {
  for (const t of H.HOME_TIERS) {
    const W = t.iw + 2, Hh = t.ih + 2, door = Math.floor(W / 2);
    for (const [x, y] of [[1, 1], [1, 2], [W - 2, 1], [W - 2, 2], [door, Hh - 2], [0, 1], [W - 1, 2], [2, 0], [door, Hh - 1]]) assert.equal(homeCanPlace(t.tier, x, y), false, `${t.name} (${x},${y})`);
    assert.equal(homeCanPlace(t.tier, 2, 2), true);
    let free = 0;
    for (let y = 1; y <= Hh - 2; y++) for (let x = 1; x <= W - 2; x++) if (homeCanPlace(t.tier, x, y)) free++;
    assert.ok(free >= t.deco, `${t.name}: 놓을 수 있는 칸 ${free} ≥ 한도 ${t.deco}`);
  }
  // 통나무집: 아무것도 안 놓으면 기본 가구, 하나라도 놓으면 놓은 것만
  const base = buildHomeMap('h-x', 2, '시험');
  assert.equal(objectAt(base, 4, 2), O.TABLE);
  const m = buildHomeMap('h-x', 2, '시험', { t: 2, d: { '3_3': 22, '1_1': 6, '9_9': 6, '2_2': 999 }, fl: 8 });
  assert.equal(objectAt(m, 3, 3), O.SOFA);
  assert.equal(objectAt(m, 4, 2), O.NONE, '기본 가구는 치워진다');
  assert.equal(objectAt(m, 1, 1), O_BED, '침대 자리에 놓은 값은 무시');
  assert.equal(objectAt(m, 2, 2), O.NONE, '가구가 아닌 값은 무시');
  assert.equal(groundAt(m, 2, 2), G.CARPET, '고른 바닥재로 깐다');
  assert.equal(groundAt(buildHomeMap('h-x', 2, '시험', { fl: 99 }), 2, 2), G.WOOD, '모르는 바닥 값이면 기본 바닥');
  assert.deepEqual(H.decoList({ d: { '3_3': 22, 'x': 6, '4_4': 1 } }), [{ x: 3, y: 3, o: 22, r: 0 }]);
  // 가구 방향 (2026-11-19): 0 앞 · 1 왼쪽 · 2 오른쪽 · 3 뒤. 앞뒤·옆이 다른 가구만 돌릴 수 있다
  assert.equal(H.turnOf({ d: { '3_3': 22 }, dr: { '3_3': 2 } }, 3, 3), 2);
  assert.equal(H.turnOf({ d: { '3_3': 12 }, dr: { '3_3': 2 } }, 3, 3), 0, '화분은 돌릴 수 없다');
  assert.equal(H.turnOf({ d: { '3_3': 22 }, dr: { '3_3': 7 } }, 3, 3), 0, '모르는 방향은 앞');
  assert.equal(H.turnOf({ dr: { '3_3': 1 } }, 3, 3), 0, '가구가 없으면 앞');
  assert.ok(H.TURNABLE.every((o) => H.furnitureOf(o)), '돌릴 수 있는 것은 전부 가구 목록에 있다');
  assert.deepEqual([...H.TURN_ORDER].sort(), [0, 1, 2, 3]);
  assert.deepEqual(H.decoList({ d: { '3_3': 22 }, dr: { '3_3': 3 } }), [{ x: 3, y: 3, o: 22, r: 3 }]);
  const turned = buildHomeMap('h-x', 2, '시험', { t: 2, d: { '3_3': 22, '4_3': 12 }, dr: { '3_3': 3, '4_3': 1, '5_5': 2 } });
  assert.deepEqual(turned.dirs, { [3 * turned.w + 3]: 3 }, '돌릴 수 있는 놓인 가구만 방향을 싣는다');
  assert.equal(buildHomeMap('h-x', 2, '시험', { t: 2, d: { '3_3': 22 } }).dirs, undefined);
  assert.ok(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8').includes('"dr": { "$pos"'), '규칙에 방향 칸이 있어야 한다 (없으면 $other 에 걸려 거부된다)');
});

test('나무: 베면 그루터기, 자라는 중에는 덤불, 5분 뒤 다시 나무', () => {
  const T = 1_800_000_000_000;
  assert.equal(H.treeStage(undefined, T), 'tree');
  assert.equal(H.treeStage(T, T + 1000), 'tree', '베는 동안은 서 있는 나무로 그린다');
  assert.equal(H.treeStage(T, T + H.TREE_HIDE_MS), 'stump');
  assert.equal(H.treeStage(T, T + H.TREE_REGROW_MS * 0.6 - 1), 'stump');
  assert.equal(H.treeStage(T, T + H.TREE_REGROW_MS * 0.6), 'bush');
  assert.equal(H.treeStage(T, T + H.TREE_REGROW_MS - 1), 'bush');
  assert.equal(H.treeStage(T, T + H.TREE_REGROW_MS), 'tree');
  assert.equal(H.treeCut(T, T + 1000), true, '첫 도끼질부터 남은 못 벤다');
  assert.equal(H.treeCut(T, T + H.TREE_REGROW_MS), false);
  assert.equal(H.treeCut(undefined, T), false);
  assert.equal(H.TREE_HIDE_MS, (H.CHOP_SWINGS - 1) * H.CHOP_MS);
  const w = rules.trees.$map.$pos['.write'];
  assert.equal((w.match(new RegExp(`now - ${H.TREE_REGROW_MS}`, 'g')) || []).length, 2, '규칙의 다시 자라는 시간');
  assert.ok(w.includes("child('homes/' + auth.uid + '/wa').val() == now"), '나무를 받는 쓰기와 함께여야 한다');
});
