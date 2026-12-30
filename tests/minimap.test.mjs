// 미니맵 (src/game/minimap.ts · world.ts miniView. 2026-12-29): 언제 보이고, 누구의 점이 나오는지. 진짜 World 를 메모리 데이터베이스에 붙인다 (tests/world-lib.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { field, enter, reset, settle } from './world-lib.mjs';

const { minimapShown, minimapScale, minimapRatio, MiniMap, MINIMAP_LINGER_MS } = await import('../src/game/minimap.ts');
const { parsePrefs, prefs, setPrefs } = await import('../src/game/prefs.ts');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const plaza = () => Object.assign(field(), { id: 'main' });

test('걸을 때만: 멈춘 지 3초 뒤에 사라진다 · 계속: 늘 · 끄기: 언제나 안 보인다', () => {
  assert.equal(minimapShown('walk', true, 1000, -Infinity), false, '들어와서 아직 안 걸었다');
  assert.equal(minimapShown('walk', true, 1000, 1000), true);
  assert.equal(minimapShown('walk', true, 1000 + MINIMAP_LINGER_MS - 1, 1000), true);
  assert.equal(minimapShown('walk', true, 1000 + MINIMAP_LINGER_MS, 1000), false);
  assert.equal(minimapShown('on', true, 1e9, -Infinity), true);
  assert.equal(minimapShown('off', true, 1000, 1000), false);
  for (const m of ['walk', 'on', 'off']) assert.equal(minimapShown(m, false, 1000, 1000), false, '광장이 아니다');
});

test('설정: 처음 값은 걸을 때만이고, 이상한 값도 그렇다', () => {
  assert.equal(parsePrefs(null).minimap, 'walk');
  assert.equal(parsePrefs('{"minimap":"x"}').minimap, 'walk');
  assert.deepEqual(['walk', 'on', 'off'].map((m) => parsePrefs(JSON.stringify({ minimap: m })).minimap), ['walk', 'on', 'off']);
});

test('M 키: 계속 보기를 켜고, 다시 누르면 그 전에 쓰던 보기로 돌아간다', () => {
  document.body = { classList: { contains: () => false, toggle() {} }, append() {} };
  document.documentElement = { style: { setProperty() {} } };
  document.createElement = () => ({ style: {} });
  for (const from of ['walk', 'off']) {
    setPrefs({ minimap: from });
    const m = new MiniMap(false, () => null);
    assert.equal(m.toggle(), 'on');
    assert.equal(m.toggle(), from);
    assert.equal(prefs().minimap, from);
  }
  assert.ok(read('../src/game/input.ts').includes("KeyM: 'minimap'"));
});

// 미니맵이 쓰는 만큼만 흉내 낸 화면: 크기가 정해진 HUD 안에 놓인 200 × 170 의 미니맵 (처음 자리는 스타일시트의 오른쪽 아래 12px)
function screen(vw, vh) {
  const hud = { clientWidth: vw, clientHeight: vh, kids: [], getBoundingClientRect: () => ({ left: 0, top: 0 }), insertBefore(k) { k.parentElement = hud; hud.kids.push(k); }, append() {} };
  const g = new Proxy({}, { get: () => () => {}, set: () => true });
  document.getElementById = (id) => (id === 'hud' ? hud : null);
  document.body = { classList: { contains: () => false, toggle() {} }, append() {} };
  document.documentElement = { style: { setProperty() {} } };
  document.createElement = (tag) => {
    const on = {}, cls = new Set(), n = {
      tag, style: {}, dataset: {}, offsetWidth: 200, offsetHeight: 170, getContext: () => g, setAttribute() {}, append() {}, remove() { hud.kids = hud.kids.filter((k) => k !== n); }, setPointerCapture() {},
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle() {} },
      addEventListener: (t, f) => { on[t] = f; },
      at() { const px = (v) => Number(String(v).replace('px', '')); return n.style.left ? [px(n.style.left), px(n.style.top)] : [hud.clientWidth - 212, hud.clientHeight - 182]; },
      getBoundingClientRect: () => ({ left: n.at()[0], top: n.at()[1] }),
      fire: (type, x, y, o = {}) => on[type]?.({ type, pointerId: 1, button: 0, pointerType: 'mouse', clientX: x, clientY: y, preventDefault() {}, ...o }),
    };
    return n;
  };
  return hud;
}
const MAP = { w: 60, h: 40, zones: [], ground: [], objects: [] };
function mini(hud, press) {
  const m = new MiniMap(false, () => ({ map: MAP, me: { x: 1, y: 1 }, others: [], spots: [], dug: new Set() }), press);
  m.base = { map: MAP, cv: {} }; // 바닥 그림은 여기서 보지 않는다
  return m;
}

