// 미니맵 (src/game/minimap.ts · world.ts miniView. 2026-12-29): 언제 보이고, 누구의 점이 나오는지. 진짜 World 를 메모리 데이터베이스에 붙인다 (tests/world-lib.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { field, enter, reset, settle } from './world-lib.mjs';

const { minimapShown, minimapScale, MiniMap, MINIMAP_LINGER_MS } = await import('../src/game/minimap.ts');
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

test('몰컴 모드와 폰에서 글을 치는 동안에는 숨기고, 누르는 것을 막지 않는다', () => {
  const css = read('../src/styles.css');
  for (const p of ['body.stealth', 'body.mobile.draw-typing', 'body.mobile.tv-typing']) assert.ok(css.includes(`${p} #minimap`), p);
  assert.ok(/#minimap \{[^}]*pointer-events: none/.test(css));
  const src = read('../src/game/minimap.ts');
  assert.ok(!/firebase|localStorage\./.test(src), '서버에 묻거나 쓰지 않는다');
});
