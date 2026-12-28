// 생일 파티의 화면 쪽 (2026-12-28, v113. 설계는 src/shared/birthday.ts). 실행: node --test tests/birthday.test.mjs
// 진짜 World 여럿을 메모리 데이터베이스에 붙이고, 서버 도우미의 진짜 액션(worker/src/bday.ts)이 그 데이터베이스를 고치게 해서
// 등록 → 파티 → 축하 글 → 촛불 → 폭죽이 모두의 화면에서 어떻게 보이는지 본다. 화면 요소(DOM)만 가짜다. 서버 도우미만의 시험은 tests/worker.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === '../firebase/server') return { url: 'data:text/javascript,export const SERVER_URL = "https://api.test"; export const serverUrlOf = () => SERVER_URL; export const callServer = (a, b) => globalThis.__server(a, b);', shortCircuit: true };
    return next(spec, ctx);
  },
});
const { DB, M, reset, field, enter, settle } = await import('./world-lib.mjs');
const { openCake, openMyBday } = await import('../src/game/bdayui.ts');
const { openProfile } = await import('../src/game/cardui.ts');
const { modalOpen, closeOverlays } = await import('../src/game/ui.ts');
const { cakeBuf, CAKE_W, CAKE_H } = await import('../src/game/cake.ts');
const B = await import('../src/shared/birthday.ts');
const { dayNumberOf } = await import('../src/shared/hours.ts');
const W = await import('../worker/src/bday.ts');
const { ref, update } = globalThis.__rtdb;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// ── 가짜 화면 ──
class El {
  constructor(tag) { this.tag = tag; this.tagName = tag.toUpperCase(); this.kids = []; this.own = ''; this.className = ''; this.attrs = {}; this.style = {}; this.dataset = {}; this.on = {}; this.disabled = false; this.value = ''; this.parent = null; }
  set textContent(v) { this.kids = []; this.own = String(v); }
  get textContent() { return this.own + this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(' '); }
  set innerHTML(v) { this.kids = []; this.own = v; }
  setAttribute(k, v) { this.attrs[k] = v; if (k === 'value') this.value = v; }
  append(...ns) { for (const n of ns) { if (n instanceof El) n.parent = this; this.kids.push(n); } if (this.tag === 'select' && !this.value) this.value = this.kids[0]?.value ?? ''; }
  replaceChildren(...ns) { this.kids = []; this.own = ''; this.append(...ns); }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; }
  addEventListener(k, f) { this.on[k] = f; }
  get classList() { const all = () => this.className.split(' ').filter(Boolean); return { add: (...c) => { this.className = [...new Set([...all(), ...c])].join(' '); }, remove: (...c) => { this.className = all().filter((x) => !c.includes(x)).join(' '); } }; }
  getContext() { return null; } // 그림은 그리지 않는다
  contains(n) { return n === this || this.kids.some((k) => k instanceof El && k.contains(n)); }
  all(pred, out = []) { for (const k of this.kids) if (k instanceof El) { if (pred(k)) out.push(k); k.all(pred, out); } return out; }
  btn(text) { return this.all((e) => e.tag === 'button' && e.textContent.includes(text))[0] ?? null; }
}
const body = new El('body');
Object.assign(globalThis.document, { body, createElement: (t) => new El(t) });
const win = () => body.kids.at(-1); // 맨 위의 창
const press = async (text) => { const b = win().btn(text); assert.ok(b, `단추: ${text}`); assert.equal(b.disabled, false, `꺼져 있다: ${text}`); void b.onclick(); await settle(); };

