// 낚시 칭호 7단계와 강태공 시험 (2026-12-23, v107. 설계는 src/shared/fishtitle.ts). 실행: node --test tests/fishtitle.test.mjs
// 진짜 World 를 메모리 데이터베이스에 붙이고(tests/world-lib.mjs), 서버 도우미의 진짜 코드(worker/src/king.ts)가 그 데이터베이스를 고치게 한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DB, reset, field, enter, settle, pres } from './world-lib.mjs';

const F = await import('../src/shared/fishtitle.ts');
const S = await import('../src/shared/shop.ts');
const { titleStyle } = await import('../src/game/cosmetics.ts');
const { crownKing } = await import('../worker/src/king.ts');
const { ref, update } = globalThis.__rtdb;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const { FISH_STAGES, FISH_TITLE_ID, KING_TITLE_ID } = F;

test('단계: 문턱과 이름은 저장소 주인이 정한 그대로다', () => {
  assert.deepEqual(FISH_STAGES.map((s) => [s.n, s.name]), [
    [100000, '낚시터 지박령'], [200000, '펭귄 급식 도둑'], [300000, '비린내 나는 놈'], [400000, '인간 원양어선'],
    [500000, '용궁 출입금지'], [750000, '용왕 지명수배'], [1000000, '용왕'],
  ]);
  assert.deepEqual([0, 99999, 100000, 199999, 200000, 749999, 750000, 999999, 1000000, 5000000].map(F.fishStage), [0, 0, 1, 1, 2, 5, 6, 6, 7, 7]);
  assert.deepEqual(FISH_STAGES.map(F.stageText), ['10만 마리', '20만 마리', '30만 마리', '40만 마리', '50만 마리', '75만 마리', '100만 마리']);
  const others = S.TITLES.map((t) => t.name);
  for (const s of FISH_STAGES) {
    assert.ok([...s.name].length <= 8, `${s.name}: 이름표 너비`);
    assert.ok(s.desc.endsWith('사람.'), s.name);
    assert.ok(!others.includes(s.name), `${s.name}: 있는 칭호와 겹치지 않는다`);
    assert.ok(S.titleNameError(s.name), `${s.name}: 작명 칭호로 흉내 낼 수 없다`);
  }
  // 남이 보낸 이상한 값은 그리지 않는다. 내 프로필의 값이 이상하면 첫 단계다
  for (const bad of [0, 8, -1, 1.5, '3', null, undefined, {}, NaN]) { assert.equal(F.stageName(bad), null); assert.equal(F.shownStage({ s: bad }), 1); }
  assert.equal(F.shownStage(undefined), 1);
  assert.equal(F.shownStage({ s: 7 }), 7);
  assert.equal(F.bookTotal({ a: { c: 3 }, b: { c: 4 }, c: null, d: { c: 'x' }, e: { c: -9 } }), 7);
  assert.equal(F.bookTotal(null), 0);
  assert.equal(F.kingOf({ u: '', c: 1 }), null);
  assert.equal(F.kingOf('x'), null);
  assert.deepEqual(F.kingOf({ u: 'a', c: 5, d: 3, at: 9 }), { u: 'a', c: 5, d: 3 });
});

test('품목: 낚시 칭호는 10만 마리부터 1,000와에 사고, 강태공은 사고팔 수 없다', () => {
  const fish = S.itemById(FISH_TITLE_ID), king = S.itemById(KING_TITLE_ID);
  assert.equal(fish.price, 1000);
  assert.deepEqual([S.TITLE_NEEDS[FISH_TITLE_ID].what, S.TITLE_NEEDS[FISH_TITLE_ID].n], ['fish', 100000]);
  assert.ok(fish.desc.includes('10만 마리'));
  assert.equal(king.name, '강태공');
  assert.equal(KING_TITLE_ID, 'tt-fisher', '전부터 가지고 있던 사람의 보관함 id 를 그대로 쓴다');
  assert.equal(S.TITLE_NEEDS[KING_TITLE_ID], undefined, '마릿수 조건이 없다');
  assert.ok(S.PRIZE_IDS.has(KING_TITLE_ID) && !S.canSell(king) && S.canSell(fish));
  assert.deepEqual([S.titleSub(FISH_TITLE_ID), S.titleSub(KING_TITLE_ID)], ['ach', 'ach']);
  // 관리자 가격표에 강태공이 들어가면 저장할 때마다 살 수 있는 품목이 된다
  const admin = read('../src/admin/main.ts');
  assert.ok(admin.includes('ALL_ITEMS.filter((it) => !PRIZE_IDS.has(it.id))'));
  assert.equal((admin.match(/\bALL_ITEMS\b/g) || []).length, 2, '가격표는 걸러 낸 목록만 쓴다 (들여오기 한 번 + 거르기 한 번)');
  // 상점: 강태공 카드에는 구매·선물·판매가 없다
  const ui = read('../src/game/shopui.ts'), card = ui.slice(ui.indexOf('const kingCard = '), ui.indexOf('const cosmeticCard = '));
  for (const no of ['buyCosmetic', 'giftBtn', 'sellItem', 'fmtCoins']) assert.ok(!card.includes(no), no);
  assert.ok(ui.includes('item.id === KING_TITLE_ID ? kingCard(item) : item.id === FIRST_TITLE_ID ? giftCard(item) : cosmeticCard(item, kind)'));
});

