// 그림 퀴즈 시험 (src/shared/draw.ts, src/shared/drawwords.ts, src/game/draw.ts DrawMgr). 실행: node --test tests/draw.test.mjs
// 제시어 뽑기·맞히는 글 견주기·그리는 순서·획 압축, 그리고 진행기(Firebase 를 가짜로 바꿔 돌린다): 그리는 사람의 판정, 시간 끝, 다음 차례, 보상
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

globalThis.window = globalThis;
globalThis.__fb = { updates: [], sets: [], removes: [], now: 1_800_000_000_000, gets: {}, keys: 0 };
const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
const STUBS = {
  'firebase/database': `
    const F = globalThis.__fb;
    export const ref = (_db, path) => ({ path: path ?? '' });
    export const update = async (_r, v) => { if (F.fail) throw new Error('denied'); F.updates.push(v); };
    export const set = async (r, v) => { if (F.fail) throw new Error('denied'); F.sets.push([r.path, v]); if (r.path === 'draw/sec') F.gets['draw/sec'] = F.sec; };
    export const remove = async (r) => { F.removes.push(r.path); };
    export const get = async (r) => ({ val: () => F.gets[r.path] ?? null, exists: () => F.gets[r.path] != null });
    export const push = (r) => ({ key: 'k' + (++F.keys), path: r.path });
    export const onValue = () => () => {};
    export const onChildAdded = () => () => {};
    export const onDisconnect = () => ({ remove: async () => {}, cancel: async () => {} });
    export const increment = (n) => ({ inc: n });
    export const serverTimestamp = () => '__ts';`,
  '../firebase/app': 'export const db = {};',
  '../firebase/db': 'export const serverNow = () => globalThis.__fb.now; export const onNewChild = () => () => {};',
  './audio': 'export const sfx = () => {};',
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

const D = await import('../src/shared/draw.ts');
const { DRAW_WORDS } = await import('../src/shared/drawwords.ts');
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('제시어 목록: 300개 안팎, 겹치는 낱말 없음, 빈칸 없는 1~6글자', () => {
  assert.ok(DRAW_WORDS.length >= 280 && DRAW_WORDS.length <= 500, String(DRAW_WORDS.length));
  const seen = new Map();
  for (const w of DRAW_WORDS) {
    const k = D.normGuess(w);
    assert.ok(!seen.has(k), `겹침: ${w}`);
    seen.set(k, 1);
    assert.ok(D.wordLen(w) >= 1 && D.wordLen(w) <= 6 && !/\s/.test(w), w);
    assert.ok(/^[가-힣]+$/.test(w), `한글 낱말만: ${w}`);
  }
});

test('제시어 뽑기: 숨은 시각에서 번호가 나오고, 고르게 퍼지며, 1밀리초만 달라도 다른 낱말이 된다', () => {
  const N = DRAW_WORDS.length;
  assert.equal(D.wordIndex(1_800_000_000_000, N), D.wordIndex(1_800_000_000_000, N));
  assert.equal(D.wordIndex(0, 0), -1);
  assert.equal(D.wordIndex(NaN, N), -1);
  const hit = new Array(N).fill(0);
  let same = 0;
  for (let i = 0; i < 60000; i++) {
    const t = 1_800_000_000_000 + i * 7919 + (i % 13);
    const a = D.wordIndex(t, N);
    assert.ok(Number.isInteger(a) && a >= 0 && a < N);
    hit[a]++;
    if (D.wordIndex(t + 1, N) === a) same++;
  }
  assert.ok(hit.every((h) => h > 0), '안 나오는 낱말이 없다');
  assert.ok(Math.max(...hit) < (60000 / N) * 2, `한 낱말에 몰리지 않는다 (최대 ${Math.max(...hit)})`);
  assert.equal(same, 0, '이웃한 시각은 다른 낱말');
});

test('맞히는 글: 빈칸·대소문자를 무시하고, 목록에 없는 글은 -1', () => {
  const i = DRAW_WORDS.indexOf('붕어빵');
  assert.ok(i >= 0);
  assert.equal(D.guessIndex('붕어빵', DRAW_WORDS), i);
  assert.equal(D.guessIndex(' 붕어 빵 ', DRAW_WORDS), i);
  assert.equal(D.guessIndex('붕어빵!', DRAW_WORDS), -1);
  assert.equal(D.guessIndex('잉어빵', DRAW_WORDS), -1);
  assert.equal(D.guessIndex('   ', DRAW_WORDS), -1);
  assert.equal(D.guessIndex('ABC', ['abc']), 0);
  assert.equal(D.wordLen('붕어빵'), 3);
});

test('순서·순위: 먼저 참가한 사람부터 그리고, 나간 사람의 차례는 건너뛴다', () => {
  const p = { c: { n: '다', a: 'm01', s: 0, j: 30 }, a: { n: '가', a: 'm01', s: 2, j: 10 }, b: { n: '나', a: 'm01', s: 2, j: 20 } };
  assert.deepEqual(D.drawOrder(p), ['a', 'b', 'c']);
  const many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => ['u' + String(i).padStart(2, '0'), { n: 'x', a: 'm01', s: 0, j: i }]));
  assert.equal(D.drawOrder(many).length, D.DRAW_MAX, '그리는 사람은 여덟 명까지');
  const g = { n: 1, tot: 3, ord: ['a', 'b', 'c'] };
  assert.equal(D.nextTurn(g, () => true), 2);
  assert.equal(D.nextTurn(g, (u) => u !== 'b'), 3, '나간 사람은 건너뛴다');
  assert.equal(D.nextTurn({ ...g, n: 3 }, () => true), 0, '마지막 차례 뒤에는 끝');
  assert.equal(D.nextTurn(g, (u) => u === 'a'), 0, '남은 사람이 없으면 끝');
  assert.deepEqual(D.orderOf({ ord: { 0: 'a', 1: 'b', 2: 'c' } }), ['a', 'b', 'c'], 'DB 는 배열을 번호 칸으로 돌려준다');
  assert.deepEqual(D.drawRank(p).map((r) => r.uid), ['a', 'b', 'c'], '점수 같으면 먼저 참가한 순');
  assert.deepEqual(D.drawTops(p), ['a', 'b'], '동점 1등은 여럿');
  assert.deepEqual(D.drawTops({ a: { n: '가', a: 'm01', s: 0, j: 1 } }), [], '0점은 1등이 아니다');
  assert.equal(D.turnLeft({ at: 1000 }, 1000 + 30000), D.DRAW_TURN_MS - 30000);
  assert.equal(D.turnLeft({ at: 1000 }, 1000 + 999999), 0);
});