// ── 서버 도우미: 진짜 액션을 메모리 데이터베이스에 ──
const at = (p) => p.split('/').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), DB.data) ?? null;
const plain = (v) => (v && typeof v === 'object' && v['.sv']?.increment !== undefined ? { '.inc': v['.sv'].increment } : v);
const db = {
  get: async (p) => structuredClone(at(p)),
  put: async (p, v) => update(ref(null), { [p]: v }),
  update: async (u) => update(ref(null), Object.fromEntries(Object.entries(u).map(([k, v]) => [k, plain(v)]))),
  cas: async (p, fn) => { const r = fn(structuredClone(at(p))); if ('abort' in r) return { committed: false, result: r.abort }; await update(ref(null), { [p]: r.value }); return { committed: true, result: r.result }; },
};
let asks = [], down = false;
const asServer = (uid) => async (action, req = {}) => {
  asks.push(`${uid}:${action}`);
  if (down) return { ok: false, code: 'offline' };
  try { return { ok: true, ...(await W[action].run({ uid, body: req, clock: () => Date.now(), rand: () => 1, defer: () => {}, who: { uid, isAdmin: async () => uid === 'boss' }, db })) }; } catch (e) { if (!e.code) throw e; return { ok: false, code: e.code }; }
};

const real = Date.now;
const clock = (kst) => { const t = Date.parse(`${kst}+09:00`); Date.now = () => t; };
const D8 = dayNumberOf('2027-05-08');
const F = M.O;
const plaza = () => { const m = field([[5, 3, F.FOUNTAIN_TL], [6, 3, F.FOUNTAIN_TR], [5, 4, F.FOUNTAIN_BL], [6, 4, F.FOUNTAIN_BR]]); m.id = 'main'; return m; };
// 한 사람이 들어온다. 서버 도우미를 부르는 길은 그 사람 것으로 잇는다 (누가 불렀는지는 화면마다 다르다)
async function join(uid, map, x, y, more = {}) {
  const prof = { nick: uid, avatar: 'm01', ...more };
  (DB.data.users ??= {})[uid] = { ...structuredClone(prof), ...(DB.data.users?.[uid] || {}) };
  const w = await enter(uid, map, x, y, 0, { more: structuredClone(DB.data.users[uid]) });
  w.christmas = { blocks: () => false, near: () => false, view: () => null, interact: () => { w.said.push('트리 창'); return true; } };
  const own = asServer(uid);
  for (const k of ['register', 'setShow', 'wish', 'blow', 'drop']) { const f = w.bday[k].bind(w.bday); w.bday[k] = (...a) => { globalThis.__server = own; return f(...a); }; }
  const late = w.bday.late.bind(w.bday);
  w.bday.late = () => { globalThis.__server = own; late(); };
  w.bday.start();
  await settle();
  w.notes = () => w.lines.filter((l) => l.channel === 'notice' && !l.text.endsWith('입장했습니다.')).map((l) => l.text);
  return w;
}
const start = (kst) => { closeOverlays(); body.kids = []; reset(); asks = []; down = false; clock(kst); return plaza(); };
const open = async (uid, n = uid, d = D8) => { await update(ref(null), { [`${B.BDAY_PUB}/${uid}`]: { n, d, c: 0 }, [`users/${uid}/bday`]: { md: '0508', d } }); await settle(); };
test.after(() => { Date.now = real; });

test('생일 등록: 창에서 월·일을 고르고 한 번 더 확인하면 등록된다. 그 뒤로는 고르는 칸이 없다', async () => {
  const m = start('2027-01-10T12:00:00');
  const a = await join('a', m, 2, 2);
  assert.equal(a.bday.menuText(), '🎂 생일 등록');
  openMyBday(a);
  const [month, day] = win().all((e) => e.tag === 'select');
  assert.ok(win().textContent.includes('한 번 등록하면 바꿀 수 없어요.'));
  assert.equal(win().btn('등록').disabled, true, '고르기 전');
  day.value = '30'; month.value = '2'; month.onchange();
  assert.deepEqual([day.kids.length, day.value, win().btn('등록').disabled], [30, '0', true], '2월은 29일까지. 없는 날을 골라 두었으면 비운다');
  month.value = '5'; month.onchange(); day.value = '8'; day.onchange();
  await press('등록');
  assert.ok(win().textContent.includes('내 생일을 5월 8일로 등록할까요? 한 번 등록하면 바꿀 수 없어요.'));
  assert.equal(win().dataset.enter, undefined, '되돌릴 수 없는 일이라 Enter 로는 확인되지 않는다');
  await press('취소');
  assert.deepEqual([asks, at('users/a/bday')], [[], null], '취소하면 아무 일도 없다');
  await press('등록'); await press('등록');
  assert.deepEqual([asks, at('users/a/bday')], [['a:bdaySet'], { md: '0508' }]);
  assert.equal(win().all((e) => e.tag === 'select').length, 0, '등록한 뒤에는 고르는 칸이 없다');
  assert.ok(win().textContent.includes('내 생일은 5월 8일이에요'));
  assert.deepEqual([a.bday.menuText(), a.said.at(-1)], ['🎂 내 생일 (5월 8일)', '🎂 생일을 등록했어요. 5월 8일에 광장에 케이크가 놓여요.']);
  assert.equal(await a.bday.register('0301'), 'set', '창을 거치지 않고 불러도 서버 도우미가 거절한다');
  assert.deepEqual(at('users/a/bday'), { md: '0508' });
  closeOverlays();
  openMyBday(a);
  await settle();
  assert.deepEqual([win().all((e) => e.tag === 'select').length, win().all((e) => e.tag === 'button' && e.className.includes('btn')).map((b) => b.textContent)], [0, ['꺼짐']], '날짜를 바꾸거나 지우는 단추는 없다 (공개를 켜고 끄는 단추뿐)');
});

