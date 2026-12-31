// 펫의 특성 (2026-12-29, v116. src/shared/pettrait.ts · src/game/petart.ts · cosmetics.ts drawPet · world.petLook): 모든 펫에 특성이 있는지, 언제 하고 언제 안 하는지,
// 처음 여덟 마리의 것이 그대로인지, 그림이 다른 그림을 흐트러뜨리지 않는지. 마지막은 진짜 World 둘을 메모리 데이터베이스에 붙여 본다 (받침은 world-lib.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DB, field, reset, enter, settle } from './world-lib.mjs';

const T = await import('../src/shared/pettrait.ts');
const S = await import('../src/shared/shop.ts');
const C = await import('../src/game/cosmetics.ts');
const A = await import('../src/game/petart.ts');
const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

const NEVER = 1e9;
const calm = { idle: 0, hit: NEVER, block: NEVER, cheer: NEVER, moving: false, perch: false, clock: 7000, night: false, rain: false, snow: false }; // 7초: 가끔 하는 짓(9·11·12·13초마다)의 사이
const mood = (o = {}) => ({ ...calm, ...o });
const act = (id, o) => { const r = T.petTrait(id, mood(o)); return Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && v !== false)); };
const plain = { hop: 2, dx: 0, lift: 0, lean: 0, alpha: 1, up: false };
const LATER = ['petmole', 'pethedgehog', 'petpenguin', 'petraccoon', 'petbat', 'petrobot', 'petghost', 'petdragon', 'petpanda', 'petfox', 'petoctopus', 'petbee', 'petfrog', 'petsheep', 'petowl', 'petginger', 'petfirefly', 'petsnow', 'petbone', 'pettofu', 'petpig', 'petmushroom', 'petdice'];
const ELSEWHERE = ['petslime', 'petparrot', 'petginger']; // 빛깔(slimeCanvas) · 따라 말하기(parrotEcho) · 과자 부스러기(dropCrumbs)

test('모든 펫에 특성이 있다 (펫을 더하면 특성도 하나 넣는다)', () => {
  const moods = [mood({ idle: 20000 }), mood({ idle: 2000, rain: true }), mood({ hit: 100 }), mood({ cheer: 500 }), mood({ night: true }), ...Array.from({ length: 14 }, (_, i) => mood({ clock: i * 1000 }))];
  for (const id of S.PET_IDS) {
    const reacts = moods.some((m) => Object.values(T.petTrait(id, m)).some((v) => v !== undefined && v !== false));
    const moves = [0.25, 0.5, 0.75].some((q) => JSON.stringify(T.petMotion(id, 1234, true, q, 0)) !== JSON.stringify(plain));
    assert.ok(reacts || moves || ELSEWHERE.includes(id), `${id}: 특성이 없다 (shared/pettrait.ts)`);
  }
  assert.deepEqual(LATER.filter((id) => !S.PET_IDS.includes(id)), []);
  assert.equal(S.PET_IDS.length, LATER.length + 8);
});

test('처음 여덟 마리의 특성은 그대로다', () => {
  assert.deepEqual([act('petcat', { idle: 6000 }), act('petcat', { idle: 6001 })], [{}, { sleep: true }]);
  assert.deepEqual([act('petturtle', { hit: 0 }), act('petturtle', { hit: 2499 }), act('petturtle', { hit: 2500 }), act('petturtle', { hit: -5 })], [{ hide: true }, { hide: true }, {}, {}]);
  assert.deepEqual([act('pethamster', { cheer: 2999 }), act('pethamster', { cheer: 3000 })], [{ puff: true }, {}]);
  assert.deepEqual([act('petdog', { cheer: 1199 }), act('petdog', { cheer: 1200 })], [{ say: '멍!' }, {}]);
  assert.deepEqual([act('petchick', { clock: 11000 + 1199 }), act('petchick', { clock: 11000 + 1200 }), act('petchick', { clock: 11000, moving: true })], [{ say: '삐약' }, {}, {}]);
  assert.equal(T.petMotion('petrabbit', 0, true, 0.25, 0).hop, 6);
  assert.equal(S.parrotEcho('안녕'), '안녕! 안녕!');
  for (const id of ['petdog', 'petcat', 'petchick', 'petslime', 'petturtle', 'pethamster', 'petparrot']) assert.deepEqual(T.petMotion(id, 999, true, 0.3, 1), plain, id);
});