test('획: 줄로 싸고 풀면 같은 점이 나오고, 틀린 모양은 버린다', () => {
  const pts = [0, 0, 479, 359, 12, 345, 240, 180];
  const s = D.encodeSeg(37, 3, 2, pts);
  assert.equal(s.length, 5 + 4 * 4);
  assert.deepEqual(D.decodeOp(s), { k: 'p', id: 37, c: 3, w: 2, pts });
  assert.deepEqual(D.decodeOp('u'), { k: 'u' });
  assert.deepEqual(D.decodeOp('x'), { k: 'x' });
  // 판 밖의 점은 가장자리로 당긴다
  assert.deepEqual(D.decodeOp(D.encodeSeg(1, 0, 0, [9999, -5])).pts, [479, 0]);
  // 지우개
  assert.equal(D.decodeOp(D.encodeSeg(1, D.DRAW_ERASER, 1, [1, 1])).c, D.DRAW_ERASER);
  assert.equal(D.strokeColor(D.DRAW_ERASER), D.DRAW_PAPER);
  assert.ok(D.strokeWidth(D.DRAW_ERASER, 1) > D.strokeWidth(0, 1), '지우개는 펜보다 굵다');
  // 한 줄에 싣는 점의 한도: 규칙이 받는 길이 안이다
  const long = D.encodeSeg(1, 0, 0, Array.from({ length: 400 }, (_, i) => i % 300));
  assert.ok(long.length <= D.SEG_MAX_LEN, String(long.length));
  assert.equal(D.decodeOp(long).pts.length, D.SEG_MAX_PTS * 2);
  for (const bad of ['', 'p', 'p01', 'p0100', 'p0190' + '0000', 'p0103' + '0000', 'p0100' + 'zz00', 'p0100' + '00zz', 'q01000000', 'p0100000', 'P01000000', 'p01 0 0000', 42, null, 'x'.repeat(500)]) {
    assert.equal(D.decodeOp(bad), null, String(bad).slice(0, 20));
  }
});