const sw = () => win().all((e) => e.className.includes('set-toggle'))[0];
const days = () => win().all((e) => e.className === 'bd-row').map((r) => r.kids.map((k) => k.textContent));
const profileOf = async (w, uid) => { closeOverlays(); await openProfile(w, uid); await settle(); const t = win().all((e) => e.tag === 'dl')[0].textContent; closeOverlays(); return t; };

test('생일 공개: 처음에는 꺼져 있다. 등록한 뒤에도 언제든 켜고 끌 수 있고, 날짜는 그대로다', async () => {
  const m = start('2027-05-01T12:00:00');
  const a = await join('a', m, 2, 2), b = await join('b', m, 8, 2);
  openMyBday(a); await settle();
  assert.deepEqual([sw().textContent, sw().disabled, win().textContent.includes('아직 생일을 공개한 사람이 없어요.')], ['꺼짐', false, true]);
  const [month, day] = win().all((e) => e.tag === 'select');
  month.value = '5'; month.onchange(); day.value = '8'; day.onchange();
  await press('꺼짐'); await press('켜짐');
  assert.deepEqual([asks, month.value, day.value], [[], '5', '8'], '등록하기 전에 눌러 보는 것은 이 창 안의 일이고, 고르던 날짜도 그대로다');
  await press('등록');
  assert.ok(!win().textContent.includes('공개돼요'));
  await press('등록');
  assert.deepEqual([asks, at(B.BDAY_LIST), sw().textContent, sw().disabled], [['a:bdaySet'], null, '꺼짐', false], '켜지 않고 등록했다');
  assert.ok(!(await profileOf(b, 'a')).includes('생일'), '공개하지 않은 사람의 프로필에는 생일이 없다');
  openMyBday(b); await settle();
  assert.deepEqual(days(), []);
  closeOverlays(); openMyBday(a);
  assert.equal(sw().disabled, true, '서버에 적힌 값을 읽기 전에는 못 누른다');
  await settle(); asks = [];
  await press('꺼짐');
  assert.deepEqual([asks, at(B.BDAY_LIST), sw().textContent, sw().className.includes('primary'), a.said.at(-1)], [['a:bdayShow'], { a: '0508' }, '켜짐', true, '🎂 이제 누구나 내 생일을 볼 수 있어요.']);
  assert.deepEqual(days(), [['a (나)', '5월 8일', '7일 뒤']]);
  assert.ok((await profileOf(b, 'a')).includes('🎂 5월 8일') && (await profileOf(a, 'a')).includes('🎂 5월 8일'), '남이 보는 프로필과 내가 보는 내 프로필');
  openMyBday(b); await settle();
  assert.deepEqual([days(), sw().textContent, b.bday.menuText()], [[['a', '5월 8일', '7일 뒤']], '꺼짐', '🎂 생일 등록'], '등록하지 않은 사람도 본다');
  closeOverlays(); openMyBday(a); await settle();
  assert.equal(sw().textContent, '켜짐', '창을 다시 열어도 그대로');
  await press('켜짐');
  assert.deepEqual([at(B.BDAY_LIST), sw().textContent, days(), a.said.at(-1)], [null, '꺼짐', [], '🎂 내 생일을 더는 공개하지 않아요.']);
  assert.ok(!(await profileOf(b, 'a')).includes('생일'));
  assert.deepEqual(at('users/a/bday'), { md: '0508' }, '날짜는 그대로');
});