test('나머지: 때가 되면 하고, 아니면 안 한다', () => {
  for (const id of LATER) assert.deepEqual(act(id, {}), {}, `${id}: 아무 일도 없으면 가만히 있다`);
  // 주인이 4초 넘게 멈춰 있을 때
  for (const id of ['petmole', 'petpanda', 'petfox']) assert.deepEqual([act(id, { idle: 3999 }), act(id, { idle: 4600 })], [{}, { act: 600 }], id);
  assert.deepEqual(act('petbat', { idle: 5200 }), { sleep: true, act: 200 });
  assert.deepEqual([2999, 3000, 4500, 6000, 7500].map((idle) => act('petsheep', { idle })), [{}, { say: '양 한 마리' }, { say: '양 두 마리' }, { say: '양 세 마리' }, { sleep: true }]);
  // 맞았을 때도 막았을 때도 2.5초 (8레벨부터는 펫이 전부 막는다: 다 키운 펫도 특성을 한다). 거북이는 전처럼 맞았을 때만
  for (const id of ['pethedgehog', 'petoctopus']) {
    assert.deepEqual([act(id, { hit: 2499 }), act(id, { hit: 2500 })], [{ act: 2499 }, {}], id);
    assert.deepEqual([act(id, { block: 100 }), act(id, { block: 2500 }), act(id, { hit: 900, block: 300 }), act(id, { hit: -20, block: 300 }), act(id, { hit: 300, block: -20 })], [{ act: 100 }, {}, { act: 300 }, { act: 300 }, { act: 300 }], id);
  }
  assert.deepEqual([act('petbone', { hit: 100 }), act('petbone', { hit: 300 }), act('petbone', { block: 1999 }), act('petbone', { block: 2000 }), act('petbone', { hit: 2500 })],
    [{ act: 100 }, { act: 300, say: '와르르' }, { act: 1999, say: '와르르' }, { act: 2000 }, {}]);
  assert.deepEqual(act('petturtle', { block: 100 }), {});
  // 내가 낚았을 때 (남이 낚은 것은 전송되지 않는다: cheer 가 아주 큰 값)
  assert.deepEqual([act('petraccoon', { cheer: 100 }), act('petraccoon', { cheer: 900 }), act('petraccoon', { cheer: 3200 })], [{ act: 100 }, { act: 900, say: '냠냠' }, {}]);
  assert.deepEqual([act('petpig', { cheer: 0 }), act('petpig', { cheer: 700 }), act('petpig', { cheer: 1599 }), act('petpig', { cheer: 1600 })], [{ act: 0 }, { act: 700, say: '짤랑' }, { act: 1599, say: '짤랑' }, {}]);
  // 버섯: 비가 오고 주인이 1.5초 가만히 있으면 (머리 위·이동 중에는 안 돋는다)
  assert.deepEqual([act('petmushroom', { idle: 9000 }), act('petmushroom', { idle: 1499, rain: true }), act('petmushroom', { idle: 1500, rain: true }), act('petmushroom', { idle: 2200, rain: true }), act('petmushroom', { idle: 2200, rain: true, moving: true }), act('petmushroom', { idle: 2200, rain: true, perch: true })],
    [{}, {}, { act: 0 }, { act: 700 }, {}, {}]);
  assert.deepEqual([act('petmushroom', { idle: 2200, snow: true }), act('petfrog', { clock: 4500 * 5 + 10, snow: true })], [{ act: 700 }, {}], '눈이 와도 버섯은 돋고, 개구리는 비가 올 때만 자주 운다');
  // 반딧불이는 밤에만 불빛 친구들을 부른다 (앉은 주인의 머리 위에서도)
  assert.deepEqual([act('petfirefly', { idle: 9000 }), act('petfirefly', { idle: 3999, night: true }), act('petfirefly', { idle: 4600, night: true }), act('petfirefly', { idle: 4600, night: true, perch: true })], [{}, {}, { act: 600 }, { act: 600 }]);
  // 낮의 부엉이는 졸고, 밤의 부엉이는 눈을 빛내며 자지 않는다
  assert.deepEqual([act('petowl', { idle: 9000 }), act('petowl', { idle: 9000, night: true }), act('petowl', { night: true, clock: 13000 })], [{ sleep: true }, { awake: true }, { awake: true, say: '부엉' }]);
  // 가끔
  assert.deepEqual([act('petrobot', { clock: 12000 + 100 }), act('petdragon', { clock: 9000 + 100 }), act('petfrog', { clock: 12000 + 100 })], [{ act: 100, say: '삐빅' }, { act: 100 }, { act: 100, say: '개굴' }]);
  // 비가 오면 개구리가 자주 운다
  const croaks = (rain) => Array.from({ length: 360 }, (_, i) => act('petfrog', { clock: i * 100, rain })).filter((r) => r.say).length;
  assert.ok(croaks(true) > croaks(false) * 3, `${croaks(true)} / ${croaks(false)}`);
  assert.equal(act('petfrog', { clock: 4500 * 5 + 10, rain: true }).say, '개굴개굴');
});

