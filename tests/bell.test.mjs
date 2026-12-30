// 광장의 종 (src/game/bell.ts). 실행: node --test tests/bell.test.mjs
// 진짜 World 둘을 메모리 데이터베이스에 붙여, 한 사람이 친 종이 다른 사람의 화면에서도 울리는지 본다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DB, M, reset, field, enter as enterWorld, settle, pres } from './world-lib.mjs';
const { BELL_COOLDOWN_MS } = await import('../src/shared/config.ts');
const B = await import('../src/game/bell.ts');
const { arrivalTile } = await import('../src/game/portal.ts');

const O = M.O;
const enter = async (...a) => { const w = await enterWorld(...a); w.christmas.near = () => false; return w; };
const plaza = (more = []) => {
  const m = field([[8, 3, O.FOUNTAIN_TL], [9, 3, O.FOUNTAIN_TR], [8, 4, O.FOUNTAIN_BL], [9, 4, O.FOUNTAIN_BR], ...more], 18, 10);
  m.id = 'main'; m.ground.fill(M.G.PLAZA);
  return m;
};
const press = async (w) => { w.interact(); await settle(); };
const waves = (w) => w.bellView(performance.now())?.waves.length ?? null;

test('기본 광장에서는 분수 왼쪽에 서고, 분수·벤치·게시판과 겹치지 않는다', () => {
  const m = M.buildDefaultMap();
  assert.deepEqual(B.bellSpot(m, 'main'), { x: 25, y: 22 });
  assert.equal(B.bellSpot(m, 'custom1'), null, '논리 id 로만 찾는다');
  assert.equal(B.bellSpot(M.buildPortalGarden(), 'portal-garden'), null);
});

test('자리가 막혀 있으면 다음 자리로, 분수가 없으면 종도 없다', () => {
  assert.deepEqual(B.bellSpot(plaza(), 'main'), { x: 4, y: 3 });
  assert.deepEqual(B.bellSpot(plaza([[5, 4, O.BENCH]]), 'main'), { x: 12, y: 3 });
  assert.equal(B.bellSpot(field(), 'main'), null);
});

test('F 로 치면 친 사람과 같은 맵의 모두에게 울리고, 연달아 치면 파동이 겹친다', async () => {
  reset();
  const m = plaza(), a = await enter('a', m, 6, 4), b = await enter('b', m, 14, 8), c = await enter('c', m, 1, 8);
  c.mapId = 'club';
  assert.deepEqual([a.canvasHint()?.kind, a.canvasHint()?.text], ['bell', 'F 종 치기']);
  await press(a);
  assert.equal(pres('a').e.t, B.BELL_EMOTE);
  assert.deepEqual([waves(a), waves(b), c.bellHits.length], [1, 1, 0]);
  const sent = DB.writes.length;
  await press(a);
  assert.deepEqual([DB.writes.length, waves(a)], [sent, 1], '5초 안에 또 치면 보내지 않는다');
  assert.equal(a.said.at(-1), '🔔 종은 5초 후에 다시 칠 수 있어요.');
  a.bellMine = performance.now() - BELL_COOLDOWN_MS + 900; await press(a);
  assert.deepEqual([DB.writes.length, a.said.at(-1)], [sent, '🔔 종은 1초 후에 다시 칠 수 있어요.']);
  a.bellMine = performance.now() - BELL_COOLDOWN_MS; await new Promise((r) => setTimeout(r, 5));
  await press(a);
  assert.deepEqual([waves(a), waves(b)], [2, 2]);
  a.bellMine = -1e9; a.input.interactRepeat = true;
  await press(a);
  assert.equal(waves(a), 2, '누르고 있어 반복된 F 는 세지 않는다');
});

test('쿨타임은 한 사람에 5초이고 사람마다 따로다', async () => {
  assert.equal(BELL_COOLDOWN_MS, 5000);
  reset();
  const m = plaza(), a = await enter('a', m, 6, 4), b = await enter('b', m, 3, 4);
  await press(a); await press(b);
  assert.deepEqual([waves(a), waves(b)], [2, 2], '남이 막 쳤어도 나는 칠 수 있다');
});

// 유령이 치면 산 사람에게 유령은 안 보이는데 종은 울려서, 종 치는 횟수로 마피아가 누군지 알려 줄 수 있다 (2026-12-30 저장소 주인 결정: 유령은 못 친다)
test('마피아: 유령은 종을 못 친다. 산 참가자와 구경꾼은 칠 수 있다', async () => {
  const mafia = async (screens, dead) => {
    const roles = { a: 'c', b: 'c', c: 'm', d: 'c', e: 'c' };
    const players = Object.fromEntries(Object.keys(roles).map((u, j) => [u, { n: u, a: 'm01', alive: !dead.includes(u), j: j + 1 }]));
    await globalThis.__rtdb.update({ path: '' }, { 'mafia/roles': roles, 'mafia/game': { st: 'play', host: 'a', at: Date.now() - 60_000, players } });
    for (const w of screens) w.mafia.start();
    await settle();
  };
  reset();
  const m = plaza(), a = await enter('a', m, 14, 8), b = await enter('b', m, 6, 4), y = await enter('y', m, 3, 4);
  await mafia([a, b, y], ['b']);
  assert.equal(b.canvasHint(), null, '유령에게는 안내도 없다');
  const sent = DB.writes.length;
  await press(b);
  assert.deepEqual([DB.writes.length, waves(a), waves(b)], [sent, 0, 0]);
  b.doEmote(B.BELL_EMOTE); await settle();
  assert.equal(waves(a), 0, '보내더라도 받는 쪽이 버린다');
  await press(y);
  assert.deepEqual([waves(a), waves(b), waves(y)], [1, 1, 1], '구경꾼이 친 종은 유령에게도 울린다');
  await globalThis.__rtdb.update({ path: '' }, { 'mafia/game/players/b/alive': true }); await settle();
  await press(b);
  assert.equal(waves(a), 2, '산 참가자는 친다');
});

