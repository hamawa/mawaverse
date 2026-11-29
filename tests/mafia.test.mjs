// 마피아 시험 (src/game/mafia.ts MafiaMgr, src/shared/mafia.ts, src/game/engine.ts viewScale). 실행: node --test tests/mafia.test.mjs
// 2026-11-28 건의·제보 일곱 건을 다시 내지 않게: 미션 F(걸음이 끝나기 전에 누른 F · 분수 둘레), 과반이면 바로 집계, 안개 시간(참가 인원 × 3초),
// 게임 중의 같은 걸음·시야 한도, 생존 수를 보여 주지 않는 것. Firebase 를 가짜로 바꿔 돌린다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

globalThis.window = globalThis;
globalThis.__fb = { updates: [], sets: [], now: 1_800_000_000_000, roles: null };
const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
const STUBS = {
  'firebase/database': `
    export const ref = (_db, path) => ({ path: path ?? '' });
    export const update = async (_r, v) => { globalThis.__fb.updates.push(v); };
    export const set = async (r, v) => { globalThis.__fb.sets.push([r.path, v]); };
    export const get = async () => ({ val: () => globalThis.__fb.roles });
    export const onValue = () => () => {};
    export const serverTimestamp = () => '__ts';`,
  '../firebase/app': 'export const db = {};',
  '../firebase/db': 'export const serverNow = () => globalThis.__fb.now;',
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

const { MafiaMgr } = await import('../src/game/mafia.ts');
const M = await import('../src/shared/mafia.ts');
const { viewScale } = await import('../src/game/engine.ts');
const { TILE } = await import('../src/shared/config.ts');
const FB = globalThis.__fb;

// 시각은 시험이 정한다 (버티기는 performance.now 로 잰다)
let T = 1000;
performance.now = () => T;
const DEF = (id) => M.TASK_DEFS.find((d) => d.id === id);
const FOUNTAIN = { def: DEF('fountain'), x: 10, y: 10 }; // 2×2: (10,10)~(11,11)
const LAMP = { def: DEF('lamp'), x: 20, y: 20 };         // 1×1

// 참가자 다섯(me·a·b·c·d), 게임 중. host: 진행을 맡는 사람 (me 가 아니면 접속해 있는 것으로 둔다: 내 화면은 진행 일을 하지 않는다)
function setup({ host = 'a', role = 'c', alive = true, st = 'play', players = ['me', 'a', 'b', 'c', 'd'], tasks = { fountain: false, lamp: false } } = {}) {
  T += 100_000;
  FB.updates.length = 0; FB.sets.length = 0; FB.roles = Object.fromEntries(players.map((u) => [u, u === 'a' ? 'm' : 'c']));
  const toasts = [];
  const w = {
    uid: 'me', mapId: 'main', me: { x: 9, y: 10, moving: false, moveStart: 0, moveDur: 160 },
    players: new Map(players.filter((u) => u !== 'me').map((u) => [u, { uid: u, x: 50, y: 30, st: { n: u } }])),
    onMyMap: () => true, toast: (m) => toasts.push(m), wallet: { earn: async () => {} }, events: { emit: () => {} },
  };
  const mgr = new MafiaMgr(w);
  mgr.spots = [FOUNTAIN, LAMP];
  mgr.role = role;
  mgr.game = { st, host, at: FB.now - 60_000, players: Object.fromEntries(players.map((u, j) => [u, { n: u, a: 'm01', alive: u === 'me' ? alive : true, j }])), tasks: { me: { ...tasks } } };
  return { mgr, w, toasts };
}
const taskDone = (id) => FB.sets.some(([p, v]) => p === `mafia/game/tasks/me/${id}` && v === true);

test('미션 F: 자리에 닿기 직전(걸음이 끝나기 전)에 누른 F 도 받는다. 그 걸음이 끝난 때부터 5초를 잰다', () => {
  const { mgr, w, toasts } = setup();
  // 분수 왼쪽 칸 (9,10) 으로 들어가는 걸음의 한가운데. 안내는 도착할 칸을 기준으로 이미 떠 있다
  Object.assign(w.me, { x: 9, y: 10, moving: true, moveStart: T, moveDur: 160 });
  const step = T;
  T += 100;
  const a = mgr.action();
  assert.equal(a?.kind, 'task');
  mgr.beginTask(a.spot, a.fake);
  mgr.tick(T);
  assert.equal(mgr.holding(), FOUNTAIN, '걷는 중이라고 취소하지 않는다 (전에는 여기서 조용히 취소됐다)');
  assert.equal(mgr.holdProgress(), 0, '걸음이 끝나기 전에는 아직 0');
  T = step + 160; w.me.moving = false; // 걸음이 끝났다
  mgr.tick(T);
  assert.equal(mgr.holding(), FOUNTAIN);
  T = step + 160 + M.TASK_HOLD_MS - 1; mgr.tick(T);
  assert.equal(taskDone('fountain'), false, '누른 때가 아니라 걸음이 끝난 때부터 5초다');
  T = step + 160 + M.TASK_HOLD_MS; mgr.tick(T);
  assert.equal(taskDone('fountain'), true);
  assert.equal(mgr.holding(), null);
  assert.ok(toasts.some((t) => t.includes('완료')));
});

test('미션 F: 버티는 동안 새로 움직이면(걷기·밀림) 취소된다. 걸음이 거부돼 자리 옆이 아니게 돼도 취소된다', () => {
  // 서서 시작 → 움직임
  let { mgr, w } = setup();
  mgr.beginTask(FOUNTAIN, false);
  T += 1000; mgr.tick(T);
  assert.equal(mgr.holding(), FOUNTAIN);
  Object.assign(w.me, { moving: true, moveStart: T, x: 8 });
  mgr.tick(T);
  assert.equal(mgr.holding(), null);
  // 걷는 중에 시작 → 그 걸음이 끝난 뒤 또 한 걸음
  ({ mgr, w } = setup());
  Object.assign(w.me, { moving: true, moveStart: T });
  mgr.beginTask(FOUNTAIN, false);
  T += 160; w.me.moving = false; mgr.tick(T);
  assert.equal(mgr.holding(), FOUNTAIN);
  T += 500; Object.assign(w.me, { moving: true, moveStart: T }); mgr.tick(T);
  assert.equal(mgr.holding(), null, '시작할 때 하던 걸음만 봐준다');
  // 걷는 중에 시작했는데 그 걸음이 거부돼 두 칸 밖으로 되돌아갔다
  ({ mgr, w } = setup());
  Object.assign(w.me, { moving: true, moveStart: T });
  mgr.beginTask(FOUNTAIN, false);
  T += 160; Object.assign(w.me, { moving: false, x: 8 }); mgr.tick(T);
  assert.equal(mgr.holding(), null);
  T += M.TASK_HOLD_MS + 1000; mgr.tick(T);
  assert.equal(taskDone('fountain'), false);
});

test('미션 F: 분수(2×2)는 둘레 12칸 어디서든 된다. 한 칸짜리는 옆 8칸', () => {
  const { mgr, w } = setup();
  const around = [];
  for (let y = 9; y <= 12; y++) for (let x = 9; x <= 12; x++) if (!(x >= 10 && x <= 11 && y >= 10 && y <= 11)) around.push([x, y]);
  assert.equal(around.length, 12);
  for (const [x, y] of around) { Object.assign(w.me, { x, y }); assert.equal(mgr.action()?.kind, 'task', `분수 옆 (${x},${y})`); assert.equal(mgr.action().spot, FOUNTAIN); }
  for (const [x, y] of [[8, 10], [13, 11], [10, 8], [11, 13], [8, 8], [13, 13]]) { Object.assign(w.me, { x, y }); assert.equal(mgr.action(), null, `두 칸 밖 (${x},${y})`); }
  let n = 0;
  for (let y = 18; y <= 22; y++) for (let x = 18; x <= 22; x++) { Object.assign(w.me, { x, y }); if (mgr.action()?.kind === 'task') n++; }
  assert.equal(n, 8);
  // 계산만: 오브젝트 안과 두 칸 밖은 아니다
  assert.equal(M.nearTaskSpot(10, 10, 10, 10, 14), false);
  assert.equal(M.nearTaskSpot(12, 12, 10, 10, 14), true);
  assert.equal(M.nearTaskSpot(12, 12, 10, 10, 10), false, '한 칸짜리였다면 두 칸 밖이다');
});

test('회의: 한 사람에게 과반이 모이면 남은 표·남은 시간을 기다리지 않고 바로 집계한다', () => {
  const meetAt = () => FB.now - 5000; // 토론이 막 시작됐다
  const run = (votes, players) => {
    const { mgr } = setup({ host: 'me', players });
    mgr.game.meet = { by: 'a', kind: 'button', at: meetAt(), votes };
    mgr.tick(T);
    return FB.updates.find((u) => 'mafia/game/meet/result' in u) || null;
  };
  const five = ['me', 'a', 'b', 'c', 'd'], six = [...five, 'e'];
  // 다섯 명: 세 표면 과반
  let r = run({ me: 'a', b: 'a', c: 'a' }, five);
  assert.ok(r, '과반이면 바로');
  assert.equal(r['mafia/game/meet/result'].out, 'a');
  assert.equal(r['mafia/game/players/a/alive'], false);
  assert.equal(run({ me: 'a', b: 'a' }, five), null, '두 표는 과반이 아니다: 기다린다');
  assert.equal(run({ me: 'a', b: 'a', c: 'b' }, five), null);
  assert.equal(run({ me: 'skip', b: 'skip', c: 'skip' }, five), null, '기권은 과반이어도 추방이 아니다: 남은 표를 기다린다');
  // 여섯 명: 세 표는 딱 절반이라 아니다, 네 표부터
  assert.equal(run({ me: 'a', b: 'a', c: 'a' }, six), null);
  assert.equal(run({ me: 'a', b: 'a', c: 'a', d: 'a' }, six)?.['mafia/game/meet/result'].out, 'a');
  // 전처럼: 모두 투표하면 과반이 없어도 집계 (추방 없음)
  r = run({ me: 'a', a: 'b', b: 'a', c: 'b', d: 'skip' }, five);
  assert.ok(r && r['mafia/game/meet/result'].out === null);
  // 계산만
  assert.equal(M.meetDecided({ x: 'a', y: 'a', z: 'a' }, ['x', 'y', 'z', 'p', 'q']), true);
  assert.equal(M.meetDecided({ x: 'a', y: 'a' }, ['x', 'y', 'z', 'p', 'q']), false);
  assert.equal(M.meetDecided({}, []), true);
});

test('안개: 시간은 참가 인원 × 3초 (5명 15초 … 10명 30초). 죽은 사람도 인원에 든다', () => {
  assert.deepEqual([5, 6, 7, 8, 9, 10].map(M.fogMs), [15000, 18000, 21000, 24000, 27000, 30000]);
  assert.equal(M.fogMs(3), 15000);
  assert.equal(M.fogMs(14), 30000);
  assert.equal(M.fogMs(NaN), 15000);
  const t = FB.now;
  assert.equal(M.sabState({ k: 1, at: t }, t + 14999, 5), 'fog');
  assert.equal(M.sabState({ k: 1, at: t }, t + 15000, 5), 'none');
  assert.equal(M.sabState({ k: 1, at: t }, t + 15000, 6), 'fog');
  assert.equal(M.sabState({ k: 1, at: t }, t + 29999), 'fog', '인원을 안 넘기면 가장 긴 값');
  // 진행기: 다섯 명 판에서 16초 지난 안개는 끝났고, 여섯 명 판에서는 아직이다
  let { mgr } = setup();
  mgr.sab = { k: 1, at: FB.now - 16000 };
  assert.equal(mgr.sabNow(), 'none');
  ({ mgr } = setup({ players: ['me', 'a', 'b', 'c', 'd', 'e'] }));
  mgr.sab = { k: 1, at: FB.now - 16000 };
  assert.equal(mgr.sabNow(), 'fog');
  assert.equal(mgr.sabLeftMs(), 2000);
  assert.equal(mgr.fogSeconds(), 18, '알림 글에 적는 시간');
  assert.ok(!readFileSync(new URL('../src/game/world.ts', import.meta.url), 'utf8').includes('30초 동안'), '알림 글에 옛 시간이 박혀 있지 않다');
  mgr.game.players.e.alive = false; // 한 사람이 죽어도 안개 시간은 그대로다
  assert.equal(mgr.sabLeftMs(), 2000);
  assert.ok(M.FOG_CD_MS > M.fogMs(M.MAFIA_MAX), '걸려 있는 동안에는 또 못 건다');
});

test('같은 걸음·시야 한도: 게임 중의 살아 있는 참가자에게만 걸린다', () => {
  assert.equal(setup().mgr.inPlay(), true);
  assert.equal(setup({ alive: false }).mgr.inPlay(), false, '유령은 풀린다');
  assert.equal(setup({ st: 'lobby' }).mgr.inPlay(), false);
  assert.equal(setup({ st: 'end' }).mgr.inPlay(), false);
  const { mgr } = setup();
  delete mgr.game.players.me;
  assert.equal(mgr.inPlay(), false, '구경꾼');
  mgr.game = null;
  assert.equal(mgr.inPlay(), false);
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const world = read('../src/game/world.ts');
  assert.ok(world.includes('(this.mafia.inPlay() ? STEP_MS : this.input.running ? STEP_MS / 2 : this.petRide.walkMs())'), '달리기·펫 속도 대신 기본 걸음');
  assert.ok(world.includes('this.engine.setViewCap(this.mafia.inPlay() ? MAFIA_VIEW : null);'));
});

test('시야 한도: 화면이 아무리 넓어도(브라우저 배율을 줄여도) 가로 화면은 20×12칸 · 세로 화면은 12×24칸 넘게 보이지 않는다', () => {
  const cap = M.MAFIA_VIEW;
  assert.deepEqual([cap.long, cap.short, cap.tall], [20, 12, 24]);
  // 한도가 없으면 전과 같다
  assert.deepEqual([[1920, 950], [800, 600], [402, 714]].map(([w, h]) => viewScale(w, h, null)), [2, 1.5, 1.25]);
  // PC 는 좁아진다 (2026-11-29, 저장소 주인: PC 는 시야가 넓어 마피아가 너무 어렵다): FHD 100% 는 30×15칸 → 20×10칸
  assert.equal(viewScale(1920, 950, cap, 1), 3);
  assert.equal(viewScale(1280, 650, cap, 1.5), 2);   // 노트북(가로 1280)은 원래 20칸이라 그대로
  // 세로로 든 폰은 그대로다: 아이폰 17 프로 사파리 402×714 · 홈 화면 앱 402×874 · 큰 폰 440×932 · 작은 폰 360×780
  for (const [w, h] of [[402, 714], [402, 874], [440, 932], [360, 780]]) assert.equal(viewScale(w, h, cap, 3), 1.25, `${w}×${h}`);
  // PC 와 폰이 보는 넓이가 비슷하다 (전에는 PC 가 2.5배였다)
  const area = (w, h) => (w / viewScale(w, h, cap) / TILE) * (h / viewScale(w, h, cap) / TILE);
  const ratio = area(1920, 950) / area(402, 714);
  assert.ok(ratio > 0.8 && ratio < 1.25, `PC ${area(1920, 950).toFixed(0)}칸 · 폰 ${area(402, 714).toFixed(0)}칸`);
  // 브라우저 배율 25%: 화면이 네 배로 넓어진 것과 같다 → 보이는 칸 수는 100% 때와 같다
  assert.equal(viewScale(7680, 3800, cap, 0.25), 12);
  // 어떤 크기·기기 배율에서도 한도 안이고, 키운 배율은 타일 한 칸이 기기 픽셀의 정수다
  for (const [w, h] of [[2560, 1300], [3440, 1300], [3840, 2000], [5120, 2700], [1000, 1000], [800, 2000], [1500, 3000], [9600, 4750], [900, 1300], [768, 1024]]) {
    for (const dpr of [0.25, 0.5, 1, 1.25, 1.5, 2, 3]) {
      const s = viewScale(w, h, cap, dpr), cols = w / s / TILE, rows = h / s / TILE;
      const [mc, mr] = w >= h ? [cap.long, cap.short] : [cap.short, cap.tall];
      assert.ok(cols <= mc + 1e-9 && rows <= mr + 1e-9, `${w}×${h} @${dpr}: ${cols.toFixed(1)}×${rows.toFixed(1)}칸`);
      assert.ok(s >= viewScale(w, h, null), '한도는 넓히지 않는다 (좁히기만)');
      if (s > viewScale(w, h, null)) assert.ok(Math.abs(s * TILE * dpr - Math.round(s * TILE * dpr)) < 1e-6, `${w}×${h} @${dpr}: 타일 ${s * TILE * dpr}px`);
    }
  }
  // 세로 한도(tall)를 따로 주지 않으면 긴 변 한도를 쓴다
  const plain = { long: 30, short: 17 };
  assert.ok(2000 / viewScale(800, 2000, plain) / TILE <= 30 + 1e-9);
});

test('화면: 살아 있는 사람 수를 보여 주지 않고, 참가자는 🕵 · 구경꾼은 흐리게', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const ui = read('../src/game/mafiaui.ts');
  assert.ok(!ui.includes('생존 '), '위쪽 바·모집 창 어디에도 생존 수가 없다 (숫자가 줄면 방금 누가 죽었는지 안다)');
  assert.ok(ui.includes('한 사람에게 과반이 모이거나'));
  assert.ok(ui.includes('참가 인원 × 3초') && !ui.includes('안개(30초'));
  const world = read('../src/game/world.ts');
  assert.ok(world.includes("return ghost ? '👻 ' : this.mafia.playing && this.mafia.isAlive(uid) ? '🕵 ' : '';"));
  assert.ok(world.includes('faint: watching && !this.mafia.isParticipant(rp.uid)'));
  const render = read('../src/game/render.ts');
  assert.ok(render.includes('if (e.faint) ctx.globalAlpha = FAINT_ALPHA;'));
  assert.ok(render.includes('const fade = e.faint || ents.some('));
});

