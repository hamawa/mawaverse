// 마와폰: 따로 보기 · 다른 사람 영상 같이 보기 (2026-12-23, v107).
// 앞쪽은 진짜 게임 화면 둘을 메모리 데이터베이스에 붙여서(world-lib.mjs) 한 사람이 틀고 한 사람이 같이 보는 흐름을 본다. 뒤쪽은 유튜브 창(djui.ts DjPanel)에 가짜 플레이어를 끼운다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DB, enter, field, pres, reset, settle, sleep } from './world-lib.mjs';

const Y = await import('../src/shared/youtube.ts');
const { DjPanel } = await import('../src/game/djui.ts');
const { openPhone } = await import('../src/game/phoneui.ts');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const A = 'AAAAAAAAAAA', B = 'BBBBBBBBBBB', C = 'CCCCCCCCCCC', D = 'DDDDDDDDDDD', GONE = 'GONE0000000', SHUT = 'SHUT0000000';
const TITLE = { [A]: '첫 번째 영상', [B]: '두 번째 영상' };
globalThis.fetch = async (u) => { // 유튜브의 제목 주소 (oEmbed)
  const id = /v%3D([\w-]{11})/.exec(String(u))?.[1];
  if (id === GONE) return { status: 404, ok: false };
  if (id === SHUT) return { status: 401, ok: false };
  return { status: 200, ok: true, json: async () => ({ title: TITLE[id] }) };
};
const person = async (uid, map, x, y, own = { mawaphone: true }) => { const w = await enter(uid, map, x, y, 0, { own }); w.hud.setTvBtn = () => {}; return w; };
const near = (a, b, d = 0.5) => assert.ok(Math.abs(a - b) <= d, `${a} ≈ ${b}`);
const nowAt = (s) => Y.tvAt(s, Date.now());

test('접속 표시에서 읽은 영상: 모양이 이상하면 없는 것으로 보고, 지점은 멈춤과 배속까지 센다', () => {
  assert.deepEqual(Y.tvShare({ v: A, at: 1000, t: '  제목\n줄 ' }), { v: A, at: 1000, t: '제목 줄' });
  assert.deepEqual(Y.tvShare({ v: A, at: 1000, p: 12.5, r: 1.5, x: 1 }), { v: A, at: 1000, p: 12.5, r: 1.5 }, '모르는 칸은 버린다');
  for (const bad of [null, undefined, 'x', 1, {}, { v: A }, { v: 'short', at: 1 }, { v: '<img src=x>', at: 1 }, { v: A, at: '1' }, { v: A, at: NaN }]) assert.equal(Y.tvShare(bad), null, JSON.stringify(bad));
  assert.deepEqual(Y.tvShare({ v: A, at: 1, p: -3, r: 16, t: 5 }), { v: A, at: 1 }, '틀린 칸만 버린다');
  assert.deepEqual(Y.tvShare({ v: A, at: 1, r: 1 }), { v: A, at: 1 });
  assert.equal(Y.tvShare({ v: A, at: 1, t: '가'.repeat(100) }).t.length, Y.TV_TITLE_MAX);
  assert.equal(Y.tvAt({ at: 10_000 }, 25_000), 15);
  assert.equal(Y.tvAt({ at: 10_000, r: 2 }, 25_000), 30);
  assert.equal(Y.tvAt({ at: 10_000, p: 7 }, 25_000), 7, '멈춰 있으면 그 지점');
  assert.equal(Y.tvAt({ at: 30_000 }, 25_000), 0, '아직 시작 전');
});

test('한 사람이 따로 보면 다른 사람이 같이 본다: 멈추기 · 이어 틀기 · 배속 · 넘기기 · 다른 영상 · 끄기', async () => {
  reset();
  const map = field();
  const a = await person('a', map, 2, 2), b = await person('b', map, 6, 2);
  assert.equal(await a.phone.watch('유튜브 아님'), 'bad');
  assert.equal(await a.phone.watch(`https://youtu.be/${GONE}`), 'missing');
  assert.equal(await a.phone.watch(`https://youtu.be/${SHUT}`), 'blocked');
  assert.deepEqual([a.phone.mode, pres('a').yt, b.phone.list()], ['club', undefined, []], '틀지 못한 것은 아무 데도 남지 않는다');
  assert.equal(await a.phone.watch(`https://youtu.be/${A}`), 'ok');
  await settle();
  assert.deepEqual([a.phone.mode, a.phone.state().kind, pres('a').yt.v, pres('a').yt.t], ['own', 'own', A, TITLE[A]]);
  assert.deepEqual(b.phone.list(), [{ uid: 'a', nick: 'a', t: TITLE[A] }]);
  assert.equal(a.phone.list().length, 0, '내 영상은 내 목록에 없다');

  assert.equal(b.phone.follow('a'), true);
  assert.deepEqual([b.phone.state().kind, b.phone.state().v, b.phone.state().n], ['with', A, 'a']);
  near(nowAt(b.phone.state()), nowAt(a.phone.state()));
  await settle();
  assert.equal(pres('b').yt, undefined, '같이 보는 사람은 싣지 않는다 (목록에는 튼 사람만 나온다)');

  const step = async (...p) => { a.phone.progress(...p); await settle(); b.phone.tick(); };
  await step(false, 42.34); // 멈췄다
  assert.equal(b.phone.state().p, 42.3);
  assert.deepEqual(Object.keys(DB.writes.at(-1)).sort(), ['players/a/yt/at', 'players/a/yt/p', 'players/a/yt/r'], '제목까지 다시 보내지 않는다');
  await step(true, 42.6, 1.5); // 1.5배속으로 이어 틀었다
  assert.deepEqual([b.phone.state().p, b.phone.state().r, pres('a').yt.p], [undefined, 1.5, undefined]);
  near(nowAt(b.phone.state()), 42.6);
  const n = DB.writes.length;
  await step(true, 43.4, 1.5); await step(true, 41.9, 1.5);
  assert.equal(DB.writes.length, n, '1초 안의 어긋남은 보내지 않는다');
  await step(true, 300, 1.5); // 넘겼다
  near(nowAt(b.phone.state()), 300);
  // 광고: 재생 중이라는데 지점이 그대로다. 끝난 뒤에 한 번만 고친다
  a.phone.own = { ...a.phone.own, at: a.phone.own.at - 30_000 };
  const m = DB.writes.length;
  await step(true, 300, 1.5); await step(true, 300, 1.5);
  assert.equal(DB.writes.length, m, '광고가 나오는 동안에는 보내지 않는다');
  await step(true, 300.4, 1.5);
  assert.equal(DB.writes.length, m + 1);
  near(nowAt(b.phone.state()), 300.4);

  await a.phone.watch(B); await settle(); b.phone.tick(); // 다른 영상을 틀었다
  assert.deepEqual([b.phone.state().v, b.phone.state().t, b.phone.state().r], [B, TITLE[B], undefined]);
  a.phone.switched(B, '아주 긴 제목 '.repeat(20)); await settle(); b.phone.tick();
  assert.ok(b.phone.state().t.length <= Y.TV_TITLE_MAX && b.phone.state().t.endsWith('…'), '긴 제목은 줄이고 줄임표를 붙인다');
  a.phone.switched(A, '유튜브가 추천한 영상'); await settle(); b.phone.tick(); // 창 안에서 다른 영상으로 넘어갔다
  assert.deepEqual([b.phone.state().v, b.phone.state().t], [A, '유튜브가 추천한 영상']);

  a.phone.quit(); await settle();
  assert.equal(pres('a').yt, undefined);
  b.phone.tick();
  assert.equal(b.phone.mode, 'with', '바로 끄지 않고 잠깐 기다린다');
  b.phone.goneAt = performance.now() - 3000; b.phone.tick();
  assert.deepEqual([b.phone.mode, b.said.at(-1)], ['club', '👥 a 님의 영상이 끝났어요.']);
  assert.equal(b.phone.follow('a'), false, '보고 있지 않은 사람');
});

