// 업적 수첩·단체 사진 시험 (2026-12-07, v83. src/shared/achieve.ts, src/shared/photo.ts). 실행: node --test tests/achieve.test.mjs
// 둘 다 서버 검사 규칙과 무관하다: 업적은 화면이 판정해 내 프로필에 적고, 사진은 화면에서만 만든다. 여기서는 계산과 목록이 흔들리지 않는지만 본다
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

const { ACHS, ACH_CATS, ACH_TOTAL, ACH_TITLES, achId, achOf, achRows, achNew, achCount, achLine, achBig } = await import('../src/shared/achieve.ts');
const { TITLES, TITLE_NEEDS } = await import('../src/shared/shop.ts');
const { photoStamp, photoFileName, photoSize, stampFont, PHOTO_SHOT_EDGE } = await import('../src/shared/photo.ts');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('업적 목록: id 가 겹치지 않고, 단계는 작은 값부터 오르며, 모든 갈래에 업적이 있다', () => {
  assert.equal(new Set(ACHS.map((a) => a.id)).size, ACHS.length);
  const marks = ACHS.flatMap((a) => a.steps.map((_, i) => achId(a, i)));
  assert.equal(new Set(marks).size, marks.length, '표시 id 가 겹치지 않는다');
  assert.equal(ACH_TOTAL, marks.length);
  assert.equal(ACH_TOTAL, 100, '단계를 더하거나 빼면 칭호의 개수(ACH_TITLES)와 프로필 카드 테두리의 조건(shared/card.ts)도 같이 볼 것');
  // 2026-12-14 (v92) 에 95 → 100: 저택(house4) · 밭 다섯 번 넓히기(expand3) · 킹 낚싯대 각성(awaken1~3). 전부 끝에 붙였다
  for (const m of ['house4', 'expand3', 'awaken1', 'awaken2', 'awaken3']) assert.ok(marks.includes(m), m);
  assert.deepEqual(ACHS.find((a) => a.id === 'house').steps, [1, 2, 3, 4]);
  assert.deepEqual(ACHS.find((a) => a.id === 'expand').steps, [1, 3, 5]);
  assert.deepEqual(ACHS.find((a) => a.id === 'awaken').steps, [1, 3, 5]);
  // 2026-12-14 (v90) 에 68 → 95 로 늘렸다. 이미 적힌 표시와 어긋나지 않게 단계는 끝에만 붙였다: 그 전의 68개 표시가 전부 그대로 있어야 한다
  const V83 = 'fish1 fish2 fish3 fish4 fishkinds1 fishkinds2 fishkinds3 king1 king2 king3 mythic1 bug1 bug2 bug3 bug4 bugkinds1 bugkinds2 bugkinds3 rod1 rod2 rod3 kingrod1 kingstars1 kingstars2 kingstars3 pick1 pick2 pick3 gold1 gold2 earned1 earned2 earned3 house1 house2 house3 furniture1 furniture2 furniture3 trophy1 photo1 harvest1 harvest2 harvest3 expand1 petplot1 pets1 pets2 maxpets1 maxpets2 mole1 mole2 mole3 digall1 chest1 weektop1 medal1 champ1 stock1 stock2 mafia1 draw1 derby1 items1 items2 items3 titles1 titles2'.split(' ');
  assert.equal(V83.length, 68);
  for (const m of V83) assert.ok(marks.includes(m), `${m}: 전부터 있던 표시가 사라졌다`);
  const OLD_GOAL = { fish4: 100000, king3: 1000, bug4: 50000, earned3: 10000000, pets2: 5, maxpets2: 3, stock2: 1000000, titles2: 5, expand1: 1, petplot1: 1 };
  for (const [m, n] of Object.entries(OLD_GOAL)) { const a = achOf(m); assert.equal(a.def.steps[a.step], n, `${m}: 전부터 있던 단계의 문턱은 그대로`); }
  for (const a of ACHS) {
    assert.ok(a.steps.length >= 1 && a.steps.every((n, i) => n > 0 && (i === 0 || n > a.steps[i - 1])), a.id);
    assert.ok(/^[a-z]+$/.test(a.id), `${a.id}: 표시 id 는 영문 소문자 + 단계 숫자 (DB 열쇠)`);
    assert.ok(a.name && a.icon && a.goal(a.steps[0]), a.id);
    assert.ok(a.steps.length === 1 && a.steps[0] === 1 ? true : !!a.unit, `${a.id}: 숫자를 채우는 업적에는 단위가 있다`);
    assert.ok(ACH_CATS.some((c) => c.id === a.cat), a.id);
  }
  for (const c of ACH_CATS) assert.ok(ACHS.some((a) => a.cat === c.id), c.id);
  assert.deepEqual(achOf('fish3'), { def: ACHS.find((a) => a.id === 'fish'), step: 2 });
  assert.equal(achOf('fish9'), undefined);
});