test('생일 공개: 켜고 등록하면 한 번에 공개된다. 목록은 다가오는 순서이고 접속하지 않은 사람도 나온다', async () => {
  const m = start('2027-05-08T12:00:00');
  const a = await join('a', m, 2, 2), b = await join('b', m, 8, 2);
  await update(ref(null), { 'users/x': { nick: '모레' }, 'users/y': { nick: '어제' }, [B.BDAY_LIST]: { x: '0510', y: '0507', gone: '0101', odd: '1332' } });
  openMyBday(a); await settle();
  await press('꺼짐');
  const [month, day] = win().all((e) => e.tag === 'select');
  month.value = '5'; month.onchange(); day.value = '9'; day.onchange();
  await press('등록');
  assert.ok(win().textContent.includes('내 생일을 5월 9일로 등록할까요? 한 번 등록하면 바꿀 수 없어요. 내 생일은 누구나 볼 수 있게 공개돼요.'));
  await press('등록');
  assert.deepEqual([asks, at(`${B.BDAY_LIST}/a`), at('users/a/bday'), sw().textContent], [['a:bdaySet'], '0509', { md: '0509' }, '켜짐']);
  assert.deepEqual(days(), [['a (나)', '5월 9일', '내일'], ['모레', '5월 10일', '2일 뒤'], ['어제', '5월 7일', '365일 뒤']], '탈퇴한 사람과 모양이 이상한 것은 없다');
  clock('2027-05-09T00:00:30'); closeOverlays(); openMyBday(b); await settle();
  assert.deepEqual(days()[0], ['a', '5월 9일', '오늘']);
});

test('생일 공개: 서버 도우미의 응답을 못 받으면 알리고, 단추는 서버에 적힌 대로 돌아온다', async () => {
  const m = start('2027-05-01T12:00:00');
  const a = await join('a', m, 2, 2, { bday: { md: '0508' } });
  openMyBday(a); await settle();
  down = true;
  await press('꺼짐');
  assert.deepEqual([sw().textContent, sw().disabled, at(B.BDAY_LIST), a.said.at(-1)], ['꺼짐', false, null, '응답을 받지 못했어요. 됐는지 확인한 뒤 다시 해 주세요.']);
  down = false;
  await press('꺼짐');
  assert.deepEqual([sw().textContent, at(B.BDAY_LIST)], ['켜짐', { a: '0508' }]);
});

test('생일 등록: 오늘이 생일이면 바로 케이크가 놓인다', async () => {
  const m = start('2027-05-08T15:00:00');
  const a = await join('a', m, 2, 2), b = await join('b', m, 8, 2);
  assert.equal(a.bday.view(), null);
  assert.equal(await a.bday.register('0508'), 'ok');
  await settle();
  assert.ok(a.said.includes('🎂 생일 축하해요! 광장에 케이크가 놓였어요.'));
  assert.deepEqual([!!b.bday.view(), b.notes()], [true, ['🎂 오늘은 a 님의 생일이에요! 광장의 케이크에 축하 글을 남겨 보세요.']]);
});