test('튼 사람의 접속 표시가 사라지면: 잠깐 끊긴 것이면 이어지고, 15초가 지나면 끝난다', async () => {
  reset();
  const map = field();
  const a = await person('a', map, 2, 2), b = await person('b', map, 6, 2);
  await a.phone.watch(A); await settle();
  b.phone.follow('a');
  const gone = b.players.get('a');
  b.players.delete('a');
  b.phone.tick(); b.phone.goneAt = performance.now() - 5000; b.phone.tick();
  assert.equal(b.phone.mode, 'with', '5초: 다시 붙기를 기다린다');
  b.players.set('a', gone); b.phone.tick();
  assert.equal(b.phone.goneAt, 0);
  b.players.delete('a');
  b.phone.tick(); b.phone.goneAt = performance.now() - 15_100; b.phone.tick();
  assert.deepEqual([b.phone.mode, b.said.at(-1)], ['club', '👥 a 님이 나갔어요.']);
  // 다시 붙을 때(재등록) 보고 있던 영상도 같이 싣는다
  assert.deepEqual(a.net.currentState().yt, a.phone.own);
});

test('나만 보기: 아무에게도 안 보인다. 보는 중에 바꾸면 바로 내려가고 올라간다', async () => {
  reset();
  const map = field();
  const a = await person('a', map, 2, 2), b = await person('b', map, 6, 2);
  a.phone.setAlone(true);
  await a.phone.watch(A); await settle();
  assert.deepEqual([a.phone.mode, pres('a').yt, b.phone.list()], ['own', undefined, []]);
  assert.ok(!JSON.stringify(DB.writes).includes(A), '무엇을 보는지 서버로 가지 않는다');
  a.phone.setAlone(false); await settle();
  assert.equal(b.phone.list().length, 1);
  assert.equal(localStorage.getItem('mv-phone-alone'), null);
  a.phone.setAlone(true); await settle();
  assert.deepEqual([pres('a').yt, localStorage.getItem('mv-phone-alone')], [undefined, '1']);
  reset();
  localStorage.setItem('mv-phone-alone', '1');
  assert.equal((await person('c', map, 3, 3)).phone.alone, true, '이 브라우저에 기억한다');
});

test('화면을 끄면 멈추고, 켜면 보던 데부터 이어진다. 끝나면 클럽 방송을 켜고 끈 상태로 돌아간다', async () => {
  reset();
  const a = await person('a', field(), 2, 2);
  a.setTvOff(true); // 클럽 방송은 꺼 두었다
  assert.equal(localStorage.getItem('mv-tv-off'), '1');
  await a.phone.watch(A); await settle();
  assert.deepEqual([a.tvOff, a.phone.hidden, localStorage.getItem('mv-tv-off')], [false, false, '1'], '창은 켜지고, 기억해 둔 것은 그대로');
  a.phone.progress(true, 90); await settle();
  a.closeTv(); await settle();
  assert.equal(a.phone.hidden, true);
  near(a.phone.own.p, 90, 0.2);
  assert.equal(pres('a').yt, undefined, '꺼 둔 동안에는 남에게도 안 보인다');
  assert.equal(a.said.at(-1), '📺 영상을 멈추고 화면을 껐어요. Y 키로 켜면 보던 데부터 이어져요.');
  a.phone.own = { ...a.phone.own }; // 한참 뒤
  a.toggleTv(); await settle();
  assert.deepEqual([a.phone.hidden, a.phone.own.p, pres('a').yt.v], [false, undefined, A]);
  near(nowAt(a.phone.own), 90, 0.5);
  a.phone.quit('📺 영상이 끝났어요.');
  assert.deepEqual([a.phone.mode, a.tvOff, a.said.at(-1)], ['club', true, '📺 영상이 끝났어요.']);
  // 꺼 둔 채로 끝났으면 알리지 않고, 화면도 저절로 켜지지 않는다
  a.setTvOff(false);
  await a.phone.watch(A);
  a.closeTv();
  const said = a.said.length;
  a.phone.quit('📺 영상이 끝났어요.');
  assert.deepEqual([a.said.length, a.tvOff], [said, true]);
});

test('마피아 게임에 끼면 가려지고 멈춘다. 끝나면 이어진다', async () => {
  reset();
  const a = await person('a', field(), 2, 2);
  await a.phone.watch(A); await settle();
  a.phone.progress(true, 30);
  a.tvBlocked = () => true; a.syncTv(); await settle();
  assert.deepEqual([a.phone.hidden, pres('a').yt], [true, undefined]);
  assert.ok(a.tvDenied().includes('마피아'));
  a.tvBlocked = () => false; a.syncTv(); await settle();
  assert.deepEqual([a.phone.hidden, pres('a').yt.v, a.tvDenied()], [false, A, null]);
  near(nowAt(a.phone.own), 30);
});