test('종에서 떨어져 있는 사람이 보낸 종 치기는 울리지 않는다', async () => {
  reset();
  const m = plaza(), a = await enter('a', m, 14, 8), b = await enter('b', m, 6, 4);
  a.doEmote(B.BELL_EMOTE); await settle();
  assert.equal(waves(b), 0);
});

test('종 칸으로는 걷지도 밀리지도 도착하지도 않는다. 벤치 앞에서는 앉기가 먼저다', async () => {
  reset();
  const m = plaza([[7, 5, O.BENCH]]), a = await enter('a', m, 6, 4, 1);
  assert.deepEqual([a.canStep(5, 4), a.canStep(5, 4, true), a.canStep(6, 5)], [false, false, true]);
  const t = arrivalTile(m, { x: 5, y: 4 }, (x, y) => B.inBell(m, 'main', x, y));
  assert.ok(t && !B.inBell(m, 'main', t.x, t.y));
  const s = await enter('s', m, 6, 5, 2);
  assert.equal(s.canvasHint()?.kind, 'sit');
});

test('그림이 칸을 벗어나지 않는다', () => {
  for (const b of [B.pavilionBuf(), B.bellBuf()]) for (let y = 0; y < b.h; y++) for (const x of [0, b.w - 1]) assert.equal(b.get(x, y), null, `${x},${y}`);
});

// ---- 공간이 일그러지는 파동 (2026-12-30 저장소 주인 요청) ----
const push = (r, waves) => { const d = B.warpAt(r, waves); return Math.hypot(d.out, d.side); };
const strongest = (waves) => { let at = 0, most = 0; for (let r = 40; r < B.WAVE_REACH; r += 2) { const p = push(r, waves); if (p > most) { most = p; at = r; } } return { at, most }; };

test('파동: 종에서 바깥으로 퍼지며 일그러지고, 끝나면 제자리로 돌아온다', () => {
  assert.deepEqual([push(100, []), push(100, [-5]), push(100, [B.WAVE_MS])], [0, 0, 0]);
  const way = [400, 800, 1200, 1700].map((t) => strongest([t]));
  for (let i = 1; i < way.length; i++) { assert.ok(way[i].at > way[i - 1].at + 30, `퍼진다: ${JSON.stringify(way)}`); assert.ok(way[i].most < way[i - 1].most, '멀리 갈수록 약해진다'); }
  assert.ok(way[0].most > 4, '가까이에서는 눈에 보일 만큼 일그러진다');
  for (let t = 50; t < B.WAVE_MS; t += 50) assert.equal(push(B.WAVE_REACH, [t]), 0, '끝에서 뚝 끊기지 않는다');
  assert.ok(strongest([B.WAVE_MS - 60]).most < 0.4, '끝날 때는 거의 남지 않는다');
});

test('파동: 여럿이 이어 쳐도 한도보다 세게 일그러지지 않고, 이웃한 고리끼리 크게 어긋나지 않는다', () => {
  for (const waves of [[300], [200, 500, 900], [150, 300, 450, 600, 750, 900]]) for (let r = 1; r < B.WAVE_REACH; r += B.WARP_STEP) {
    const p = B.warpAt(r, waves), q = B.warpAt(r + B.WARP_STEP, waves);
    assert.ok(Math.hypot(p.out, p.side) <= B.WARP_PX + 1e-9, `${waves} ${r}`);
    assert.ok(Math.abs(p.out) < Math.max(1, r), '가운데를 넘어가지 않는다');
    assert.ok(Math.hypot(p.out - q.out, p.side - q.side) < 3.2, `${waves} ${r}`);
  }
});

test('파동: 화면이 버거우면 스스로 가볍게 그리고, 창을 떠났다 온 것은 느린 것으로 치지 않는다', () => {
  const run = (dt, n, w = new B.WarpLoad(), from = 1000) => { let now = from; for (let i = 0; i < n; i++) w.step(now += dt); return w; };
  assert.equal(run(16, 600).level, 0);
  assert.equal(run(33, 600).level, 0, '초당 30장이면 그대로');
  assert.equal(run(60, 7).level, 0);
  assert.equal(run(60, 10).level, 1);
  assert.equal(run(60, 200).level, 2);
  assert.equal(run(1000, 50).level, 0, '뒤에 있던 창');
  const w = new B.WarpLoad(); let now = 0;
  for (let i = 0; i < 300; i++) w.step(now += i % 12 ? 16 : 90);
  assert.equal(w.level, 0, '가끔 한 장씩 늦는 것은 괜찮다');
});
