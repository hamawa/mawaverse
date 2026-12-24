// 겨울의 수상한 낚시터의 눈덩이 시험 (src/game/winterplay.ts). 실제 게임(world.ts)과 미리보기(dev/main.ts)가 같은 로직을 쓴다.
// 실행: node --test tests/winterplay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register(new URL('./resolve-hook.mjs', import.meta.url));

const { WinterPlay, LARGE_ROLLS, SNOW_SEEDS, MAX_SNOWMEN, MIN_BALLS } = await import('../src/game/winterplay.ts');
const { POND_PRANKS, buildPondMap, buildDefaultMap, emptyMap, isWalkable, portalNear, groundAt, G_SNOW, G_ICE, G_ICE_HOLE, O } = await import('../src/game/map.ts');
const { STEP_MS } = await import('../src/shared/config.ts');

const DX = [0, -1, 1, 0], DY = [1, 0, 0, -1];
const buildWinterMap = () => buildPondMap('winter');
const [SX, SY] = SNOW_SEEDS[0]; // 왼쪽 눈밭의 눈덩이: 오른쪽으로 다섯 칸 굴릴 자리가 있다

// 작은 시험 맵: 왼쪽 눈, x=5..14 빙판
function miniMap(pond = 'winter') {
  const m = emptyMap('t', 't', 20, 10);
  if (pond) m.pond = pond;
  m.ground.fill(G_SNOW);
  for (let y = 0; y < 10; y++) for (let x = 5; x <= 14; x++) m.ground[y * 20 + x] = G_ICE;
  return m;
}

test('빙판에서 미끄러지지 않는다 (2026-12-24 에 없앴다): 손을 떼면 그 자리에 선다', () => {
  const p = new WinterPlay(miniMap());
  for (const k of ['armSlide', 'slideStep', 'resetSlide', 'sliding']) assert.equal(k in p, false, k);
  for (const f of ['../src/game/world.ts', '../src/dev/main.ts']) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /slideStep|armSlide|slideOn|resetSlide/, f);
});

// ---------------- 눈덩이: 걸어 들어가 밀기 ----------------
const open = () => false;
const ballTiles = (p) => p.views().filter((v) => v.kind === 'ball').map((v) => `${v.x},${v.y}`);
const manTiles = (p) => p.views().filter((v) => v.kind === 'man').map((v) => `${v.x},${v.y}`);
// 시험용으로 눈덩이를 직접 놓는다 ([x, y, 굴린 횟수])
function setBalls(p, list) {
  p.balls.length = 0;
  for (const [x, y, rolls = 0] of list) p.balls.push({ x, y, rolls, fromX: x, fromY: y, at: -Infinity });
}
const SNOW_FAR = [[2, 14, 0], [2, 16, 0]]; // 시험과 상관없는 눈덩이 둘 (눈덩이가 모자라 시작 눈덩이가 다시 채워지는 일이 없게)

test('시작 눈덩이: 포탈 둘레의 눈 위에 작은 눈덩이로, 나무·포탈·빙판·구멍·시작 자리·늘 서 있는 눈사람과 겹치지 않는다', () => {
  const m = buildWinterMap(); const p = new WinterPlay(m);
  const v = p.views();
  assert.equal(v.length, SNOW_SEEDS.length);
  assert.equal(new Set(v.map((b) => `${b.x},${b.y}`)).size, v.length);
  for (const b of v) {
    assert.equal(b.kind, 'ball'); assert.equal(b.rolls, 0); assert.equal(b.large, false);
    assert.equal(groundAt(m, b.x, b.y), G_SNOW); assert.ok(isWalkable(m, b.x, b.y));
    assert.equal(portalNear(m, b.x, b.y), undefined);
    assert.ok(!(b.x === m.spawn.x && b.y === m.spawn.y)); assert.ok(!POND_PRANKS.some((q) => q.x === b.x && q.y === b.y)); for (const o of v) assert.ok(o === b || Math.abs(o.x - b.x) + Math.abs(o.y - b.y) > 1, '서로 붙어 있지 않다');
    assert.ok(p.toyAt(b.x, b.y));
  }
  assert.equal(p.toyAt(m.spawn.x, m.spawn.y), false);
});