test('마와폰이 없으면 같이 볼 수 없고, 클럽 방송 구독은 필요할 때만 건다', async () => {
  reset();
  const map = field();
  const a = await person('a', map, 2, 2), b = await person('b', map, 6, 2, {});
  const subs = (w) => !!w.dj.unsub;
  a.syncTv();
  assert.equal(subs(a), true, '마와폰을 가진 사람은 클럽 방송을 켜 둔 동안');
  await a.phone.watch(A); await settle();
  assert.equal(subs(a), false, '따로 보는 동안에는 받지 않는다');
  a.phone.quit();
  assert.equal(subs(a), true);
  b.syncTv();
  assert.equal(subs(b), false);
  await a.phone.watch(A); await settle();
  b.followTv('a');
  assert.deepEqual([b.phone.mode, b.said.at(-1)], ['club', '📱 마와폰이 있으면 같이 볼 수 있어요. 상점의 장비 탭에 있어요.']);
  const world = read('../src/game/world.ts'), ui = read('../src/game/phoneui.ts');
  assert.ok(world.includes("if (tvShare(this.players.get(uid)?.st.yt)) items.push({ label: '📱 보고 있는 영상 같이 보기', onClick: () => this.followTv(uid) });"), '캐릭터 메뉴에서도 고른다');
  assert.ok(world.includes("else if (ch.kind === 'dj') { this.input.releaseAll(); this.openDj('club'); }"), 'DJ 기계 앞의 F 는 늘 예약이다');
  assert.ok(ui.includes("let tab: TvMode = phone ? first : 'club'") && ui.includes('...(phone ? [bar] : [])'), '마와폰이 없으면 탭 없이 노래 예약만');
  assert.ok(!ui.includes('innerHTML = p.') && !/innerHTML\s*=\s*[^'\s]/.test(ui), '남이 지은 제목과 닉네임은 글자로만 넣는다');
});

test('다른 보기가 있다는 안내: 세 번까지. 골라 보면 그만', async () => {
  reset();
  const a = await person('a', field(), 2, 2);
  for (let i = 0; i < 5; i++) a.phone.hint();
  assert.equal(a.said.filter((t) => t.startsWith('📱')).length, 3);
  reset();
  const b = await person('b', field(), 2, 2);
  await b.phone.watch(A);
  b.phone.hint();
  assert.equal(b.said.length, 0);
});

// ---------- 따로 보기의 예약 (2026-12-23, v108) ----------
const ids = (w) => w.phone.queue.map((e) => e.v);

test('예약 목록의 모양과 순서: 다 같이 보기와 같다 (우선 예약이 먼저, 그 안에서는 먼저 건 것부터)', () => {
  for (const bad of [null, '', '{', '3', '{"v":1}', '[1,null,{"v":"short"},{"t":"제목만"}]']) assert.deepEqual(Y.tvQueue(bad), [], String(bad));
  assert.deepEqual(Y.tvQueue(JSON.stringify([{ v: A, t: ' 제목\n줄 ', p: 5, x: 1 }, { v: '<img src=x>' }, { v: B, t: 7 }])), [{ v: A, t: '제목 줄', p: 1 }, { v: B }], '틀린 것만 버린다');
  assert.equal(Y.tvQueue(JSON.stringify(Array(50).fill({ v: A }))).length, Y.TV_Q_MAX);
  const booked = [['1'], ['2'], ['3', 1], ['4'], ['5', 1], ['6']], raw = {};
  let mine = [];
  booked.forEach(([v, p], i) => { mine = Y.tvAdd(mine, { v, ...(p ? { p } : {}) }); raw[`u_${i}`] = { v, u: 'u', n: '나', at: 1000 + i, ...(p ? { p } : {}) }; });
  assert.deepEqual(mine.map((e) => e.v), ['3', '5', '1', '2', '4', '6']);
  assert.deepEqual(mine.map((e) => e.v), Y.djOrder(raw, 2000).map((e) => e.v));
});

test('따로 보기의 예약: 첫 영상은 바로 나오고, 끝나면 차례로 이어지고, 같이 보는 사람도 따라온다', async () => {
  reset();
  const map = field();
  const a = await person('a', map, 2, 2), b = await person('b', map, 6, 2);
  assert.deepEqual([await a.phone.book('유튜브 아님', false), await a.phone.book(GONE, false), await a.phone.book(SHUT, true)], ['bad', 'missing', 'blocked']);
  assert.deepEqual([a.phone.mode, ids(a)], ['club', []], '틀 수 없는 것은 줄에 서지 않는다');
  assert.equal(await a.phone.book(`https://youtu.be/${A}`, false), 'ok'); await settle();
  assert.deepEqual([a.phone.mode, a.phone.own.v, a.phone.own.t, ids(a), pres('a').yt.v], ['own', A, TITLE[A], [], A], '아무것도 안 나오고 있으면 바로 튼다');
  b.phone.follow('a');
  DB.writes.length = 0;
  for (const [v, p] of [[B], [C], [A], [D, true], [C, true]]) assert.equal(await a.phone.book(v, !!p), 'ok');
  await settle();
  assert.deepEqual([a.phone.own.v, ids(a)], [A, [D, C, B, C, A]], '보던 것은 그대로, 우선 예약은 앞줄에');
  assert.equal(DB.writes.length, 0, '목록은 서버로 가지 않는다');
  a.phone.cancel(a.phone.queue[3]); // 같은 영상이 둘이어도 누른 줄만 지운다
  assert.deepEqual(ids(a), [D, C, B, A]);

  assert.equal(a.phone.next(), true); await settle(); b.phone.tick(); // 영상이 끝났다 (넘기기도 같은 길이다)
  assert.deepEqual([a.phone.own.v, pres('a').yt.v, b.phone.mode, b.phone.state().v, ids(a)], [D, D, 'with', D, [C, B, A]]);
  near(nowAt(a.phone.own), 0, 0.3);
  assert.equal(DB.writes.length, 1, '다음 영상으로 넘어갈 때 한 줄');
  a.phone.next(); a.phone.next(); a.phone.next(); await settle();
  assert.deepEqual([a.phone.own.v, ids(a), localStorage.getItem('mv-phone-q-a')], [A, [], null]);
  assert.equal(a.phone.next(), false, '더 없으면 창이 닫히고 "영상이 끝났어요"');
  assert.equal(a.phone.own.v, A);
  // 같은 영상을 이어서 예약해도 창은 다른 것으로 안다 (처음부터 다시 튼다)
  const k = a.phone.state().k;
  await a.phone.book(A, false); a.phone.next();
  assert.notEqual(a.phone.state().k, k);
  a.phone.progress(true, 50); a.phone.switched(B, '추천 영상');
  assert.equal(a.phone.state().k, String(a.phone.plays), '지점이 바뀌거나 창 안에서 다른 영상을 누른 것은 이어 보는 것이다');
});

test('따로 보기의 예약: 다른 것을 보는 중이면 줄만 서고, 그만 보거나 다시 들어와도 목록은 남는다', async () => {
  reset();
  const map = field();
  const a = await person('a', map, 2, 2);
  a.djPanel = { shown: true, set() {} }; // 클럽 방송이 나오는 중
  await a.phone.book(A, false); await a.phone.book(B, false);
  assert.deepEqual([a.phone.mode, ids(a)], ['club', [A, B]], '보던 방송을 끊지 않는다');
  assert.equal(a.phone.next(), true); // "예약한 영상 보기"
  assert.deepEqual([a.phone.mode, a.phone.own.v, ids(a)], ['own', A, [B]]);
  a.djPanel = null;
  a.closeTv(); await a.phone.book(C, false);
  assert.deepEqual([a.phone.hidden, a.phone.own.v, ids(a)], [true, A, [B, C]], '화면을 꺼 두었어도 보던 영상이 먼저다');
  a.phone.quit();
  assert.deepEqual([a.phone.mode, ids(a)], ['club', [B, C]]);
  DB.subs.clear(); // 앞 화면은 닫혔다
  const again = await person('a', map, 2, 2), other = await person('x', map, 5, 5);
  assert.deepEqual([again.phone.mode, again.phone.queue, ids(other)], ['club', [{ v: B, t: TITLE[B] }, { v: C }], []], '새로고침해도 남는다. 계정마다 따로다');
  again.tvBlocked = () => true; // 마피아 게임 중
  await again.phone.book(D, true);
  assert.deepEqual([again.phone.mode, ids(again)], ['club', [D, B, C]], '틀 수 없을 때는 줄만 선다');
  while (ids(again).length < Y.TV_Q_MAX) assert.equal(await again.phone.book(A, false), 'ok');
  assert.deepEqual([await again.phone.book(A, true), ids(again).length], ['qfull', Y.TV_Q_MAX]);
});

test('따로 보던 영상이 재생되지 않으면: 예약이 있으면 6초 뒤 다음 영상, 없으면 끝. 기기 탓이면 예약을 건드리지 않는다', async () => {
  reset();
  const a = await person('a', field(), 2, 2), real = window.setTimeout, waits = [];
  window.setTimeout = (f, ms) => { waits.push([f, ms]); return 0; };
  try {
    await a.phone.watch(A); await a.phone.book(B, false); await a.phone.book(C, false);
    a.phone.failed(true);
    assert.deepEqual([a.phone.own.v, waits.map((x) => x[1])], [A, [6000]], '안내를 읽을 시간');
    waits[0][0]();
    assert.deepEqual([a.phone.own.v, ids(a)], [B, [C]]);
    waits[0][0]();
    assert.equal(a.phone.own.v, B, '그새 다른 영상으로 넘어갔으면 또 넘기지 않는다');
    a.phone.failed(true); a.closeTv(); waits[1][0]();
    assert.deepEqual([a.phone.own.v, ids(a)], [B, [C]], '창을 닫아 두었으면 그대로');
    a.phone.failed(false);
    assert.deepEqual([a.phone.mode, ids(a)], ['club', [C]], '이 기기에서만 안 되는 것일 수 있다: 목록을 지키고 끝낸다');
    a.phone.next(); a.phone.failed(true);
    assert.equal(a.phone.mode, 'club', '예약이 없으면 바로 끝낸다');
  } finally { window.setTimeout = real; }
  const world = read('../src/game/world.ts');
  assert.ok(world.includes("if (this.phone.mode === 'own') this.phone.failed(DJ_DEAD_CODES.includes(code));") && world.includes('onNext: () => this.phone.next(),'));
});

// ---------- 유튜브 창 (가짜 플레이어) ----------
class El {
  constructor(tag) {
    this.tag = tag; this.children = []; this.parent = null; this.style = { setProperty() {} }; this.dataset = {}; this.on = {}; this.text = '';
    const cls = new Set();
    this.classList = { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on = !cls.has(c)) => { if (on) cls.add(c); else cls.delete(c); return on; } };
  }
  set textContent(t) { this.text = String(t); this.children = []; } get textContent() { return this.text; }
  set innerHTML(_t) { this.children = []; }
  append(...kids) { for (const k of kids) { this.children.push(k); if (k instanceof El) k.parent = this; } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((k) => k !== this); this.parent = null; }
  get tagName() { return this.tag.toUpperCase(); }
  setAttribute() {} addEventListener(k, f) { (this.on[k] ||= []).push(f); } removeEventListener() {}
  contains(x) { return x === this || this.children.some((k) => k instanceof El && k.contains(x)); }
  getBoundingClientRect() { return { left: 0, top: 0, right: 300, bottom: 200, width: 300, height: 200 }; }
  blur() { document.activeElement = document.body; } focus() {}
}
const made = [];
class Player {
  constructor(_holder, opt) { Object.assign(this, { opt, st: -1, cur: opt.playerVars.start || 0, dur: 200, rate: 1, muted: false, vol: -1, id: opt.videoId, calls: [] }); made.push(this); }
  playVideo() { this.calls.push('play'); this.st = 1; } pauseVideo() { this.calls.push('pause'); this.st = 2; } stopVideo() {}
  mute() { this.muted = true; } unMute() { this.muted = false; } isMuted() { return this.muted; } setVolume(v) { this.vol = v; }
  seekTo(s) { this.calls.push(`seek ${Math.round(s)}`); this.cur = s; }
  getCurrentTime() { return this.cur; } getDuration() { return this.dur; } getPlayerState() { return this.st; }
  loadVideoById(o) { this.calls.push(`load ${o.videoId}`); this.id = o.videoId; this.cur = o.startSeconds; }
  getPlaybackRate() { return this.rate; } setPlaybackRate(r) { this.rate = r; } getVideoData() { return { video_id: this.id, title: `제목 ${this.id}` }; }
  destroy() { this.dead = true; }
  fire(name, data) { this.opt.events[name]({ data }); }
}
const open = () => {
  Object.assign(document, { body: new El('body'), createElement: (t) => new El(t), activeElement: null, fullscreenElement: null, fullscreenEnabled: false });
  globalThis.HTMLElement = El;
  globalThis.location ||= { origin: 'http://localhost' };
  Object.assign(window, { YT: { Player }, focus() {} });
  made.length = 0;
  const got = { ended: [], progress: [], switched: [], errors: [] };
  const panel = new DjPanel({ isAdmin: false, myUid: 'me', onError: (msg, mine, code) => got.errors.push([mine, code]), onEnded: (s) => got.ended.push(s.kind), onProgress: (...p) => got.progress.push(p), onSwitched: (...p) => got.switched.push(p), phone: () => true, alone: () => false, onClose() {}, onReserve() {}, canReserve: () => false });
  return { panel, got };
};
const show = async (panel, state) => { panel.set(state); await settle(2); return made.at(-1); };
const ready = (panel, pl) => { pl.fire('onReady'); pl.st = 1; pl.calls.length = 0; panel.loadedAt = -1e9; };

test('유튜브 창, 따로 보기: 조작 줄이 있고 지점을 맞추지 않는다. 지금 지점·배속·바뀐 영상을 알린다', async () => {
  const { panel, got } = open();
  const pl = await show(panel, { kind: 'own', v: A, at: Date.now() - 30_500, u: 'me', n: '나', t: '제목' });
  assert.deepEqual([pl.opt.playerVars.controls, pl.opt.playerVars.start], [1, 30], '보던 데부터');
  pl.fire('onReady');
  assert.deepEqual(pl.calls, ['play'], '감지 않고 이어 튼다');
  assert.equal(panel.title.textContent, '📺 제목');
  pl.st = 1; pl.cur = 77; pl.rate = 1.25;
  panel.tick();
  assert.deepEqual([pl.calls, got.progress], [['play'], []], '막 실었을 때는 알리지 않는다 (앞 영상의 값이 남아 있다)');
  panel.loadedAt = -1e9; panel.tick();
  assert.deepEqual([pl.calls, got.progress], [['play'], [[true, 77, 1.25]]], '어긋나도 감지 않고 알리기만 한다');
  pl.st = 2; panel.report();
  assert.deepEqual(got.progress.at(-1), [false, 77, 1.25]);
  pl.st = 3; panel.report();
  assert.equal(got.progress.length, 2, '불러오는 중은 지나가는 상태다');
  pl.st = 1; pl.id = B; panel.report();
  assert.deepEqual(got.switched, [[B, `제목 ${B}`]]);
  // 소리: 처음 한 번만 맞춘다. 유튜브의 소리 단추로 켠 것을 도로 끄지 않는다
  assert.equal(pl.muted, true, '게임 소리가 꺼져 있으면 소리 없이 시작한다');
  assert.ok(panel.note.textContent.includes('영상의 소리 단추'));
  pl.unMute(); panel.tick();
  assert.deepEqual([pl.muted, panel.note.textContent], [false, '']);
  // 앞 광고가 끝난 "끝남"은 끝이 아니다. 재생 지점이 끝 근처일 때만 닫는다
  pl.cur = 5; pl.st = 0; pl.fire('onStateChange', 0);
  assert.equal(got.ended.length, 0);
  pl.cur = 199; pl.fire('onStateChange', 0);
  assert.deepEqual([got.ended, panel.shown, pl.dead], [['own'], false, true]);
});

test('유튜브 창, 따로 보기의 예약: 창도 플레이어도 그대로 두고 다음 영상을 싣는다. "끝났다"가 두 번 와도 하나만 넘어간다', async () => {
  const { panel, got } = open();
  const list = [B, B, C];
  let k = 0;
  const own = (v) => ({ kind: 'own', v, at: Date.now(), k: String(++k), u: 'me', n: '나', t: v });
  panel.host.onNext = () => { const v = list.shift(); if (v) panel.set(own(v)); return !!v; };
  const pl = await show(panel, own(A)), root = panel.root;
  ready(panel, pl);
  panel.setMode('max');
  const end = () => { pl.cur = 199; pl.st = 0; pl.fire('onStateChange', 0); };
  const play = () => { pl.fire('onStateChange', -1); pl.st = 1; pl.fire('onStateChange', 1); };
  play(); pl.calls.length = 0; end();
  assert.deepEqual([pl.calls, pl.id, list], [[`load ${B}`], B, [B, C]]);
  assert.deepEqual([panel.root === root, pl.dead, panel.mode, got.ended, made.length], [true, undefined, 'max', [], 1], '전체 화면이 풀리지 않고, 폰에서 새 영상을 또 누르지 않아도 된다');
  assert.equal(panel.title.textContent, `📺 ${B}`);
  end();
  assert.equal(list.length, 2, '앞 영상의 "끝났다"가 또 와도 예약을 건너뛰지 않는다');
  play(); end();
  assert.deepEqual([pl.calls, list], [[`load ${B}`, `load ${B}`], [C]], '같은 영상을 이어서 예약했으면 처음부터 다시 튼다');
  play(); end(); play(); end();
  assert.deepEqual([pl.calls.at(-1), list, got.ended, panel.shown, pl.dead], [`load ${C}`, [], ['own'], false, true], '예약이 없으면 전처럼 창을 닫는다');
});

test('유튜브 창, 같이 보기: 튼 사람의 지점·멈춤·배속을 따라가고, 끝나도 스스로 닫지 않는다', async () => {
  const { panel, got } = open(), host = { u: 'a', n: '하마' };
  const pl = await show(panel, { kind: 'with', v: A, at: Date.now() - 60_000, t: '노래', ...host });
  assert.equal(pl.opt.playerVars.controls, 0, '조작 줄이 없다: 멈추기·넘기기는 튼 사람만');
  assert.equal(panel.title.textContent, '👥 하마 · 노래');
  ready(panel, pl); pl.cur = 60;
  panel.tick();
  assert.deepEqual(pl.calls, [], '맞으면 그대로');
  pl.pauseVideo(); pl.calls.length = 0; panel.tick();
  assert.deepEqual(pl.calls, ['play'], '보는 사람이 멈춰도 다시 튼다');
  pl.calls.length = 0;
  panel.set({ kind: 'with', v: A, at: Date.now() - 150_000, t: '노래', ...host });
  assert.deepEqual(pl.calls, ['seek 150'], '튼 사람이 넘기면 바로 넘어간다 (다시 싣지 않는다)');
  pl.calls.length = 0;
  panel.set({ kind: 'with', v: A, at: 0, p: 90, t: '노래', ...host });
  assert.deepEqual(pl.calls, ['seek 90', 'pause']);
  assert.equal(panel.note.textContent, '⏸ 하마 님의 영상이 멈춰 있어요.');
  pl.cur = 88; pl.st = 1; pl.calls.length = 0; pl.fire('onStateChange', 1);
  assert.deepEqual(pl.calls, ['pause'], '눌러서 틀어도 다시 멈춘다. 같은 지점으로 또 감지는 않는다');
  pl.calls.length = 0;
  panel.set({ kind: 'with', v: A, at: Date.now() - 60_000, r: 1.5, t: '노래', ...host });
  assert.deepEqual([pl.calls, pl.rate], [['play'], 1.5], '이어 틀면 다시 돈다. 배속도 같이 (3초 안의 어긋남은 감지 않는다)');
  // 끝: 튼 사람의 화면이 알릴 때까지 마지막 장면에 둔다
  pl.cur = 199.8; pl.st = 0; pl.calls.length = 0;
  panel.set({ kind: 'with', v: A, at: Date.now() - 201_000, t: '노래', ...host });
  pl.fire('onStateChange', 0); panel.tick(); panel.tick();
  assert.deepEqual([pl.calls, got.ended, panel.shown], [[], [], true], '되감지도 닫지도 않는다');
  panel.set({ kind: 'with', v: A, at: Date.now() - 1000, t: '노래', ...host });
  assert.deepEqual(pl.calls, ['seek 1', 'play'], '튼 사람이 처음부터 다시 틀면 이어진다');
  assert.equal(got.progress.length, 0, '같이 보는 사람은 지점을 알리지 않는다');
  panel.set({ kind: 'with', v: B, at: Date.now(), t: '다음', ...host });
  assert.ok(pl.calls.includes(`load ${B}`), '다른 영상으로 바꾸면 같은 플레이어에 싣는다');
});

test('유튜브 창: 클럽 방송은 전과 같고, 따로 보기와 오가면 플레이어를 새로 만든다', async () => {
  const { panel, got } = open(), song = { kind: 'club', v: A, at: Date.now() - 20_000, u: 'dj', n: '디제이', t: '방송' };
  const club = await show(panel, song);
  assert.deepEqual([club.opt.playerVars.controls, panel.title.textContent, panel.bookBtn.textContent], [0, '🎧 방송 · 디제이', '📱']);
  ready(panel, club); club.cur = 100;
  panel.tick();
  assert.deepEqual(club.calls, ['seek 20'], '정해진 지점에 맞춘다');
  club.unMute(); panel.tick();
  assert.equal(club.muted, true, '클럽 방송은 게임 소리를 따른다');
  const own = await show(panel, { kind: 'own', v: B, at: Date.now(), u: 'me', n: '나' });
  assert.deepEqual([club.dead, own === club, own.opt.playerVars.controls], [true, false, 1]);
  club.fire('onReady'); club.fire('onStateChange', 0); club.fire('onError', 150);
  assert.deepEqual([panel.ready, got.ended, got.errors], [false, [], []], '치운 플레이어가 뒤늦게 보내는 것은 듣지 않는다');
  own.fire('onReady'); own.fire('onError', 150);
  assert.deepEqual(got.errors, [[true, 150]]);
  const back = await show(panel, song);
  assert.equal(back.opt.playerVars.controls, 0);
  ready(panel, back); back.cur = 199; back.fire('onStateChange', 0);
  assert.deepEqual([got.ended, panel.shown], [['club'], false]);
  panel.set(song);
  assert.equal(panel.shown, false, '끝까지 본 노래로는 창을 다시 띄우지 않는다');
});

test('유튜브 창: 폰에서 위에 붙여 둔 동안 안내 한 줄이 생기고 없어지면 게임 화면을 그만큼 다시 내린다', async () => {
  const { panel } = open();
  Object.assign(window, { innerWidth: 402, innerHeight: 714, dispatchEvent() {} });
  document.body.classList.add('mobile');
  panel.mode = panel.back = 'min';
  const pl = await show(panel, { kind: 'own', v: A, at: Date.now(), u: 'me', n: '나' });
  panel.root.getBoundingClientRect = () => ({ left: 0, top: 0, right: 402, bottom: 0, width: 402, height: panel.note.textContent ? 272 : 253 }); // 안내가 있으면 한 줄 높다
  panel.head.getBoundingClientRect = () => ({ left: 0, top: 0, right: 402, bottom: 28, width: 402, height: 28 });
  panel.note.textContent = ''; panel.layout(); // 막 떴을 때는 아직 안내가 없다
  assert.equal(panel.dockH, 253);
  ready(panel, pl); panel.tick();
  assert.deepEqual([!!panel.note.textContent, panel.dockH], [true, 272]);
  pl.unMute(); panel.tick();
  assert.deepEqual([panel.note.textContent, panel.dockH], ['', 253]);
  Object.assign(window, { innerWidth: 1280, innerHeight: 800 });
});

test('유튜브 창: 마우스가 영상을 벗어나면 키 입력을 게임으로 돌려놓는다', async () => {
  const { panel } = open();
  await show(panel, { kind: 'own', v: A, at: Date.now(), u: 'me', n: '나' });
  const iframe = new El('iframe');
  panel.frame.append(iframe);
  document.activeElement = iframe;
  for (const f of panel.frame.on.pointerleave) f();
  assert.equal(document.activeElement, document.body);
  const chat = new El('input');
  document.activeElement = chat;
  for (const f of panel.frame.on.pointerleave) f();
  assert.equal(document.activeElement, chat, '채팅을 치는 중이면 건드리지 않는다');
});

// ---------- 유튜브 창을 가리지 않기 (2026-12-28 건의) ----------
const box = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });
test('영상 비키기: 창은 영상을 뺀 자리 가운데 가장 크게 들어가는 곳에, 메뉴는 가장 가까운 옆자리에', () => {
  const corner = box(912, 58, 356, 261); // PC 의 처음 자리 (오른쪽 위)
  assert.deepEqual(Y.roomBeside(corner, 1280, 800), { left: 0, top: 0, right: 368, bottom: 0 }, '왼쪽을 쓴다: 오른쪽 368 을 비운다');
  assert.deepEqual(Y.roomBeside(box(10, 58, 356, 261), 1280, 800), { left: 366, top: 0, right: 0, bottom: 0 }, '왼쪽으로 옮겨 두었으면 오른쪽을');
  assert.deepEqual(Y.roomBeside(box(94, 58, 214, 250), 402, 714), { left: 0, top: 308, right: 0, bottom: 0 }, '폰: 아래를');
  assert.equal(Y.roomBeside(box(270, 58, 1000, 600), 1280, 800), null, '아주 크게 키웠으면 자리가 없다');
  for (const [w, h] of [[1280, 800], [1920, 950], [1024, 700], [900, 600], [768, 1024]]) { // 어느 화면에서든 창이 놓이는 자리와 영상이 겹치지 않는다
    const v = box(w - 368, 58, 356, 261), r = Y.roomBeside(v, w, h);
    assert.ok(r.left >= v.right || w - r.right <= v.left || r.top >= v.bottom || h - r.bottom <= v.top, `${w}×${h}`);
    assert.ok(w - r.left - r.right - 24 >= Y.ROOM_MIN_W && h - r.top - r.bottom - 24 >= Y.ROOM_MIN_H);
  }
  // 메뉴
  assert.deepEqual(Y.dodgeVideo({ x: 300, y: 500, w: 160, h: 200 }, corner, 1280, 800), { x: 300, y: 500, maxH: 784 }, '안 겹치면 누른 자리 그대로');
  assert.deepEqual(Y.dodgeVideo({ x: 1060, y: 50, w: 210, h: 620 }, corner, 1280, 800), { x: 696, y: 50, maxH: 784 }, 'PC 의 내 메뉴: 영상의 왼쪽');
  assert.deepEqual(Y.dodgeVideo({ x: 184, y: 50, w: 210, h: 620 }, box(94, 58, 214, 250), 402, 714), { x: 184, y: 314, maxH: 392 }, '폰: 영상 아래에서 스크롤');
  for (const m of [{ x: 940, y: 300, w: 180, h: 260 }, { x: 760, y: 200, w: 200, h: 150 }, { x: 1080, y: 20, w: 190, h: 60 }]) {
    const d = Y.dodgeVideo(m, corner, 1280, 800), h = Math.min(m.h, d.maxH);
    assert.ok(d.x + m.w <= corner.left || d.x >= corner.right || d.y + h <= corner.top || d.y >= corner.bottom, JSON.stringify(d));
    assert.ok(d.x >= 8 && d.y >= 8 && d.x + m.w <= 1272 && d.y + h <= 792, JSON.stringify(d));
  }
  // 폰에서 채팅을 치는 동안: 영상은 200 보다 작아지지 않고(약관) 채팅이 두세 줄은 보인다. 그보다 낮으면 null
  assert.deepEqual(Y.djTypingFrame(402, 380, 28), { w: 356, h: 200 }, '아이폰 17 프로의 키보드 위');
  assert.equal(Y.djTypingFrame(375, 293, 28), null, '작은 아이폰');
  for (let h = 200; h <= 900; h += 20) { const f = Y.djTypingFrame(402, h, 28); if (f) assert.ok(f.w >= 200 && f.h >= 200 && f.w <= 386 && h - 28 - 14 - f.h >= Y.CHAT_MIN_H, `${h}: ${JSON.stringify(f)}`); }
  assert.deepEqual(Y.djDockFrame(375, 553, 28, Y.ROOM_MIN_H + 24), { w: 359, h: 202 }, '창을 띄우는 동안에는 게임 화면보다 낮아도 된다');
});