test('획: 되돌리기는 마지막 획의 줄을 전부 빼고, 전체 지우기는 비운다', () => {
  const seg = (id, x) => ({ k: 'p', id, c: 0, w: 0, pts: [x, x] });
  assert.deepEqual(D.liveOps([seg(1, 1), seg(1, 2), seg(2, 3), { k: 'u' }]).map((o) => o.pts[0]), [1, 2]);
  assert.deepEqual(D.liveOps([seg(1, 1), seg(2, 3), seg(2, 4), { k: 'u' }, { k: 'u' }]), []);
  assert.deepEqual(D.liveOps([{ k: 'u' }]), []);
  assert.deepEqual(D.liveOps([seg(1, 1), { k: 'x' }, seg(2, 5)]).map((o) => o.pts[0]), [5]);
});

test('규칙의 숫자가 화면의 숫자와 같다 (차례 80초 · 채팅 1.5초 · 점수 2·1 · 획 400자 · 채팅 60자)', () => {
  const rules = read('../database.rules.json');
  const i = rules.indexOf('"draw": {');
  assert.ok(i > 0, 'draw 블록이 있다');
  const blk = rules.slice(i, rules.indexOf('"club": {', i) > 0 ? rules.indexOf('"club": {', i) : i + 9000);
  assert.ok(blk.includes(`+ ${D.DRAW_TURN_MS}`), '차례 시간');
  assert.ok(blk.includes(`now - ${D.DRAW_GUESS_GAP_MS}`), '채팅 간격');
  assert.ok(blk.includes(`data.val() + ${D.DRAW_PTS_GUESS}`) && blk.includes(`data.val() + ${D.DRAW_PTS_DRAW}`), '점수');
  assert.ok(blk.includes(`length <= ${D.SEG_MAX_LEN}`), '획 길이');
  assert.ok(blk.includes(`length <= ${D.DRAW_CHAT_MAX}`), '채팅 길이');
  assert.ok(blk.includes(`+ ${D.DRAW_STALL_MS}`), '멈춘 판 정리');
  assert.ok(blk.includes(`rooms/${D.DRAW_ROOM}/members/`), '방 이름');
  assert.ok(blk.includes(`'${D.DRAW_NOBODY}'`), '맞힌 사람 없음 표시');
  assert.ok(blk.includes(`newData.child('tot').val() >= ${D.DRAW_MIN} && newData.child('tot').val() <= ${D.DRAW_MAX}`), '판의 차례 수: 세 명부터 여덟 명까지');
  // 화면이 기다리는 시간은 규칙이 받는 시간보다 길다 (시계가 조금 달라도 거부되지 않게)
  assert.ok(blk.includes('+ 3000') && D.DRAW_RESULT_MS > 3000);
  assert.ok(blk.includes('+ 8000') && D.DRAW_END_MS > 8000);
});

// ---------- 진행기 (Firebase 를 가짜로 바꿔 돌린다) ----------
const { DrawMgr } = await import('../src/game/draw.ts');
const FB = globalThis.__fb;
const P = (n, j, s = 0) => ({ n, a: 'm01', s, j });
function setup(me = 'me') {
  FB.updates.length = 0; FB.sets.length = 0; FB.removes.length = 0; FB.gets = {}; FB.fail = false; FB.now += 1_000_000;
  const earned = [], logs = [], toasts = [];
  const w = {
    uid: me, profile: { nick: '나', avatar: 'm01' }, wallet: { earn: async (n) => { earned.push(n); return true; } },
    events: { emit: (_k, e) => logs.push(e) }, nickOf: (u) => u, setBubble: () => {}, toast: (m) => toasts.push(m),
  };
  const mgr = new DrawMgr(w);
  mgr.players = { me: P('나', 1), a: P('가', 2), b: P('나라', 3) };
  mgr.jitter = 1000;
  return { mgr, earned, logs, toasts };
}
const game = (over = {}) => ({ id: 'G1', st: 'play', n: 1, tot: 3, d: 'me', at: FB.now, ord: ['me', 'a', 'b'], ...over });
const flat = () => Object.assign({}, ...FB.updates);
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const tickAll = async (mgr) => { await mgr.tick(); await settle(); };

