// 광장의 종 (src/game/bell.ts). 실행: node --test tests/bell.test.mjs
// 진짜 World 둘을 메모리 데이터베이스에 붙여, 한 사람이 친 종이 다른 사람의 화면에서도 울리는지 본다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DB, M, reset, field, enter as enterWorld, settle, pres } from './world-lib.mjs';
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
  assert.deepEqual([DB.writes.length, waves(a)], [sent, 1], '1초 안에 또 치면 보내지 않는다');
  a.bellMine = -1e9; await new Promise((r) => setTimeout(r, 5));
  await press(a);
  assert.deepEqual([waves(a), waves(b)], [2, 2]);
  a.bellMine = -1e9; a.input.interactRepeat = true;
  await press(a);
  assert.equal(waves(a), 2, '누르고 있어 반복된 F 는 세지 않는다');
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