// 화면에 놓인 것처럼 자리를 재 주는 창 (처음 자리는 styles.css: PC 오른쪽 위 58·12, 폰 위 가운데). 돌려주는 at() 은 지금 놓인 자리
const placed = async (W, H, { mobile = false, mode = 'normal', kind = 'own' } = {}) => {
  const o = open(), { panel } = o, vals = {};
  let up = 'none';
  Object.assign(window, { innerWidth: W, innerHeight: H, dispatchEvent() {}, visualViewport: mobile ? { height: H, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} } : undefined });
  document.body.style = { setProperty: (k, v) => { vals[k] = parseFloat(v); } };
  if (mobile) document.body.classList.add('mobile');
  document.activeElement = document.body;
  panel.host.cover = () => up;
  panel.mode = panel.back = mode;
  const pl = await show(panel, { kind, v: A, at: Date.now(), u: 'x', n: '하마' });
  const num = (s) => (s ? parseFloat(s) : null);
  const at = () => {
    const { root, frame } = panel, dock = root.classList.contains('dock');
    const w = dock ? W : num(root.style.width) ?? (mobile ? 214 : 356), h = (num(frame.style.height) ?? 200) + 34;
    const left = dock ? 0 : num(root.style.left) ?? (mobile ? (W - w) / 2 : W - 12 - w), top = num(root.style.top) ?? (dock ? 0 : 58);
    return { ...box(left, top, w, h), width: w, height: h };
  };
  panel.root.getBoundingClientRect = at;
  panel.head.getBoundingClientRect = () => ({ height: 28 });
  ready(panel, pl); panel.layout();
  const win = async (v) => { up = v; panel.windowsChanged(); if (v === 'none') await sleep(200); }; // 닫힌 것은 잠깐 뒤에 맞춘다
  const room = () => ['left', 'top', 'right', 'bottom'].map((k) => vals[`--tv-${k}`] || 0);
  return { ...o, pl, vals, at, win, room, away: () => panel.root.classList.contains('away'), done: () => { panel.set(null); Object.assign(window, { innerWidth: 1280, innerHeight: 800, visualViewport: undefined }); } };
};