test('진행: 그리는 사람은 숨은 칸에 서버 시각을 적어 제시어를 정하고, 글자 수만 알린다', async () => {
  const { mgr } = setup();
  FB.sec = 1_800_000_123_456;
  mgr.onGame(game());
  assert.equal(mgr.myWord(), null, '아직 제시어를 모른다');
  await tickAll(mgr);
  assert.deepEqual(FB.sets.map((s) => s[0]), ['draw/sec'], '숨은 칸에 한 번 적는다');
  const word = DRAW_WORDS[D.wordIndex(FB.sec, DRAW_WORDS.length)];
  assert.equal(mgr.myWord(), word);
  assert.deepEqual(FB.updates, [{ 'draw/o/g/len': D.wordLen(word) }], '글자 수만 판에 적는다 (제시어는 어디에도 적지 않는다)');
  assert.ok(!JSON.stringify(FB.updates).includes(word));
  // 새로고침한 그리는 사람: 숨은 칸이 이미 있으면 다시 적지 않고 그대로 읽는다
  const again = setup(); FB.gets['draw/sec'] = FB.sec;
  again.mgr.onGame(game({ len: D.wordLen(word) }));
  await tickAll(again.mgr);
  assert.equal(FB.sets.length, 0);
  assert.equal(again.mgr.myWord(), word);
  assert.equal(FB.updates.length, 0, '글자 수가 이미 맞으면 다시 쓰지 않는다');
});

test('진행: 그리는 사람의 화면이 판정한다 (제시어와 같은 글을 처음 쓴 참가자. 나·구경꾼·틀린 글은 아니다)', async () => {
  const { mgr } = setup();
  FB.sec = 1_800_000_222_222;
  mgr.onGame(game());
  await tickAll(mgr);
  const idx = D.wordIndex(FB.sec, DRAW_WORDS.length);
  FB.updates.length = 0;
  mgr.onChat('c1', { u: 'a', n: '가', t: '틀린 글', i: -1, ts: FB.now });
  mgr.onChat('c2', { u: 'me', n: '나', t: DRAW_WORDS[idx], i: idx, ts: FB.now });
  mgr.onChat('c3', { u: 'zz', n: '구경꾼', t: DRAW_WORDS[idx], i: idx, ts: FB.now });
  assert.equal(FB.updates.length, 0);
  mgr.onChat('c4', { u: 'a', n: '가', t: DRAW_WORDS[idx], i: idx, ts: FB.now });
  await settle();
  const u = flat();
  assert.equal(u['draw/o/g/win'].u, 'a');
  assert.equal(u['draw/o/g/win'].k, 'c4', '어느 글로 맞혔는지 적는다 (규칙이 그 글을 확인한다)');
  assert.deepEqual(u['draw/o/p/a/s'], { inc: D.DRAW_PTS_GUESS });
  assert.deepEqual(u['draw/o/p/me/s'], { inc: D.DRAW_PTS_DRAW });
  // 맞히는 사람의 화면은 판정하지 않는다
  const g2 = setup('a'); g2.mgr.onGame(game());
  g2.mgr.onChat('c5', { u: 'b', n: '나라', t: 'x', i: 3, ts: FB.now });
  assert.equal(FB.updates.length, 0);
});

