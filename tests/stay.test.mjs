// v104 · v105 시험 (2026-12-22): 새로고침 뒤 원래 자리(의자 포함) · 밀거나 당기거나 차서 의자에 앉히기 · 이모트 고정 · 폰 버튼의 표시(고리 · 끌기) · 쓸 빠따 바꾸기(폰 버튼 · B 키) ·
// 집 앞마당의 눈·비 · 신화 소식의 채팅 한 줄 · 낚싯대가 부서진 횟수. 진짜 World 를 메모리 데이터베이스에 붙여 돌린다 (tests/world-lib.mjs). 실행: node --test tests/stay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DB, M, field, reset, enter, pres, settle, sleep } from './world-lib.mjs';

const { O, G, isSeatAt, startSpot, homeYardTop, buildHomeMap } = M;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r/g, '');
const S = await import('../src/shared/shop.ts');
const { KEY_HINT } = await import('../src/game/pressui.ts');
const spot = (w) => [w.me.x, w.me.y];
const seated = (w, uid, x, y) => { assert.deepEqual(spot(w), [x, y]); assert.equal(w.sitting(), true); const p = pres(uid); assert.deepEqual([p.x, p.y, p.si], [x, y, true]); };

test('접속할 때 서는 자리: 의자였으면 그 의자에 다시 앉고, 방 안이었으면 문 앞, 못 서는 칸이면 시작 자리', () => {
  const m = field([[5, 3, O.CHAIR], [8, 3, O.BENCH], [9, 3, O.SOFA]]);
  const free = () => false, at = (...ps) => (x, y) => ps.some(([a, b]) => a === x && b === y);
  for (const [x, y] of [[5, 3], [8, 3], [9, 3]]) assert.deepEqual(startSpot(m, { x, y }, free), { x, y, sit: true }, '벤치 · 의자 · 소파');
  const beside = startSpot(m, { x: 5, y: 3 }, at([5, 3]));
  assert.equal(beside.sit, false); assert.equal(Math.abs(beside.x - 5) + Math.abs(beside.y - 3), 1, '누가 그 의자에 앉았으면 의자 바로 옆');
  assert.deepEqual(startSpot(m, { x: 2, y: 2 }, free), { x: 2, y: 2, sit: false }, '걸을 수 있는 칸은 그 자리');
  assert.deepEqual(startSpot(m, null, free), { x: 1, y: 7, sit: false });
  assert.deepEqual(startSpot(m, { x: 99, y: 2 }, free), { x: 1, y: 7, sit: false }, '맵 밖');
  m.objects[4 * m.w + 4] = O.TREE;
  assert.deepEqual(startSpot(m, { x: 4, y: 4 }, free), { x: 1, y: 7, sit: false }, '나무가 생긴 칸은 시작 자리');
  // 라이브와 같은 광장: 카지노 방 안에서 끊겼으면 그 방의 문 앞 (전에는 광장의 시작 자리였다)
  const town = M.buildDefaultMap();
  for (const z of town.zones.filter((q) => q.kind === 'casino')) {
    const s = startSpot(town, { x: z.x, y: z.y }, free);
    assert.deepEqual([s.x, s.y, s.sit], [z.exit.x, z.exit.y, false], z.id);
  }
  // 정원·클럽·경마공원·수상한 낚시터(네 철)의 모든 의자
  for (const f of [M.buildPortalGarden, M.buildClubMap, M.buildRaceParkMap, ...['spring', 'summer', 'autumn', 'winter'].map((t) => () => M.buildPondMap(t))]) {
    const g = f();
    let n = 0;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (isSeatAt(g, x, y)) { n++; assert.deepEqual(startSpot(g, { x, y }, free), { x, y, sit: true }, `${g.id} ${x},${y}`); }
    assert.ok(n >= 2, g.id);
  }
  const world = read('../src/game/world.ts');
  assert.ok(world.includes('const spawn = startSpot(this.map, lastHere, (x, y) => occupied.has(`${x},${y}`) || tree(x, y) || inBell(this.map, this.mapId, x, y));'));
  assert.ok(world.indexOf('this.sitAt = spawn.sit ? { x: spawn.x, y: spawn.y } : null;') < world.indexOf('await this.net.join(spawn.x, spawn.y, dir);'), '앉은 표시를 접속 표시에 같이 싣는다');
});

test('앉은 채로 들어오기: 접속 표시에 앉은 표시가 실리고, 남에게도 앉은 사람으로 보인다. 걸어 나가면 풀린다', async () => {
  reset();
  const m = field([[5, 3, O.BENCH]]);
  const b = await enter('b', m, 2, 2);
  const a = await enter('a', m, 5, 3, 0, { sit: true });
  seated(a, 'a', 5, 3);
  assert.equal(b.players.get('a').st.si, true);
  assert.equal(a.net.holdsTile, true);
  a.leaveSeat(); await settle();
  assert.equal(a.sitting(), false); assert.equal(pres('a').si, undefined); assert.ok(!isSeatAt(m, ...spot(a)));
});

test('입장 알림: 자리를 비운 채(💤) 붙은 사람은 알리지 않고, 정말 돌아오면 그때 한 번 알린다. 그 전에 다시 끊겨도 조용하다', async (t) => {
  reset();
  const map = field(), a = await enter('a', map, 2, 2), b = await enter('b', map, 6, 2);
  a.net.quiet = () => false; a.lines.length = 0; // 보고 있는 화면
  const said = () => a.lines.filter((l) => l.channel === 'notice').map((l) => l.text);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pass = async (ms) => { t.mock.timers.tick(ms); await settle(); };
  const cut = async () => { b.net.reclaimTimer = 1; await globalThis.__rtdb.remove({ path: 'players/b' }); await settle(); }; // 끊겨서 서버가 지웠다 (아직 다시 붙지 못한다)
  const back = async () => { b.net.reclaimTimer = 0; b.net.reclaim(); await pass(1500); };
  const look = async (on) => { document.visibilityState = on ? 'visible' : 'hidden'; b.net.onVisibility(); await settle(); };
  try {
    await cut(); await pass(10_000); await back(); await pass(180_000);
    assert.deepEqual(said(), [], '3분 안에 돌아오면 전처럼 둘 다 알리지 않는다');
    await look(false); await pass(60_000);
    assert.equal(pres('b').z, true);
    await cut(); await pass(180_000);
    assert.deepEqual(said(), ['b 님이 퇴장했습니다.']);
    for (let i = 0; i < 2; i++) { // 절전 중에 잠깐 깨어나 붙었다 끊겼다 한다
      await back();
      assert.deepEqual([a.players.has('b'), pres('b').z], [true, true], '캐릭터와 💤 는 그대로 보인다');
      await cut(); await pass(180_000);
    }
    assert.equal(said().length, 1, '입장도 퇴장도 되풀이해 알리지 않는다');
    await back(); await look(true);
    assert.deepEqual([pres('b').z, said().slice(1)], [undefined, ['b 님이 입장했습니다.']], '정말 돌아왔을 때');
    await look(false); await look(true); await b.net.setStars(3); await settle();
    assert.equal(said().length, 2, '한 번만');
    // 창을 안 본 지 1분이 안 됐어도, 안 보는 채로 다시 붙으면 처음부터 💤 다
    await cut(); await pass(180_000); await look(false); await back();
    assert.deepEqual([pres('b').z, said().length], [true, 3]);
    // 뒤에 있던 창이 스스로 새로고침해 들어온 것도 같다. 보고 있는 사람의 입장은 전처럼 바로 알린다
    const c = await enter('c', map, 9, 5);
    assert.deepEqual([pres('c').z, said().length], [true, 3]);
    document.visibilityState = 'visible'; c.net.onVisibility(); await settle();
    assert.deepEqual([pres('c').z, said().at(-1)], [undefined, 'c 님이 입장했습니다.']);
    await enter('d', map, 4, 5);
    assert.deepEqual([pres('d').z, said().at(-1)], [undefined, 'd 님이 입장했습니다.']);
  } finally { document.visibilityState = 'visible'; }
});

test('몰컴 모드의 입장·퇴장: 창이 다른 창에 가려져 있어도 채팅창에 적는다. 보통 모드에서는 전처럼 버리고, 끊겼다 다시 붙은 직후에는 몰컴 모드에서도 거른다', async (t) => {
  reset();
  const { prefs } = await import('../src/game/prefs.ts');
  const map = field(), a = await enter('a', map, 2, 2);
  const said = () => a.lines.filter((l) => l.channel === 'notice').map((l) => l.text);
  const look = (on) => { document.visibilityState = on ? 'visible' : 'hidden'; a.net.onVisibility(); };
  const link = (on) => { for (const s of [...DB.subs]) if (s.path === '.info/connected') s.cb({ val: () => on }); };
  const drop = async (uid) => { const w = seen.get(uid); w.net.reclaimTimer = 1; await globalThis.__rtdb.remove({ path: `players/${uid}` }); await settle(); };
  const seen = new Map();
  const join = async (uid, x) => { document.visibilityState = 'visible'; const w = await enter(uid, map, x, 5); seen.set(uid, w); document.visibilityState = 'hidden'; await settle(); }; // 들어오는 사람은 제 창을 보고 있다
  document.body = { classList: { contains: () => false } };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    a.lines.length = 0;
    look(false); a.net.quiet = () => true; // 가려진 창 (들어오는 사람을 만드는 동안에도)
    await join('b', 4); await drop('b'); t.mock.timers.tick(180_000); await settle();
    assert.deepEqual(said(), [], '보통 모드: 뒤쪽에 있는 동안의 입·퇴장은 버린다');
    prefs().stealth = true;
    await join('c', 5);
    assert.deepEqual(said(), ['c 님이 입장했습니다.'], '몰컴 모드: 가려져 있어도 적는다');
    await drop('c'); t.mock.timers.tick(180_000); await settle();
    assert.deepEqual(said().slice(1), ['c 님이 퇴장했습니다.'], '퇴장은 전처럼 3분 뒤에');
    link(false); link(true); // 절전에서 깨어나 다시 붙었다
    await join('d', 6);
    assert.equal(said().length, 2, '다시 붙은 직후에 몰려오는 것은 적지 않는다');
    a.net.relinkUntil = performance.now() - 1;
    await join('e', 7);
    assert.deepEqual(said().slice(2), ['e 님이 입장했습니다.'], '조금 지나면 다시 적는다');
  } finally { prefs().stealth = false; delete document.body; document.visibilityState = 'visible'; }
});

