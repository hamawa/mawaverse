// 첫걸음 (2026-12-30, v119. 할 일 src/shared/first.ts · 진행 src/game/first.ts). 보상을 주는 쪽은 tests/worker.test.mjs. 실행: node --test tests/first.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

registerHooks({ // 서버 도우미는 시험이 정한 답을 준다
  resolve(spec, ctx, next) {
    if (spec === '../firebase/server') return { url: 'data:text/javascript,export const SERVER_URL = "https://api.test"; export const serverUrlOf = () => SERVER_URL; export const callServer = (a, b) => globalThis.__callServer(a, b);', shortCircuit: true };
    return next(spec, ctx);
  },
});
const { DB, M, field, reset, enter, settle, pres } = await import('./world-lib.mjs');
const F = await import('../src/shared/first.ts');
const S = await import('../src/shared/shop.ts');
const { MAIN_MAP_ID } = await import('../src/shared/maps.ts');
document.body = { classList: { contains: () => false, toggle() {}, add() {}, remove() {} }, dataset: {}, style: { setProperty() {} } };
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const NEW = { createdAt: Date.now() - 60000 };
F.FIRST_FROM > Date.now() && (NEW.createdAt = F.FIRST_FROM + 1000);

// 물가가 있는 풀밭. 물은 (8,3)
const pond = () => { const m = field(); m.ground[3 * m.w + 8] = M.G.WATER; return m; };
async function player(uid, more, x = 3, y = 3, map = pond()) {
  const asked = [], reply = { next: null };
  globalThis.__callServer = async (a, b) => {
    asked.push(b.s); if (reply.next) { const r = reply.next; reply.next = null; return r; }
    const f = F.finishStep(DB.data.srv?.u?.[uid]?.st, b.s); if (!f) return { ok: false, code: 'done' };
    await globalThis.__rtdb.set({ path: F.firstPath(uid) }, f.next);
    if (f.title) await globalThis.__rtdb.set({ path: `users/${uid}/own/${F.FIRST_TITLE_ID}` }, true);
    return { ok: true, c: f.coins, fin: f.fin };
  };
  const w = await enter(uid, map, x, y, 0, { more });
  w.dig.spots = [{ i: 0, x: 5, y: 6, cx: 6, cy: 6, box: false }]; w.ended = []; w.ends = []; w.firstEnd = (g, stage, more) => { w.ended.push(g); w.ends.push([stage, more]); }; w.fReady = () => false; w.forceLogout = () => {}; // 같은 사람이 다시 들어오면 앞 화면은 나간다
  await w.first.load(); await w.net.join(x, y, 0); w.first.start(); await settle();
  return { w, f: w.first, asked, reply, tick: async () => { w.first.tick(); await settle(); } };
}
const did = async (w, d, n = 1) => { w.events.emit('did', d, n); await settle(); };
const late = (w) => { w.first.cheer = null; w.first.tick(); }; // "잘했어요!"가 지나간 뒤

test('할 일: 일곱 가지, 다 하면 17,000와. 받은 기록은 순서와 상관없고 한 번씩이다', () => {
  assert.deepEqual(F.STEPS.map((s) => s.id), ['walk', 'fish', 'buy', 'bug', 'chat', 'dig', 'trip']);
  let v = null, sum = 0, fin = 0;
  for (const id of ['chat', 'trip', 'walk', 'dig', 'bug', 'buy', 'fish']) { const f = F.finishStep(v, id); sum += f.coins; fin += +f.fin; v = f.next; assert.equal(F.finishStep(v, id), null, id); }
  assert.deepEqual([sum, fin], [17000, 1]); assert.equal(F.finishStep(null, 'nope'), null); assert.equal(F.finishStep({ s: 'walk,fish,buy,bug,chat,dig' }, 'trip').title, true);
  assert.deepEqual(F.stepsDone({ s: 'chat,evil,walk' }), ['walk', 'chat']); for (const x of [null, 3, 'walk', { s: 5 }]) assert.deepEqual(F.stepsDone(x), []);
  assert.equal(F.nextStep(['walk']).id, 'fish'); assert.equal(F.nextStep(['walk'], 'fish').id, 'buy'); assert.equal(F.nextStep(['walk', 'fish', 'buy'], 'trip').id, 'bug'); assert.equal(F.nextStep(F.STEPS.map((s) => s.id)), null);
  assert.ok(!F.isNewcomer(undefined) && !F.isNewcomer(F.FIRST_FROM - 1) && F.isNewcomer(F.FIRST_FROM));
});