test('진행: 코인은 서버가 받아들인 결과에만 준다 (한 번만. 내 쓰기가 거부되면 받지 않는다)', async () => {
  // 맞힌 사람
  let s = setup('a');
  FB.gets['draw/sec'] = 1_800_000_333_333;
  s.mgr.onGame(game({ win: { u: 'a', k: 'c1', at: FB.now } }));
  s.mgr.onGame(game({ win: { u: 'a', k: 'c1', at: FB.now + 37 } })); // 같은 결과가 시각만 달라 또 온다 (내가 쓴 서버 시각은 두 번 온다)
  await settle();
  assert.deepEqual(s.earned, [D.DRAW_COIN_GUESS]);
  assert.equal(s.mgr.revealed(), DRAW_WORDS[D.wordIndex(1_800_000_333_333, DRAW_WORDS.length)], '끝난 차례의 정답은 모두가 읽는다');
  // 그린 사람
  s = setup('me'); FB.gets['draw/sec'] = 1_800_000_333_333;
  s.mgr.onGame(game({ win: { u: 'a', k: 'c1', at: FB.now } }));
  assert.deepEqual(s.earned, [D.DRAW_COIN_DRAW]);
  // 맞힌 사람이 없으면 아무도 받지 않는다
  s = setup('me'); s.mgr.onGame(game({ win: { u: D.DRAW_NOBODY, at: FB.now } }));
  assert.deepEqual(s.earned, []);
  // 내 쓰기가 진행 중일 때 화면에 먼저 비친 결과로는 주지 않는다: 거부되면 되돌아온다
  s = setup('me'); FB.sec = 1_800_000_444_444;
  s.mgr.onGame(game()); await tickAll(s.mgr);
  const idx = D.wordIndex(FB.sec, DRAW_WORDS.length);
  FB.fail = true;
  s.mgr.onChat('c9', { u: 'a', n: '가', t: 'x', i: idx, ts: FB.now });
  s.mgr.onGame(game({ len: 1, win: { u: 'a', k: 'c9', at: FB.now } })); // 내 쓰기가 화면에 먼저 반영됐다
  assert.deepEqual(s.earned, [], '쓰기가 끝나기 전에는 주지 않는다');
  s.mgr.onGame(game({ len: 1 }));                                       // 서버가 거부해 되돌아왔다
  await settle();
  assert.deepEqual(s.earned, [], '거부된 결과로는 받지 않는다');
});

test('진행: 시간 끝은 그리는 사람이 먼저, 남은 사람은 조금 기다렸다가. 참가하지 않은 사람은 맡지 않는다', async () => {
  let s = setup('me'); FB.sec = 1; s.mgr.onGame(game()); await tickAll(s.mgr); FB.updates.length = 0;
  FB.now += D.DRAW_TURN_MS - 100; await tickAll(s.mgr);
  assert.equal(FB.updates.length, 0, '시간이 남았다');
  FB.now += 200; await tickAll(s.mgr);
  assert.equal(flat()['draw/o/g/win'].u, D.DRAW_NOBODY);
  // 맞히는 사람: 그리는 사람에게 먼저 기회를 준다
  s = setup('a'); s.mgr.onGame(game());
  FB.now += D.DRAW_TURN_MS + 500; await tickAll(s.mgr);
  assert.equal(FB.updates.length, 0);
  FB.now += 2000; await tickAll(s.mgr);
  assert.equal(flat()['draw/o/g/win'].u, D.DRAW_NOBODY);
  // 참가하지 않은 사람은 진행을 맡지 않는다
  s = setup('zz'); s.mgr.onGame(game());
  FB.now += D.DRAW_TURN_MS + 60000; await tickAll(s.mgr);
  assert.equal(FB.updates.length, 0);
});