test('밀어서 앉히기: 밀리는 쪽 옆 칸이 빈 의자면 앉는다. 누가 앉아 있거나 의자가 아닌 가구면 전처럼 안 밀린다', async () => {
  reset();
  const m = field([[5, 3, O.CHAIR, 2], [8, 3, O.TABLE]]);
  const a = await enter('a', m, 3, 3, 2), b = await enter('b', m, 4, 3, 0);
  a.doEmote(10); await settle();
  seated(b, 'b', 5, 3);
  assert.deepEqual(DB.data.users.b.lastPos, { x: 5, y: 3, d: 2, m: 't-field' }, '앉은 자리는 바로 저장한다');
  assert.equal(b.me.dir, 2, '의자가 보는 쪽을 본다'); assert.equal(pres('b').d, 2);
  assert.ok(b.me.stunUntil > performance.now(), '밀린 사람은 전처럼 잠깐 비틀거린다');
  assert.equal(a.players.get('b').st.si, true, '민 사람의 화면에서도 앉아 있다');
  assert.equal(DB.data.occ['t-field~5_3'], 'b'); assert.equal(DB.data.occ['t-field~4_3'], undefined, '서 있던 칸은 비었다');
  // 앉은 사람 앞에서 다른 사람을 그 의자로 밀면: 이미 찼다
  const c = await enter('c', m, 4, 3, 0);
  a.me.lastPushAt = -1e9; a.doEmote(10); await settle();
  assert.deepEqual(spot(c), [4, 3]); assert.equal(c.sitting(), false);
  // 탁자 쪽으로는 안 밀린다
  const d = await enter('d', m, 7, 3), e = await enter('e', m, 6, 3, 2);
  e.doEmote(10); await settle();
  assert.deepEqual(spot(d), [7, 3]);
});

test('장풍으로 앉히기: 두 칸 가는 길에 빈 의자를 만나면 거기 앉는다. 앉아 있던 사람은 옆 벤치로 옮겨 앉는다', async () => {
  reset();
  const m = field([[5, 5, O.CHAIR], [8, 3, O.BENCH], [9, 3, O.BENCH]]);
  const a = await enter('a', m, 5, 2, 0, { own: { wave: true } }), b = await enter('b', m, 5, 3);
  a.doEmote(10); await settle();
  seated(b, 'b', 5, 5); // 한 칸은 걸어서(5,4), 둘째 칸이 의자
  const c = await enter('c', m, 8, 3, 0, { sit: true }), d = await enter('d', m, 7, 3, 2);
  d.doEmote(10); await settle();
  seated(c, 'c', 9, 3);
});

test('당겨서 앉히기: 앞이 빈 의자이고 거기 붙어 선 사람이 있으면 그 사람을 앉힌다. 나는 물러서지 않는다', async () => {
  for (const [bx, by] of [[6, 3], [5, 2], [5, 4]]) { // 의자 너머 · 양옆
    reset();
    const m = field([[5, 3, O.CHAIR]]);
    const a = await enter('a', m, 4, 3, 2), b = await enter('b', m, bx, by);
    a.doEmote(14); await settle();
    seated(b, 'b', 5, 3); assert.deepEqual(spot(a), [4, 3]);
    assert.equal(pres('a').e.t, 14, '당기는 동작이 보인다');
  }
  // 이미 다른 의자에 앉은 사람은 옮기지 않는다
  reset();
  const m = field([[8, 3, O.BENCH], [9, 3, O.BENCH]]);
  const a = await enter('a', m, 7, 3, 2), b = await enter('b', m, 9, 3, 0, { sit: true });
  a.doEmote(14); await settle();
  assert.deepEqual(spot(b), [9, 3]); assert.ok(a.said.some((t) => t.includes('앞에 끌 사람이 없습니다')), a.said.join());
  // 갑옷을 입은 사람은 빠따 없이는 안 끌린다. 빠따가 있으면 하나 써서 앉힌다
  reset();
  const m2 = field([[5, 3, O.CHAIR]]);
  const p = await enter('p', m2, 4, 3, 2), g = await enter('g', m2, 6, 3, 0, { eq: { pa: true }, own: { pusharmor: true } });
  assert.equal(p.players.get('g').st.pa, true);
  p.doEmote(14); await settle();
  assert.deepEqual(spot(g), [6, 3]); assert.ok(p.said.some((t) => t.includes('방어 중이라 끌리지 않습니다')), p.said.join());
  p.wallet.wallet.bt = 1; DB.data.wallet = { p: { bt: 1 } }; p.me.lastPushAt = -1e9;
  p.doEmote(14); await settle();
  seated(g, 'g', 5, 3); assert.equal(DB.data.wallet.p.bt, 0, '빠따 하나를 썼다');
});

test('끌기의 다른 길: 갈고리로 끌려온 사람도 내 앞 의자에 앉고, 앉은 채로 앞사람을 끌면 내 의자에 앉힌다', async () => {
  reset();
  const m = field([[5, 3, O.CHAIR], [2, 6, O.SOFA]]);
  const a = await enter('a', m, 4, 3, 2, { own: { hook: true } }), b = await enter('b', m, 8, 3);
  a.doEmote(14); await settle();
  seated(b, 'b', 5, 3);
  const c = await enter('c', m, 2, 6, 2, { sit: true }), d = await enter('d', m, 3, 6);
  c.doEmote(14); await settle();
  seated(d, 'd', 2, 6); assert.equal(c.sitting(), false, '끈 사람은 물러서며 일어난다');
  // 앞 칸이 비었을 때의 보통 갈고리는 전과 같다
  const e = await enter('e', m, 8, 6, 2, { own: { hook: true } }), f = await enter('f', m, 11, 6);
  e.doEmote(14); await settle();
  assert.deepEqual(spot(f), [9, 6]); assert.equal(f.sitting(), false);
});

test('의자 자리를 놓쳤을 때: 그새 남이 앉아 걸음이 거부되면 제자리로 돌아오고 앉은 표시가 남지 않는다', async () => {
  reset();
  const m = field([[5, 3, O.CHAIR], [6, 3, O.CHAIR]]);
  const b = await enter('b', m, 4, 3, 1);
  DB.data.occ['t-field~5_3'] = 'ghost'; // 이 화면은 아직 모르는 사람
  b.seatBy(5, 3, 2, 160); await settle();
  assert.deepEqual(spot(b), [4, 3]); assert.equal(b.sitting(), false); assert.equal(pres('b').si, undefined); assert.equal(b.me.dir, 1, '보던 쪽으로 돌아온다');
  const c = await enter('c', m, 6, 3, 0, { sit: true });
  c.seatBy(5, 3, 1, 160); await settle();
  assert.deepEqual(spot(c), [6, 3]); assert.equal(c.sitting(), true, '의자에서 의자로 밀리다 막히면 앉아 있던 그대로');
});

test('날라차기로 앉히기: 날아가는 길에 빈 의자가 있으면 거기 앉는다. 남이 앉은 의자 앞에서는 멈추고, 갑옷은 막는다', async () => {
  const kick = async (a) => { a.kickOn = true; a.farm = { points: 100 }; a.userEmote(10); await sleep(220); await settle(); }; // 달려와 닿을 때까지 50ms 마다 다시 본다
  reset();
  const m = field([[8, 3, O.BENCH], [9, 3, O.BENCH]]);
  const a = await enter('a', m, 1, 3, 2), b = await enter('b', m, 3, 3), c = await enter('c', m, 12, 7);
  await kick(a);
  assert.deepEqual(spot(a), [2, 3], '찬 사람은 바로 앞까지 달려간다');
  seated(b, 'b', 8, 3); // 3 → 8: 다섯 칸 날아가다 첫 벤치에
  assert.ok(b.said.some((t) => t.includes('날라차기에 맞았다')), b.said.join());
  assert.deepEqual([c.players.get('b').toX, c.players.get('b').st.si], [8, true], '남의 화면에서도 앉아 있다');
  // 앉아 있는 사람을 차면 옆 벤치로, 그 너머가 비어 있으면 거기서 멈춘다
  a.me.lastPushAt = -1e9; await a.teleportTo(6, 3); a.me.dir = 2; await settle();
  await kick(a);
  seated(b, 'b', 9, 3);
  // 누가 앉은 의자: 그 앞에서 멈춘다
  reset();
  const d = await enter('d', m, 1, 3, 2), e = await enter('e', m, 3, 3), f = await enter('f', m, 8, 3, 0, { sit: true });
  await kick(d);
  assert.deepEqual(spot(e), [7, 3]); assert.equal(e.sitting(), false); assert.deepEqual(spot(f), [8, 3]);
  // 갑옷을 입은 사람은 빠따 없이는 안 날아간다
  reset();
  const g = await enter('g', m, 1, 3, 2), h = await enter('h', m, 3, 3, 0, { eq: { pa: true }, own: { pusharmor: true } });
  await kick(g);
  assert.deepEqual(spot(h), [3, 3]); assert.equal(h.sitting(), false);
});