test('회의: 투표 마감 10초 전에는 초읽기가 드러난다 (붉은 글자·깜빡임·삑 소리. 아래의 단추는 밀리지 않는다)', () => {
  assert.equal(M.MEET_HURRY_MS, 10000);
  assert.ok(M.MEET_HURRY_MS < M.MEET_VOTE_MS, '초읽기는 투표 시간 안에서만');
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const ui = read('../src/game/mafiaui.ts'), css = read('../src/styles.css'), audio = read('../src/game/audio.ts');
  assert.ok(ui.includes("const hurry = mp.phase === 'vote' && mp.leftMs > 0 && mp.leftMs <= MEET_HURRY_MS;"), '투표 단계의 마지막 10초만 (토론 중·결과가 나온 뒤에는 아니다)');
  assert.ok(ui.includes("if (hurry && sec !== this.hurrySec) sfx('tick', { k: sec <= 3 ? 1 : 0 });"), '1초에 한 번, 마지막 3초는 높게');
  assert.ok(ui.includes('const unvoted = hurry && me.alive && !myVote;'), '아직 안 찍은 산 사람에게만 따로 알린다');
  assert.ok(audio.includes("case 'tick':"));
  // 글자는 transform 으로만 키운다: 글자 크기·여백을 바꾸면 줄 높이가 달라져 아래의 지목·기권 단추가 밀린다 (누르려던 단추가 움직인다)
  // 키우는 것은 글자 너비만 한 span 이다: 줄 전체를 키우면 판이 옆으로 넘쳐 가로 스크롤이 생긴다
  const line = /#mafia-meet \.phase\.hurry \{([^}]*)\}/.exec(css)[1], word = /#mafia-meet \.phase\.hurry span \{([^}]*)\}/.exec(css)[1];
  assert.ok(word.includes('display: inline-block') && word.includes('transform: scale(') && !line.includes('transform'));
  assert.ok(!/font-size|margin|padding|height/.test(line + word), line + word);
  assert.ok(ui.includes("const ph = el('div', { class: 'phase hurry' }); ph.append(el('span', {"));
  // 화면 가운데의 큰 숫자는 자리를 차지하지 않고 눌리지 않는다 (그 아래의 지목 단추를 가로막으면 안 된다)
  const count = /#mafia-meet \.count \{([^}]*)\}/.exec(css)[1];
  assert.ok(count.includes('position: fixed') && count.includes('pointer-events: none'), count);
  assert.ok(ui.includes("if (hurry) box.prepend(el('div', { class: 'count', text: String(sec) }));"), '맨 앞에 넣어야 카드 뒤에 깔린다');
});