test('생일 파티: 광장의 분수 자리에 케이크가 하루 동안 놓이고 이름 앞에 🎂 가 붙는다. 다른 맵과 다음 날에는 없다', async () => {
  const m = start('2027-05-08T10:00:00');
  const a = await join('a', m, 2, 2), b = await join('b', m, 7, 5);
  await open('a', '가나');
  const v = b.bday.view();
  assert.deepEqual([v.x, v.y, v.label, v.lit], [5, 3, '🎂 가나 님의 생일 케이크', true]);
  assert.deepEqual([b.nickMarks('a'), b.nickMarks('b'), a.nickMarks('a')], ['🎂 ', '', '🎂 ']);
  assert.deepEqual([b.canvasHint()?.kind, b.canvasHint()?.text], ['cake', 'F 생일 케이크']);
  assert.notEqual(a.canvasHint()?.kind, 'cake', '분수 옆이 아니다');
  for (let y = 0; y < 9; y++) for (let x = 0; x < 14; x++) assert.equal(b.bday.near(x, y), x >= 4 && x <= 7 && y >= 2 && y <= 5 && !(x >= 5 && x <= 6 && y >= 3 && y <= 4), `${x},${y}`);
  await open('b', '다라');
  assert.equal(b.bday.view().label, '🎂 가나 · 다라 님의 생일 케이크', '둘이면 케이크 하나에 이름 둘');
  b.mapId = 'club';
  assert.deepEqual([b.bday.view(), b.bday.near(7, 5)], [null, false]);
  b.mapId = 'main';
  clock('2027-05-09T00:00:01');
  assert.deepEqual([b.bday.view(), b.bday.near(7, 5), b.nickMarks('a')], [null, false, ''], '밤 12시가 지나면 치워진다');
});

test('생일 알림: 남에게는 채팅 한 줄, 본인에게는 큰 알림. 글이 하나 늘 때마다 다시 알리지 않는다', async () => {
  const m = start('2027-05-08T00:00:30');
  const a = await join('a', m, 2, 2), b = await join('b', m, 8, 2);
  await open('a');
  assert.deepEqual(b.notes(), ['🎂 오늘은 a 님의 생일이에요! 광장의 케이크에 축하 글을 남겨 보세요.']);
  assert.deepEqual([a.notes().length, a.said], [1, ['생일 축하해요! / 🎂 광장에 케이크가 놓였어요']]);
  assert.equal(await b.bday.wish('a', '축하해요'), 'ok');
  assert.equal(await b.bday.wish('a', '고쳐 쓰기'), 'ok');
  await settle();
  assert.deepEqual([b.notes().length, a.notes().length, a.said.slice(1)], [1, 1, ['🎂 축하 글이 도착했어요! (지금 1개)']], '고쳐 쓴 것은 새 글이 아니다');
  const c = await join('c', m, 9, 2);
  assert.equal(c.notes().length, 1, '나중에 들어온 사람에게도 한 번');
});