test('다른 맵과 다른 철에는 눈덩이가 없다', () => {
  for (const m of [buildDefaultMap(), miniMap(null), miniMap('spring'), buildPondMap('spring'), buildPondMap('summer'), buildPondMap('autumn')]) {
    const p = new WinterPlay(m);
    assert.deepEqual(p.views(), []);
    assert.equal(p.pushPlan(5, 5, 2, open), null);
    assert.equal(p.toyAt(SX, SY), false);
    p.setMen([{ x: SX, y: SY }], 0); assert.equal(p.toyAt(SX, SY), false);
    assert.equal(p.manAhead(5, 5, 2), null);
  }
});

test('밀기: 눈덩이 쪽으로 걸어 들어가면 한 칸 밀리고 굴린 만큼 커진다. 서 있기만 하거나 다른 방향이면 안 밀린다', () => {
  const m = buildWinterMap(); const p = new WinterPlay(m);
  assert.equal(p.pushPlan(SX, SY, 2, open), null);            // 눈덩이 위에 서 있다: 앞에는 없음
  assert.equal(p.pushPlan(SX - 1, SY + 1, 2, open), null);    // 한 줄 아래: 앞에 눈덩이 없음
  assert.equal(p.pushPlan(SX - 1, SY, 2, (x, y) => x === SX + 1 && y === SY), null, '도착 칸에 사람이 있으면 못 민다');
  const plan = p.pushPlan(SX - 1, SY, 2, open);
  assert.deepEqual([plan.kind, plan.x, plan.y], ['roll', SX + 1, SY]);
  assert.ok(ballTiles(p).includes(`${SX},${SY}`));            // 계획만으로는 안 움직인다
  p.applyPush(plan, 1000, open);
  assert.ok(ballTiles(p).includes(`${SX + 1},${SY}`)); assert.ok(!ballTiles(p).includes(`${SX},${SY}`));
  assert.equal(p.views().find((v) => v.x === SX + 1 && v.y === SY).rolls, 1);
});

test('밀기: 굴러가는 동안 칸 사이를 보간해 보인다', () => {
  const m = buildWinterMap(); const p = new WinterPlay(m);
  p.applyPush(p.pushPlan(SX - 1, SY, 2, open), 5000, open);
  const at = (t) => p.views(t).find((v) => v.y === SY && v.x >= SX && v.x <= SX + 1).x;
  assert.equal(at(5000), SX);
  assert.equal(at(5000 + STEP_MS / 2), SX + 0.5);
  assert.equal(at(5000 + STEP_MS), SX + 1);
  assert.equal(p.toyAt(SX + 1, SY), true); // 판정은 도착 칸 기준
});

test('밀기: 눈 위에서 LARGE_ROLLS 번 굴리면 큰 눈덩이가 된다', () => {
  const m = buildWinterMap(); const p = new WinterPlay(m);
  for (let i = 0; i < LARGE_ROLLS; i++) {
    assert.equal(p.views().find((v) => v.x === SX + i && v.y === SY).large, false);
    p.applyPush(p.pushPlan(SX - 1 + i, SY, 2, open), i, open);
  }
  const big = p.views().find((v) => v.x === SX + LARGE_ROLLS && v.y === SY);
  assert.deepEqual([big.rolls, big.large], [LARGE_ROLLS, true]);
});

test('밀기: 도착 칸이 눈이 아니거나(빙판·구멍) 나무·포탈 옆이면 안 밀리고 길만 막는다', () => {
  const m = miniMap(); const p = new WinterPlay(m);
  setBalls(p, [[3, 4, 0], ...SNOW_FAR]);
  assert.equal(p.pushPlan(2, 4, 2, open).kind, 'roll');       // (4,4) 눈
  assert.equal(p.stepBlocked(2, 4, 3, 4, open), false);        // 밀 수 있으니 걸어 들어갈 수 있다
  p.balls[0].x = 4;
  assert.equal(p.pushPlan(3, 4, 2, open), null);               // (5,4) 빙판
  assert.equal(p.stepBlocked(3, 4, 4, 4, open), true);         // 못 밀면 눈덩이는 벽
  m.ground[4 * 20 + 5] = G_SNOW; m.objects[4 * 20 + 5] = O.PINE;
  assert.equal(p.pushPlan(3, 4, 2, open), null);               // 나무
  m.objects[4 * 20 + 5] = O.NONE; m.ground[4 * 20 + 5] = G_ICE_HOLE;
  assert.equal(p.pushPlan(3, 4, 2, open), null);               // 구멍
  assert.equal(p.stepBlocked(3, 4, 5, 4, open), false);         // 눈덩이 없는 칸은 눈덩이가 막지 않는다
});