test('영상 비키기(PC): 창이 뜨면 그 창이 영상 옆으로 비키고 영상은 계속 나온다. 닫히면 원래대로', async () => {
  const t = await placed(1280, 800), { panel, pl } = t;
  assert.deepEqual([t.at().left, t.room()], [912, [0, 0, 0, 0]]);
  await t.win('window');
  assert.deepEqual([t.at().left, t.room(), document.body.classList.contains('tv-room')], [912, [0, 0, 368, 0], true], '영상은 제자리, 창은 왼쪽');
  panel.pos = { x: 20, y: 100 }; panel.layout(); // 창이 떠 있는 동안 영상을 왼쪽으로 끌었다
  assert.deepEqual([t.at().left, t.room()], [20, [376, 0, 0, 0]], '창이 반대쪽으로 비킨다');
  await t.win('none');
  assert.deepEqual([t.at().left, t.room(), document.body.classList.contains('tv-room')], [20, [0, 0, 0, 0], false]);
  // 크게 키워 둔 영상: 창이 떠 있는 동안만 가장 작게 구석으로
  panel.fw = 1100; panel.pos = { x: 60, y: 60 }; panel.layout();
  const big = t.at();
  await t.win('window');
  assert.deepEqual([t.at().width, t.at().left, t.room()], [214, 1054, [0, 0, 226, 0]]);
  await t.win('none');
  assert.deepEqual(t.at(), big, '크기도 자리도 돌아온다');
  assert.deepEqual([pl.calls, t.away()], [[], false], '그동안 한 번도 멈추지 않았다');
  t.done();
  // 화면이 너무 작아 어디에도 자리가 없으면 멈추고 치웠다가 이어 튼다
  const s = await placed(420, 380);
  await s.win('window');
  assert.deepEqual([s.away(), s.pl.calls, s.room()], [true, ['pause'], [0, 0, 0, 0]], '창은 화면을 다 쓴다');
  await s.win('none');
  assert.deepEqual([s.away(), s.pl.calls], [false, ['pause', 'play']]);
  s.done();
});