test('앉은 주인의 머리 위에서는 땅을 파거나 거꾸로 매달리지 않는다', () => {
  assert.deepEqual(act('petmole', { idle: 60000, perch: true }), {});
  assert.deepEqual(act('petbat', { idle: 60000, perch: true }), { sleep: true });
});

test('종류만으로 정해지는 몸짓: 유령·꿀벌·박쥐·반딧불이는 떠 있고, 펭귄은 걸을 때만 번갈아 기울고, 개구리는 토끼만큼 뛴다. 멈춘 그림(시각 0)은 또렷하다', () => {
  for (const id of ['petghost', 'petbee', 'petbat', 'petfirefly']) for (let t = 0; t < 9000; t += 37) {
    const m = T.petMotion(id, t, false, 0, 0);
    assert.ok(m.lift > 0 && m.lift <= 6 && Math.abs(m.dx) <= 4 && m.alpha >= 0.4 && m.alpha <= 1, `${id} ${t} ${JSON.stringify(m)}`);
  }
  const g = Array.from({ length: 200 }, (_, i) => T.petMotion('petghost', i * 60, false, 0, 0).alpha);
  assert.ok(Math.min(...g) < 0.5 && Math.max(...g) > 0.95, '유령은 흐려졌다 또렷해졌다 한다');
  assert.deepEqual(T.petMotion('petpenguin', 500, false, 0, 0), plain);
  const [l, r] = [0, 1].map((step) => T.petMotion('petpenguin', 500, true, 0.5, step).lean);
  assert.ok(l * r < 0 && Math.abs(l) > 0.3, '한 칸마다 반대쪽으로 기운다');
  assert.equal(T.petMotion('petfrog', 0, true, 0.5, 0).hop, T.petMotion('petrabbit', 0, true, 0.5, 0).hop);
  assert.deepEqual(T.petMotion('pettofu', 500, false, 0, 0), { ...plain, hop: 0 });
  {
    const sq = T.petMotion('pettofu', 500, true, 0.25, 0), st = T.petMotion('pettofu', 500, true, 0.75, 0);
    assert.ok(sq.hop === 0 && sq.sx > 1 && sq.sy < 1 && st.sx < 1 && st.sy > 1, '두부는 걷는 동안 발은 고정하고 말랑말랑');
  }
  assert.deepEqual(T.petMotion('petsnow', 500, true, 0.5, 0), { ...plain, hop: 0 });
  for (const id of S.PET_IDS) { const m = T.petMotion(id, 0, false, 0, 0); assert.deepEqual([m.alpha, m.dx, m.lean, m.up], [1, 0, 0, false], `${id}: 상점·프로필 카드의 멈춘 그림`); }
});

test('반딧불이의 불: 확 켜졌다가 천천히 꺼지고 잠깐 어둡다. 멈춘 그림은 가장 밝고, 밤의 빛도 같이 깜빡인다', () => {
  const v = Array.from({ length: T.FIREFLY_MS }, (_, i) => T.fireflyGlow(i));
  assert.equal(T.fireflyGlow(0), 1, '상점 · 프로필 카드의 멈춘 그림');
  assert.ok(v.every((x) => x >= 0 && x <= 1));
  assert.ok(v.filter((x) => x === 0).length > 400, '잠깐 완전히 꺼져 있다');
  assert.equal(T.fireflyGlow(1234), T.fireflyGlow(1234 + T.FIREFLY_MS * 7));
  const bright = (t, look) => { A.petGlows.length = 0; draw('petfirefly', t, look); return A.petGlows.map((g) => g.a); };
  const [on] = bright(T.FIREFLY_MS * 3), [off] = bright(T.FIREFLY_MS * 3 + 2000);
  assert.ok(on > off * 3 && off > 0, `${on} / ${off}`);
  // 친구들은 하나씩 나타나고, 저마다 다른 때에 깜빡인다
  assert.equal(bright(5000, { act: 0 }).length, 1);
  const most = Math.max(...Array.from({ length: 60 }, (_, i) => bright(9000 + i * 90, { act: 9000 }).length));
  assert.ok(most >= 4 && most <= 7, `꽁무니 + 친구들: ${most}`);
  assert.ok(bright(9000, { act: 9000 }).every(Number.isFinite));
});