test('날라차기 충격파로 앉히기: 둘레에 있던 사람도 밀리는 두 칸 안에 빈 의자가 있으면 앉는다', async () => {
  reset();
  const m = field([[4, 6, O.CHAIR]]); // 맞은 칸 (4,3) 아래쪽 사람 (4,4) 이 (4,5) → (4,6) 으로 밀린다
  const a = await enter('a', m, 2, 3, 2), b = await enter('b', m, 4, 3), c = await enter('c', m, 4, 4); // 한 칸 달려가서 찬다
  a.kickOn = true; a.farm = { points: 100 }; a.userEmote(10); await sleep(300); await settle();
  assert.deepEqual(spot(b), [11, 3], '맞은 사람은 일곱 칸');
  seated(c, 'c', 4, 6);
  assert.ok(c.said.some((t) => t.includes('충격파에 밀렸다')), c.said.join());
});

// ---- 마피아 게임 중의 E (2026-12-24 저장소 주인 요청) ----
// 게임을 서버에 써 넣고 화면마다 마피아를 켠다. roles: { uid: 'm'|'c' }. 구경꾼은 roles 에 없다. dead: 죽은 사람(유령)
const mafiaOn = async (screens, roles, { dead = [], meet = null } = {}) => {
  const players = Object.fromEntries(Object.keys(roles).map((u, j) => [u, { n: u, a: 'm01', alive: !dead.includes(u), j: j + 1 }]));
  await globalThis.__rtdb.update({ path: '' }, { 'mafia/roles': roles, 'mafia/game': { st: 'play', host: Object.keys(roles)[0], at: Date.now() - 60_000, players, ...(meet ? { meet } : {}) } });
  for (const w of screens) w.mafia.start();
  await settle();
};
const alive = (u) => DB.data.mafia.game.players[u].alive;
const mainField = () => Object.assign(field(), { id: 'main' }); // 마피아는 기본 맵에서만 돈다

test('마피아 게임 중의 E: 동료 마피아는 처치되지 않고 밀린다. 시민은 처치된다', async () => {
  reset();
  const m = mainField();
  const a = await enter('a', m, 3, 3, 2), b = await enter('b', m, 4, 3), c = await enter('c', m, 10, 6);
  await mafiaOn([a, b, c], { a: 'm', b: 'm', c: 'c', d: 'c', e: 'c' });
  a.userEmote(10); await settle();
  assert.deepEqual([alive('b'), spot(b)], [true, [5, 3]], '동료는 죽지 않고 한 칸 밀린다');
  assert.equal(a.said.some((t) => t.includes('처치')), false, a.said.join());
  // 동료가 앞에 있어도 옆에 시민이 있으면 E 는 시민을 처치한다
  await b.teleportTo(4, 3); await c.teleportTo(2, 4); await settle();
  a.me.lastPushAt = -1e9; a.userEmote(10); await settle();
  assert.deepEqual([alive('c'), alive('b')], [false, true]);
  assert.ok(a.said.includes('🔪 c 처치'), a.said.join());
  // 날라차기를 장착했으면 동료를 찬다
  a.me.lastPushAt = -1e9; await b.teleportTo(4, 3); await a.teleportTo(3, 3); a.me.dir = 2; a.kickOn = true; a.farm = { points: 100 }; await settle();
  a.userEmote(10); await sleep(220); await settle();
  assert.deepEqual([alive('b'), spot(b)], [true, [11, 3]]);
});

test('마피아 게임 중의 날라차기: 참가자끼리 되고, 길을 막은 구경꾼도 날린다. 구경꾼이 참가자를 차는 것만 막힌다', async () => {
  const kick = async (w) => { w.kickOn = true; w.farm = { points: 100 }; w.me.lastPushAt = -1e9; w.said.length = 0; w.userEmote(10); await sleep(300); await settle(); };
  const roles = { a: 'c', b: 'c', c: 'm', d: 'c', e: 'c' };
  const paid = (u) => DB.writes.some((f) => Object.keys(f).some((k) => k.startsWith(`farms/${u}/`)));
  reset();
  let m = mainField();
  // 참가자 → 참가자: 두 칸 달려가서 찬다. 충격파는 둘레의 참가자(c)와 구경꾼(y)도 민다
  let a = await enter('a', m, 1, 3, 2), b = await enter('b', m, 4, 3), c = await enter('c', m, 4, 4), y = await enter('y', m, 4, 2);
  await mafiaOn([a, b, c, y], roles);
  assert.equal(a.mafia.inPlay(), true);
  await kick(a);
  assert.deepEqual([spot(a), spot(b), spot(c), spot(y)], [[3, 3], [11, 3], [4, 6], [4, 0]]);
  assert.ok(b.said.some((t) => t.includes('a 의 날라차기에 맞았다')), b.said.join());
  // 참가자 → 구경꾼
  reset(); m = mainField();
  a = await enter('a', m, 1, 3, 2); y = await enter('y', m, 3, 3);
  await mafiaOn([a, y], roles);
  await kick(a);
  assert.deepEqual([spot(a), spot(y)], [[2, 3], [10, 3]]);
  // 구경꾼 → 참가자: 안내만 하고 값도 쿨타임도 쓰지 않는다. 충격파에서도 참가자는 빠진다
  reset(); m = mainField();
  y = await enter('y', m, 1, 3, 2); b = await enter('b', m, 3, 3);
  await mafiaOn([y, b], roles);
  await kick(y);
  assert.deepEqual([spot(y), spot(b), y.me.lastPushAt, paid('y')], [[1, 3], [3, 3], -1e9, false]);
  assert.ok(y.said.some((t) => t.includes('마피아 게임 중인 사람은 찰 수 없습니다')), y.said.join());
  const z = await enter('z', m, 3, 2); z.mafia.start(); await b.teleportTo(3, 1); await y.teleportTo(1, 2); y.me.dir = 2; await settle();
  await kick(y);
  assert.deepEqual([spot(z), spot(b)], [[10, 2], [3, 1]], '구경꾼끼리는 되고, 옆의 참가자는 충격파에 안 밀린다');
  // 앞에 아무도 없으면 게임 중에도 달리기만 한다
  reset(); m = mainField();
  a = await enter('a', m, 1, 3, 2); await mafiaOn([a], roles);
  await kick(a);
  assert.deepEqual([spot(a), paid('a')], [[4, 3], false]);
});

test('마피아 게임 중의 날라차기: 회의 중에는 못 차고, 유령과 산 사람은 서로 지나친다', async () => {
  const kick = async (w) => { w.kickOn = true; w.farm = { points: 100 }; w.me.lastPushAt = -1e9; w.userEmote(10); await sleep(220); await settle(); };
  const roles = { a: 'c', b: 'c', c: 'm', d: 'c', e: 'c' };
  reset();
  let m = mainField(), a = await enter('a', m, 1, 3, 2), b = await enter('b', m, 3, 3);
  await mafiaOn([a, b], roles, { meet: { by: 'd', kind: 'button', at: Date.now() } });
  await kick(a);
  assert.deepEqual([spot(a), spot(b)], [[1, 3], [3, 3]], '회의 중에는 모두 제자리');
  for (const [ghost, name] of [['a', '유령이 산 사람을'], ['b', '산 사람이 유령을']]) {
    reset(); m = mainField(); a = await enter('a', m, 1, 3, 2); b = await enter('b', m, 3, 3);
    await mafiaOn([a, b], roles, { dead: [ghost] });
    await kick(a);
    assert.deepEqual(spot(b), [3, 3], `${name} 찰 수 없다`);
  }
  // 유령끼리는 된다
  reset(); m = mainField(); a = await enter('a', m, 1, 3, 2); b = await enter('b', m, 3, 3);
  await mafiaOn([a, b], roles, { dead: ['a', 'b'] });
  await kick(a);
  assert.deepEqual(spot(b), [10, 3]);
});

// 유령은 산 사람에게 안 보이는데, 유령끼리 던진 말랑이가 날아가는 그림과 유령이 피운 모닥불은 보여서 그 자리로 마피아를 알려 줄 수 있었다 (2026-12-30 저장소 주인 결정)
test('마피아: 유령끼리 던진 말랑이는 유령에게만 보인다', async () => {
  // a 가 두 칸 앞의 b 에게 던진다. 저마다의 화면에 날아가는 말랑이의 수: [던진 a, 맞는 b, 보고 있는 v]. plays 가 false 면 v 는 참가하지 않은 구경꾼이다
  const flying = async (dead, plays = true) => {
    reset(); DB.ordered = true;
    const m = mainField(), a = await enter('a', m, 3, 3, 2), b = await enter('b', m, 5, 3), v = await enter('v', m, 4, 6), all = [a, b, v];
    for (const w of all) w.events.on('toss', (to, msg) => { if (to === w.uid) w.toss.onHitMe(msg); else w.toss.onRemote(to, msg); }); // world.start 가 잇는 것과 같다
    await mafiaOn(all, { a: 'c', b: 'c', c: 'm', d: 'c', ...(plays ? { v: 'c' } : {}) }, { dead });
    a.throwToss(); await settle(30);
    assert.ok(DB.writes.some((f) => f['players/b/toss']?.f === 'a'), '말랑이는 실제로 나갔다');
    return all.map((w) => w.toss.views(performance.now()).length);
  };
  assert.deepEqual(await flying(['a', 'b']), [1, 1, 0], '유령끼리 → 산 참가자');
  assert.deepEqual(await flying(['a', 'b'], false), [1, 1, 0], '유령끼리 → 구경꾼');
  assert.deepEqual(await flying(['a', 'b', 'v']), [1, 1, 1], '유령끼리 → 유령');
  assert.deepEqual(await flying(['v']), [1, 1, 1], '산 사람끼리 → 유령');
  assert.deepEqual(await flying([]), [1, 1, 1], '산 사람끼리 → 산 참가자');
  assert.deepEqual(await flying([], false), [1, 1, 1], '산 사람끼리 → 구경꾼');
});

