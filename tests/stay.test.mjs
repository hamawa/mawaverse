// v104 시험 (2026-12-22): 새로고침 뒤 원래 자리(의자 포함) · 밀거나 당겨서 의자에 앉히기 · 이모트 고정 · 쓸 빠따 바꾸기(폰 버튼 · B 키) ·
// 집 앞마당의 눈·비 · 신화 소식의 채팅 한 줄 · 낚싯대가 부서진 횟수. 진짜 World 를 메모리 데이터베이스에 붙여 돌린다 (tests/world-lib.mjs). 실행: node --test tests/stay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DB, M, field, reset, enter, pres, settle, sleep } from './world-lib.mjs';

const { O, G, isSeatAt, startSpot, homeYardTop, buildHomeMap } = M;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r/g, '');
const S = await import('../src/shared/shop.ts');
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
  // 정원·클럽·경마공원·겨울 낚시터의 모든 의자
  for (const f of [M.buildPortalGarden, M.buildClubMap, M.buildRaceParkMap, M.buildWinterMap]) {
    const g = f();
    let n = 0;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (isSeatAt(g, x, y)) { n++; assert.deepEqual(startSpot(g, { x, y }, free), { x, y, sit: true }, `${g.id} ${x},${y}`); }
    assert.ok(n >= 2, g.id);
  }
  const world = read('../src/game/world.ts');
  assert.ok(world.includes('const spawn = startSpot(this.map, lastHere, (x, y) => occupied.has(`${x},${y}`) || tree(x, y));'));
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

test('이모트 고정(PC): 누르고 있으면 뗄 때까지 이어진다. 이어지는 동안 서버로 되풀이해 보내지 않는다', async () => {
  reset();
  const m = field([[5, 3, O.CHAIR]]);
  const a = await enter('a', m, 2, 2), b = await enter('b', m, 6, 6);
  const eWrites = () => DB.writes.filter((f) => Object.keys(f).some((k) => k.startsWith('players/a/e'))).length;
  // 짧게 누르면 전과 같다: 쓰기 하나, 고정 없음
  a.emoteKey(3); await settle(); a.freeEmote(); await sleep(650); await settle();
  assert.equal(pres('a').e.t, 3); assert.equal(pres('a').e.h, undefined); assert.equal(eWrites(), 1); assert.equal(a.heldEmote(), 0);
  // 길게: 0.5초 뒤 고정 표시 하나, 떼면 그 표시를 지운다
  a.emoteKey(5); await sleep(650); await settle();
  assert.deepEqual([pres('a').e.t, pres('a').e.h], [5, 1]); assert.equal(a.heldEmote(), 5); assert.equal(eWrites(), 3); assert.equal(a.hud.held, true);
  assert.equal(b.players.get('a').st.e.h, 1, '남의 화면에도 이어지는 것으로 온다');
  const at = b.players.get('a').poseAt;
  await sleep(120); assert.equal(eWrites(), 3, '이어지는 동안 보내는 것이 없다');
  a.freeEmote(); await settle();
  assert.equal(pres('a').e.h, undefined); assert.equal(a.heldEmote(), 0); assert.equal(a.hud.held, false); assert.equal(b.players.get('a').poseAt, at, '끝날 때 이모트가 처음부터 다시 나오지 않는다');
  // 나중에 들어온 사람에게도 보인다
  a.pinEmote(8); await settle();
  const c = await enter('c', m, 9, 6);
  assert.equal(c.players.get('a').emoteId, 8); assert.equal(c.players.get('a').pose, 'heart');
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
  assert.ok(world.includes('if (this.keyEmote && (!a.emoteUp || a.emoteUp === this.keyEmote)) this.freeEmote();'), '폰에서 고정해 둔 것은 창이 뒤로 가도 풀리지 않는다 (누르고 있는 키가 없다)');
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
  assert.ok(ui.includes('bTimer = window.setTimeout(() => { bDone = true; h.useSettings(); }, LONG_PRESS_MS);') && ui.includes('bDone = true; h.batCycle(); });'));
  assert.ok(world.includes('this.wallet.listen(() => this.hud.setBatBtn(this.wallet.batBtn()));'), '가진 수가 바뀌면 바로 따라간다');
  assert.ok(world.includes('if (!this.hud.mobile && this.usePanel?.shown && this.contest.active()) this.usePanel.close();'), '폰에서는 대회 중에도 판을 열어 둘 수 있다 (TAB 을 점수판과 나눠 쓰는 것은 PC 뿐이다)');
  assert.ok(panel.includes('this.h.mobile ? USE_FOOT.mobile : USE_FOOT.pc'), 'TAB 이 없는 폰에 TAB 이라고 적지 않는다');
  // 이모트 버튼과 같은 크기, 한 칸 위: 세 배치(보통 · 낮은 화면 · 영상을 위에 붙였을 때) 모두 밀치기 버튼과 같은 높이
  const bottom = (re) => Number(re.exec(css)?.[1]);
  for (const [name, emote, bat, step] of [['보통', /\n#mbtn-emote \{ [^}]*bottom: (\d+)px/, /\n#mbtn-bat \{ [^}]*bottom: (\d+)px/, 62], ['낮은 화면', /body\.mobile #mbtn-emote \{ [^}]*bottom: (\d+)px/, /body\.mobile #mbtn-bat \{ [^}]*bottom: (\d+)px/, 52], ['영상', /body\.dj-dock #mbtn-emote \{ [^}]*bottom: (\d+)px/, /body\.dj-dock #mbtn-bat \{ [^}]*bottom: (\d+)px/, 54]]) assert.equal(bottom(bat) - bottom(emote), step, name);
});

test('도움말: B 키와 빠따 버튼, 이모트 고정이 적혀 있다', async () => {
  const { KEY_ROWS, KEY_HELP, COACH_TARGETS } = await import('../src/game/helpui.ts');
  assert.equal(KEY_ROWS.flat().find((c) => c.k === 'B')?.cap, '빠따');
  const help = Object.fromEntries(KEY_HELP.map((h) => [h.g, `${h.keys} ${h.text}`]));
  assert.ok(help.fight.includes('· B') && help.fight.includes('쓸 빠따 바꾸기')); assert.ok(help.emote.includes('누르고 있는 동안'));
  const t = (sel) => COACH_TARGETS.find((c) => c.sel.includes(sel));
  assert.ok(t('#mbtn-bat').text.includes('미끼')); assert.ok(t('#mbtn-emote').text.includes('고정'));
  assert.equal(t('title="밀치기"').anchor, '#mbtn-bat button', '밀치기의 설명은 빠따 버튼 너머에 놓는다');
  assert.ok(read('../src/game/helpui.ts').includes('t.anchor && !anchor ? 0 : t.dy ?? 0'), '빠따 버튼이 안 보이는 사람은 밀치기 바로 옆');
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
      const d = find(wet); Date.now = () => real() + d;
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