test('밀기: 어디까지 밀어도 눈 위의 빈 칸(포탈 옆 제외)만 밟는다', () => {
  const m = buildWinterMap();
  for (let s = 0; s < SNOW_SEEDS.length; s++) for (let dir = 0; dir < 4; dir++) {
    const p = new WinterPlay(m);
    let [x, y] = SNOW_SEEDS[s];
    for (let i = 0; i < 60; i++) {
      const plan = p.pushPlan(x - DX[dir], y - DY[dir], dir, open);
      if (!plan || plan.kind !== 'roll') break;
      p.applyPush(plan, i, open);
      x = plan.x; y = plan.y;
      assert.equal(groundAt(m, x, y), G_SNOW); assert.ok(isWalkable(m, x, y)); assert.equal(portalNear(m, x, y), undefined);
    }
  }
  // 위로 끝까지: 연못의 얼음 바로 앞(y=12)에서 멈춘다
  const p = new WinterPlay(m); const [bx] = SNOW_SEEDS[1]; let y = SNOW_SEEDS[1][1];
  while (p.pushPlan(bx, y + 1, 3, open)) { p.applyPush(p.pushPlan(bx, y + 1, 3, open), 0, open); y--; }
  assert.equal(y, 12); assert.equal(groundAt(m, bx, y - 1), G_ICE);
});

test('합치기: 큰 눈덩이를 큰 눈덩이에 밀어 붙일 때만 눈사람이 된다 (작은 것이 낀 합치기는 막힌다)', () => {
  const m = buildWinterMap();
  const L = LARGE_ROLLS;
  for (const [a, b, ok] of [[L, L, true], [L + 3, L, true], [L - 1, L, false], [L, L - 1, false], [0, 0, false], [0, L, false], [L, 0, false], [L - 1, L - 1, false]]) {
    const p = new WinterPlay(m); setBalls(p, [[20, 10, a], [21, 10, b], ...SNOW_FAR]);
    const plan = p.pushPlan(19, 10, 2, open);
    assert.equal(plan?.kind ?? null, ok ? 'snowman' : null, `${a}+${b}`);
    assert.equal(p.stepBlocked(19, 10, 20, 10, open), !ok); // 합칠 수 없으면 그 눈덩이는 길을 막는 벽
  }
});

test('눈사람: 큰 눈덩이 둘이 사라지고 그 자리에 눈사람이 남아 길을 막고, 굴러오는 눈덩이도 못 들어간다', () => {
  const m = buildWinterMap(); const p = new WinterPlay(m);
  setBalls(p, [[20, 10, LARGE_ROLLS], [21, 10, LARGE_ROLLS], ...SNOW_FAR]);
  p.applyPush(p.pushPlan(19, 10, 2, open), 0, open);
  assert.deepEqual(manTiles(p), ['21,10']);
  assert.ok(!ballTiles(p).includes('20,10') && !ballTiles(p).includes('21,10'));
  assert.equal(p.toyAt(21, 10), true);
  assert.equal(p.stepBlocked(20, 10, 21, 10, open), true);   // 눈사람은 밀 수 없다
  assert.equal(p.pushPlan(21, 10, 0, open), null);
  p.balls.push({ x: 22, y: 10, rolls: 0, fromX: 22, fromY: 10, at: -Infinity });
  assert.equal(p.pushPlan(23, 10, 1, open), null); // (21,10) 눈사람 칸으로는 못 민다
});

test('눈사람 부수기: 바로 앞 눈사람을 찾고, 지우면 사라진다 (지우기는 서버 벌칙이 성공한 뒤 world 가 부른다)', () => {
  const m = buildWinterMap(); const p = new WinterPlay(m);
  p.men.push({ x: 21, y: 10 });
  assert.deepEqual(p.manAhead(20, 10, 2), { x: 21, y: 10 });
  assert.equal(p.manAhead(20, 10, 1), null);
  assert.equal(p.manAhead(19, 10, 2), null); // 바로 옆이 아니다
  assert.equal(p.removeMan(5, 5), false);
  assert.equal(p.removeMan(21, 10), true);
  assert.equal(p.manAhead(20, 10, 2), null);
  assert.equal(p.toyAt(21, 10), false);
});