test('마피아: 유령은 게임이 끝날 때까지 모닥불을 못 피운다. 산 참가자와 구경꾼은 피운다', async () => {
  const { CampfireMgr } = await import('../src/game/campfire.ts');
  // 내 메뉴의 "모닥불 피우기"를 눌렀을 때: [맵에 생긴 불, 남은 나무, 안내]
  const light = async (dead, plays = true) => {
    reset();
    const m = mainField(), a = await enter('a', m, 3, 3, 2, { own: { campfire: true } });
    await globalThis.__rtdb.update({ path: '' }, { 'homes/a': { t: 1, w: 100 } });
    a.home.data = { t: 1, w: 100 }; a.campfire = new CampfireMgr(a); a.campfire.watch('main');
    await mafiaOn([a], { c: 'm', d: 'c', e: 'c', ...(plays ? { a: 'c' } : {}) }, { dead });
    await a.lightCampfire(); await settle();
    return [Object.keys(DB.data.fires?.main || {}).join(), DB.data.homes.a.w, a.said.join()];
  };
  assert.deepEqual(await light(['a']), ['', 100, '👻 유령은 게임이 끝날 때까지 모닥불을 피울 수 없어요.'], '유령: 나무도 그대로');
  assert.deepEqual(await light([]), ['4_3', 70, '🔥 모닥불을 피웠어요. 10분 동안 타요.'], '산 참가자');
  assert.deepEqual(await light([], false), ['4_3', 70, '🔥 모닥불을 피웠어요. 10분 동안 타요.'], '구경꾼');
});

test('이모트 고정(PC): 숫자 키를 0.5초 넘게 누르면 고정되고 손을 떼도 이어진다. 같은 숫자를 한 번 더 누르면 풀린다', async () => {
  reset();
  const m = field([[5, 3, O.CHAIR]]);
  const a = await enter('a', m, 2, 2), b = await enter('b', m, 6, 6);
  const eWrites = () => DB.writes.filter((f) => Object.keys(f).some((k) => k.startsWith('players/a/e'))).length;
  // 짧게 누르면 전과 같다: 쓰기 하나, 고정 없음
  a.emoteKey(3); await settle(); a.emoteKeyUp(); await sleep(650); await settle();
  assert.equal(pres('a').e.t, 3); assert.equal(pres('a').e.h, undefined); assert.equal(eWrites(), 1); assert.equal(a.heldEmote(), 0);
  assert.ok(a.said.includes(KEY_HINT), '톡 치기만 한 사람에게는 꾹 누르는 법을 알려 준다');
  // 꾹: 0.5초 뒤 고정 표시 하나
  a.emoteKey(5); await sleep(650); await settle();
  assert.deepEqual([pres('a').e.t, pres('a').e.h], [5, 1]); assert.equal(a.heldEmote(), 5); assert.equal(eWrites(), 3); assert.equal(a.hud.held, true);
  assert.equal(b.players.get('a').st.e.h, 1, '남의 화면에도 이어지는 것으로 온다');
  assert.ok(a.said.at(-1).includes('같은 숫자를 한 번 더 누르거나 움직이면 풀려요'), a.said.at(-1));
  const at = b.players.get('a').poseAt;
  a.emoteKeyUp(); await sleep(120); await settle();
  assert.equal(a.heldEmote(), 5, '손을 떼도 이어진다'); assert.equal(eWrites(), 3, '이어지는 동안 보내는 것이 없다');
  // 같은 숫자를 한 번 더: 풀리기만 한다 (그 이모트를 새로 하지 않고, 계속 누르고 있어도 다시 고정되지 않는다)
  a.emoteKey(5); await sleep(600); a.emoteKeyUp(); await settle();
  assert.equal(pres('a').e.h, undefined); assert.equal(a.heldEmote(), 0); assert.equal(a.hud.held, false); assert.equal(eWrites(), 4); assert.equal(b.players.get('a').poseAt, at, '끝날 때 이모트가 처음부터 다시 나오지 않는다');
  // 다른 숫자: 그 이모트로 바뀌고, 톡 친 것이면 고정은 풀린다. 꾹 눌렀으면 그것이 고정된다
  a.emoteKey(5); await sleep(560); a.emoteKeyUp(); a.emoteKey(7); a.emoteKeyUp(); await settle();
  assert.equal(pres('a').e.t, 7); assert.equal(pres('a').e.h, undefined); assert.equal(a.heldEmote(), 0);
  a.emoteKey(6); await sleep(560); a.emoteKeyUp(); await settle(); assert.deepEqual([pres('a').e.t, pres('a').e.h, a.heldEmote()], [6, 1, 6]);
  a.startStep(2, 3); await settle(); assert.equal(a.heldEmote(), 0, '걸으면 풀린다'); assert.equal(pres('a').e.h, undefined);
  a.emoteKey(6); a.startStep(2, 2); await sleep(560); await settle(); assert.equal(a.heldEmote(), 0, '누르는 사이에 움직였으면 고정되지 않는다'); a.emoteKeyUp();
  // 한 번 고정해 봤으면 안내는 더 뜨지 않는다
  const hints = () => a.said.filter((t) => t === KEY_HINT).length, n = hints(); a.emoteKey(2); a.emoteKeyUp(); assert.equal(hints(), n);
  // 누르고 있는 만큼 이모트 둘레에 고리가 찬다 (내 화면에만). 일찍 떼면 차던 데서 줄어들고, 다 차면 퍼지며 사라진다 (그 뒤에는 📌 만 남는다)
  const ring = () => a.holdRing(performance.now()), near = (v, want, why) => assert.ok(Math.abs(v - want) < 0.2, `${why}: ${v}`);
  await sleep(350); assert.equal(ring(), undefined, '아무것도 안 누르고 있으면 없다');
  a.emoteKey(4); await sleep(150); near(ring(), 0.3, '0.15초'); a.emoteKeyUp(); near(ring(), 0.3, '떼는 순간'); await sleep(200); assert.equal(ring(), undefined, '줄어들어 사라진다');
  a.emoteKey(4); await sleep(540); assert.ok(ring() >= 1 && ring() < 2, `다 찬 직후: ${ring()}`); await sleep(350); assert.equal(ring(), undefined); assert.equal(a.heldEmote(), 4); a.emoteKeyUp(); a.freeEmote(); await settle();
  // 나중에 들어온 사람에게도 보인다
  a.pinEmote(8); await settle(); assert.equal(ring(), undefined, '폰의 고정은 버튼에 보인다');
  const c = await enter('c', m, 9, 6);
  assert.equal(c.players.get('a').emoteId, 8); assert.equal(c.players.get('a').pose, 'heart');
});

test('이모트 고정(PC)의 고리와 핀: 1~9 어느 숫자든, 클럽의 춤에서도 내 화면에 그려진다 (점프와 춤은 머리 위 그림이 없어서 빠져 있었다)', async () => {
  const { render, emoteIcon } = await import('../src/game/render.ts');
  // 진짜 render 를 아무것도 안 그리는 캔버스에 돌리고, 원(고리)과 글자(그림)를 그린 것만 적어 둔다
  let arcs = [], texts = [];
  const grad = () => ({ addColorStop() {} });
  const made = {
    measureText: (s) => ({ width: String(s).length * 6 }), createLinearGradient: grad, createRadialGradient: grad, createPattern: () => null,
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    arc: (...v) => { arcs.push(v); }, fillText: (s) => { texts.push(s); },
  };
  const ctx = new Proxy({ globalAlpha: 1 }, { get: (t, k) => (k in t ? t[k] : made[k] ?? (() => {})), set: (t, k, v) => { t[k] = v; return true; } });
  const prev = globalThis.document;
  globalThis.document = { ...prev, createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx }) };
  try {
    reset();
    const m = field([]), a = await enter('a', m, 2, 2), b = await enter('b', m, 4, 4);
    const eng = { ctx, cam: { x: 0, y: 0 }, scale: 1, dpr: 1, w: 400, h: 400, clear() {}, beginWorld() {}, beginScreen() {}, visibleTiles: () => ({ x0: 0, y0: 0, x1: 7, y1: 7 }), isTileVisible: () => true, worldToScreen: (x, y) => [x, y] };
    const draw = (w, change = (e) => e) => {
      const now = performance.now(); arcs = []; texts = [];
      render(eng, { map: m, entities: w.entities(now).map(change), rooms: {}, now, serverNow: now, hint: null, bugs: [], tosses: [] });
      return { arcs: arcs.length, texts };
    };
    const rings = (w) => draw(w).arcs - draw(w, (e) => ({ ...e, holdP: undefined })).arcs;
    for (const where of [m.id, 'club']) {
      a.mapId = where;
      for (let id = 1; id <= 9; id++) {
        a.emoteKey(id); await sleep(30);
        assert.equal(rings(a), 2, `${where} ${id}번: 누르는 동안 고리 (어두운 바탕 하나 · 찬 만큼 하나)`);
        assert.ok(!draw(a).texts.includes('📌'), '아직 고정되지 않았다');
        a.emoteKeyUp(); await settle();
      }
    }
    // 고정된 뒤: 그림이 없던 점프에도 📌 가 붙는다. 남의 화면에는 전처럼 몸만 뛴다
    a.mapId = m.id; a.pinEmote(2); await settle(); await sleep(30);
    assert.ok(draw(a).texts.includes('⤴') && draw(a).texts.includes('📌'), '내 화면');
    const seen = draw(b).texts; assert.ok(!seen.includes('⤴') && !seen.includes('📌'), '남의 화면');
    a.freeEmote(); await settle();
    // 톡 치기만 한 점프에는 전처럼 그림이 없다
    assert.equal(emoteIcon({ emoteId: 2, isMe: true }), ''); assert.equal(emoteIcon({ emoteId: 2, isMe: false, hold: true }), ''); assert.equal(emoteIcon({ emoteId: 8, isMe: false }), '❤');
  } finally { globalThis.document = prev; }
});