test('두더지: 머리를 내밀고 있다가 쏙 들어갔다 다시 나온다. 진저브레드: 걸을 때만 부스러기를 흘리고 곧 없어진다', () => {
  assert.ok(T.digDepth(0) > 0, '파기 시작한 순간부터 흙더미를 그린다');
  const d = Array.from({ length: 1200 }, (_, i) => T.digDepth(i * 20));
  assert.ok(d.every((v) => v > 0 && v <= T.DIG_ALL));
  const peek = d.filter((v) => v === T.DIG_PEEK).length, gone = d.filter((v) => v === T.DIG_ALL).length;
  assert.ok(peek > gone * 3 && gone > 0, `머리를 내민 때가 더 길다: ${peek} / ${gone}`);
  assert.equal(T.digDepth(500 + 1000), T.digDepth(500 + 1000 + T.DIG_CYCLE_MS));

  let list = [];
  for (let t = 0; t < 2000; t += 16) list = T.dropCrumbs(list, t / 1000, 0, true, t);
  assert.ok(list.length >= 8 && list.length <= Math.ceil(T.CRUMB_LIFE_MS / T.CRUMB_GAP_MS) + 1, `걷는 동안 ${list.length}개`);
  assert.equal(T.dropCrumbs(list, 9, 9, false, 2000).some((c) => c.x === 9), false, '멈추면 더 흘리지 않는다');
  assert.deepEqual(T.dropCrumbs(list, 9, 9, false, 2000 + T.CRUMB_LIFE_MS), []);

  // 눈덩이: 20칸 걸으면 다 크고, 순간이동은 걸음에서 빼며, 30초 서 있으면 작은 크기로 줄어든다
  let sw = T.stepSnow(undefined, 0, 0, false, 0);
  assert.equal(sw.g, 0);
  for (let i = 1; i <= 80; i++) sw = T.stepSnow(sw, i * 0.25, 0, true, i * 40);
  assert.ok(Math.abs(sw.g - 1) < 1e-9, '20칸 걸으면 최대');
  for (const [x, y] of [[8, 8], [2, 1]]) assert.equal(T.stepSnow({ g: 0.2, x: 0, y: 0, at: 100, stillMs: 0 }, x, y, false, 100).g, 0.2, '순간이동은 걸음으로 치지 않는다 (대각선으로 짧은 것도)');
  assert.equal(T.stepSnow({ g: 1, x: 0, y: 0, at: 0, stillMs: 0 }, 9, 0, true, 60000).g, 0, '한참 안 보이다가 다른 자리에 나타나면 그동안 녹았다');
  sw = T.stepSnow({ g: 1, x: 0, y: 0, at: 0, stillMs: 0 }, 0, 0, false, 15000);
  assert.ok(Math.abs(sw.g - 0.5) < 1e-9 && sw.stillMs === 15000, '15초 서 있으면 절반');
  sw = T.stepSnow(sw, 0, 0, false, 35000);
  assert.equal(sw.g, 0, '30초가 지나도 사라지지 않고 최소 크기');
});