test('모양: 단계의 이름이 뜨고, 이름을 모르면 그리지 않는다', () => {
  for (const s of FISH_STAGES) assert.equal(titleStyle(FISH_TITLE_ID, s.name).text, s.name);
  assert.equal(titleStyle(FISH_TITLE_ID), null);
  assert.equal(titleStyle(KING_TITLE_ID).text, '강태공');
  assert.equal(titleStyle(KING_TITLE_ID).color, titleStyle('tt-netter').color, '강태공은 전과 같은 금빛');
  assert.equal(S.titleWords({ tt: FISH_TITLE_ID, tl: 7 }), '용왕');
  assert.equal(S.titleWords({ tt: FISH_TITLE_ID, tl: 99 }), null);
  assert.equal(S.titleWords({ tt: 'tt-pink', tl: 7, ttn: '용왕' }), null);
  assert.equal(S.titleWords({ tt: 'tt-custom', tl: 7, ttn: '봄날' }), '봄날');
});

// 두 사람이 들어온다. a 는 낚시 칭호를 달고 있다
const OWN = { [FISH_TITLE_ID]: true };
async function two(total, ftt, eq = { tt: FISH_TITLE_ID }) {
  reset();
  DB.data.users = { a: { nick: 'a', own: OWN, eq, ...(ftt ? { ftt } : {}) }, b: { nick: 'b' } };
  DB.data.fish = { book: { a: { carp: { c: total - 3, m: 1, f: 1 }, boot: { c: 3, m: 0, f: 1 } } } };
  const map = field([]);
  const a = await enter('a', map, 2, 2, 0, { own: OWN, eq, more: ftt ? { ftt } : {} }), b = await enter('b', map, 4, 2);
  for (const w of [a, b]) { w.chat = { systemMessage: (t) => w.lines.push(t) }; w.fishTitle.start(); }
  await settle();
  return { a, b };
}
const label = (w, uid) => { const e = w.entities(performance.now()).find((x) => x.uid === uid); return titleStyle(e.title, e.titleText)?.text ?? null; };
const both = ({ a, b }) => [label(a, 'a'), label(b, 'a')];

test('들어올 때: 적어 둔 단계의 이름이 나와 남의 화면에 뜬다', async () => {
  const p = await two(250000, { s: 2 });
  assert.deepEqual(both(p), ['펭귄 급식 도둑', '펭귄 급식 도둑']);
  assert.deepEqual([pres('a').tt, pres('a').tl], [FISH_TITLE_ID, 2]);
  assert.deepEqual(both(await two(150000)), ['낚시터 지박령', '낚시터 지박령'], '적어 둔 것이 없으면 첫 이름');
  const off = await two(250000, { s: 2 }, { tt: 'tt-pink' });
  assert.equal(pres('a').tl ?? null, null, '이 칭호를 달고 있지 않으면 싣지 않는다');
  assert.equal(label(off.b, 'a'), null, '가지지 않은 칭호는 접속 표시에 안 실린다');
});