test('이모트 고정(폰): 한 번의 쓰기로 고정하고, 톡 치면 풀린다. 걷기·밀림·앉기·다른 동작에도 풀린다', async () => {
  reset();
  const m = field([[5, 3, O.CHAIR]]);
  const a = await enter('a', m, 4, 3, 2);
  const n = DB.writes.length;
  a.pinEmote(1); await settle();
  assert.equal(DB.writes.length, n + 1); assert.deepEqual([pres('a').e.t, pres('a').e.h], [1, 1]);
  assert.equal(a.freeEmote(), true, '고정돼 있었다'); assert.equal(a.freeEmote(), false, '이미 풀렸다: 이때의 톡은 보통 이모트다');
  await settle(); assert.equal(pres('a').e.h, undefined);
  const pinned = async () => { a.pinEmote(9); await settle(); assert.equal(a.heldEmote(), 9); };
  const freed = async (why) => { await settle(); assert.equal(a.heldEmote(), 0, why); assert.equal(pres('a').e?.h, undefined, why); };
  await pinned(); a.startStep(4, 4); await freed('걷기');
  await pinned(); a.startStep(4, 3, 3); await freed('밀림');
  await pinned(); a.sit(); await freed('앉기');
  a.leaveSeat(); await settle();
  await pinned(); a.doEmote(2); await freed('다른 이모트');
  await pinned(); await a.teleportTo(9, 5); await freed('순간이동');
  a.seatBy(5, 3, undefined, 160); await settle(); assert.equal(pres('a').si, true);
  await a.teleportTo(9, 5); await settle(); assert.equal(a.sitting(), false); assert.equal(pres('a').si, undefined, '앉은 채로 순간이동하면 바로 일어난다');
  // 다시 등록될 때(폰에서 앱을 다녀왔을 때)도 이어진다
  await pinned(); assert.equal(a.net.currentState().e.h, 1);
  const render = read('../src/game/render.ts'), world = read('../src/game/world.ts');
  assert.ok(render.includes('const pt = e.hold ? ((st.now - e.poseAt) % EMOTE_MS) / EMOTE_MS : (st.now - e.poseAt) / EMOTE_MS;'), '이어지는 동안 동작을 되풀이한다');
  assert.ok(render.includes("e.pose !== 'none' && (e.hold || poseT < EMOTE_MS)"), '아이콘도 머리 위에 남는다');
  assert.ok(world.includes('(hold || now - poseAt < CLUB_DANCE_MS)'), '클럽의 춤도 이어진다');
  assert.ok(/Object\.assign\(me, \{[^\n]*pose: 'none', emoteId: 0 \}\);\n    clearTimeout\(this\.holdTimer\); this\.keyEmote = 0; this\.markHeld\(false\);/.test(world), '맵을 옮기면 풀린다');
});

test('키 입력: 숫자 키는 눌렀을 때 한 번, 뗀 것도 알린다. B 는 쓸 빠따 바꾸기. 누르고 있어 반복된 것은 넘긴다', async () => {
  const { Input } = await import('../src/game/input.ts');
  const hs = new Map(), prev = globalThis.window;
  globalThis.window = { ...prev, addEventListener: (t, fn) => hs.set(t, fn), removeEventListener() {} };
  try {
    const i = new Input(), got = [];
    i.onAction = (a) => got.push(a);
    const key = (t, code, k, repeat = false) => hs.get(t)({ isTrusted: true, code, key: k, repeat, target: null, preventDefault() {} });
    key('keydown', 'Digit3', '3'); for (let n = 0; n < 5; n++) key('keydown', 'Digit3', '3', true); key('keyup', 'Digit3', '3');
    assert.deepEqual(got.splice(0), [{ emote: 3 }, { emoteUp: 3 }]);
    key('keydown', 'Digit1', '1'); key('keyup', 'Digit1', '!'); // 누른 사이에 Shift 를 눌렀다
    assert.deepEqual(got.splice(0), [{ emote: 1 }, { emoteUp: 1 }]);
    key('keydown', 'KeyB', 'b'); key('keydown', 'KeyB', 'b', true); key('keydown', 'KeyB', 'ㅠ');
    assert.deepEqual(got.splice(0), ['bat', 'bat'], '한글 입력 상태에서도 된다');
    hs.get('blur')({}); assert.deepEqual(got.splice(0), [{ board: false }, { emoteUp: 0 }], '창이 뒤로 가면 뗀 것으로 본다');
    key('keydown', 'KeyE', 'e'); assert.deepEqual(got, [{ emote: 10 }]);
  } finally { globalThis.window = prev; }
  const world = read('../src/game/world.ts');
  assert.ok(world.includes('if (!a.emoteUp || a.emoteUp === this.keyEmote) this.emoteKeyUp(); return; }') && world.includes('  private emoteKeyUp(): void {\n    if (!this.keyEmote) return;'), '고정해 둔 것은 키를 떼도, 창이 뒤로 가도 풀리지 않는다');
  assert.ok(world.includes('if (a.emote <= 9) this.emoteKey(a.emote); else this.userEmote(a.emote);'));
});

test('쓸 빠따 바꾸기: 빠따 → 어둠의 빠따 → 안 쓰기. 다 떨어진 종류는 건너뛴다', async () => {
  const run = (bats, darks, from) => { const out = [from]; for (let i = 0; i < 3; i++) out.push(S.nextBatMode(out.at(-1), bats, darks)); return out.join(' '); };
  assert.equal(run(7, 3, 'bat'), 'bat dark off bat');
  assert.equal(run(7, 0, 'bat'), 'bat off bat off');
  assert.equal(run(0, 3, 'dark'), 'dark off dark off');
  // 상태는 실제로 나갈 빠따로 본다 (WalletMgr.nextBat 과 같은 차례)
  for (const bats of [0, 7]) for (const darks of [0, 3]) for (const on of [true, false]) for (const first of [true, false]) {
    const next = on && first && darks ? 2 : on && bats ? 1 : 0;
    assert.equal({ bat: 1, dark: 2, off: 0 }[S.batModeOf(bats, darks, on, first)], next, JSON.stringify({ bats, darks, on, first }));
  }
  // 지갑에 붙여서: B 키 세 번이면 처음으로 돌아온다
  reset();
  DB.data.wallet = { a: { c: 0, e: 0, bt: 7, bd: 3 } };
  const a = await enter('a', field(), 2, 2);
  a.wallet.start(); await settle();
  const state = () => [a.wallet.nextBat(), a.wallet.batBtn().look, a.wallet.batBtn().badge];
  assert.deepEqual(state(), [2, 'dark', '3'], '처음에는 어둠의 빠따부터');
  await a.cycleBat(); await settle(); assert.deepEqual(state(), [0, 'off', '끔']); assert.equal(DB.data.wallet.a.bo, false);
  await a.cycleBat(); await settle(); assert.deepEqual(state(), [1, 'on', '7']); assert.equal(DB.data.wallet.a.bo, true);
  await a.cycleBat(); await settle(); assert.deepEqual(state(), [2, 'dark', '3']);
  assert.deepEqual(a.said, ['🏏 이제 빠따를 안 써요', '🏏 방어에 막히면 빠따를 써요 (7개)', '🌑 방어에 막히면 어둠의 빠따를 써요 (3개)']);
  assert.deepEqual([DB.data.wallet.a.bt, DB.data.wallet.a.bd], [7, 3], '바꾸는 것으로 빠따가 줄지 않는다');
});

