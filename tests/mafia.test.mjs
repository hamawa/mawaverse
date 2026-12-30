// 마피아 시험 (src/game/mafia.ts MafiaMgr, src/shared/mafia.ts, src/game/engine.ts viewScale). 실행: node --test tests/mafia.test.mjs
// 2026-11-28 건의·제보 일곱 건을 다시 내지 않게: 미션 F(걸음이 끝나기 전에 누른 F · 분수 둘레), 과반이면 바로 집계, 안개 시간(참가 인원 × 3초),
// 게임 중의 같은 걸음·시야 한도, 생존 수를 보여 주지 않는 것. Firebase 를 가짜로 바꿔 돌린다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

globalThis.window = globalThis;
globalThis.__fb = { updates: [], sets: [], gets: [], now: 1_800_000_000_000, roles: null };
const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
const STUBS = {
  'firebase/database': `
    export const ref = (_db, path) => ({ path: path ?? '' });
    export const update = async (_r, v) => { globalThis.__fb.updates.push(v); };
    export const set = async (r, v) => { globalThis.__fb.sets.push([r.path, v]); };
    export const get = async (r) => ({ val: () => { const all = globalThis.__fb.roles, m = /^mafia\\/roles\\/(.+)$/.exec(r.path); globalThis.__fb.gets.push(r.path); return m ? (all?.[m[1]] ?? null) : all; } });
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
  FB.updates.length = 0; FB.sets.length = 0; FB.gets.length = 0; FB.roles = Object.fromEntries(players.map((u) => [u, u === 'a' ? 'm' : 'c']));
  const toasts = [], events = [];
  const w = {
    uid: 'me', mapId: 'main', me: { x: 9, y: 10, moving: false, moveStart: 0, moveDur: 160 },
    players: new Map(players.filter((u) => u !== 'me').map((u) => [u, { uid: u, x: 50, y: 30, st: { n: u } }])),
    onMyMap: () => true, toast: (m) => toasts.push(m), wallet: { earn: async () => {} }, events: { emit: (name, e) => events.push([name, e]) },
  };
  const mgr = new MafiaMgr(w);
  mgr.spots = [FOUNTAIN, LAMP];
  mgr.role = role;
  mgr.game = { st, host, at: FB.now - 60_000, players: Object.fromEntries(players.map((u, j) => [u, { n: u, a: 'm01', alive: u === 'me' ? alive : true, j }])), tasks: { me: { ...tasks } } };
  return { mgr, w, toasts, events };
}
const flush = () => new Promise((r) => setTimeout(r, 0)); // 가짜 get 의 답이 처리될 때까지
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
  assert.ok(render.includes('const fade = e.loud ? undefined : e.faint || ents.some('));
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

// ---- 2026-11-30 건의 넷: 직업을 아는 범위 (shared/mafia.ts "직업을 아는 범위") ----
// setup 의 역할: a 만 마피아. 일곱 명 판은 a·b 가 마피아
const SEVEN = ['me', 'a', 'b', 'c', 'd', 'e', 'f'];
const two = (o = {}) => { const s = setup({ players: SEVEN, ...o }); FB.roles.b = 'm'; return s; };

test('직업 공개: 살아 있는 시민은 아무도 모른다. 방장이 승패를 가리려고 읽은 역할은 방장 화면에 보이지 않는다', async () => {
  const { mgr } = two({ host: 'me', role: 'c' });
  mgr.tick(T); // 방장 일: 역할을 미리 읽어 둔다
  await flush();
  assert.ok(FB.gets.includes('mafia/roles'), '방장은 역할을 읽어 둔다');
  assert.deepEqual(SEVEN.filter((u) => mgr.knowsMafia(u)), [], '그래도 방장 화면에는 아무도 마피아로 보이지 않는다');
  assert.equal(mgr.whoLine(), '');
  assert.equal(mgr.knownSig(), '');
});

test('직업 공개: 마피아는 동료를 알고, 게임이 시작되면 내 직업과 동료를 한 번 알린다', async () => {
  const { mgr, events } = two({ role: 'c' });
  FB.roles.me = 'm'; FB.roles.a = 'c'; // 마피아는 나와 b
  const roleEv = () => events.filter(([n]) => n === 'mafiaRole').map(([, e]) => e);
  mgr.role = 'm';
  mgr.game.at = FB.now; // 막 시작한 판
  mgr.onGame(); // 게임 노드가 왔다 (내 역할은 이미 왔다)
  assert.deepEqual(roleEv(), [], '동료를 다 읽기 전에는 알리지 않는다');
  await flush(); await flush();
  assert.deepEqual(roleEv(), [{ mafia: true, mates: ['b'] }]);
  assert.equal(mgr.isMate('b'), true);
  assert.deepEqual(SEVEN.filter((u) => mgr.knowsMafia(u)), ['b']);
  assert.equal(mgr.whoLine(), '🔪 동료 마피아: b');
  mgr.onGame(); mgr.onGame();
  await flush();
  assert.equal(roleEv().length, 1, '한 판에 한 번만 (게임 노드는 걸음·미션마다 다시 온다)');
  // 다음 판: 대기실을 거치면 다시 알린다. 시민에게는 동료 없이
  mgr.game.st = 'lobby'; mgr.onGame();
  mgr.role = 'c'; mgr.game.st = 'play'; mgr.game.at = FB.now; mgr.onGame();
  assert.deepEqual(roleEv()[1], { mafia: false, mates: [] });
  // 시작한 지 오래된 판에 들어온 화면(새로고침)에는 알리지 않는다
  const late = setup({ role: 'c' });
  late.mgr.game.at = FB.now - M.START_NOTE_MS - 1;
  late.mgr.onGame();
  assert.equal(late.events.filter(([n]) => n === 'mafiaRole').length, 0);
});

test('직업 공개: 유령은 전원의 직업을 보고, 게임 중에는 살아 있는 참가자에게 귓속말을 못 보낸다', async () => {
  const { mgr } = two({ role: 'c', alive: false });
  assert.deepEqual(SEVEN.filter((u) => mgr.knowsMafia(u)), [], '읽기 전에는 모른다');
  mgr.onGame();
  await flush();
  assert.deepEqual(SEVEN.filter((u) => mgr.knowsMafia(u)), ['a', 'b']);
  assert.equal(mgr.whoLine(), '🔪 마피아: a, b');
  assert.equal(FB.gets.filter((p) => p === 'mafia/roles').length, 1);
  mgr.onGame(); mgr.onGame();
  await flush();
  assert.equal(FB.gets.filter((p) => p === 'mafia/roles').length, 1, '한 번만 읽는다');
  assert.equal(mgr.ghostMuted('c'), true, '살아 있는 참가자에게는 못 보낸다');
  mgr.game.players.c.alive = false;
  assert.equal(mgr.ghostMuted('c'), false, '유령끼리는 된다');
  assert.equal(mgr.ghostMuted('nobody'), false, '구경꾼에게도 된다');
  mgr.game.st = 'end';
  assert.equal(mgr.ghostMuted('a'), false, '게임이 끝나면 풀린다');
  // 살아 있는 사람은 유령이 아니다: 읽지도 막히지도 않는다
  const live = two({ role: 'c' });
  live.mgr.onGame();
  await flush();
  assert.equal(FB.gets.includes('mafia/roles'), false);
  assert.equal(live.mgr.ghostMuted('c'), false);
});

test('직업 공개: 추방된 사람의 직업은 결과에, 끝난 판의 마피아는 끝내는 쓰기에 같이 적는다', async () => {
  const result = () => FB.updates.find((u) => 'mafia/game/meet/result' in u)?.['mafia/game/meet/result'];
  const vote = (mgr, out) => { mgr.game.meet = { by: 'c', kind: 'button', at: FB.now - 5000, votes: { me: out, c: out, d: out, e: out } }; };
  // 마피아가 추방됐다
  let s = two({ host: 'me' });
  s.mgr.tick(T); await flush(); // 역할을 읽어 둔다
  vote(s.mgr, 'a'); T += 1100; s.mgr.tick(T);
  assert.equal(result().out, 'a');
  assert.equal(result().r, 'm');
  // 시민이 추방됐다
  s = two({ host: 'me' });
  s.mgr.tick(T); await flush();
  vote(s.mgr, 'd'); T += 1100; s.mgr.tick(T);
  assert.equal(result().r, 'c');
  // 아무도 추방되지 않으면 직업도 없다
  s = two({ host: 'me' });
  s.mgr.tick(T); await flush();
  s.mgr.game.meet = { by: 'c', kind: 'button', at: FB.now - 5000, votes: Object.fromEntries(SEVEN.map((u) => [u, 'skip'])) };
  T += 1100; s.mgr.tick(T);
  assert.equal(result().out, null);
  assert.equal('r' in result(), false);
  // 끝: 미션을 다 했다 → 마피아였던 사람들이 같이 적힌다
  s = two({ host: 'me', tasks: { fountain: true, lamp: true } });
  s.mgr.tick(T);
  await flush(); await flush();
  const end = FB.updates.find((u) => 'mafia/game/end' in u);
  assert.ok(end, '끝났다');
  assert.equal(end['mafia/game/end'].win, 'c');
  assert.deepEqual(end['mafia/game/end'].m, { a: true, b: true });
  // 끝난 판은 모두에게 공개: 살아 있던 시민의 화면도 안다
  const seen = two({ role: 'c', st: 'end' });
  seen.mgr.game.end = { win: 'c', reason: '', at: FB.now, m: { a: true, b: true } };
  assert.deepEqual(SEVEN.filter((u) => seen.mgr.knowsMafia(u)), ['a', 'b']);
  assert.equal(seen.mgr.whoLine(), '🔪 마피아: a, b');
});

test('직업 공개: 화면과 규칙', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const ui = read('../src/game/mafiaui.ts'), world = read('../src/game/world.ts'), chat = read('../src/game/chat.ts');
  assert.ok(ui.includes("if (r.out && r.r) box.append(el('div', { class: 'outrole '"), '추방된 사람의 직업은 결과에만');
  assert.ok(ui.includes("if (who) this.bar.append(el('div', { class: 'who', text: who }));"), '아는 마피아는 따로 한 줄');
  assert.ok(ui.includes("(this.h.mafia.knowsMafia(uid) ? ' 🔪' : '')") && !ui.includes('isMate('), '회의 카드의 🔪 는 내 화면이 아는 마피아 전부');
  assert.ok(world.includes("nickPost: (this.mafia.knowsMafia(rp.uid) ? ' 🔪' : '')"));
  assert.ok(world.includes("this.events.on('mafiaRole'"));
  assert.ok(chat.includes('if (this.ghostMute(to.uid)) return { stop:'));
  const rules = JSON.parse(read('../database.rules.json')).rules.mafia.roles;
  assert.equal(rules['.read'], "auth != null && (root.child('mafia/game/host').val() == auth.uid || root.child('mafia/game/players/' + auth.uid + '/alive').val() === false)", '방장과 죽은 참가자만 전체 역할을 읽는다');
  assert.ok(rules.$uid['.read'].includes("root.child('mafia/roles/' + auth.uid).val() == 'm'"));
});

test('직업 공개: 추방으로 판이 끝나도 회의 결과를 6초 다 보여 준 뒤에 끝낸다', async () => {
  // 다섯 명 판의 하나뿐인 마피아(a)가 추방됐다: 결과가 막 나왔다
  const { mgr } = setup({ host: 'me' });
  const ended = () => FB.updates.some((u) => 'mafia/game/end' in u);
  mgr.game.players.a.alive = false;
  mgr.game.meet = { by: 'c', kind: 'button', at: FB.now - 20000, votes: { me: 'a', b: 'a', c: 'a' }, result: { out: 'a', tie: false, at: FB.now - 1000, r: 'm' } };
  mgr.tick(T);
  await flush(); await flush();
  assert.equal(ended(), false, '결과가 나온 지 1초: 아직 끝내지 않는다 (전에는 여기서 끝나 결과 화면이 닫혔다)');
  mgr.game.meet.result.at = FB.now - M.MEET_RESULT_MS - 1;
  T += 1100; mgr.tick(T);
  await flush(); await flush();
  assert.equal(ended(), true, '결과 표시가 끝나면 끝낸다');
  const end = FB.updates.find((u) => 'mafia/game/end' in u)['mafia/game/end'];
  assert.equal(end.win, 'c');
  assert.deepEqual(end.m, { a: true });
});

test('마피아끼리는 처치할 수 없다: 동료는 대상에서 빠지고, 동료를 다 읽기 전에는 아무도 처치하지 못한다 (2026-12-24 제보)', async () => {
  const { mgr, w } = two({ role: 'm' }); // 마피아는 나와 a·b
  Object.assign(w.me, { x: 30, y: 30 });
  Object.assign(w.players.get('a'), { x: 31, y: 30 });
  Object.assign(w.players.get('c'), { x: 30, y: 31 });
  assert.equal(mgr.killTarget(), null, '게임이 막 시작해 누가 동료인지 아직 모른다: 시민이 옆에 있어도 처치하지 않는다');
  mgr.onGame();
  assert.equal(mgr.killTarget(), null, '읽는 중');
  await flush(); await flush();
  assert.deepEqual([mgr.isMate('a'), mgr.isMate('b'), mgr.isMate('c')], [true, true, false]);
  assert.equal(mgr.killTarget()?.uid, 'c', '동료와 시민이 같이 옆에 있으면 시민이다 (동료가 목록에서 먼저여도)');
  Object.assign(w.players.get('c'), { x: 50, y: 30 });
  assert.equal(mgr.killTarget(), null, '동료만 옆에 있으면 처치할 사람이 없다: E 는 보통 밀치기로 간다');
  FB.updates.length = 0;
  assert.equal(await mgr.kill('a'), false);
  assert.equal(FB.updates.length, 0, '바로 불러도 쓰지 않는다');
  assert.equal(mgr.killCooldownLeft(), 0, '대기 시간도 돌지 않는다');
  // 누가 나가서 동료를 다시 읽는 동안에도 처치는 된다 (한 번 다 읽은 뒤라 동료를 안다)
  delete mgr.game.players.f; w.players.delete('f'); mgr.onGame();
  Object.assign(w.players.get('c'), { x: 30, y: 31 });
  assert.equal(mgr.killTarget()?.uid, 'c');
  await flush(); await flush();
  // 다음 판: 대기실을 거치면 지난 판의 동료를 잊는다. 이번에는 b 가 시민이다
  mgr.game.st = 'lobby'; mgr.onGame();
  assert.equal(mgr.isMate('a'), false);
  FB.roles.a = 'c'; FB.roles.b = 'm'; mgr.game.st = 'play'; mgr.onGame();
  assert.equal(mgr.killTarget(), null, '새 판의 동료를 읽기 전');
  await flush(); await flush();
  Object.assign(w.players.get('c'), { x: 50, y: 30 });
  assert.equal(mgr.killTarget()?.uid, 'a', '이번 판에는 시민이다');
});

test('처치는 E, 신고는 F: 마피아의 F 에는 처치가 없고, 옆(대각선 포함)에 산 참가자가 있을 때만 E 가 처치다 (2026-12-10 건의)', async () => {
  const { mgr, w, toasts } = setup({ role: 'm' });
  mgr.onGame(); await flush(); await flush(); // 동료(a)를 다 읽었다
  Object.assign(w.me, { x: 30, y: 30 });
  assert.equal(mgr.killTarget(), null, '옆에 아무도 없다 (다들 (50,30) 에 있다)');
  Object.assign(w.players.get('b'), { x: 31, y: 31 });
  assert.deepEqual(mgr.killTarget(), { uid: 'b', nick: 'b' }, '대각선 옆');
  assert.equal(mgr.action(), null, 'F 에는 처치가 없다 (전에는 여기서 처치가 나왔다)');
  // 시체가 옆에 있을 때: F 는 신고, E 는 처치 (전에는 F 하나라 신고가 먼저 나가서 처치할 수 없었다)
  mgr.game.players.c.alive = false;
  mgr.game.bodies = { c: { x: 29, y: 30, a: 'm01', n: 'c', at: 1 } };
  assert.equal(mgr.action()?.kind, 'report');
  assert.equal(mgr.killTarget()?.uid, 'b');
  mgr.game.bodies = null;
  // 미션 자리 옆: F 는 미션인 척, E 는 처치
  Object.assign(w.me, { x: 9, y: 10 }); Object.assign(w.players.get('b'), { x: 8, y: 10 });
  assert.equal(mgr.action()?.kind, 'task'); assert.equal(mgr.action().fake, true);
  assert.equal(mgr.killTarget()?.uid, 'b');
  // 안 되는 사람: 두 칸 밖 · 같은 칸 · 죽은 사람 · 다른 맵에 있는 사람 · 구경꾼 (구경꾼에게 누른 E 는 보통 밀치기다)
  Object.assign(w.players.get('b'), { x: 11, y: 10 }); assert.equal(mgr.killTarget(), null, '두 칸 밖');
  Object.assign(w.players.get('b'), { x: 9, y: 10 }); assert.equal(mgr.killTarget(), null, '같은 칸');
  Object.assign(w.players.get('b'), { x: 50, y: 30 });
  Object.assign(w.players.get('c'), { x: 10, y: 9 }); assert.equal(mgr.killTarget(), null, '죽은 사람');
  Object.assign(w.players.get('d'), { x: 8, y: 11 });
  w.onMyMap = () => false; assert.equal(mgr.killTarget(), null, '다른 맵에 있는 사람');
  w.onMyMap = () => true; assert.equal(mgr.killTarget()?.uid, 'd');
  Object.assign(w.players.get('d'), { x: 50, y: 30 });
  w.players.set('z', { uid: 'z', x: 9, y: 11, st: { n: 'z' } }); assert.equal(mgr.killTarget(), null, '구경꾼');
  Object.assign(w.players.get('d'), { x: 8, y: 11 });
  // 안 되는 때: 회의 중 · 기본 맵 밖 · 유령 · 시민 · 끝난 판
  mgr.game.meet = { by: 'a', kind: 'button', at: 1 }; assert.equal(mgr.killTarget(), null, '회의 중'); mgr.game.meet = null;
  w.mapId = 'club'; assert.equal(mgr.killTarget(), null, '기본 맵 밖'); w.mapId = 'main';
  mgr.game.players.me.alive = false; assert.equal(mgr.killTarget(), null, '유령'); mgr.game.players.me.alive = true;
  mgr.role = 'c'; assert.equal(mgr.killTarget(), null, '시민'); mgr.role = 'm';
  mgr.game.st = 'end'; assert.equal(mgr.killTarget(), null, '끝난 판'); mgr.game.st = 'play';
  // 처치하면 30초를 기다린다. 그동안에도 E 는 처치 키다: 안내만 하고 아무것도 쓰지 않는다 (밀치기로 넘어가지 않는다)
  FB.updates.length = 0;
  assert.equal(await mgr.kill('d'), true);
  assert.equal(FB.updates.length, 1); assert.equal(FB.updates[0]['mafia/game/players/d/alive'], false);
  mgr.game.players.d.alive = false;
  Object.assign(w.players.get('b'), { x: 10, y: 9 });
  assert.equal(mgr.killTarget()?.uid, 'b', '대기 시간 중에도 처치 대상은 그대로 나온다');
  assert.equal(await mgr.kill('b'), false);
  assert.equal(FB.updates.length, 1, '대기 시간 중에는 쓰지 않는다');
  assert.ok(toasts.some((t) => t.includes('처치는 30초 뒤에')));
  // 화면: E(밀치기 키·폰의 밀치기 버튼)가 처치로 가고, F 안내에는 처치가 없다. 폰은 처치할 수 있을 때만 밀치기 버튼이 바뀐다
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const world = read('../src/game/world.ts');
  assert.ok(world.includes('if (id === 10 && this.mafia.killTarget()) { void this.mafiaKill(); return; }'), '날라차기·밀치기보다 먼저 본다');
  assert.ok(!world.includes('F 처치'), 'F 안내에 처치가 없다');
  assert.ok(world.includes('this.hud.setKillBtn(!!this.mafia.killTarget());'));
  assert.ok(!read('../src/game/mafia.ts').includes("kind: 'kill'"), 'F 의 행동(action)에 처치가 없다');
  assert.ok(read('../src/game/ui.ts').includes("this.pushBtn.textContent = on ? '🔪' : '👊';"));
  assert.ok(!read('../src/game/mafiaui.ts').includes('옆에서 F)'), '설명 글의 처치도 E 다');
});