test('끌어서 옮긴다: 놓은 자리를 기억하고, 창이 작아져도 화면 안에 남고, 제자리로 되돌린다', () => {
  localStorage.removeItem('mv-prefs'); setPrefs({ minimap: 'walk', minimapAt: null });
  const hud = screen(1280, 800), m = mini(hud);
  m.tick(1000, true);
  const box = hud.kids[0];
  assert.ok(box.classList.contains('on') && !box.style.left, '옮기기 전에는 스타일시트의 자리다');
  box.fire('pointerdown', 1100, 700); box.fire('pointermove', 1103, 702);
  assert.equal(box.style.left, '', '살짝 떨린 것은 끄는 것이 아니다');
  box.fire('pointermove', 400, 300);
  assert.deepEqual(box.at(), [1280 - 212 - 700, 800 - 182 - 400]);
  assert.equal(prefs().minimapAt, null, '끄는 동안에는 저장하지 않는다');
  // 잡고 있으면 멈춘 지 3초가 지나도 사라지지 않는다
  m.tick(1000 + MINIMAP_LINGER_MS * 5, false); assert.ok(box.classList.contains('on'));
  // 화면 밖으로는 못 나간다
  box.fire('pointermove', -500, 5000); assert.deepEqual(box.at(), [0, 630]);
  box.fire('pointermove', 9000, -900); assert.deepEqual(box.at(), [1080, 0]);
  box.fire('pointermove', 640, 460); const left = box.at(); box.fire('pointerup', 640, 460);
  assert.deepEqual(parsePrefs(localStorage.getItem('mv-prefs')).minimapAt, prefs().minimapAt, '이 브라우저에 적는다');
  m.tick(30000, true); assert.deepEqual(box.at(), left, '놓은 자리 그대로다');
  // 다시 들어와도 그 자리이고, 창 크기가 달라져도 화면 안이다
  m.dispose(); const again = mini(hud); again.tick(1000, true); assert.deepEqual(hud.kids[0].at(), left);
  let now = 1000;
  for (const [w, h] of [[402, 714], [714, 402], [300, 200], [150, 120], [2560, 1300]]) {
    Object.assign(hud, { clientWidth: w, clientHeight: h }); again.tick(now += 500, true);
    const [x, y] = hud.kids[0].at();
    assert.ok(x >= 0 && y >= 0 && x <= Math.max(0, w - 200) && y <= Math.max(0, h - 170), `${w}×${h}: ${x}, ${y}`);
  }
  setPrefs({ minimapAt: null }); again.tick(90000, true);
  assert.deepEqual([hud.kids[0].style.left, hud.kids[0].style.right], ['', ''], '제자리로: 스타일시트의 자리로 돌아간다');
  again.dispose(); assert.equal(hud.kids.length, 0);
});

test('끌지 않고 누른 것은 밑의 게임으로 넘긴다: 톡 치기와 오른쪽 단추. 길게 누른 것은 톡 치기가 아니다', () => {
  setPrefs({ minimap: 'on', minimapAt: null });
  const got = [], hud = screen(402, 714), m = mini(hud, (...a) => got.push(a)), real = performance.now;
  m.tick(1000, true);
  const box = hud.kids[0], touch = { pointerType: 'touch' };
  box.fire('pointerdown', 300, 200, touch); box.fire('pointermove', 302, 201, touch); box.fire('pointerup', 302, 201, touch);
  box.fire('contextmenu', 310, 210);
  assert.deepEqual(got, [[302, 201, 'tap'], [310, 210, 'menu']]);
  box.fire('pointerdown', 300, 200); box.fire('pointerup', 300, 200); // 마우스 왼쪽 단추: 광장에서는 하는 일이 없다
  box.fire('pointerdown', 300, 200, { button: 2 }); box.fire('pointermove', 100, 100, { button: 2 }); // 오른쪽 단추로는 끌리지 않는다
  let t = 0; performance.now = () => t;
  try { box.fire('pointerdown', 300, 200, touch); t = 900; box.fire('pointerup', 300, 200, touch); } finally { performance.now = real; }
  box.fire('pointerdown', 300, 200, touch); box.fire('pointercancel', 300, 200, touch);
  // 끌어 옮긴 것은 누른 것으로 넘기지 않는다. 다른 손가락은 상관없다
  box.fire('pointerdown', 300, 200, touch); box.fire('pointermove', 50, 60, { ...touch, pointerId: 2 }); assert.equal(box.style.left, '');
  box.fire('pointermove', 200, 260, touch); box.fire('pointerup', 200, 260, touch);
  assert.equal(got.length, 2); assert.ok(prefs().minimapAt);
  setPrefs({ minimap: 'walk', minimapAt: null });
});