test('폰의 빠따 버튼: 빠따나 미끼가 있을 때만 보인다. 길게 누르면 미끼도 켜고 끄는 사용 설정 판', () => {
  const v = (u) => S.batBtnOf({ bats: 0, darks: 0, bait: 0, batOn: true, darkOn: true, baitOn: true, ...u });
  assert.equal(v({}), null);
  assert.deepEqual(v({ bait: 50 }), { icon: S.BAIT_ICON, badge: '50', look: 'on' });
  assert.deepEqual(v({ bait: 50, baitOn: false }), { icon: S.BAIT_ICON, badge: '끔', look: 'off' });
  assert.deepEqual(v({ bats: 7, bait: 50 }), { icon: S.BAT.icon, badge: '7', look: 'on' });
  assert.deepEqual(v({ bats: 7, darks: 3 }), { icon: S.DARK_BAT.icon, badge: '3', look: 'dark' });
  const ui = read('../src/game/ui.ts'), world = read('../src/game/world.ts'), css = read('../src/styles.css'), panel = read('../src/game/usepanel.ts');
  assert.ok(ui.includes('bTimer = window.setTimeout(() => { bDone = true; bCue.fired(); h.useSettings(); }, LONG_PRESS_MS);') && ui.includes('bDone = true; bCue.up(); h.batCycle(); });'));
  assert.ok(ui.includes("b.classList.remove('on', 'dark', 'off'); b.classList.add(v.look);"), '수가 바뀌어도 누르는 중의 표시는 그대로');
  assert.ok(world.includes('this.wallet.listen(() => this.hud.setBatBtn(this.wallet.batBtn()));'), '가진 수가 바뀌면 바로 따라간다');
  assert.ok(world.includes('if (!this.hud.mobile && this.usePanel?.shown && this.contest.active()) this.usePanel.close();'), '폰에서는 대회 중에도 판을 열어 둘 수 있다 (TAB 을 점수판과 나눠 쓰는 것은 PC 뿐이다)');
  assert.ok(panel.includes('this.h.mobile ? USE_FOOT.mobile : USE_FOOT.pc'), 'TAB 이 없는 폰에 TAB 이라고 적지 않는다');
  // 자리 (저장소 주인 결정): 이모트 버튼 한 칸 아래, 달리기 버튼 왼쪽. 세 배치(보통 · 낮은 화면 · 영상을 위에 붙였을 때) 모두 달리기(오른쪽 열의 맨 아래)와 같은 높이이고 이모트와 같은 줄
  const at = (pre, id, side) => Number(new RegExp(`${pre}#${id} \\{ [^}]*${side}: (\\d+)px`).exec(css)?.[1]);
  for (const [name, pre, col, step] of [['보통', '\\n', '\\n', 62], ['낮은 화면', 'body\\.mobile ', '\\n', 52], ['영상', 'body\\.dj-dock ', 'body\\.dj-dock ', 54]]) {
    assert.equal(at(pre, 'mbtn-bat', 'bottom'), at(col, 'mbtns', 'bottom'), `${name}: 달리기와 같은 높이`);
    assert.equal(at(pre, 'mbtn-emote', 'bottom') - at(pre, 'mbtn-bat', 'bottom'), step, `${name}: 이모트 바로 아래`);
    assert.equal(at(pre, 'mbtn-bat', 'right'), at(pre, 'mbtn-emote', 'right'), `${name}: 이모트와 같은 줄`);
  }
  assert.equal(css.includes(':has(#emote-drawer.open)'), false, '이모트 고르는 판과 겹치지 않아 숨길 까닭이 없다');
});

test('폰 버튼의 표시: 누르고 있는 시간만큼 고리가 차고, 아래로 끈 만큼 노랗게 차며 버튼이 따라 내려온다', async () => {
  const node = () => {
    const set = new Set();
    return {
      kids: [], textContent: '', innerHTML: '', style: { setProperty(k, v) { this[k] = v; } }, append(...n) { this.kids.push(...n); }, setAttribute() {}, set className(v) { set.clear(); for (const c of v.split(' ')) if (c) set.add(c); },
      classList: { add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)), toggle: (c, on) => (on ? set.add(c) : set.delete(c)), contains: (c) => set.has(c) },
      has: (...c) => c.every((x) => set.has(x)), kid(c) { return this.kids.find((k) => k.has(c)); },
    };
  };
  const prev = globalThis.document;
  globalThis.document = { ...prev, createElement: node };
  try {
    localStorage.removeItem('mv-pin-used');
    const { PressCue, pinLearned, keyHint, dragState, LONG_PRESS_MS, PIN_DRAG_PX, DRAG_START_PX, PIN_TIP, PICK_TIP } = await import('../src/game/pressui.ts');
    // 끌기 계산: 10px 까지는 끌기가 아니고(길게 누르기가 이어진다), 36px 를 넘으면 고정. 버튼은 손가락을 따라오다 44px 에서 멈춘다
    assert.deepEqual(dragState(DRAG_START_PX, false), { dragging: false, p: 0, y: 0, pin: false });
    assert.deepEqual(dragState(18, false), { dragging: true, p: 0.5, y: 18, pin: false });
    assert.deepEqual(dragState(PIN_DRAG_PX, true), { dragging: true, p: 1, y: 36, pin: false }); assert.equal(dragState(PIN_DRAG_PX + 1, true).pin, true);
    assert.deepEqual(dragState(90, true), { dragging: true, p: 1, y: 44, pin: true });
    assert.deepEqual(dragState(-20, true), { dragging: true, p: 0, y: 0, pin: false }, '끌다가 도로 올리면 풀린다');
    // 길게 누르기 (빠따): 누르는 동안 고리가 차고, 다 차면 퍼지며 사라진다. 끌기 표시(⌄ · 글)는 없다
    const bat = node(), b = new PressCue(bat, { hold: true });
    assert.equal(bat.style['--hold'], `${LONG_PRESS_MS}ms`, '고리가 차는 시간 = 길게 눌렀다고 보는 시간');
    assert.ok(bat.kid('ring') && !bat.kid('chev') && !bat.kid('tip') && !bat.has('hint'));
    b.down(); assert.ok(bat.has('press', 'fill')); b.up(); assert.ok(!bat.has('press') && !bat.has('fill'));
    b.down(); b.fired(); assert.ok(bat.has('fired') && !bat.has('fill')); await sleep(360); assert.ok(!bat.has('fired'));
    // 아래로 끌기 (이모트 · 🏁): 고정해 본 적이 없으면 스스로 까딱하고, 누르면 "아래로 내리면 고정", 다 끌면 "떼면 고정"
    const emo = node(), e = new PressCue(emo, { hold: true, pin: true }), flag = node(), f = new PressCue(flag, { pin: true });
    assert.ok(emo.has('pinnable', 'hint') && emo.kid('chev') && flag.has('hint'));
    e.down(); assert.equal(emo.kid('tip').textContent, PIN_TIP.pull);
    assert.equal(e.drag(6).dragging, false); assert.ok(emo.has('fill') && !emo.style.transform, '조금 흔들린 것은 길게 누르기로 둔다');
    assert.deepEqual([e.drag(18).pin, emo.style['--p'], emo.style.transform], [false, '0.500', 'translateY(18px)']); assert.ok(emo.has('drag') && !emo.has('fill'));
    assert.equal(e.drag(40).pin, true); assert.ok(emo.has('pin')); assert.equal(emo.kid('tip').textContent, PIN_TIP.drop);
    assert.equal(e.drag(20).pin, false); assert.ok(!emo.has('pin')); assert.equal(emo.kid('tip').textContent, PIN_TIP.pull);
    e.up(); assert.ok(!emo.has('drag') && !emo.has('press')); assert.equal(emo.style.transform, '');
    e.down(PICK_TIP); e.drag(40); assert.equal(emo.kid('tip').textContent, PICK_TIP.drop, '아직 쓴 이모트가 없으면 떼서 고른다'); e.up();
    f.down(); assert.ok(flag.has('press') && !flag.has('fill'), '🏁 는 누르는 즉시 점수판이 뜬다: 차오르는 고리가 없다'); f.up();
    // 한 번 고정해 보면 그 기기에서는 더 까딱거리지 않는다
    localStorage.removeItem('mv-pin-hint'); assert.deepEqual([keyHint(), keyHint(), keyHint(), keyHint()], [KEY_HINT, KEY_HINT, KEY_HINT, null], 'PC 의 한 줄 안내는 세 번까지'); localStorage.removeItem('mv-pin-hint');
    pinLearned(); assert.ok(!emo.has('hint') && !flag.has('hint')); assert.equal(keyHint(), null);
    const later = node(); new PressCue(later, { pin: true }); assert.equal(later.has('hint'), false);
  } finally { globalThis.document = prev; localStorage.removeItem('mv-pin-used'); }
  const ui = read('../src/game/ui.ts'), css = read('../src/styles.css');
  assert.ok(ui.includes('eTimer = window.setTimeout(() => { eDone = true; eCue.fired(); openDrawer(); }, LONG_PRESS_MS);') && ui.includes('if (d.dragging) clearTimeout(eTimer);'));
  assert.ok(ui.includes('!eB.contains(e.target as Node)) closeDrawer();'), '이모트 버튼 안의 그림을 눌러도 바깥을 누른 것이 아니다');
  assert.ok(css.includes('transition: stroke-dashoffset var(--hold) linear;') && css.includes('stroke-dashoffset: calc(100px - 100px * var(--p));'));
  for (const c of ['.cue .ring', '.cue .tip', '.cue .chev']) assert.ok(new RegExp(`${c.replace(/\./g, '\\.')} \\{[^}]*pointer-events: none`).test(css), `${c} 는 누르는 것을 가리지 않는다`);
});