test('업적 판정: 지금 기록이 문턱을 넘었거나 이미 적혀 있으면 달성이다', () => {
  const rows = achRows({ fish: 1500, king: 0 }, {});
  const fish = rows.find((r) => r.def.id === 'fish');
  assert.deepEqual([fish.done, fish.value, fish.next], [2, 1500, 10000]);
  const king = rows.find((r) => r.def.id === 'king');
  assert.deepEqual([king.done, king.next], [0, 1]);
  // 아직 못 읽은 기록: 달성도 미달성도 아니다 (적혀 있는 것은 달성)
  const bug = rows.find((r) => r.def.id === 'bug');
  assert.deepEqual([bug.done, bug.value], [0, undefined]);
  assert.equal(achRows({}, { bug1: true, bug2: true }).find((r) => r.def.id === 'bug').done, 2);
  // 한 번 달성한 것은 기록이 내려가도 남는다 (부서진 낚싯대)
  const rod = achRows({ rodStars: 0 }, { rod1: true, rod2: true, rod3: true }).find((r) => r.def.id === 'rod');
  assert.deepEqual([rod.done, rod.next], [3, null]);
});

test('새로 달성한 표시: 채웠는데 안 적힌 것만, 못 읽은 기록은 건너뛴다', () => {
  assert.deepEqual(achNew({ fish: 1500 }, {}), ['fish1', 'fish2']);
  assert.deepEqual(achNew({ fish: 1500 }, { fish1: true }), ['fish2']);
  assert.deepEqual(achNew({ fish: 1500 }, { fish1: true, fish2: true }), []);
  assert.deepEqual(achNew({}, {}), []);
  assert.deepEqual(achNew({ mafiaWin: 1, drawTop: 0 }, {}), ['mafia1']);
  // 판 표시(false)는 달성이 아니다
  assert.deepEqual(achNew({ fish: 100 }, { fish1: false }), ['fish1']);
  // 전부 채우면 전부 나온다
  const full = Object.fromEntries(ACHS.map((a) => [a.key, a.steps[a.steps.length - 1]]));
  assert.equal(achNew(full, {}).length, ACH_TOTAL);
  assert.equal(achRows(full, {}).reduce((s, r) => s + r.done, 0), ACH_TOTAL);
});

test('달성 수: 적힌 표시 가운데 목록에 있는 것만 센다', () => {
  assert.equal(achCount(null), 0);
  assert.equal(achCount({ fish1: true, fish2: true, nope1: true, bug1: false }), 2);
});

test('알림 글: 단계가 여럿이면 별, 금액은 만 단위', () => {
  assert.equal(achLine('fish2'), '🎣 낚시꾼 ★★ · 물고기 1,000마리 낚기');
  assert.equal(achLine('mafia1'), '🕵 마피아 승리 · 마피아 게임에서 이기기');
  assert.equal(achLine('house3'), '🏠 내 집 마련 ★★★ · 벽돌집 짓기');
  assert.equal(achLine('nope1'), '');
  assert.deepEqual([achBig(100), achBig(1500), achBig(100000), achBig(10000000), achBig(100000000), achBig(150000000)], ['100', '1,500', '10만', '1,000만', '1억', '15,000만']);
});

test('달성 칭호: 수첩의 개수와 상점의 조건이 같고, 가장 높은 것도 전체 단계 안이다', () => {
  assert.deepEqual(ACH_TITLES.map((t) => t.id), ['tt-ach1', 'tt-ach2', 'tt-ach3']);
  for (const t of ACH_TITLES) {
    const need = TITLE_NEEDS[t.id];
    assert.ok(TITLES.some((x) => x.id === t.id && x.price === 1000), t.id);
    assert.deepEqual([need.what, need.n, need.unit], ['ach', t.n, '개'], t.id);
    assert.ok(TITLES.find((x) => x.id === t.id).desc.includes(`업적 ${t.n}개`), `${t.id}: 설명의 숫자`);
    assert.ok(t.n < ACH_TOTAL, t.id);
  }
  assert.ok(ACH_TITLES.every((t, i) => i === 0 || t.n > ACH_TITLES[i - 1].n));
});