test('처음 온 사람: 카드가 뜨고 🌱 를 달고 들어오며, 물가에 서면 다음으로 넘어가고 와를 받는다', async () => {
  reset(); const { w, f, asked, tick } = await player('a', NEW);
  assert.deepEqual([f.view().no, f.view().title, f.busy, pres('a').nb], [1, F.STEPS[0].title, true, 1]);
  assert.deepEqual([f.goal.x, f.goal.y], [7, 3], '가장 가까운 낚시 자리를 가리킨다');
  w.me.x = 7; await tick(); assert.ok(f.view().cheer); assert.deepEqual(asked, ['walk']); assert.ok(w.said.some((t) => t.includes('+1,000와')));
  late(w); assert.deepEqual([f.view().no, f.view().count, f.goal], [2, '0/3', null]);
  await did(w, 'fish'); assert.equal(f.view().count, '1/3'); await did(w, 'fish', 2); late(w); assert.equal(f.view().no, 3); assert.equal(f.glow, 'buy');
  await tick(); assert.deepEqual(asked, ['walk', 'fish'], '한 가지에 한 번만 청한다'); f.stop();
});

test('순서와 상관없이 센다. 첫인사를 하면 🌱 가 바뀌고, 다 하면 사라지며 새내기 칭호를 단다', async () => {
  reset(); const { w, f, asked } = await player('a', NEW);
  await did(w, 'chat'); assert.equal(pres('a').nb, 2); late(w); assert.equal(f.view().no, 2); assert.equal(f.view().title, F.STEPS[0].title);
  for (const [d, n] of [['travel', 1], ['dig', 1], ['bug', 1], ['buy', 1], ['fish', 3]]) await did(w, d, n);
  assert.deepEqual(w.ended, []); w.me.x = 7; w.first.tick(); await settle();
  assert.deepEqual([w.ended, w.ends], [[true], [[0, true]]]); assert.deepEqual([f.view().label, f.view().folded, f.busy, f.newcomer, pres('a').nb ?? null], ['장비 갖추기', true, false, false, null], '2단계는 접힌 채로 이어진다');
  assert.equal(new Set(asked).size, 7); w.profile.own = { ...w.profile.own, [F.FIRST_TITLE_ID]: true };
  await new Promise((r) => setTimeout(r, 600)); await settle(); assert.equal(DB.data.users.a.eq?.tt, F.FIRST_TITLE_ID); f.stop();
});

test('응답을 못 받으면 나중에 다시 청하고, 새로고침해도 이어서 한다. 접어 두면 알약만 남는다', async () => {
  reset(); const a = await player('a', NEW); a.reply.next = { ok: false, code: 'offline' };
  await did(a.w, 'bug'); assert.deepEqual(a.asked, ['bug']); await a.tick(); assert.deepEqual(a.asked, ['bug'], '바로 되풀이하지 않는다');
  await did(a.w, 'fish', 2); a.f.fold(true); assert.deepEqual([a.f.view().folded, a.f.busy, a.f.goal, a.f.glow], [true, false, null, '']); a.f.stop();
  const b = await player('a', NEW); assert.ok(b.asked.includes('bug'), '다시 들어오면 못 받은 것을 청한다'); assert.ok(b.f.view().folded); b.f.fold(false); late(b.w);
  assert.deepEqual([b.f.view().no, b.f.n], [2, 2]); b.f.skip(); assert.equal(b.f.view().title, F.STEPS[1].title); assert.equal(b.f.view().count, '2/3'); b.f.stop();
});

