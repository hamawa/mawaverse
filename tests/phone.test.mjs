// 마와폰: 따로 보기 · 다른 사람 영상 같이 보기 (2026-12-23, v107).
// 앞쪽은 진짜 게임 화면 둘을 메모리 데이터베이스에 붙여서(world-lib.mjs) 한 사람이 틀고 한 사람이 같이 보는 흐름을 본다. 뒤쪽은 유튜브 창(djui.ts DjPanel)에 가짜 플레이어를 끼운다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DB, enter, field, pres, reset, settle } from './world-lib.mjs';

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