test('업적은 코인을 주지 않고, 그 순간에만 알 수 있는 셋은 일어난 자리에서 알린다', () => {
  const mgr = read('../src/game/achieve.ts');
  assert.ok(!/earn\(|increment\(/.test(mgr), '업적 관리자는 지갑을 건드리지 않는다');
  assert.ok(mgr.includes('users/${this.w.uid}/ach'), '프로필 아래에 적는다 (규칙을 고치지 않는다)');
  for (const [file, s] of [['../src/game/mafia.ts', "w.events.emit('ach', 'mafiaWin')"], ['../src/game/draw.ts', "w.events.emit('ach', 'drawTop')"], ['../src/game/wallet.ts', "this.w.events.emit('ach', 'derbyHit')"]]) assert.ok(read(file).includes(s), file);
  // 2026-12-14 에 더한 여섯 (선물·사진·모닥불·내기·노래 예약·방명록): 역시 일어난 자리에서 알리고, 관리자가 그 깃발을 0 으로 깔아 둔다 (안 깔면 '기록을 읽는 중'으로 남는다)
  for (const [file, s] of [['../src/game/wallet.ts', "this.w.events.emit('ach', 'gift')"], ['../src/game/world.ts', "this.events.emit('ach', 'photoShot')"], ['../src/game/world.ts', "this.events.emit('ach', 'campfire')"], ['../src/game/duel.ts', "w.events.emit('ach', 'duelWin')"], ['../src/game/dj.ts', "w.events.emit('ach', 'djBook')"], ['../src/game/home.ts', "this.w.events.emit('ach', 'guest')"]]) assert.ok(read(file).includes(s), `${file}: ${s}`);
  for (const flag of ['mafiaWin', 'drawTop', 'derbyHit', 'duelWin', 'photoShot', 'campfire', 'djBook', 'guest', 'gift']) {
    assert.ok(new RegExp(`\\b${flag}: 0\\b`).test(mgr), `${flag}: 깃발의 처음 값`);
    assert.ok(ACHS.some((a) => a.key === flag && a.steps.length === 1 && a.steps[0] === 1), `${flag}: 한 단계짜리 업적`);
  }
  assert.ok(/if \(owner !== this\.w\.uid\) this\.w\.events\.emit\('ach', 'guest'\)/.test(read('../src/game/home.ts')), '방명록 업적은 남의 집에 남겼을 때만');
});

test('단체 사진: 날짜는 한국 시각으로 적고, 긴 변이 한도를 넘으면 비율을 지켜 줄인다', () => {
  const at = Date.UTC(2026, 11, 7, 12, 30, 5); // 한국 시각 12월 7일 21:30:05
  assert.equal(photoStamp(at), 'MawaVerse · 2026.12.07 21:30');
  assert.equal(photoFileName(at), 'mawaverse-20261207-213005.png');
  assert.equal(photoStamp(Date.UTC(2026, 11, 31, 15, 0, 0)), 'MawaVerse · 2027.01.01 00:00');
  assert.deepEqual(photoSize(1920, 950), { w: 1920, h: 950 });
  assert.deepEqual(photoSize(1206, 2142), { w: 1206, h: 2142 });
  const big = photoSize(3840, 1900);
  assert.deepEqual(big, { w: PHOTO_SHOT_EDGE, h: Math.round(1900 * (PHOTO_SHOT_EDGE / 3840)) });
  assert.ok(Math.abs(big.w / big.h - 3840 / 1900) < 0.01);
  assert.ok(stampFont(400) >= 12 && stampFont(4000) <= 28);
  // 사진은 서버로 가지 않는다
  assert.ok(!/firebase/.test(read('../src/game/photo.ts')));
});

// ---- 프로필 카드 (2026-12-14, v90. src/shared/card.ts, src/game/cardui.ts) ----
// 규칙은 고치지 않았다: 고른 것은 내 프로필(users/{uid}/card)에, 남에게 보일 한 줄은 접속 표시(players/{uid}/cd)에 싣는다. 여기서는 그 한 줄이 어긋나지 않는지와 화면이 지키는 조건을 본다
const card = await import('../src/shared/card.ts');
const shop = await import('../src/shared/shop.ts');

test('프로필 카드: 목록의 첫 칸이 기본이고, 상점 품목인 배경·테두리·포즈는 팔 수 없는 보관함 품목이다', () => {
  const { CARD_BGS, CARD_FRAMES, CARD_POSES, CARD_DEFAULT } = card;
  assert.deepEqual([CARD_DEFAULT.bg, CARD_DEFAULT.fr, CARD_DEFAULT.ps], [CARD_BGS[0].id, CARD_FRAMES[0].id, CARD_POSES[0].id]);
  assert.ok(!CARD_BGS[0].item && !CARD_FRAMES[0].item && !CARD_FRAMES[0].ach && !CARD_POSES[0].item, '기본은 누구나 쓴다');
  for (const list of [CARD_BGS, CARD_FRAMES, CARD_POSES]) {
    assert.equal(new Set(list.map((x) => x.id)).size, list.length);
    for (const x of list) assert.ok(/^[a-z0-9]+$/.test(x.id), `${x.id}: 접속 표시에 실리는 id 는 영문 소문자·숫자만 (점·쉼표는 구분 글자)`);
  }
  const items = [...CARD_BGS, ...CARD_FRAMES, ...CARD_POSES].map((x) => x.item).filter(Boolean);
  assert.deepEqual(items.slice().sort(), shop.CARD_GOODS.map((g) => g.id).sort(), '카드가 가리키는 품목과 상점의 품목이 같다');
  for (const id of items) {
    const it = shop.itemById(id);
    assert.ok(it && it.kind === 'card' && it.price >= 10000, id);
    assert.ok(shop.isOwnItem(id), `${id}: 보관함 품목 (보통 구매 규칙으로 산다)`);
    assert.ok(!shop.canSell(it), `${id}: 팔 수 없다`);
  }
  // 업적으로 얻는 테두리는 전체 단계 안이고, 뒤의 것이 더 어렵다
  const need = CARD_FRAMES.filter((f) => f.ach).map((f) => f.ach);
  assert.ok(need.length >= 2 && need.every((n, i) => n < ACH_TOTAL && (i === 0 || n > need[i - 1])));
  // 포즈 (2026-12-14, v92): 서 있기만 무료이고 나머지 열다섯은 전부 같은 값이다 (저장소 주인 결정). 품목 id 는 cps-{포즈 id}
  assert.equal(CARD_POSES.length, 16);
  for (const p of CARD_POSES.slice(1)) {
    assert.equal(p.item, `cps-${p.id}`);
    assert.equal(shop.itemById(p.item).price, shop.CARD_POSE_PRICE, p.name);
  }
  assert.equal(shop.CARD_POSE_PRICE, 20000);
  assert.equal(new Set(CARD_POSES.map((p) => p.name)).size, CARD_POSES.length);
  // 포즈마다 그리는 법이 있다 (game/cardpose.ts 의 POSES). 없으면 서 있는 모습으로 그려진다
  const src = read('../src/game/cardpose.ts');
  const table = src.slice(src.indexOf('const POSES'), src.indexOf('export const POSE_IDS'));
  const drawn = [...table.matchAll(/^  ([a-z0-9]+): \{/gm)].map((m) => m[1]);
  assert.deepEqual(drawn.slice().sort(), CARD_POSES.map((p) => p.id).sort(), '포즈 목록과 그리는 법의 목록이 같다');
  // 그리는 법이 가리키는 캐릭터 포즈는 전부 있는 이름이다 (사람의 팔·다리: sprites/human.ts)
  const types = read('../src/game/sprites/types.ts');
  const poseNames = [...types.slice(types.indexOf('export type Pose'), types.indexOf('const POSE_FACE')).matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
  const used = [...table.matchAll(/(?:human|other): '([a-z]+)'/g)].map((m) => m[1]);
  assert.ok(used.length >= 32);
  for (const u of used) assert.ok(poseNames.includes(u), `${u}: 캐릭터 그림에 없는 포즈`);
  const human = read('../src/game/sprites/human.ts');
  for (const u of new Set([...table.matchAll(/human: '(p[a-z]+)'/g)].map((m) => m[1]))) {
    assert.ok(/POSE_FACE[^\n]*\b/.test(types) && new RegExp(`\\b${u}: '`).test(types), `${u}: 표정이 정해져 있다`);
    if (u !== 'psleep') assert.ok(human.includes(`'${u}'`), `${u}: 사람 캐릭터의 팔·다리를 그린다`);
  }
});

test('프로필 카드: 안 산 배경·모자란 테두리는 기본으로, 달성하지 못한 업적은 뱃지에서 빠진다', () => {
  const { cardOf, topMark, pickedBadges, CARD_BADGE_MAX } = card;
  const saved = { fish1: true, fish2: true, fish3: true, mythic1: true, rod1: true, nope9: true };
  assert.equal(topMark('fish', saved), 'fish3');
  assert.equal(topMark('king', saved), null);
  assert.equal(topMark('nope', saved), null);
  assert.deepEqual(pickedBadges('fish,fish,zzz,mythic,rod,king'), ['fish', 'mythic', 'rod'], `겹친 것·모르는 것은 빼고 ${CARD_BADGE_MAX}개까지`);
  assert.deepEqual(pickedBadges(null), []);
  // 안 산 배경 · 업적이 모자란 테두리 → 기본. 고른 업적 가운데 달성한 것만 가장 높은 단계의 표시로
  const v = cardOf({ bg: 'beach', fr: 'silver', ps: 'laugh', b: 'fish,king,mythic' }, saved, {});
  assert.deepEqual(v, { bg: 'grass', fr: 'none', ps: 'none', badges: ['fish3', 'mythic1'], n: 5 }, '안 산 포즈도 기본으로 (2026-12-14)');
  assert.equal(cardOf({ ps: 'laugh' }, saved, { 'cps-laugh': true }).ps, 'laugh');
  assert.equal(cardOf({ ps: 'laugh' }, saved, { 'cps-laugh': false }).ps, 'none', '판 것(false)은 가진 것이 아니다');
  assert.equal(cardOf({ ps: 'nope' }, saved, {}).ps, 'none');
  assert.equal(cardOf({ bg: 'beach', fr: 'gold' }, saved, { 'cbg-beach': true, 'cfr-gold': true }).bg, 'beach');
  assert.equal(cardOf({ bg: 'beach', fr: 'gold' }, saved, { 'cbg-beach': true, 'cfr-gold': true }).fr, 'gold');
  assert.equal(cardOf({ fr: 'gold' }, saved, { 'cfr-gold': false }).fr, 'none', '판 것(false)은 가진 것이 아니다');
  // 업적을 은빛 테두리의 문턱만큼 채우면 은빛은 되고 하늘빛은 안 된다
  const SILVER = card.CARD_FRAMES.find((f) => f.id === 'silver').ach, SKY = card.CARD_FRAMES.find((f) => f.id === 'sky').ach;
  assert.ok(SILVER >= 40 && SKY > SILVER && SKY < ACH_TOTAL);
  const many = {}; let k = 0;
  for (const a of ACHS) for (let i = 0; i < a.steps.length && k < SILVER; i++, k++) many[achId(a, i)] = true;
  assert.equal(cardOf({ fr: 'silver' }, many, {}).fr, 'silver');
  assert.equal(cardOf({ fr: 'sky' }, many, {}).fr, 'none');
  assert.deepEqual(cardOf(null, null, null), { bg: 'grass', fr: 'none', ps: 'none', badges: [], n: 0 });
});

test('프로필 카드: 접속 표시의 한 줄로 오가고, 이상한 값은 기본으로 읽는다', () => {
  const { encodeCard, decodeCard, cardAllowed, CARD_DEFAULT } = card;
  assert.equal(encodeCard({ ...CARD_DEFAULT, badges: [] }), '', '전부 기본이면 싣지 않는다');
  const v = { bg: 'snow', fr: 'gold', ps: 'heart', badges: ['fish4', 'mythic1', 'kingstars3'], n: 57 };
  const s = encodeCard(v);
  assert.equal(s, 'snow.gold.heart.fish4,mythic1,kingstars3.57');
  assert.ok(s.length <= 120);
  assert.deepEqual(decodeCard(s), v);
  assert.deepEqual(decodeCard(encodeCard({ ...CARD_DEFAULT, badges: [], n: 3 })), { ...CARD_DEFAULT, badges: [], n: 3 });
  // 가장 긴 경우도 한도 안: 가장 긴 표시 id 셋
  const longest = ACHS.flatMap((a) => a.steps.map((_, i) => achId(a, i))).sort((a, b) => b.length - a.length).slice(0, 3);
  assert.ok(encodeCard({ bg: 'flower', fr: 'silver', ps: 'laugh', badges: longest, n: ACH_TOTAL }).length <= 120);
  // 남이 쓴 값이다: 모양이 틀리면 기본, 뱃지는 아는 것만·같은 업적은 한 번만·셋까지, 달성 수는 전체를 넘지 못한다
  for (const bad of [null, undefined, 5, '', {}, 'x'.repeat(121)]) assert.deepEqual(decodeCard(bad), { ...CARD_DEFAULT, badges: [] });
  assert.deepEqual(decodeCard('<b>.zz.fly.fish9,fish2,fish3,nope1,mythic1,rod1,pick1.9999'), { bg: 'grass', fr: 'none', ps: 'none', badges: ['fish2', 'mythic1', 'rod1'], n: ACH_TOTAL });
  assert.equal(decodeCard('grass.none.none..-4').n, 0);
  assert.equal(decodeCard('grass.none.none..1.5').n, 1, '점 뒤의 군더더기는 버린다');
  // 보는 쪽이 그 사람의 보관함으로 한 번 더 거른다 (상점 품목인 배경·테두리, 업적 수가 모자란 테두리)
  assert.deepEqual(cardAllowed(v, {}), { ...v, bg: 'grass', fr: 'none', ps: 'none' });
  assert.deepEqual(cardAllowed(v, { 'cbg-snow': true, 'cfr-gold': true }), { ...v, ps: 'none' }, '안 산 포즈는 서 있기로 보인다');
  assert.deepEqual(cardAllowed(v, { 'cbg-snow': true, 'cfr-gold': true, 'cps-heart': true }), v);
  const SKY = card.CARD_FRAMES.find((f) => f.id === 'sky').ach;
  assert.equal(cardAllowed({ ...v, fr: 'sky', n: SKY - 1 }, {}).fr, 'none');
  assert.equal(cardAllowed({ ...v, fr: 'sky', n: SKY }, {}).fr, 'sky');
});

test('프로필 카드: 뱃지의 테두리 빛깔은 단계를 따라 오르고 마지막 단계는 적어도 금이다', () => {
  const { badgeTier, BADGE_TIER_NAMES } = card;
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => badgeTier(i, 5)), [1, 2, 3, 4, 4]);
  assert.deepEqual([0, 1, 2].map((i) => badgeTier(i, 3)), [1, 2, 3]);
  assert.equal(badgeTier(0, 1), 3, '한 단계짜리 업적은 금');
  assert.equal(badgeTier(1, 2), 3);
  assert.equal(BADGE_TIER_NAMES.length, 5);
});

test('프로필 카드: 접속 표시를 통째로 쓰는 두 곳이 카드를 싣고, 사기 전에 한 번 묻고, 닫을 때 한 번만 저장한다', () => {
  const net = read('../src/game/net.ts'), ui = read('../src/game/cardui.ts'), world = read('../src/game/world.ts');
  assert.equal(net.split('...this.cardField(),').length - 1, 2, '입장(join)과 재등록(currentState)');
  assert.ok(net.includes('if (cd === this.cardSent) return;'), '달라졌을 때만 고쳐 보낸다');
  assert.ok(ui.indexOf("await confirmModal(") > 0 && ui.indexOf("await confirmModal(") < ui.indexOf('w.wallet.buyCosmetic(itemId, price)'), '구매 확인');
  assert.equal(ui.split('w.saveCard(').length - 1, 1, '저장은 창을 닫을 때 한 곳에서만');
  assert.ok(ui.includes('cardAllowed(decodeCard(st?.cd), own)'), '남의 카드는 그 사람의 보관함으로 거른다');
  assert.ok(world.includes('users/${this.uid}/card'), '고른 것은 내 프로필에 적는다');
  assert.ok(world.includes("this.ach.listen(() => this.net.syncCard());"), '업적이 늘면 카드도 따라간다');
  // 카드의 글은 DOM 의 글자로만 넣는다 (닉네임·펫 이름·작명 칭호는 사용자가 지은 글자다)
  assert.ok(!/innerHTML|html:/.test(ui), 'HTML 로 넣지 않는다');
});