test('옮긴 자리: 이상한 값은 처음 자리로 본다', () => {
  assert.equal(parsePrefs(null).minimapAt, null);
  for (const v of [5, 'x', {}, { x: 0.5 }, { x: -0.1, y: 0 }, { x: 0, y: 1.01 }, { x: '0', y: 0 }, { x: null, y: 0 }]) assert.equal(parsePrefs(JSON.stringify({ minimapAt: v })).minimapAt, null, JSON.stringify(v));
  assert.deepEqual(parsePrefs('{"minimapAt":{"x":0,"y":1,"z":3}}').minimapAt, { x: 0, y: 1 });
  assert.deepEqual(minimapRatio(-40, 9999, 200, 170, 1280, 800), { x: 0, y: 1 });
  assert.deepEqual(minimapRatio(10, 10, 200, 170, 150, 100), { x: 0, y: 0 }, '화면이 미니맵보다 작다');
});

test('크기: 큰 맵도 정해 둔 자리 안에 든다', () => {
  for (const [w, h] of [[60, 40], [120, 40], [40, 120], [20, 20]]) {
    assert.ok(w * minimapScale(w, h, false) <= 190.001 && h * minimapScale(w, h, false) <= 150.001);
    assert.ok(w * minimapScale(w, h, true) <= 124.001 && h * minimapScale(w, h, true) <= 100.001);
  }
});

test('점: 광장에 있는 다른 사람만. 다른 맵 · 카지노 방 안 · 마피아', async () => {
  reset();
  const map = plaza();
  const a = await enter('A', map, 3, 3), b = await enter('B', map, 8, 4);
  await settle();
  assert.deepEqual(a.miniView().others, [{ x: 8, y: 4 }]);
  assert.deepEqual(a.miniView().me, { x: 3, y: 3 });
  // 다른 맵으로 간 사람의 점은 없다
  a.players.get('B').st.m = 'club';
  assert.deepEqual(a.miniView().others, []);
  delete a.players.get('B').st.m;
  // 내가 방 안이거나 다른 맵이면 미니맵이 없다
  a.me.roomId = 'slots'; assert.equal(a.miniView(), null); a.me.roomId = null;
  a.mapId = 'club'; assert.equal(a.miniView(), null); a.mapId = 'main';
  // 마피아 게임 중: 참가자에게는 안 보이고, 구경하는 사람에게는 참가자의 점이 없다
  const game = { st: 'play', host: 'B', players: { B: { n: 'B', alive: true } } };
  a.mafia.game = game; b.mafia.game = game;
  assert.equal(b.miniView(), null, '참가자');
  assert.deepEqual(a.miniView().others, [], '구경하는 사람');
  a.mafia.game = { ...game, st: 'lobby' };
  assert.equal(a.miniView().others.length, 1, '모집 중에는 그대로');
});

test('몰컴 모드와 폰에서 글을 치는 동안에는 숨기고, 폰에서도 끌린다. 버튼보다 뒤에 있다', () => {
  const css = read('../src/styles.css');
  for (const p of ['body.stealth', 'body.mobile.draw-typing', 'body.mobile.tv-typing']) assert.ok(css.includes(`${p} #minimap`), p);
  assert.ok(/#minimap \{[^}]*touch-action: none/.test(css), '없으면 폰에서 브라우저가 끄는 것을 가로챈다');
  const src = read('../src/game/minimap.ts');
  assert.ok(src.includes("insertBefore(this.root, document.getElementById('mobile'))"), '폰의 조이스틱·버튼 위에 놓아도 버튼이 눌린다');
  assert.ok(!/firebase|localStorage\./.test(src), '서버에 묻거나 쓰지 않는다');
});