// ---- 그리기 ----
let made = 0; // 그림마다 번호를 붙인다 (어느 그림을 그렸는지 적으려고. 한 번 만든 그림은 계속 쓴다)
const canvas = () => ({ no: ++made, width: 0, height: 0, getContext: () => ({ fillStyle: '', fillRect() {}, clearRect() {} }) });
function withDoc(fn) { const prev = globalThis.document; globalThis.document = { createElement: canvas }; try { return fn(); } finally { globalThis.document = prev; } }
function recorder(alpha = 1) {
  const st = [], ops = [];
  const ctx = {
    globalAlpha: alpha, fillStyle: '', strokeStyle: '', font: '', lineWidth: 1, textAlign: '', textBaseline: '',
    save() { st.push(ctx.globalAlpha); }, restore() { assert.ok(st.length, 'restore 가 save 보다 많다'); ctx.globalAlpha = st.pop(); },
    translate() {}, scale(x, y) { ops.push(['scale', x, y]); }, transform(...a) { ops.push(['transform', ...a]); }, beginPath() {}, rect() {}, clip() { ops.push(['clip']); }, ellipse() {}, fill() { ops.push(['fill']); },
    fillRect(...a) { assert.ok(a.every(Number.isFinite), `숫자가 아닌 자리 ${a}`); ops.push(['rect', ...a, ctx.fillStyle, ctx.globalAlpha]); },
    drawImage(cv, ...a) { assert.ok(cv && cv.width > 0 && a.every(Number.isFinite)); ops.push(['img', ...a, ctx.globalAlpha], ['which', cv.no]); }, strokeText() {}, fillText(t) { ops.push(['text', t]); },
  };
  return { ctx, ops, open: () => st.length };
}
const draw = (id, now, look = null, o = {}) => withDoc(() => { const r = recorder(o.alpha ?? 1); C.drawPet(r.ctx, id, 0, 0, 32, now, !!o.moving, o.moveT ?? 0, -1e9, o.dir ?? 0, o.scale ?? 1, !!o.shades, look); return r; });
const TIMES = [0, 60, 200, 450, 700, 1200, 1700, 2300, 3000, 4100, 5000, 6200];

test('그리기: 모든 펫 · 특성 · 방향 · 크기 · 꾸미기에서 붓의 상태(흐림·기울기)를 그대로 돌려놓는다', () => {
  for (const id of S.PET_IDS) for (const dir of [0, 1, 2, 3]) for (const scale of [1, 1.5]) for (const t of TIMES) {
    const looks = [null, { act: t }, { act: t, say: '냠냠', sleep: true, awake: true, hat: 'ph_crown', glass: 'pg_round' }, { act: t, perch: true, sleep: true, glass: 'pg_sun' }, { crumbs: [{ x: 0, y: 0, at: t }, { x: 0.2, y: 0, at: t - 500 }] }];
    for (const look of looks) {
      const r = draw(id, 1000 + t, look, { dir, scale, alpha: 0.35, moving: t % 400 === 0, moveT: (t % 100) / 100 });
      assert.equal(r.open(), 0, `${id} ${t}: save 와 restore 의 짝`);
      assert.equal(r.ctx.globalAlpha, 0.35, `${id} ${t}: 구경꾼의 흐림이 그대로`);
      assert.ok(r.ops.filter((o) => o[0] === 'img').length === 1, `${id}: 몸은 한 번 그린다`);
      assert.ok(r.ops.every((o) => (o[0] !== 'rect' && o[0] !== 'img') || o.at(-1) <= 0.35 + 1e-9), `${id}: 흐린 화면에서 특성만 또렷하면 안 된다`);
    }
  }
});