test('영상 비키기(폰): 창이 뜨면 영상을 화면 위에 붙이고 그 아래에 창을 둔다. 창 안에서 글을 쓰는 동안에는 멈추고 치운다', async () => {
  const t = await placed(402, 714, { mobile: true }), { panel, pl } = t, dock = () => document.body.classList.contains('dj-dock');
  assert.equal(dock(), false, '평소에는 떠 있는 작은 창');
  await t.win('window');
  assert.deepEqual([dock(), t.at().top, panel.frame.style.width, panel.frame.style.height, t.room()], [true, 0, '386px', '217px', [0, 251, 0, 0]]);
  // 게시판 글 칸을 눌렀다: 키보드가 올라오기 전에 바로 비켜 준다
  const area = new El('textarea');
  document.activeElement = area; panel.onFocus();
  assert.deepEqual([t.away(), dock(), t.room(), pl.calls], [true, false, [0, 0, 0, 0], ['pause']]);
  window.visualViewport.height = 380; panel.onResize();
  assert.equal(t.away(), true);
  document.activeElement = document.body; panel.onFocus(); window.visualViewport.height = 714;
  assert.equal(t.away(), true, '칸을 옮기는 중일 수 있어 잠깐 기다린다');
  await sleep(200);
  assert.deepEqual([t.away(), dock(), t.room(), pl.calls], [false, true, [0, 251, 0, 0], ['pause', 'play']], '다 쓰면 이어서 나온다');
  await t.win('none');
  assert.deepEqual([dock(), t.room()], [false, [0, 0, 0, 0]], '원래의 떠 있는 창으로');
  // 내가 멈춰 둔 영상은 저절로 틀지 않는다
  pl.st = 2; pl.calls.length = 0;
  await t.win('all'); assert.equal(t.away(), true, '화면을 통째로 덮는 도움말');
  await t.win('none');
  assert.deepEqual([t.away(), pl.calls], [false, []]);
  t.done();
});