test('낚다가 문턱에 닿으면 이름이 저절로 바뀌고, 두 화면에 바로 보인다', async () => {
  const p = await two(199998), { a } = p;
  assert.equal(a.ach.fishTotal(), undefined, '들어오자마자 도감을 읽지는 않는다');
  await a.ach.needFish();
  assert.equal(a.ach.fishTotal(), 199998, '꽝도 센다');
  const before = DB.writes.length;
  a.fishBooked(); await settle();
  assert.equal(DB.writes.length, before, '문턱이 아니면 쓰는 것이 없다');
  a.fishBooked(); await settle();
  assert.deepEqual(both(p), ['펭귄 급식 도둑', '펭귄 급식 도둑']);
  assert.deepEqual(DB.data.users.a.ftt, { s: 2 });
  assert.deepEqual(DB.writes.slice(before).map((w) => Object.keys(w).sort()), [['players/a/tl', 'users/a/ftt']], '쓰기 한 번');
  assert.ok(a.said.some((t) => t.includes('낚시 20만 마리') && t.includes('펭귄 급식 도둑')));
  // 다른 칭호를 달고 있으면 프로필에만 적는다
  const q = await two(299999, { s: 2 }, {});
  await q.a.ach.needFish(); q.a.fishBooked(); await settle();
  assert.deepEqual(DB.data.users.a.ftt, { s: 3 });
  assert.equal(pres('a').tl ?? null, null);
});

test('다른 기기에서 낚아 넘긴 단계는 들어와서 도감을 읽을 때 맞춘다', async () => {
  const p = await two(410000, { s: 2 });
  await p.a.fishTitle.refresh(); await settle();
  assert.deepEqual(both(p), ['인간 원양어선', '인간 원양어선']);
  const said = p.a.said.length;
  await p.a.fishTitle.refresh(); await settle();
  assert.equal(p.a.said.length, said, '맞으면 또 알리지 않는다');
});

test('지나온 이름을 고르면 그대로 있고, 가장 높은 이름을 고르면 다시 저절로 바뀐다', async () => {
  const p = await two(299999, { s: 2 }), { a } = p;
  await a.ach.needFish();
  assert.equal(await a.fishTitle.pick(3, 299999), false, '아직 안 연 이름은 못 고른다');
  assert.equal(await a.fishTitle.pick(0, 299999), false);
  assert.equal(await a.fishTitle.pick(1, 299999), true); await settle();
  assert.deepEqual(both(p), ['낚시터 지박령', '낚시터 지박령']);
  assert.deepEqual(DB.data.users.a.ftt, { s: 1, k: 1 });
  a.fishBooked(); await settle(); // 30만
  assert.deepEqual(both(p), ['낚시터 지박령', '낚시터 지박령'], '골라 둔 이름은 바꾸지 않는다');
  assert.ok(a.said.some((t) => t.includes('새 이름을 달 수 있어요: 비린내 나는 놈')), '그 순간에 알리기만 한다');
  const said = a.said.length;
  await a.fishTitle.refresh(); await settle();
  assert.equal(a.said.length, said, '다시 들어올 때마다 알리지는 않는다');
  await a.fishTitle.pick(3, 300000); await settle();
  assert.deepEqual(DB.data.users.a.ftt, { s: 3 });
  assert.deepEqual(both(p), ['비린내 나는 놈', '비린내 나는 놈']);
});

test('사자마자 지금 마릿수의 이름으로 달리고, 벗으면 단계도 내려간다', async () => {
  const p = await two(520000, null, {}), { a } = p;
  await a.fishTitle.bought(520000);
  await a.wallet.equip('title', FISH_TITLE_ID); await settle();
  assert.deepEqual([pres('a').tt, pres('a').tl], [FISH_TITLE_ID, 5]);
  assert.deepEqual(both(p), ['용궁 출입금지', '용궁 출입금지']);
  await a.wallet.equip('title', null); await settle();
  assert.deepEqual([pres('a').tt ?? null, pres('a').tl ?? null], [null, null]);
  assert.deepEqual(both(p), [null, null]);
});

test('칭호가 없는 사람은 도감을 읽지도 쓰지도 않는다', async () => {
  const p = await two(199999), reads = DB.reads.length, writes = DB.writes.length;
  p.b.fishBooked(); await settle();
  assert.equal(DB.reads.length, reads);
  assert.equal(DB.writes.length, writes);
  const src = read('../src/game/fishtitle.ts');
  assert.ok(src.includes('if (this.owned) this.timer = window.setTimeout('), '산 사람만 읽는다');
});