test('케이크 창: 축하 글을 남기면 몇 개인지만 보이고, 촛불을 끄면 모두에게 글이 보이고 폭죽이 터진다', async () => {
  const m = start('2027-05-08T20:00:00');
  const a = await join('a', m, 7, 5), b = await join('b', m, 4, 5), boss = await join('boss', m, 9, 2);
  boss.isAdmin = true;
  await open('a');
  b.interact();
  assert.ok(win().textContent.includes('오늘은 a 님의 생일이에요!') && win().textContent.includes('첫 번째로 축하 글을 남겨 보세요. 글은 a 님이 촛불을 끄면 모두에게 보여요.'));
  b.interact();
  assert.equal(body.kids.length, 1, '창이 떠 있을 때의 F 로 또 열지 않는다');
  const input = win().all((e) => e.tag === 'input')[0];
  await press('남기기');
  assert.deepEqual([asks, b.said.at(-1)], [[], '글을 적어 주세요.'], '빈 글은 보내지 않는다');
  input.value = ' 태어나 줘서\n고마워 ';
  await press('남기기');
  assert.deepEqual([input.value, at(`${B.BDAY_PUB}/a`), at('srv/bday/a/b').t], ['', { n: 'a', d: D8, c: 1 }, '태어나 줘서 고마워']);
  assert.ok(win().textContent.includes('지금까지 1명이 축하 글을 남겼어요.') && !win().textContent.includes('고마워'));
  const bWin = win();
  openCake(a); // (시험에서는 두 사람의 화면이 한 자리에 뜬다: F 로는 겹쳐 열리지 않는다)
  assert.ok(win().textContent.includes('축하 글이 1개 도착했어요. 촛불을 끄면 읽을 수 있어요.') && win().textContent.includes('100,000와'));
  assert.equal(win().all((e) => e.className === 'bd-write')[0].style.display, 'none', '내 케이크에는 쓰는 칸이 없다');
  assert.deepEqual([a.bday.popping, a.skyLevel(Date.now())], [false, 0]);
  await press('촛불 끄기');
  assert.equal(a.said.at(-1), '🎁 생일 선물 100,000와를 받았어요!');
  assert.deepEqual([at('wallet/a/c'), at('wallet/a/e')], [100000, 100000]);
  assert.ok(win().textContent.includes('태어나 줘서 고마워') && !win().btn('촛불 끄기'));
  assert.ok(bWin.textContent.includes('태어나 줘서 고마워'), '열어 둔 남의 창에도 바로 보인다');
  for (const w of [a, b, boss]) {
    assert.ok(w.notes().includes('🎉 a 님이 생일 케이크의 촛불을 껐어요! 생일 축하해요!'));
    assert.ok(w.said.includes('a 님, 생일 축하해요! / 🎂 광장에 폭죽이 터지고 있어요'));
    assert.deepEqual([w.bday.popping, w.skyLevel(Date.now()), w.bday.view().lit], [true, 1, false]);
  }
  assert.ok(b.fireworksView() && b.fireworksView().level === 1);
  clock('2027-05-08T20:01:01');
  assert.deepEqual([b.bday.popping, b.fireworksView()], [false, undefined], '폭죽은 1분');
  // 끈 뒤에 온 글은 바로 보인다. 지우기는 쓴 사람 · 생일인 사람 · 관리자에게만
  assert.equal(await boss.bday.wish('a', '늦은 축하'), 'ok'); await settle();
  closeOverlays(); openCake(b);
  const rows = () => win().all((e) => e.className === 'bd-row').map((r) => [r.kids[1].textContent, !!r.btn('지우기')]);
  assert.deepEqual(rows(), [['태어나 줘서 고마워', true], ['늦은 축하', false]]);
  closeOverlays(); openCake(boss);
  assert.deepEqual(rows().map((r) => r[1]), [true, true]);
  closeOverlays(); openCake(b);
  await press('지우기'); await press('확인');
  assert.deepEqual([rows(), at(`${B.BDAY_PUB}/a/c`)], [[['늦은 축하', false]], 1]);
});

test('케이크 창: 여러 명이 생일이면 골라서 쓴다. 밤 12시가 지나면 창이 닫힌다', async () => {
  const m = start('2027-05-08T23:00:00');
  const b = await join('b', m, 4, 5);
  await open('a', '가'); await open('c', '나');
  openCake(b);
  assert.ok(win().textContent.includes('오늘은 가 님의 생일이에요!'));
  await press('나');
  assert.ok(win().textContent.includes('오늘은 나 님의 생일이에요!'));
  win().all((e) => e.tag === 'input')[0].value = '축하!';
  await press('남기기');
  assert.deepEqual([at(`${B.BDAY_PUB}/a/c`), at(`${B.BDAY_PUB}/c/c`)], [0, 1]);
  clock('2027-05-09T00:00:05');
  await update(ref(null), { [`${B.BDAY_PUB}/z`]: { n: '다', d: D8 - 1, c: 0 } }); await settle();
  assert.equal(body.kids.length, 0);
});

test('서버 도우미의 응답을 못 받으면: 쓴 글이 칸에 남고, 촛불 단추가 다시 눌린다', async () => {
  const m = start('2027-05-08T20:00:00');
  const a = await join('a', m, 7, 5), b = await join('b', m, 4, 5);
  await open('a');
  down = true;
  openCake(b);
  const input = win().all((e) => e.tag === 'input')[0];
  input.value = '축하해요';
  await press('남기기');
  assert.deepEqual([input.value, b.said.at(-1)], ['축하해요', '응답을 받지 못했어요. 됐는지 확인한 뒤 다시 해 주세요.']);
  assert.equal(win().btn('남기기').disabled, false);
  openCake(a);
  await press('촛불 끄기');
  assert.equal(win().btn('촛불 끄기').disabled, false);
  down = false;
  await press('촛불 끄기');
  assert.equal(at('wallet/a/c'), 100000);
});