test('영상 비키기(폰): 채팅을 치는 동안 키보드 위에 영상과 채팅이 같이 보인다. 자리가 없거나 그림방이면 멈추고 치운다', async () => {
  const t = await placed(402, 714, { mobile: true, kind: 'club' }), { panel, pl } = t, chat = new El('input');
  chat.id = 'chat-input';
  document.activeElement = chat; panel.onFocus();
  assert.deepEqual([document.body.classList.contains('tv-typing'), t.away()], [false, false], '키보드가 올라오기 전에는 그대로');
  Object.assign(window.visualViewport, { height: 380, offsetTop: 334 }); panel.onResize(); // 아이폰: 화면이 위로 밀려 올라간다
  assert.deepEqual([document.body.classList.contains('tv-typing'), t.at().top, panel.frame.style.height, t.vals['--tt-top'], t.vals['--tt-h']], [true, 334, '200px', 334, 380]);
  assert.ok(t.vals['--tt-h'] - t.vals['--dj-dock'] >= Y.CHAT_MIN_H, '그 아래에 채팅이 들어간다');
  assert.deepEqual([t.away(), pl.calls], [false, []], '끊기지 않는다');
  window.visualViewport.height = 293; panel.onResize();
  assert.deepEqual([t.away(), document.body.classList.contains('tv-typing'), document.body.classList.contains('dj-dock'), pl.calls], [true, false, false, ['pause']], '작은 폰');
  panel.tick();
  assert.deepEqual(pl.calls, ['pause'], '치워 둔 동안에는 지점을 맞추지도 틀지도 않는다');
  document.activeElement = document.body; Object.assign(window.visualViewport, { height: 714, offsetTop: 0 }); panel.onResize();
  assert.deepEqual([t.away(), pl.calls.at(-1)], [false, 'play'], '클럽 방송은 지금 나오는 지점부터');
  // 그림방: 그림판이 화면을 다 쓴다 (drawui.ts syncTyping)
  document.body.classList.add('in-draw'); document.activeElement = chat; panel.onFocus();
  assert.equal(t.away(), true);
  t.done();
});

test('영상 비키기: 치워 둔 사이에 온 영상은 다시 꺼낼 때 싣는다. 늦게 준비된 플레이어도 소리를 내지 않는다', async () => {
  const t = await placed(402, 714, { mobile: true }), { panel, pl } = t;
  await t.win('all'); pl.calls.length = 0;
  panel.set({ kind: 'own', v: B, at: Date.now(), u: 'x', n: '하마' });
  assert.deepEqual([pl.calls, pl.id], [[], A], '아직 싣지 않는다');
  await t.win('none');
  assert.deepEqual([pl.calls, pl.id], [[`load ${B}`], B]);
  // 치워 둔 채로 창이 새로 떴다: 플레이어를 만들지도 않는다
  await t.win('all'); panel.set(null); made.length = 0;
  panel.set({ kind: 'club', v: C, at: Date.now() - 9000, u: 'x', n: '하마' }); await settle(2);
  assert.deepEqual([panel.shown, made.length], [true, 0]);
  await t.win('none'); await settle(2);
  assert.deepEqual([made.length, made[0].opt.videoId, made[0].opt.playerVars.start], [1, C, 9]);
  // 만드는 사이에 치워졌다
  await t.win('all'); made[0].fire('onReady'); made[0].st = 1; made[0].fire('onStateChange', 1);
  assert.ok(made[0].calls.length && made[0].calls.every((c) => c === 'pause'), made[0].calls.join());
  await t.win('none');
  assert.equal(made[0].calls.at(-1), 'play');
  t.done();
});

test('영상 비키기: 아이폰의 전체 화면은 창이 뜨면 원래 모양으로. 브라우저가 준 전체 화면은 창이 덮지 않으므로 그대로', async () => {
  const t = await placed(402, 714, { mobile: true }), { panel } = t;
  panel.setMode('max'); assert.equal(panel.root.classList.contains('max'), true);
  await t.win('window');
  assert.deepEqual([panel.mode, panel.root.classList.contains('dock'), t.room()], ['normal', true, [0, 251, 0, 0]]);
  await t.win('none');
  // 전체 화면이 되는 브라우저인데 그 순간 거절했다 (누른 것으로 치지 않았거나 막혀 있다): 아이폰과 같은 길로 간다
  await t.win('none'); document.fullscreenEnabled = true;
  for (const answer of [async () => { throw new Error('refused'); }, () => new Promise(() => {})]) { // 거절하거나, 아무 답이 없거나
    await t.win('none'); panel.root.requestFullscreen = answer;
    panel.setMode('max'); await settle();
    assert.equal(panel.mode, 'max', '창이 없으면 페이지를 채운 채로 둔다');
    panel.maxAt -= 1100;
    await t.win('window');
    assert.notEqual(panel.mode, 'max', '창이 영상 뒤에 숨지 않게 돌아간다');
  }
  await t.win('none'); panel.root.requestFullscreen = async () => { document.fullscreenElement = panel.root; }; document.exitFullscreen = async () => { document.fullscreenElement = null; };
  panel.setMode('max'); panel.maxAt -= 1100; await t.win('window');
  assert.deepEqual([panel.mode, t.away()], ['max', false]);
  t.done(); document.fullscreenEnabled = false; document.fullscreenElement = null;
});