test('그리기: 특성이 눈에 보인다. 처음 여덟 마리의 보통 모습은 전과 같은 자리·크기다', () => {
  const diff = (id, look, o, base = null, bo = o) => assert.notEqual(JSON.stringify(draw(id, 1300, look, o).ops), JSON.stringify(draw(id, 1300, base, bo).ops), `${id}: 보통 모습과 같다`);
  for (const id of ['petmole', 'pethedgehog', 'petraccoon', 'petbat', 'petrobot', 'petdragon', 'petpanda', 'petfox', 'petoctopus', 'petfrog', 'petfirefly', 'petbone', 'petpig', 'petmushroom']) diff(id, { act: 700 });
  diff('petpig', { act: 300 });
  diff('petsnow', { act: 700, snow: 0.5 }, undefined, { snow: 0.5 });
  diff('petsnow', { snow: 1 }, undefined, { snow: 0 });
  diff('pettofu', null, { moving: true, moveT: 0.25 }, null, { moving: false });
  diff('petowl', { awake: true }); diff('petowl', { sleep: true });
  diff('petpenguin', null, { moving: true, moveT: 0.5 }, null, { moving: false });
  diff('petginger', { crumbs: [{ x: 0, y: 0, at: 1000 }] });
  assert.ok(draw('petbat', 6000, { act: 800, sleep: true }).ops.some((o) => o[0] === 'scale' && o[2] === -1), '박쥐는 거꾸로');
  assert.ok(draw('petpenguin', 1000, null, { moving: true, moveT: 0.5 }).ops.some((o) => o[0] === 'transform' && Math.abs(o[3]) > 0.3), '펭귄은 기운다');
  assert.ok(draw('pettofu', 1000, null, { moving: true, moveT: 0.25 }).ops.some((o) => o[0] === 'scale' && o[1] > 1.1 && o[2] < 0.9), '두부는 말랑');
  assert.deepEqual(draw('pettofu', 0).ops, draw('pettofu', 700).ops, '두부는 멈춰 있을 때 가만히 있다');
  assert.ok(draw('petmole', 1000, { act: 2000 }).ops.some((o) => o[0] === 'clip'), '두더지는 땅 위로 나온 데만');
  // 눈덩이: 방향에 따라 뒤집지 않고, 크기가 0.75~min(1.5, 1.35*s) 로 변하며, 상태 없으면 레벨 크기, 머리 위에서는 물웅덩이 없음
  assert.equal(draw('petsnow', 0, null, { dir: 1 }).ops.some((o) => o[0] === 'scale'), false, '눈덩이는 좌우 반전 없음');
  assert.equal(draw('petsnow', 0, null).ops.find((o) => o[0] === 'img')[3], 12, '상태 없으면 레벨 크기');
  assert.equal(draw('petsnow', 0, { snow: 0 }).ops.find((o) => o[0] === 'img')[3], 9, '작은 크기 0.75');
  assert.equal(draw('petsnow', 0, { snow: 1 }).ops.find((o) => o[0] === 'img')[3], 16, '큰 크기 1.35');
  assert.equal(draw('petsnow', 0, { snow: 1 }, { scale: 1.5 }).ops.find((o) => o[0] === 'img')[3], 18, '만렙 큰 크기 1.5 상한');
  assert.equal(draw('petsnow', 0, { act: 700, snow: 0.5, perch: true }).ops.filter((o) => o[0] === 'rect').length,
    draw('petsnow', 0, { snow: 0.5, perch: true }).ops.filter((o) => o[0] === 'rect').length, '머리 위에서는 물웅덩이와 물방울이 없다');
  // 주사위: 멈추면 정해진 눈, 구르는 동안의 그림은 멈출 눈과 관계없다. 뒤집지 않는다 (2 · 3 의 대각선이 바뀐다)
  assert.equal(new Set([1, 2, 3, 4, 5, 6].map((face) => draw('petdice', 0, { dice: { face } }).ops.find((o) => o[0] === 'which')[1])).size, 6);
  assert.equal(draw('petdice', 0, { dice: { face: 2 } }, { dir: 1 }).ops.some((o) => o[0] === 'scale'), false);
  for (let roll = 0; roll < 5000; roll += 35) assert.deepEqual(draw('petdice', 0, { dice: { face: 1, roll } }).ops, draw('petdice', 0, { dice: { face: 6, roll } }).ops);
  // 꼬마 해골: 무너져 있는 동안 모자·안경 없음, 다시 일어서면 돌아옴
  const boneIdle = draw('petbone', 0, { hat: 'ph_crown', glass: 'pg_round' });
  const boneDown = draw('petbone', 0, { act: 700, hat: 'ph_crown', glass: 'pg_round' });
  const boneUp = draw('petbone', 0, { act: 2100, hat: 'ph_crown', glass: 'pg_round' });
  assert.notEqual(boneDown.ops.find((o) => o[0] === 'which')[1], boneIdle.ops.find((o) => o[0] === 'which')[1]);
  assert.equal(boneDown.ops.filter((o) => o[0] === 'rect').length, 0, '무너진 동안 모자·안경 없음');
  assert.equal(boneUp.ops.find((o) => o[0] === 'which')[1], boneIdle.ops.find((o) => o[0] === 'which')[1]);
  assert.ok(boneUp.ops.filter((o) => o[0] === 'rect').length > 0, '다시 일어서면 모자·안경 복구');
  // 12 × 10칸을 32px 타일의 아래쪽 가운데에: 왼쪽 10px, 위 19px (0.6초마다 1px 들썩)
  for (const id of ['petdog', 'petcat', 'petchick', 'petrabbit', 'petslime', 'petturtle', 'pethamster', 'petparrot']) {
    assert.deepEqual(draw(id, 0).ops[0], ['img', 10, 19, 12, 10, 1], id);
    assert.deepEqual(draw(id, 700).ops[0], ['img', 10, 18, 12, 10, 1], id);
  }
  assert.deepEqual(draw('petturtle', 0, { hide: true }).ops[0], ['img', 10, 23, 12, 6, 1]);
  assert.deepEqual(draw('pethamster', 0, { puff: true }).ops[0], ['img', 8, 19, 16, 10, 1]);
  assert.deepEqual(draw('petrabbit', 0, null, { moving: true, moveT: 0.25 }).ops[0], ['img', 10, 13, 12, 10, 1]);
  assert.deepEqual(draw('petdog', 0, null, { moving: true, moveT: 0.25 }).ops[0], ['img', 10, 17, 12, 10, 1]);
});