test('전부터 있던 사람: 아무것도 뜨지 않고, 도움말에서 열면 연습이다 (보내는 것이 없다)', async () => {
  reset(); const { w, f, asked, tick } = await player('a', { createdAt: F.FIRST_FROM - 1 });
  assert.deepEqual([f.view(), f.busy, pres('a').nb ?? null], [null, false, null]); await did(w, 'chat');
  f.open(); assert.ok(f.view().tryout); w.me.x = 7; await tick(); for (const [d, n] of [['chat', 1], ['travel', 1], ['bug', 1], ['buy', 1], ['fish', 3]]) await did(w, d, n);
  assert.equal(f.sprout(), 0); w.mapId = MAIN_MAP_ID; w.dig.dug.add(0); late(w); await settle(); // 오늘 보물을 다 판 사람은 그 할 일을 끝낸 것으로 친다
  assert.deepEqual([w.ended, asked, DB.data.srv], [[false], [], undefined]);
  f.open(); f.fold(true); assert.equal(f.view(), null, '연습은 접으면 그만둔다'); f.stop();
});

// ── 2단계 "장비 갖추기" (2026-12-30, v120) ──
const ALL7 = F.STEPS.map((s) => s.id).join(',');
async function geared(uid, wallet, more = {}) { // 첫걸음을 이미 끝낸 처음 온 사람이 들어온다
  reset(); DB.data = { srv: { u: { [uid]: { st: { s: ALL7 } } } } };
  const p = await player(uid, { ...NEW, ...more }); Object.assign(p.w.wallet.wallet, wallet); late(p.w); return p;
}

test('2단계의 셈: 살 것 넷의 값이 첫걸음에서 받는 와 안에 들고, 하나에 1,000와 · 다 하면 10,000와. 칭호는 첫걸음에서만', () => {
  assert.deepEqual(F.GEAR.map((s) => s.id), ['auto', 'rod', 'armor', 'bat']);
  const items = F.GEAR.map((s) => S.itemById(s.item)), first = F.STEPS.length * F.STEP_GIFT + F.FINISH_GIFT;
  assert.ok(items.every(Boolean)); assert.ok(items.reduce((t, i) => t + i.price, 0) <= first, '값이 올랐으면 할 일이나 보상을 다시 정한다');
  let v = { s: ALL7 }, sum = 0; const out = [];
  for (const id of ['bat', 'armor', 'auto', 'rod']) { const f = F.finishStep(v, id); sum += f.coins; out.push([f.fin, f.title]); v = f.next; assert.equal(F.finishStep(v, id), null, id); }
  assert.deepEqual([sum, out], [14000, [[false, false], [false, false], [false, false], [true, false]]]);
  assert.deepEqual(F.finishStep({ s: 'auto,rod,armor' }, 'bat').fin, true, '단계마다 따로 센다'); assert.equal(F.finishStep({ s: `${ALL7.replace('walk,', '')},auto,rod,armor,bat` }, 'walk').title, true);
  assert.deepEqual(F.undoStep({ s: `${ALL7},auto` }, 'auto'), { s: ALL7 }); assert.equal(F.nextStep(['auto'], undefined, F.GEAR).id, 'rod'); assert.equal(F.nextStep(['auto'], 'bat', F.GEAR).id, 'rod');
});