test('밀기를 되돌린다: 서버가 걸음을 거부하면 눈덩이도 원래 칸·크기로. 그 사이 다른 변화가 있었으면 건드리지 않는다', () => {
  const m = buildWinterMap(); const p = new WinterPlay(m);
  setBalls(p, [[20, 10, 2], [25, 10, 0], ...SNOW_FAR]);
  const before = JSON.stringify(p.views());
  const undo = p.applyPush(p.pushPlan(19, 10, 2, open), 0, open);
  assert.notEqual(JSON.stringify(p.views()), before);
  undo();
  assert.equal(JSON.stringify(p.views()), before);
  undo(); // 두 번째는 아무 일 없음
  assert.equal(JSON.stringify(p.views()), before);
  // 눈사람이 될 밀기도 되돌린다
  setBalls(p, [[20, 10, LARGE_ROLLS], [21, 10, LARGE_ROLLS], ...SNOW_FAR]);
  const b2 = JSON.stringify(p.views());
  const undo2 = p.applyPush(p.pushPlan(19, 10, 2, open), 0, open);
  assert.equal(manTiles(p).length, 1);
  undo2();
  assert.equal(JSON.stringify(p.views()), b2); assert.equal(manTiles(p).length, 0);
  // 그 뒤에 또 바뀌었으면(다른 밀기) 옛 되돌리기는 무시
  const undo3 = p.applyPush(p.pushPlan(19, 10, 2, open), 0, open);
  assert.equal(p.removeMan(21, 10), true);
  const mid = JSON.stringify(p.views());
  undo3();
  assert.equal(JSON.stringify(p.views()), mid);
});

test('다시 채우기: 합칠 눈덩이가 모자라면 밀기 뒤에만 시작 눈덩이를 채우고, 사람 자리는 피한다', () => {
  const m = buildWinterMap(); const p = new WinterPlay(m);
  setBalls(p, [[20, 10, LARGE_ROLLS], [21, 10, LARGE_ROLLS]]);
  const before = JSON.stringify(p.views());
  assert.equal(JSON.stringify(p.views(123)), JSON.stringify(p.views(123)));
  assert.equal(MIN_BALLS, 2);
  const [bx, by] = SNOW_SEEDS[2];
  p.applyPush(p.pushPlan(19, 10, 2, open), 0, (x, y) => x === bx && y === by); // 눈사람이 생겨 눈덩이 0개 → 채움. 한 자리에는 누가 서 있다
  const t = ballTiles(p);
  assert.ok(t.length > 1 && t.length <= SNOW_SEEDS.length);
  assert.ok(!t.includes(`${bx},${by}`));
  for (const s of SNOW_SEEDS) if (!(s[0] === bx && s[1] === by)) assert.ok(t.includes(`${s[0]},${s[1]}`));
  assert.notEqual(JSON.stringify(p.views()), before);
});

test('다시 채우기: 눈사람이 MAX_SNOWMEN 개 쌓이면 더는 채우지 않는다', () => {
  const m = buildWinterMap(); const p = new WinterPlay(m);
  for (let i = 0; i < MAX_SNOWMEN - 1; i++) p.men.push({ x: 3 + i, y: 16 });
  setBalls(p, [[20, 10, LARGE_ROLLS], [21, 10, LARGE_ROLLS]]);
  p.applyPush(p.pushPlan(19, 10, 2, open), 0, open);
  assert.equal(p.men.length, MAX_SNOWMEN);
  assert.equal(ballTiles(p).length, 0);
});

test('맵에 다시 들어오면 눈덩이·눈사람이 처음 상태로 돌아온다 (지역 상태)', () => {
  const m = buildWinterMap(); const p = new WinterPlay(m);
  p.applyPush(p.pushPlan(SX - 1, SY, 2, open), 0, open);
  p.men.push({ x: 5, y: 5 });
  const again = new WinterPlay(m);
  assert.equal(again.views().length, SNOW_SEEDS.length);
  assert.ok(again.views().every((v) => v.kind === 'ball' && v.rolls === 0));
  assert.ok(ballTiles(again).includes(`${SX},${SY}`));
});