test('주사위: 눈은 고르게 나오고, 구를 때는 여러 쪽으로 돌며 한 면이 그대로 머물지 않는다', () => {
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (let y = -10; y < 50; y++) for (let x = -10; x < 50; x++) n[T.diceFace(x, y)]++;
  assert.equal(n[0], 0);
  assert.ok(n.slice(1).every((v) => v > 500 && v < 700), `1~6: ${n.slice(1)}`);
  const f = Array.from({ length: 600 }, (_, i) => T.diceRoll(i * T.DICE_FRAME_MS));
  assert.deepEqual([...new Set(f.map((r) => `${r.axis}${r.dir}`))].sort(), ['0-1', '01', '1-1', '11', '2-1', '21'], '세 축 × 양쪽');
  assert.ok(f.every((r) => r.a >= 1 && r.a <= 6 && r.b >= 1 && r.b <= 6 && r.a !== r.b && r.k >= 0 && r.k < T.DICE_TURN));
  const base = Array.from({ length: 10 }, () => '.rrrrrrrrrr.'), one = A.diceRows(base, 1), six = A.diceRows(base, 6);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((i) => A.diceRows(base, i).join('').split('w').length - 1), [4, 8, 12, 16, 20, 24], '눈금 하나에 네 칸');
  for (const cut of [3, 5, 7]) for (const down of [true, false]) { const t = A.diceTip(one, six, cut, down); assert.ok(t.length === 10 && t.every((r) => r.length === 12)); assert.ok([1, 2, 3, 4, 5, 6].every((i) => t.join() !== A.diceRows(base, i).join()), '면 하나가 온전히 보이지 않는다'); }
});

test('그림 자료: 날개를 든 그림은 몸을 지우지 않고, 고슴도치 공은 줄 너비가 같다. 밤의 빛은 그릴 때 모은다', () => {
  const rows = ['....', '.bb.', 'wbbw', 'wbbw'];
  assert.deepEqual(A.wingsUp(rows, 'w'), ['....', 'wbbw', 'wbbw', '.bb.']);
  assert.equal(new Set(A.HEDGEHOG_BALL.map((r) => r.length)).size, 1);
  A.petGlows.length = 0; draw('petowl', 1000, { awake: true }); assert.equal(A.petGlows.length, 2);
  A.petGlows.length = 0; draw('petowl', 1000, { awake: true, glass: 'pg_sun' }); assert.equal(A.petGlows.length, 0, '선글라스 뒤의 눈은 빛이 새지 않는다');
  A.petGlows.length = 0; draw('petdog', 1000); assert.equal(A.petGlows.length, 0);
  assert.match(src('src/game/render.ts'), /rodGlows\.length = 0; petGlows\.length = 0;/, '프레임마다 비운다');
});