test('도움말: B 키와 빠따 버튼, 이모트 고정이 적혀 있다', async () => {
  const { KEY_ROWS, KEY_HELP, COACH_TARGETS } = await import('../src/game/helpui.ts');
  assert.equal(KEY_ROWS.flat().find((c) => c.k === 'B')?.cap, '빠따');
  const help = Object.fromEntries(KEY_HELP.map((h) => [h.g, `${h.keys} ${h.text}`]));
  assert.ok(help.fight.includes('· B') && help.fight.includes('쓸 빠따 바꾸기')); assert.ok(help.emote.includes('꾹 누르면 고정') && help.emote.includes('같은 숫자를 다시'));
  const t = (sel) => COACH_TARGETS.find((c) => c.sel.includes(sel));
  assert.ok(t('#mbtn-bat').text.includes('꾹: 미끼')); assert.ok(t('#mbtn-emote').text.includes('꾹: 고르기') && t('#mbtn-emote').text.includes('아래로 끌면 고정'));
  assert.equal(t('title="밀치기"').anchor, undefined, '밀치기 왼쪽은 비었다'); assert.equal(t('button.run').sides[0], 'below', '달리기 왼쪽에는 빠따 버튼이 있다');
  assert.ok(read('../src/styles.css').includes('white-space: pre; line-height: 1.4;'), '설명 글은 두 줄일 수 있다');
});

test('눈 한정 곤충: 빈 썰매·루돌프·산타는 크리스마스 철(12/1~12/25)에 눈이 올 때만 나타난다 (2026-12-30, 제보: 12월 25일이 지났는데 산타가 잡혔다)', async () => {
  const { DEFAULT_BUGS, bugColl } = await import('../src/shared/bugs.ts'), W = await import('../src/shared/weather.ts');
  const IDS = ['snowsled', 'snowdeer', 'snowsanta'];
  assert.deepEqual(DEFAULT_BUGS.filter((f) => f.time === 'snow').map((f) => f.id), IDS, '눈 한정 곤충은 이 셋뿐이다');
  reset();
  const a = await enter('a', field(), 6, 4), real = Date.now;
  const kst = (y, m, d) => Date.UTC(y, m - 1, d, -9);
  const find = (from, to, wet) => { for (let t = from; t < to; t += 300000) if (wet ? W.weatherLevel(t) > 0.3 : W.weatherLevel(t) === 0) return t; throw new Error('못 찾음'); };
  // 셋의 가중치만 크게 올려 놓고 (산타는 원래 5만 7천 번에 한 번이라 이 횟수로는 안 보인다) 진짜로 벌레를 1,500번 나타나게 해 본다
  const seen = () => { const ids = new Set(); for (let i = 0; i < 1500; i++) { a.bugs.clear(); a.bugs.trySpawn(0); for (const b of a.bugs.alive) ids.add(b.def.id); } assert.ok(ids.size > 5, '벌레가 나타나기는 한다'); return IDS.filter((id) => ids.has(id)); };
  try {
    bugColl.set(DEFAULT_BUGS.map((f) => (IDS.includes(f.id) ? { ...f, w: 10 } : f)));
    for (const [name, from, to, want] of [
      ['11월의 눈', kst(2026, 11, 15), kst(2026, 12, 1), []], ['12월 1~23일의 눈', kst(2026, 12, 1), kst(2026, 12, 24), IDS], ['크리스마스 이틀', kst(2026, 12, 24), kst(2026, 12, 26), IDS],
      ['12월 26일 뒤의 눈', kst(2026, 12, 26), kst(2027, 1, 1), []], ['1월의 눈', kst(2027, 1, 1), kst(2027, 2, 1), []],
    ]) {
      const t = find(from, to, true); Date.now = () => t; // 시계를 세워 둔다
      assert.equal(a.snowing(), true, `${name}: 눈은 전처럼 온다`);
      assert.deepEqual(seen(), want, name);
    }
    const dry = find(kst(2026, 12, 1), kst(2026, 12, 24), false); Date.now = () => dry;
    assert.equal(a.snowing(), false); assert.deepEqual(seen(), [], '크리스마스 철이라도 눈이 안 오면 없다');
  } finally { Date.now = real; bugColl.set(null); }
});

test('직접 낚시하다 채팅을 켜도 찌가 그대로 있다 (2026-12-30 제보). 밀리거나 걷거나 다른 창이 입력을 막으면 전처럼 거둔다', async () => {
  reset();
  const m = field([]); m.ground[4 * m.w + 5] = M.G.WATER;
  const w = await enter('a', m, 4, 4, 2), STOP = new Error('여기까지');
  let chat = false;
  w.hud.isChatFocused = () => chat; w.hud.typing = () => chat;
  w.contest.tick = () => { throw STOP; }; // 한 프레임 가운데 걸음과 낚시를 보는 데까지만 진짜로 돌린다
  const frame = () => assert.throws(() => w.tick(16, performance.now()), STOP);
  const open = (on) => { chat = on; w.input.enabled = !on; };
  assert.ok(w.fishing.cast()); frame(); assert.ok(w.fishing.active);
  open(true); frame(); frame(); await settle();
  assert.ok(w.fishing.active, '채팅을 켰다'); assert.ok(pres('a').f, '남에게도 낚는 중으로 보인다');
  open(false); frame(); assert.ok(w.fishing.active, '채팅을 닫았다');
  open(true); w.me.moving = true; w.me.moveStart = performance.now(); w.me.moveDur = 1000; frame();
  assert.ok(!w.fishing.active, '글을 치는 중에 밀렸다');
  Object.assign(w.me, { moving: false }); open(false);
  assert.ok(w.fishing.cast()); w.input.enabled = false; frame();
  assert.ok(!w.fishing.active, '채팅이 아닌 창이 입력을 막았다 (행선지 고르기 등)');
});

test('채팅을 치는 중인가: PC 는 채팅칸이 열려 있는 동안, 폰은 키보드가 올라와 있는 동안(재지 못하면 마지막으로 친 뒤 5초). 막 닫은 뒤 잠깐도 그렇다', async () => {
  const { Hud } = await import('../src/game/ui.ts');
  const hud = Object.assign(Object.create(Hud.prototype), { chatInput: {}, typedAt: -1e9, mobile: false }), now = performance.now, act = document.activeElement;
  const kb = (h) => { window.visualViewport = { height: window.innerHeight - h, scale: 1 }; };
  let T = 1e6; performance.now = () => T;
  const open = (on) => { document.activeElement = on ? hud.chatInput : null; hud.typedAt = T; };
  try {
    assert.equal(hud.typing(), false);
    open(true); T += 600_000; assert.equal(hud.typing(), true, 'PC: F 가 글자로 들어가는 동안');
    open(false); T += 1100; assert.equal(hud.typing(), true, '손이 F 로 돌아올 틈'); T += 200; assert.equal(hud.typing(), false);
    hud.mobile = true;
    kb(320); open(true); T += 600_000; assert.equal(hud.typing(), true, '폰: 키보드가 올라와 있다');
    kb(0); assert.equal(hud.typing(), false, '키보드만 내렸다 (채팅칸은 열려 있다)');
    delete window.visualViewport; assert.equal(hud.typing(), false);
    hud.typedAt = T; T += 4900; assert.equal(hud.typing(), true, '키보드를 재지 못해도 방금까지 쳤다'); T += 200; assert.equal(hud.typing(), false);
  } finally { performance.now = now; document.activeElement = act; delete window.visualViewport; }
  assert.ok(read('../src/game/ui.ts').includes("for (const t of ['focus', 'input', 'keydown', 'blur']) this.chatInput.addEventListener(t, () => { this.typedAt = performance.now(); });"));
});

test('집 앞마당의 눈·비: 방 앞벽 아래부터만 내린다. 눈·비 한정 곤충은 전처럼 앞마당에 없다', async () => {
  const { FLOORS, HOME_TIERS } = await import('../src/shared/home.ts');
  const GRASS = new Set([G.GRASS, G.GRASS2, G.FLOWER]);
  for (const t of HOME_TIERS) for (const f of FLOORS) {
    const m = buildHomeMap('h-x', t.tier, '집', { t: t.tier, fl: f.g }), top = homeYardTop(m);
    assert.equal(top, t.ih + 2, `${t.tier}단계`);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (GRASS.has(m.ground[y * m.w + x])) assert.ok(y >= top, '방 안에는 눈밭이 될 바닥이 없다');
    assert.ok(GRASS.has(m.ground[top * m.w]) && !GRASS.has(m.ground[(top - 1) * m.w]), '앞마당은 앞벽 바로 아래 줄부터');
  }
  assert.equal(homeYardTop(M.buildPortalGarden()), null);
  reset();
  const m = buildHomeMap('h-a', 2, '집', { t: 2 }), top = homeYardTop(m);
  const a = await enter('a', m, 4, 3);
  const W = await import('../src/shared/weather.ts'), { serverNow } = await import('../src/firebase/db.ts');
  // 비가 오는 시각과 갠 시각을 찾아 그때로 시계를 옮긴다
  const real = Date.now, base = real();
  const find = (wet) => { for (let d = 0; d < 40 * 86400000; d += 300000) if ((W.weatherLevel(base + d) > 0.3) === wet && (wet || W.weatherLevel(base + d) === 0)) return d; throw new Error('못 찾음'); };
  try {
    const { ServerClock } = await import('../src/shared/clock.ts'); assert.ok(ServerClock);
    for (const wet of [true, false]) {
      const d = find(wet); Date.now = () => base + d; // 시계를 세워 둔다: 비가 세지거나 그치는 중이면 재는 사이에도 값이 바뀐다
      const want = W.weatherLevel(serverNow());
      const v = a.rainView();
      if (want > 0) { assert.deepEqual(v.yard, { x: 0, y: top, w: m.w, h: m.h - top }); assert.equal(v.level, want); a.me.y = top; assert.equal(a.homeRainSound(), want); a.me.y = 3; assert.equal(a.homeRainSound(), want / 2, '방 안에서는 절반 크기로 들린다'); }
      else { assert.equal(v, null); assert.equal(a.homeRainSound(), 0); }
      assert.equal(a.raining(), false, '비 한정 곤충·물고기의 조건은 그대로다');
    }
  } finally { Date.now = real; }
  const render = read('../src/game/render.ts'), world = read('../src/game/world.ts');
  assert.ok(render.indexOf('ctx.clip(); } // 집: 앞마당에만 내린다') < render.indexOf('    drawRain(eng, st.now, st.rain.level, st.rain.snow);\n    if (yard) ctx.restore();'));
  assert.ok(world.includes('this.snowCover = (this.outdoors() || isHomeMapId(this.mapId)) && !winterMap && xmasEvent(serverNow());'), '크리스마스 이틀에는 앞마당의 풀밭도 눈밭');
});