test('생일에 못 들어왔으면: 7일 안에 들어왔을 때 창이 뜬다. 룰렛 같은 창이 먼저 떠 있으면 닫힌 뒤에', async () => {
  const m = start('2027-05-11T10:00:00');
  await open('a');
  await db.update({ 'srv/bday/a/b': { n: 'b', t: '생일 축하!', at: 1 }, [`${B.BDAY_PUB}/a/c`]: 1 });
  const a = await join('a', m, 2, 2, { bday: { md: '0508', d: D8 } }), b = await join('b', m, 8, 2);
  assert.deepEqual([a.notes(), b.notes(), a.bday.view()], [[], [], null], '지난 생일은 알리지 않고 케이크도 없다');
  openMyBday(b); // 다른 창이 떠 있다
  a.bday.late();
  assert.equal(body.kids.length, 1, '떠 있는 창 위에 또 띄우지 않는다');
  closeOverlays();
  a.bday.late();
  assert.ok(win().textContent.includes('5월 8일 생일을 축하해요!') && win().textContent.includes('축하 글이 1개 도착했어요.'));
  await press('촛불 끄기');
  assert.ok(win().textContent.includes('생일 축하!'));
  assert.deepEqual([b.bday.popping, b.bday.view(), b.notes().length], [true, null, 1], '늦게 꺼도 폭죽은 모두에게 보인다');
  closeOverlays();
  a.bday.late();
  assert.equal(modalOpen(), false, '이미 껐으면 다시 띄우지 않는다');
  b.bday.late();
  assert.equal(modalOpen(), false);
});

test('예약 실행이 놓친 파티: 생일인 사람이 들어오면 그 화면이 연다. 생일이 아니면 부르지 않는다', async () => {
  const m = start('2027-05-08T09:00:00');
  const a = await join('a', m, 2, 2, { bday: { md: '0508' } }), b = await join('b', m, 8, 2, { bday: { md: '0301' } }), c = await join('c', m, 9, 2, { bday: { md: '0508', d: D8 - 30 } });
  b.bday.late(); c.bday.late(); a.bday.late();
  await settle();
  assert.deepEqual([asks, Object.keys(at(B.BDAY_PUB)), at('users/a/bday')], [['a:bdayOpen'], ['a'], { md: '0508', d: D8 }]);
  assert.ok(a.said.includes('생일 축하해요! / 🎂 광장에 케이크가 놓였어요'));
});

test('크리스마스 철: 케이크와 트리가 같은 자리라 케이크 창에서 트리 창으로 넘어간다', async () => {
  const m = start('2026-12-20T20:00:00');
  const b = await join('b', m, 4, 5);
  b.christmas.near = () => true;
  await open('a', '가', dayNumberOf('2026-12-20'));
  assert.equal(b.canvasHint().kind, 'cake');
  openCake(b);
  await press('크리스마스 트리');
  assert.deepEqual([body.kids.length, b.said.at(-1)], [0, '트리 창']);
});

test('케이크 그림: 칸을 벗어나지 않고, 분수 자리의 칸 넷 대신 그린다', () => {
  const b = cakeBuf();
  assert.deepEqual([b.w, b.h, CAKE_W, CAKE_H], [108, 116, 108, 116]);
  for (let x = 0; x < b.w; x++) for (const y of [0, b.h - 1]) assert.equal(b.get(x, y) ?? null, null, `가장자리 ${x},${y}`);
  for (let y = 0; y < b.h; y++) for (const x of [0, b.w - 1]) assert.equal(b.get(x, y) ?? null, null, `가장자리 ${x},${y}`);
  const r = read('../src/game/render.ts'), w = read('../src/game/world.ts');
  assert.ok(r.includes('big = tv ?? cake;') && r.includes('if (big && x >= big.x && x < big.x + TREE_SIZE'));
  assert.ok(w.includes('cake: this.bday.view(),') && w.includes('this.bday.start();') && w.includes('this.bday.stop();'));
});