test('특성은 화면에서만 일어난다: 서버에 쓰지 않고, 펫의 효과(걸음·방어)를 모른다', () => {
  for (const f of ['src/shared/pettrait.ts', 'src/game/petart.ts']) assert.doesNotMatch(src(f), /firebase|from '\.\.\/shared\/shop'|from '\.\/shop'|petSpeedMul|petGuard|\bset\(|\bupdate\(/, f);
});

// ---- 진짜 World 둘 ----
test('진짜 화면: 내 펫도 남의 펫도 저마다의 때에 특성을 하고, 서버에는 아무것도 쓰지 않는다', async () => {
  reset();
  const m = field();
  const a = await enter('a', m, 3, 3, 0, { own: { petpanda: true }, eq: { pt: 'petpanda' } });
  const b = await enter('b', m, 6, 3, 0, { own: { petoctopus: true }, eq: { pt: 'petoctopus' } });
  await settle();
  const look = (w, uid, now) => w.entities(now).find((e) => e.uid === uid).pet.look;
  const t0 = performance.now() + 60000;
  look(a, 'a', t0); look(a, 'b', t0); look(b, 'a', t0);
  DB.writes.length = 0;
  assert.equal(look(a, 'a', t0 + 1000).act, undefined);
  assert.equal(Math.round(look(a, 'a', t0 + 4500).act), 500, '내 판다가 대나무를 든다');
  assert.equal(Math.round(look(b, 'a', t0 + 4500).act), 500, '남의 화면에서도 같다');
  assert.equal(look(a, 'b', t0 + 4500).act, undefined, '문어는 맞아야 먹물을 뿜는다');
  a.players.get('b').hitAt = t0 + 5000;
  assert.equal(Math.round(look(a, 'b', t0 + 5300).act), 300);
  assert.equal(look(a, 'b', t0 + 8000).act, undefined);
  a.players.get('b').blockAt = t0 + 8100;
  assert.equal(Math.round(look(a, 'b', t0 + 8300).act), 200, '막았을 때도');
  // 내가 낚은 것은 내 너구리만 안다
  a.profile.own.petraccoon = true; a.profile.eq.pt = 'petraccoon';
  a.petCheerAt = t0 + 9000;
  assert.deepEqual([look(a, 'a', t0 + 9500).act, look(a, 'a', t0 + 9500).say], [500, '냠냠']);
  assert.equal(look(b, 'a', t0 + 9500).say, undefined);
  // 강아지는 낚으면 폴짝 (전과 같다)
  a.profile.own.petdog = true; a.profile.eq.pt = 'petdog';
  const dog = a.entities(t0 + 9200).find((e) => e.uid === 'a').pet;
  assert.deepEqual([dog.look.say, dog.hopAt], ['멍!', t0 + 9000]);
  assert.deepEqual(DB.writes, []);
  // 맵을 옮기면 떨어뜨린 부스러기는 사라지고(칸 좌표라 새 맵의 엉뚱한 자리에 남는다), 가만히 있은 시간도 처음부터 잰다
  a.profile.own.petmole = true; a.profile.eq.pt = 'petmole';
  assert.ok(look(a, 'a', t0 + 20000).act > 0, '두더지가 땅속에 있다');
  a.petCrumbs.set('a', [{ x: 3, y: 3, at: t0 + 20000 }]);
  a.hud.setTvBtn = () => {}; a.christmas.enterMap = () => {}; a.campfire.watch = () => {}; a.snowmen = { watch() {} }; // 받침에 없는 것들
  a.enterMap('portal-garden', m, 5, 3);
  assert.equal(a.petCrumbs.size, 0);
  assert.equal(a.petSnow.size, 0);
  assert.equal(look(a, 'a', t0 + 20100).act, undefined, '옮겨 온 자리에서는 아직 땅을 파지 않았다');
  assert.equal(Math.round(look(a, 'a', t0 + 24200).act), 100);
  // 눈덩이: 걸으면 커지고 1초 멈춰 있으면 물웅덩이, 앉아 있으면 물웅덩이 없음, 맵을 옮기면 초기화
  a.profile.own.petsnow = true; a.profile.eq.pt = 'petsnow';
  assert.equal(look(a, 'a', t0 + 25000).snow, 0);
  a.startStep(6, 3, 2);
  look(a, 'a', t0 + 25400);
  assert.ok(look(a, 'a', t0 + 25600).snow > 0, '걸으면 커진다');
  a.me.moving = false;
  assert.equal(look(a, 'a', t0 + 25700).act, undefined, '막 멈췄을 때는 물웅덩이 없음');
  assert.ok(look(a, 'a', t0 + 26900).act >= 0, '1초 넘게 멈춰 있으면 물웅덩이');
  a.enterMap('main', m, 3, 3);
  assert.equal(a.petSnow.size, 0);
  // 주사위: 걷는 동안과 멈춘 직후에는 구르고, 그 뒤에는 멈춘 칸의 눈이 모든 화면에서 같다
  b.profile.own.petdice = true; b.profile.eq.pt = 'petdice'; a.players.get('b').st.pt = 'petdice';
  a.enterMap(b.mapId, m, 3, 3);
  look(a, 'b', t0 + 40000); look(b, 'b', t0 + 40000);
  const [da, db] = [look(a, 'b', t0 + 41000).dice, look(b, 'b', t0 + 41000).dice];
  assert.deepEqual([da.roll, db.roll, da.face], [undefined, undefined, db.face]);
  b.me.moving = true; assert.ok(look(b, 'b', t0 + 41100).dice.roll > 0);
  b.me.moving = false; assert.ok(look(b, 'b', t0 + 41200).dice.roll > 0, '걸음 사이의 틈에 눈이 비치지 않는다');
  assert.equal(look(b, 'b', t0 + 41400).dice.roll, undefined);
});