test('진행: 결과를 보여 준 뒤 다음 차례로 (다음에 그릴 사람이 먼저 나선다), 마지막이면 끝, 끝난 뒤 정리', async () => {
  // 다음에 그릴 사람(a)
  let s = setup('a'); s.mgr.onGame(game({ win: { u: D.DRAW_NOBODY, at: FB.now } })); FB.updates.length = 0;
  FB.now += D.DRAW_RESULT_MS - 100; await tickAll(s.mgr);
  assert.equal(FB.updates.length, 0);
  FB.now += 200; await tickAll(s.mgr);
  let u = flat();
  assert.equal(u['draw/o/g/n'], 2); assert.equal(u['draw/o/g/d'], 'a');
  assert.equal(u['draw/o/g/win'], null); assert.equal(u['draw/o/g/len'], null);
  assert.equal(u['draw/o/s'], null, '획을 비운다'); assert.equal(u['draw/sec'], null, '숨은 칸을 비운다 (다음 사람이 앞 차례의 제시어를 물려받지 않게)');
  // 다른 사람(b)은 조금 기다린다
  s = setup('b'); s.mgr.onGame(game({ win: { u: D.DRAW_NOBODY, at: FB.now } })); FB.updates.length = 0;
  FB.now += D.DRAW_RESULT_MS + 200; await tickAll(s.mgr);
  assert.equal(FB.updates.length, 0);
  // 다음 사람이 나갔으면 그 다음 사람 차례
  s = setup('b'); delete s.mgr.players.a; s.mgr.onGame(game({ win: { u: D.DRAW_NOBODY, at: FB.now } })); FB.updates.length = 0;
  FB.now += D.DRAW_RESULT_MS + 200; await tickAll(s.mgr);
  assert.equal(flat()['draw/o/g/n'], 3); assert.equal(flat()['draw/o/g/d'], 'b');
  // 마지막 차례 뒤에는 끝
  s = setup('b'); s.mgr.onGame(game({ n: 3, d: 'b', win: { u: 'a', k: 'c', at: FB.now } })); FB.updates.length = 0;
  FB.now += D.DRAW_RESULT_MS + 200; await tickAll(s.mgr);
  u = flat();
  assert.equal(u['draw/o/g/st'], 'end'); assert.ok('draw/o/g/end' in u);
  // 끝난 뒤 순위를 보여 주고 정리한다
  s = setup('b'); s.mgr.onGame(game({ st: 'end', n: 3, d: 'b', end: FB.now, win: { u: 'a', at: FB.now } })); FB.updates.length = 0;
  FB.now += D.DRAW_END_MS + 200; await tickAll(s.mgr);
  assert.deepEqual(flat(), { 'draw/o/g': null, 'draw/o/s': null, 'draw/o/c': null, 'draw/sec': null });
});

test('진행: 판이 끝나면 1등이 보너스를 받는다 (동점이면 모두, 0점이면 아무도. 한 번만)', () => {
  const scored = () => ({ me: P('나', 1, 4), a: P('가', 2, 4), b: P('나라', 3, 1) });
  let s = setup('me'); s.mgr.players = scored();
  const end = game({ st: 'end', n: 3, d: 'b', end: FB.now, win: { u: D.DRAW_NOBODY, at: FB.now } });
  s.mgr.did.add('win:G1:3');
  s.mgr.onGame(end); s.mgr.onGame({ ...end, end: FB.now + 20 });
  assert.deepEqual(s.earned, [D.DRAW_COIN_TOP]);
  s = setup('b'); s.mgr.players = scored(); s.mgr.did.add('win:G1:3'); s.mgr.onGame(end);
  assert.deepEqual(s.earned, []);
  s = setup('me'); s.mgr.did.add('win:G1:3'); s.mgr.onGame(end);
  assert.deepEqual(s.earned, [], '점수를 낸 사람이 없는 판');
});

test('진행: 시작은 참가자 셋부터, 참가한 순서로 그린다. 점수·획·방 채팅·숨은 칸을 같이 비운다', async () => {
  let s = setup('me'); delete s.mgr.players.b;
  assert.equal(s.mgr.canStart(), false);
  await s.mgr.start();
  assert.equal(FB.updates.length, 0);
  s = setup('me');
  assert.equal(s.mgr.canStart(), true);
  await s.mgr.start();
  const u = flat(), g = u['draw/o/g'];
  assert.deepEqual([g.st, g.n, g.tot, g.d, g.ord], ['play', 1, 3, 'me', ['me', 'a', 'b']]);
  assert.ok(typeof g.id === 'string' && g.id.length > 0);
  assert.deepEqual([u['draw/o/s'], u['draw/o/c'], u['draw/sec']], [null, null, null]);
  assert.deepEqual([u['draw/o/p/me/s'], u['draw/o/p/a/s'], u['draw/o/p/b/s']], [0, 0, 0]);
});