test('2단계: 사야 할 것의 값과 상점의 단추를 알려 주고, 사면 저절로 넘어간다. 다 하면 카드가 사라진다', async () => {
  const { w, f, asked, tick } = await geared('a', { c: 17000 });
  assert.deepEqual([f.view().icon, f.view().no, f.view().total, f.view().title, f.view().count, f.glow, f.goal], ['🛡', 1, 4, F.GEAR[0].title, '100와', 'buy-auto', null]);
  assert.deepEqual([f.busy, f.sprout(), pres('a').nb ?? null], [false, 0, null], '룰렛을 막지 않고 🌱 도 없다');
  await did(w, 'fish', 5); late(w); assert.equal(f.view().no, 1, '손으로 낚은 것은 세지 않는다');
  w.wallet.wallet.ar = Date.now() + 600000; late(w);
  assert.match(f.view().how, /켜졌어요! 화살표를 따라/); assert.deepEqual([f.view().count, f.glow, f.goal.label], ['', '', '물가']);
  w.me.x = 7; late(w); assert.match(f.view().how, /서 있기만 하면/); assert.equal(f.goal, null);
  await did(w, 'fish'); assert.equal(f.view().title, '자동 낚시 켜기 끝!'); late(w); assert.deepEqual([f.view().no, f.view().count, f.glow], [2, '5,000와', 'buy-rod']);
  w.profile.own = { rod1: true, pusharmor: true }; await tick(); assert.equal(f.view().title, '좋은 낚싯대 사기 끝!'); late(w);
  assert.match(f.view().how, /"입기"를 누르세요/); assert.deepEqual([f.view().no, f.glow], [3, 'buy-armor'], '선물 받아 안 입은 갑옷: 입어야 끝난다');
  w.profile.eq = { ...w.profile.eq, pa: true }; await tick(); late(w); assert.deepEqual([f.view().no, f.glow, f.view().title], [4, 'buy-bat', F.GEAR[3].title]);
  await did(w, 'bat'); assert.deepEqual([w.ended, w.ends, f.view()], [[true], [[1, false]], null]);
  assert.deepEqual(asked, ['auto', 'rod', 'armor', 'bat']); assert.ok(w.said.includes('🛡 빠따 사기! +11,000와')); assert.equal(DB.data.srv.u.a.st.s, `${ALL7},auto,rod,armor,bat`); f.stop();
  const again = await player('a', NEW); assert.equal(again.f.view(), null, '다시 들어와도 뜨지 않는다'); again.f.stop();
});

test('2단계: 와가 모자라면 얼마가 모자란지 알려 주고 단추를 가리키지 않는다. 다른 것부터 할 수 있고, 접어 두어도 산 것은 센다', async () => {
  const { w, f, asked, tick } = await geared('a', { c: 3200, ar: Date.now() + 600000 });
  await did(w, 'fish'); late(w); assert.deepEqual([f.view().count, f.glow], ['3,200/5,000와', '']); assert.match(f.view().how, /^1,800와만 더 모으면/);
  f.skip(); f.skip(); assert.deepEqual([f.view().title, f.view().count, f.glow], [F.GEAR[3].title, '1,000와', 'buy-bat']);
  f.fold(true); assert.deepEqual([f.view().folded, f.glow, f.goal], [true, '', null]); w.profile.own = { rod1: true }; await tick(); assert.deepEqual(asked, ['auto', 'rod']); f.stop();
});

test('2단계: 더 좋은 낚싯대를 선물 받은 사람에게 좋은 낚싯대를 사라고 하지 않는다', async () => {
  const { w, f, asked, tick } = await geared('a', { c: 100 }, { own: { rod2: true } }); await tick(); assert.deepEqual(asked, ['rod']); late(w); assert.equal(f.view().no, 2); f.stop();
});

test('2단계는 처음 온 사람만: 전부터 있던 사람의 연습에는 첫걸음만 있다. 카드가 가리키는 단추는 상점에 정말 있다', async () => {
  reset(); const { w, f } = await player('a', { createdAt: 1 }); f.open(); assert.equal(f.view().total, 7); f.stop(); void w;
  const css = read('../src/styles.css'), shop = read('../src/game/shopui.ts');
  for (const x of ['data-tab="fish"', 'data-tab="gear"', 'data-sub="fish-fish"', 'data-sub="fish-bat"', 'data-sub="gear-fish"', 'data-sub="gear-fight"', 'data-auto="autoreel"', 'data-gear="rod1"', 'data-gear="pusharmor"', 'data-bat="1"']) assert.ok(css.includes(`[${x}]:not(`), x);
  for (const x of ['sb.dataset.sub = `${tab}-${s.id}`;', 'b.dataset.auto = it.id;', 'b.dataset.gear = it.id;', 'b.dataset.bat = String(n);', "el('button', { 'data-tab': t.id }"]) assert.ok(shop.includes(x), x);
  const { SHOP_SUBS } = await import('../src/game/shopui.ts'); for (const [t, s] of [['fish', 'fish'], ['fish', 'bat'], ['gear', 'fish'], ['gear', 'fight']]) assert.ok(SHOP_SUBS[t].some((x) => x.id === s), `${t}-${s}`);
});