test('신화 소식: 화면 가운데 배너와 같은 내용이 채팅창에도 한 줄 남는다', async () => {
  const { mythicNews } = await import('../src/shared/collection.ts');
  const n = mythicNews({ n: '낚시왕', k: 1 }, { icon: '🐉', name: '용' }, '낚았습니다', '412.5cm');
  assert.deepEqual(n, { title: '🐉 낚시왕 님이 신화 등급 용을(를) 낚았습니다!', sub: '👑 킹 사이즈 412.5cm · 서버 전체에 단 하나의 순간', line: '🐉 낚시왕 님이 신화 등급 용을 낚았습니다! (👑 킹 사이즈 412.5cm)' });
  assert.equal(mythicNews({ n: '가' }, { icon: '💍', name: '게르마늄 반지' }, '낚았습니다', '2.2cm').line, '💍 가 님이 신화 등급 게르마늄 반지를 낚았습니다! (2.2cm)');
  assert.ok(mythicNews({ n: '가' }, { icon: '🐉', name: '용 V2' }, '낚았습니다', '1cm').line.includes('용 V2을(를)'));
  reset();
  const { DEFAULT_FISH } = await import('../src/shared/fish.ts'), { DEFAULT_BUGS } = await import('../src/shared/bugs.ts');
  const a = await enter('a', field(), 2, 2);
  a.fishing.start(); a.bugs.start(); await settle();
  const f = DEFAULT_FISH.find((x) => x.rarity === 4), g = DEFAULT_BUGS.find((x) => x.rarity === 4), low = DEFAULT_FISH.find((x) => x.rarity === 3);
  globalThis.__rtdb.set({ path: 'fish/feed/k1' }, { u: 'z', n: '남', f: f.id, s: 100, ts: Date.now() + 5 });
  globalThis.__rtdb.set({ path: 'bug/feed/k1' }, { u: 'z', n: '남', f: g.id, s: 3, ts: Date.now() + 5 });
  globalThis.__rtdb.set({ path: 'fish/feed/k2' }, { u: 'z', n: '남', f: low.id, s: 100, ts: Date.now() + 5 });
  await settle();
  const lines = a.lines.filter((e) => e.text.includes('신화 등급'));
  assert.equal(lines.length, 2, '낚시와 채집 하나씩. 전설은 안 뜬다'); assert.ok(lines.every((e) => e.channel === 'notice'));
  assert.equal(a.said.filter((t) => t.includes('신화 등급')).length, 2, '배너는 그대로 뜬다');
  a.fishing.stop(); a.bugs.stop();
});

test('부서진 횟수: 부서지는 쓰기에 같이 실리고, 명품과 킹 낚싯대의 각성 단계마다 따로 센다', async () => {
  assert.deepEqual([S.breakKey('rod2', 3), S.breakKey(S.KING_ROD_ID), S.breakKey(S.KING_ROD_ID, 2), S.breakKey(S.KING_ROD_ID, 9)], ['rod2', 'rod3-0', 'rod3-2', 'rod3-5']);
  const brk = { rod2: 12, 'rod3-0': 4, 'rod3-1': 3, 'rod3-5': 1, 'rod3-9': 7 };
  assert.deepEqual(S.breakCount(brk, 'rod2'), { n: 12, by: [] });
  assert.deepEqual(S.breakCount(brk, S.KING_ROD_ID), { n: 8, by: [{ level: 0, n: 4 }, { level: 1, n: 3 }, { level: 5, n: 1 }] });
  assert.equal(S.breakText(brk, S.KING_ROD_ID), '💥 강화하다 부서진 횟수 8번 (각성 전 4번 · 각성 1단계 3번 · 각성 5단계 1번) · 2026.12.22부터 셌어요');
  assert.equal(S.breakText(undefined, 'rod2'), '💥 강화하다 부서진 횟수 0번 · 2026.12.22부터 셌어요');
  // 진짜 강화를 부서질 때까지
  reset();
  const roll = Math.random;
  try {
    for (const [rod, own, need, key] of [['rod2', { rod2: true }, { rs: 20 }, 'rod2'], ['rod3', { rod2: true, rod3: true }, { rs: 30, ks: 20, gn: 50 }, 'rod3-0'], ['rod3', { rod2: true, rod3: true, kaw1: true, kaw2: true }, { rs: 30, ks: 20, gn: 50 }, 'rod3-2']]) {
      reset();
      DB.data.users = { a: { own } }; DB.data.wallet = { a: { c: 0, e: 0, es: 5, b: rod, ...need } };
      const a = await enter('a', field(), 2, 2, 0, { own });
      a.wallet.start(); await settle();
      Math.random = () => 0.9999;
      const before = DB.writes.length;
      const r = rod === 'rod2' ? await a.wallet.enhanceRod() : await a.wallet.enhanceKing();
      Math.random = roll; await settle();
      assert.notEqual(r, 'ok', `${key}: ${JSON.stringify(r)}`);
      assert.deepEqual(DB.data.users.a.brk, { [key]: 1 }, key);
      assert.equal(DB.data.users.a.own?.[rod], undefined, '낚싯대는 부서졌다');
      const w = DB.writes.slice(before).find((f) => `users/a/brk/${key}` in f);
      assert.ok(w && `users/a/own/${rod}` in w, '낚싯대를 지우는 쓰기와 한 번에 간다');
    }
  } finally { Math.random = roll; }
  const shopui = read('../src/game/shopui.ts');
  assert.ok(shopui.includes("h.wallet.breakNote('rod2')") && (shopui.match(/h\.wallet\.breakNote\(KING_ROD_ID\)/g) || []).length === 2, '상점 장비 탭: 명품 줄과 킹 줄(제작할 때 · 강화할 때)');
});

test('다른 기기에서 하다가 새로고침 없이 돌아온 사람: 도감의 마릿수를 서버에서 다시 읽는다 (낚시 · 곤충)', async () => {
  // 제보(2026-12-24): "기록 저장에 실패했습니다"가 가끔 뜨고, 어떤 물고기는 저장되고 어떤 물고기는 안 된다.
  // 규칙은 도감의 마릿수가 서버 값보다 정확히 1 많아야 받는데, 화면은 그 수를 외워 두고 쓴다. 밀려난 화면에서 다시 로그인하면 외운 수가 옛것이었다
  const fish = await import('../src/shared/fish.ts'), bugs = await import('../src/shared/bugs.ts');
  reset();
  DB.data.users = { a: { nick: 'a' } };
  const count = (kind, id) => DB.data[kind]?.book?.a?.[id]?.c ?? 0;
  const played = []; // [종류, 종, 적히기 전의 수, 적힌 수]
  const fishOne = async (w, id) => { const n = count('fish', id); w.fishing.fish = fish.fishById(id); w.fishing.castPond = false; await w.fishing.catchFish(); await settle(); played.push(['fish', id, n, count('fish', id)]); };
  const bugOne = async (w, id) => { const n = count('bug', id); await w.bugs.catchBug(bugs.bugColl.byId(id)); await settle(); played.push(['bug', id, n, count('bug', id)]); };
  const bugId = bugs.DEFAULT_BUGS.find((b) => !b.junk).id;
  const come = async () => { const w = await enter('a', field(), 2, 2); w.catchNote = () => {}; return w; }; // 한 줄 소식은 화면에 그리는 것이라 뺀다
  const pc = await come();
  for (const id of ['medaka', 'medaka', 'carp', 'crucian']) await fishOne(pc, id);
  await bugOne(pc, bugId); await bugOne(pc, bugId);
  // 폰으로 들어간다: PC 화면은 밀려나고, 폰에서 송사리 셋 · 잉어 하나 · 곤충 하나를 더 잡는다 (폰의 페이지는 따로 외운다: 서버 값만 바꾼다)
  await pc.net.leave(true);
  DB.data.fish.book.a.medaka.c += 3; DB.data.fish.book.a.carp.c += 1; DB.data.bug.book.a[bugId].c += 1;
  // PC 의 같은 페이지에서 다시 로그인한다 (새로고침하지 않는다)
  const back = await come();
  const reads = DB.reads.length;
  for (const id of ['medaka', 'carp', 'crucian', 'medaka']) await fishOne(back, id);
  await bugOne(back, bugId); await bugOne(back, bugId);
  assert.deepEqual([count('fish', 'medaka'), count('fish', 'carp'), count('fish', 'crucian'), count('bug', bugId)], [7, 3, 2, 5]);
  assert.ok(played.every(([, , before, after]) => after === before + 1), JSON.stringify(played.filter(([, , b, a]) => a !== b + 1)));
  assert.deepEqual(DB.reads.slice(reads).filter((p) => /^(fish|bug)\/book\//.test(p)), ['fish/book/a/medaka', 'fish/book/a/carp', 'fish/book/a/crucian', `bug/book/a/${bugId}`], '다시 읽는 것은 종마다 처음 한 번뿐이다');
  await back.net.leave(true);
});