test('영상 비키기: 창·메뉴·알림이 유튜브 창의 자리를 본다', () => {
  const ui = read('../src/game/ui.ts'), css = read('../src/styles.css'), help = read('../src/game/helpui.ts'), world = read('../src/game/world.ts');
  assert.equal((ui.match(/tellWindows\(\);/g) || []).length, 4, '창을 열 때 · 닫을 때 · 모두 내릴 때 · 화면을 덮는 안내');
  assert.ok(ui.includes('const d = dodgeVideo({ x: left, y: top, w: r.width, h: r.height }, v, window.innerWidth, window.innerHeight);'), '메뉴');
  assert.equal((ui.match(/  belowVideo\((root|bannerEl, true)\);/g) || []).length, 3, '알림 · 내 소식 한 줄 · 가운데 배너');
  assert.ok(css.includes('padding: calc(12px + var(--tv-top, 0px)) calc(12px + var(--tv-right, 0px)) calc(12px + var(--tv-bottom, 0px)) calc(12px + var(--tv-left, 0px));'));
  assert.ok(css.includes('max-height: min(90vh, 100%)') && css.includes('body.tv-room .modal.board { height: 100%; }'), '비킨 자리보다 높은 창은 안에서 스크롤한다');
  assert.ok(help.indexOf('coverScreen(true);') < help.indexOf('const found:') && help.includes('coverScreen(false); }'), '버튼 자리를 재기 전에 치운다');
  assert.ok(world.includes('this.offWindows = onWindows(() => this.djPanel?.windowsChanged());') && world.includes('this.offWindows?.(); this.offWindows = null; this.djPanel?.close();'));
});

// ---------- 같이 보는 사람들 (2026-12-28 건의) ----------
test('같이 보는 사람: 클럽 방송 · 다른 사람 영상을 보는 사람의 닉네임이 서로의 창에 나온다. 나만 보고 있으면 안 나온다', async () => {
  reset();
  const f = field(), a = await person('a', f, 2, 2), b = await person('b', f, 4, 2), c = await person('c', f, 6, 2), d = await person('d', f, 8, 2);
  for (const w of [a, b, c]) w.syncTv();
  d.setTvOff(true); await settle();
  assert.deepEqual([a, b, c].map((w) => pres(w.uid).tw), ['club', 'club', 'club']);
  assert.equal(pres('d').tw, undefined, '유튜브 화면을 꺼 두었다');
  assert.deepEqual([a.phone.mates(), b.phone.mates()], [['b', 'c'], ['a', 'c']]);
  // a 가 따로 보고 b 가 따라 본다
  await a.phone.watch(A); await settle();
  b.phone.follow('a'); await settle();
  assert.deepEqual([pres('a').tw, pres('b').tw, pres('c').tw], [undefined, 'a', 'club']);
  assert.deepEqual([a.phone.mates(), b.phone.mates(), c.phone.mates()], [['b'], ['a'], []]);
  c.phone.follow('a'); await settle();
  assert.deepEqual([a.phone.mates(), b.phone.mates(), c.phone.mates()], [['b', 'c'], ['a', 'c'], ['a', 'b']], '다른 사람 영상이면 튼 사람이 맨 앞');
  const n = DB.writes.length;
  a.phone.progress(false, 30); await settle();
  assert.ok(DB.writes.slice(n).every((w) => !Object.keys(w).some((k) => k.endsWith('/tw'))), '멈추고 넘길 때는 다시 보내지 않는다');
  assert.equal(b.net.currentState().tw, 'a', '접속 표시를 통째로 다시 쓸 때도 싣는다');
  a.phone.setAlone(true); await settle();
  assert.deepEqual(a.phone.mates().length <= 2, true);
  c.setTvOff(true); await settle();
  assert.deepEqual([pres('c').tw, a.phone.mates()], [undefined, ['b']], '끄면 빠진다');
  assert.equal(Y.tvWith({}), ''); assert.equal(Y.tvWith('x'.repeat(200)), '', '모양이 이상한 값은 없는 것으로 본다');
});

test('유튜브 창의 "같이 보는 사람" 줄: 몇 명인지와 닉네임. 아무도 없으면 줄도 없다. 누르면 다 펴진다', async () => {
  const { panel } = open();
  let who = [];
  panel.host.mates = () => who;
  await show(panel, { kind: 'club', v: A, at: Date.now(), u: 'dj', n: '디제이' });
  assert.deepEqual([panel.who.textContent, panel.who.style.display], ['', undefined]);
  who = ['하마', '펭귄']; panel.tick();
  assert.deepEqual([panel.who.textContent, panel.who.style.display], ['👥 같이 보는 사람 2명 · 하마, 펭귄', '']);
  panel.who.onclick(); assert.equal(panel.who.classList.contains('open'), true);
  who = []; panel.tick();
  assert.deepEqual([panel.who.textContent, panel.who.style.display], ['', 'none']);
});

// ---------- 마와폰 창의 따로 보기 탭 ----------
const all = (x) => (x instanceof El ? [x, ...x.children.flatMap(all)] : []);
test('마와폰 창, 따로 보기: 예약 목록 · 우선 예약 · 취소 · 넘기기가 다 같이 보기와 같은 모양이다', async () => {
  reset();
  open();
  const w = await person('a', field(), 2, 2);
  let closed = 0;
  openPhone(w, 'own', () => { closed++; });
  const texts = () => all(document.body).map((x) => x.text).filter(Boolean);
  const btn = (label, n = 0) => all(document.body).filter((x) => x.tag === 'button' && x.text === label)[n];
  const press = async (label, n) => { btn(label, n).onclick(); await settle(); };
  const input = all(document.body).find((x) => x.tag === 'input');
  const put = async (v, label) => { input.value = v; await press(label); };
  const main = () => ['바로 보기', '⚡ 우선 예약', '예약'].filter((t) => btn(t).className.includes('primary'));
  assert.ok(texts().includes('예약 목록 (0/20)') && texts().includes('예약된 영상이 없어요.') && texts().includes('따로 보고 있는 영상이 없어요.'));
  assert.deepEqual(main(), ['바로 보기'], '따로 보는 것이 없으면 바로 보기가 눈에 띈다');
  await put('유튜브 아님', '예약');
  assert.deepEqual([w.said.at(-1), input.value], ['유튜브 링크가 아니에요. 영상 주소를 붙여 넣어 주세요.', '유튜브 아님'], '틀린 링크는 지우지 않는다');
  await put(A, '예약');
  assert.deepEqual([w.said.at(-1), input.value, closed, main()], ['📺 예약했습니다. 보고 있는 영상이 없어서 맨 앞부터 바로 나와요.', '', 0, ['예약']], '창은 그대로 두고 이어서 더 넣는다');
  assert.ok(texts().includes(`▶ ${TITLE[A]}`) && !btn('넘기기'), '예약이 없으면 넘길 것도 없다');
  input.value = B; for (const f of input.on.keydown) f({ key: 'Enter', stopPropagation() {} }); await settle(); // 보는 중의 Enter 는 예약이다
  assert.deepEqual([w.said.at(-1), w.phone.own.v, ids(w)], ['📺 예약했습니다.', A, [B]]);
  await put(C, '⚡ 우선 예약');
  assert.deepEqual(texts().filter((t) => /^\d\. /.test(t)), [`1. ⚡ 유튜브 영상 (${C})`, `2. ${TITLE[B]}`]);
  assert.ok(texts().includes('예약 목록 (2/20)'));
  await press('취소', 0);
  assert.deepEqual([w.said.at(-1), ids(w)], ['📺 예약을 취소했습니다.', [B]]);
  await press('넘기기');
  assert.deepEqual([w.said.at(-1), w.phone.own.v, ids(w), closed], ['📺 다음 영상으로 넘겼습니다.', B, [], 0]);
  await put(C, '예약'); await press('그만 보기');
  assert.deepEqual([w.phone.mode, ids(w), main()], ['club', [C], ['바로 보기']]);
  await press('예약한 영상 보기');
  assert.deepEqual([w.phone.own.v, ids(w), closed], [C, [], 1], '보기 시작하면 창을 닫는다');
});

test('마와폰: 새로 넣은 규칙이 없다 (접속 표시의 표시용 칸)', () => {
  assert.ok(!read('../database.rules.json').includes('"yt"'));
  const club = JSON.parse(read('../database.rules.json')).rules.club;
  assert.ok(club.q.$k['.write'].includes('/own/mawaphone'), '예약은 전처럼 마와폰이 있으면 어디서나');
});