// ── 강태공: 서버 도우미의 진짜 코드를 같은 데이터베이스에 ──
const dig = (p) => p.split('/').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), DB.data) ?? null;
const helper = { get: async (p) => structuredClone(dig(p)), update: async (u) => update(ref(null), Object.fromEntries(Object.entries(u).map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]))) };
const count = async () => { const r = await crownKing(helper, () => Date.now(), true); await settle(); return r; };

test('강태공: 1등에게만 생기고, 1등이 바뀌면 두 사람의 화면에서 바로 넘어간다', async () => {
  const p = await two(310000, { s: 3 }), { a, b } = p;
  DB.data.approved = { a: true, b: true };
  DB.data.fish.book.b = { carp: { c: 276000, m: 1, f: 1 } };
  assert.equal(await count(), 'new');
  assert.ok(a.wallet.owns(KING_TITLE_ID), '구독으로 보관함에 들어온다');
  assert.ok(!b.wallet.owns(KING_TITLE_ID));
  assert.ok(a.said.some((t) => t.includes('강태공 칭호를 달 수 있어요')));
  assert.equal(label(a, 'a'), '비린내 나는 놈', '저절로 바꿔 달지 않는다: 다는 것은 본인 마음이다');
  await a.wallet.equip('title', KING_TITLE_ID); await settle();
  assert.deepEqual(both(p), ['강태공', '강태공']);
  assert.equal(pres('a').tl ?? null, null);
  // 마릿수만 늘었다: 아무 일도 없다
  const lines = [a.said.length, b.said.length, a.lines.length, b.lines.length];
  assert.equal(await count(), 'same');
  assert.deepEqual([a.said.length, b.said.length, a.lines.length, b.lines.length], lines);
  // b 가 앞질렀다
  DB.data.fish.book.b.carp.c = 310001;
  assert.equal(await count(), 'new');
  assert.deepEqual(both(p), [null, null], '전 1등의 머리 위에서 내려간다');
  assert.ok(!a.wallet.owns(KING_TITLE_ID) && b.wallet.owns(KING_TITLE_ID));
  assert.ok(a.said.some((t) => t.includes('강태공 칭호가 넘어갔어요')));
  assert.ok(b.said.some((t) => t.includes('강태공 칭호를 달 수 있어요')));
  for (const w of [a, b]) assert.ok(w.lines.some((t) => typeof t === 'string' && t.endsWith('새 강태공: b')), '모두의 채팅창에 한 줄');
  await b.wallet.equip('title', KING_TITLE_ID); await settle();
  assert.deepEqual([label(a, 'b'), label(b, 'b')], ['강태공', '강태공']);
  // 전 1등의 낚시 칭호는 그대로다
  await a.wallet.equip('title', FISH_TITLE_ID); await settle();
  assert.deepEqual(both(p), ['비린내 나는 놈', '비린내 나는 놈']);
});

test('강태공: 접속해 있지 않을 때 바뀐 것도 다음에 들어왔을 때 한 번 알린다', async () => {
  const p = await two(310000, { s: 3 });
  localStorage.setItem('mv-king-b', '1'); // b 는 어제까지 1등이었다 (이 브라우저의 표시)
  DB.data.fish.king = { u: 'a', c: 310000, d: 1 };
  p.b.fishTitle.stop(); p.b.fishTitle.king = null; p.b.said.length = 0;
  p.b.fishTitle.start(); await settle();
  assert.deepEqual(p.b.said.filter((t) => t.includes('강태공')).length, 1);
  assert.equal(localStorage.getItem('mv-king-b'), null);
  p.b.fishTitle.stop(); p.b.fishTitle.king = null;
  p.b.fishTitle.start(); await settle();
  assert.equal(p.b.said.filter((t) => t.includes('강태공')).length, 1, '두 번 알리지 않는다');
});

test('강태공: 적는 곳은 관리자 말고는 화면이 못 쓰는 자리다 (규칙을 새로 넣지 않았다)', () => {
  const fish = JSON.parse(read('../database.rules.json')).rules.fish;
  assert.equal(F.KING_PATH, 'fish/king');
  assert.ok(fish['.read'], '모두가 읽는다');
  assert.equal(fish.king, undefined);
  assert.equal(fish['.write'], "auth != null && root.child('admins/' + auth.uid).val() === true", '서버 도우미와 관리자만');
  assert.ok(!Object.keys(fish).some((k) => k.startsWith('$')), '아무 이름이나 받는 칸도 없다');
});