test('갈 곳: 남이 서 있는 자리로 부르지 않고, 보물은 처음 온 사람에게만 정확한 칸을 알려 준다', async () => {
  reset(); const a = await player('a', NEW); const b = await enter('b', a.w.map, 7, 3); await settle(); late(a.w); assert.notDeepEqual([a.f.goal.x, a.f.goal.y], [7, 3]);
  a.w.mapId = MAIN_MAP_ID; for (const s of ['walk', 'fish', 'buy', 'bug', 'chat']) a.f.did.add(s); a.w.me.x = 1; a.w.me.y = 1; late(a.w); assert.deepEqual([a.f.goal.x, a.f.goal.y, a.f.goal.label], [5, 6, '보물']); a.f.stop(); void b;
  reset(); const c = await player('c', { createdAt: 1 }); c.w.mapId = MAIN_MAP_ID; c.f.open(); for (const s of ['walk', 'fish', 'buy', 'bug', 'chat']) c.f.did.add(s); c.w.me.x = 1; c.w.me.y = 1; late(c.w); assert.deepEqual([c.f.goal.x, c.f.goal.y], [6, 6]);
  c.w.me.x = 6; c.w.me.y = 5; late(c.w); assert.equal(c.f.goal, null, '원 안에 들어왔으면 화살표를 거둔다'); c.f.stop();
});

test('첫인사: 처음 온 사람의 첫 채팅에 다른 사람의 화면마다 한 줄이 한 번 뜬다', async () => {
  reset(); const m = pond(), a = await enter('a', m, 3, 3), quiet = { get: (o, k) => (k in o ? o[k] : () => undefined) }; a.hud = new Proxy(a.hud, quiet); a.wireEvents({ addEventListener() {} }); // 진짜 화면의 소식 듣기
  a.players.set('n', { uid: 'n', st: { n: '새싹', nb: 1 } });
  const say = (uid, self) => a.events.emit('log', { channel: 'near', uid, from: '새싹', text: '안녕하세요', ts: 0, self }), lines = () => a.lines.filter((l) => l.text.includes('첫인사')).length;
  say('n'); assert.equal(lines(), 1); say('n'); assert.equal(lines(), 1, '한 번만');
  a.players.set('o', { uid: 'o', st: { n: '고인물' } }); say('o'); a.players.set('p', { uid: 'p', st: { n: '인사한 사람', nb: 2 } }); say('p'); a.events.emit('log', { channel: 'w', uid: 'q', from: 'q', text: 'x', ts: 0 }); assert.equal(lines(), 1);
});

test('새내기 칭호는 사고팔 수 없고, 달성 칭호 탭에 받은 사람에게만 보인다', () => {
  const it = S.itemById(F.FIRST_TITLE_ID); assert.equal(it.name, '새내기'); assert.ok(S.PRIZE_IDS.has(it.id) && !S.canSell(it)); assert.equal(S.titleSub(it.id), 'ach');
  assert.match(read('../src/game/shopui.ts'), /i\.id !== FIRST_TITLE_ID \|\| h\.wallet\.owns\(i\.id\)/);
});

test('화살표: 테두리까지 가되 버튼·조이스틱·카드에 들어가기 직전에 멈춘다', async () => {
  const { rayStop, covered } = await import('../src/shared/overlap.ts'), near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} ≠ ${b}`);
  near(rayStop(300, 0, 170, 300), 170 / 300, '옆 테두리'); near(rayStop(0, 600, 170, 300), 0.5, '아래 테두리');
  const joy = { l: -200, t: 45, r: -50, b: 200 }; // 폰의 왼쪽 아래
  near(rayStop(-448, 288, 173, 290, [joy]), 45 / 288, '왼쪽 아래: 조이스틱 바로 위에서 멈춘다'); near(rayStop(-20, 400, 173, 290, [joy]), 290 / 400, '거의 아래: 조이스틱 옆을 지나간다');
  near(rayStop(-448, -10, 173, 290, [joy]), 173 / 448, '왼쪽'); near(rayStop(448, -288, 173, 290, [joy]), 173 / 448, '반대쪽의 네모는 상관없다'); near(rayStop(0, 500, 173, 290, [{ l: -170, t: 120, r: 170, b: 300 }]), 120 / 500, '바로 아래의 채팅창');
  assert.deepEqual([covered(-100, 100, [joy]), covered(0, 100, [joy])], [true, false]);
});