test('방 채팅: 그리는 동안에는 못 치고, 1.5초에 한 번, 글이 가리키는 제시어 번호와 채팅 간격 칸·관리자 기록을 같이 싣는다', async () => {
  let s = setup('me'); FB.sec = 5; s.mgr.onGame(game()); await tickAll(s.mgr);
  assert.equal(typeof s.mgr.chatUpdate('안녕', 'L1'), 'string', '그리는 사람은 제 차례에 채팅을 못 친다');
  s = setup('a'); s.mgr.onGame(game());
  const idx = DRAW_WORDS.indexOf('고양이');
  const u = s.mgr.chatUpdate(' 고양 이 ', 'L2');
  const key = Object.keys(u).find((k) => k.startsWith('draw/o/c/'));
  assert.deepEqual([u[key].u, u[key].t, u[key].i, u[key].ts], ['a', ' 고양 이 ', idx, '__ts']);
  assert.equal(u['users/a/lastMsg'], '__ts');
  assert.deepEqual([u['logs/chat/L2'].c, u['logs/chat/L2'].t], ['dr', ' 고양 이 ']);
  assert.equal(typeof s.mgr.chatUpdate('또', 'L3'), 'string', '너무 빠르다');
  FB.now += D.DRAW_GUESS_GAP_MS + 10;
  assert.equal(typeof s.mgr.chatUpdate('또', 'L3'), 'object');
  FB.now += D.DRAW_GUESS_GAP_MS + 10;
  const long = s.mgr.chatUpdate('가'.repeat(200), 'L5');
  assert.equal(long[Object.keys(long).find((k) => k.startsWith('draw/o/c/'))].t.length, D.DRAW_CHAT_MAX);
});

test('그리기: 내가 보낸 획은 돌아와도 다시 긋지 않고, 남의 획은 받아 긋는다. 차례가 바뀌면 그림판을 비운다', async () => {
  const s = setup('me'); FB.sec = 9; s.mgr.onGame(game()); await tickAll(s.mgr); FB.sets.length = 0;
  const seen = []; s.mgr.onOps((op) => seen.push(op));
  const id = s.mgr.newStroke();
  s.mgr.seg(id, 2, 1, [10, 10, 20, 20]);
  assert.equal(FB.sets.length, 1);
  const [path, val] = FB.sets[0];
  assert.ok(path.startsWith('draw/o/s/'));
  assert.deepEqual(D.decodeOp(val), { k: 'p', id, c: 2, w: 1, pts: [10, 10, 20, 20] });
  s.mgr.onStroke(path.split('/').pop(), val);
  assert.equal(s.mgr.ops.length, 1, '내 획이 돌아왔다: 또 넣지 않는다');
  s.mgr.onStroke('other', D.encodeSeg(7, 0, 0, [1, 1, 2, 2]));
  s.mgr.onStroke('junk', 'zzz');
  assert.equal(s.mgr.ops.length, 2);
  s.mgr.undo();
  assert.equal(seen.at(-1), null, '되돌리기는 처음부터 다시 그린다');
  assert.equal(D.liveOps(s.mgr.ops).length, 1);
  s.mgr.onGame(game({ n: 2, d: 'a' }));
  assert.equal(s.mgr.ops.length, 0);
  // 그리는 사람이 아니면 획을 보내지 않는다
  FB.sets.length = 0; s.mgr.seg(1, 0, 0, [1, 1]); s.mgr.undo(); s.mgr.wipe();
  assert.equal(FB.sets.length, 0);
});

test('연결: 그림방 안의 채팅은 방 채팅으로 가고(공개 채팅에 새지 않는다), 판은 접지 않으며, 나갈 때 닫는다', () => {
  const chat = read('../src/game/chat.ts'), world = read('../src/game/world.ts'), map = read('../src/game/map.ts');
  assert.ok(chat.includes("const room = channel === 'near' ? this.roomChat(text, logKey) : null;"));
  assert.ok(chat.indexOf('if (room) {') < chat.indexOf("push(ref(db, 'chat/public'))"), '공개 채팅보다 먼저 가른다');
  assert.ok(world.includes('this.me.roomId === DRAW_ROOM && this.draw.active ? this.draw.chatUpdate(text, logKey) : null'));
  assert.ok(world.includes('room === DRAW_ROOM ? this.drawPanel'));
  assert.ok(world.includes('this.drawPanel.hide();'), '게임에서 나갈 때 판을 닫는다 (구독·참가를 거둔다)');
  assert.ok(map.includes(`id: '${D.DRAW_ROOM}', kind: 'casino'`));
});
