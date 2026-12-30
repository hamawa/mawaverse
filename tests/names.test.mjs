// 이름표 설정: 항상 · 자동 · 누를 때만 · 끄기 (2026-12-30, v119. 겹침 판정 src/shared/overlap.ts · 화면 src/game/world.ts quietLabels·poke). 실행: node --test tests/names.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { field, reset, enter, settle } from './world-lib.mjs';

const O = await import('../src/shared/overlap.ts');
const { setPrefs, parsePrefs, DEFAULT_PREFS, NAMES_MODES } = await import('../src/game/prefs.ts');
document.body = { classList: { contains: () => false, toggle() {} }, style: { setProperty() {} }, append() {} };
document.createElement = () => ({ style: {}, classList: { toggle() {} } });
document.documentElement = { style: { setProperty() {} } };
const at = (s) => s.split(' ').map((p, i) => { const [x, y] = p.split(',').map(Number); return { uid: 'abcdefgh'[i], x, y }; });
const lv = (s) => at(s).map((p) => O.crowdLevels(at(s)).get(p.uid)).join('');

test('겹침: 둘까지는 그대로, 셋이 붙으면 이름만, 넷부터는 이름도 숨긴다. 떨어져 있는 사람은 세지 않는다', () => {
  assert.equal(lv('1,1'), '0'); assert.equal(lv('1,1 2,1'), '00'); assert.equal(lv('1,1 2,1 3,1'), '111'); assert.equal(lv('1,1 2,1 3,1 4,1'), '2222', '한 줄로 선 낚시꾼들');
  assert.equal(lv('1,1 2,2 3,3 4,4'), '2222', '대각선도 붙은 것'); assert.equal(lv('1,1 3,1 5,1 7,1'), '0000', '한 칸씩 띄어 섰다'); assert.equal(lv('1,1 2,1 3,1 9,9'), '1110'); assert.equal(lv('1,1 2,1 5,5 6,5 9,1'), '00000');
});

test('자동: 누가 옆을 지나가도 깜빡이지 않는다 (0.5초 넘게 이어질 때만 바뀐다)', () => {
  const c = new O.CrowdLabels(), alone = at('1,1 2,1 3,1'), pass = at('1,1 2,1 3,1 4,1'); let f = c.update(alone, 0); assert.equal(f('a'), 1);
  c.update(pass, 1000); f = c.update(pass, 1300); assert.equal(f('a'), 1, '지나가는 중'); f = c.update(alone, 1400); assert.equal(f('a'), 1);
  c.update(pass, 2000); f = c.update(pass, 2000 + O.CROWD_HOLD_MS); assert.equal(f('a'), 2); assert.equal(f('nobody'), 0);
  c.update(at('9,9'), 3000); c.update(alone, 3100); assert.equal(c.update(alone, 3100)('b'), 1, '나갔다 들어온 사람은 바로 정한다');
});

test('설정: 처음 값은 항상이고 이상한 값은 처음 값으로 돌린다', () => {
  assert.deepEqual(NAMES_MODES.map((m) => m.name), ['항상', '자동', '누를 때만', '끄기']); assert.equal(DEFAULT_PREFS.names, 'all');
  for (const v of ['auto', 'tap', 'off', 'all']) assert.equal(parsePrefs(JSON.stringify({ names: v })).names, v); for (const v of ['x', 3, null]) assert.equal(parsePrefs(JSON.stringify({ names: v })).names, 'all');
});

async function crowd() {
  reset(); const m = field(), a = await enter('a', m, 3, 3); for (const [u, x] of [['b', 4], ['c', 5], ['d', 6]]) await enter(u, m, x, 3); await enter('far', m, 12, 7); await settle();
  a.opened = []; a.openPlayerMenu = (u) => a.opened.push(u); a.openMyMenu = () => a.opened.push('me');
  const see = (now = performance.now()) => Object.fromEntries(['a', 'b', 'c', 'd', 'far'].map((uid) => { const list = [{ uid, x: { a: 3, b: 4, c: 5, d: 6, far: 12 }[uid], y: uid === 'far' ? 7 : 3, isMe: uid === 'a' }]; return [uid, list[0]]; }));
  const run = (now) => { const o = see(), list = Object.values(o); a.quietLabels(list, now ?? performance.now()); return Object.fromEntries(list.map((e) => [e.uid, e.loud ? 'loud' : e.quiet ?? 0])); };
  return { a, run };
}

test('화면: 항상이면 손대지 않고, 자동이면 겹친 곳만 줄이되 내 이름은 남긴다', async () => {
  const { a, run } = await crowd();
  setPrefs({ names: 'all' }); assert.deepEqual(run(), { a: 0, b: 0, c: 0, d: 0, far: 0 }); a.poke('b', 0, 0); assert.deepEqual(a.opened, ['b'], '전처럼 바로 메뉴');
  setPrefs({ names: 'auto' }); a.labelOn = null; assert.deepEqual(run(), { a: 1, b: 2, c: 2, d: 2, far: 0 });
  a.poke('c', 0, 0); assert.deepEqual(a.opened, ['b', 'c'], '자동에서도 바로 메뉴'); assert.deepEqual(run(), { a: 1, b: 2, c: 'loud', d: 2, far: 0 }); assert.equal(run(performance.now() + 6000).c, 2, '5초 뒤에는 다시 줄인다');
  setPrefs({ names: 'all' });
});

test('화면: 누를 때만이면 한 번 누르면 이름표, 보이는 동안 또 누르면 메뉴. 나도 같다', async () => {
  const { a, run } = await crowd(); setPrefs({ names: 'tap' });
  assert.deepEqual(run(), { a: 2, b: 2, c: 2, d: 2, far: 2 });
  a.poke('b', 0, 0); assert.deepEqual(a.opened, []); assert.equal(run().b, 'loud'); a.poke('d', 0, 0); assert.deepEqual([a.opened.length, run().b, run().d], [0, 2, 'loud'], '다른 사람을 누르면 그 사람의 이름표');
  a.poke('d', 0, 0); assert.deepEqual(a.opened, ['d']); a.poke('a', 0, 0); a.poke('a', 0, 0); assert.deepEqual(a.opened, ['d', 'me']);
  a.labelOn = { uid: 'b', until: performance.now() - 1 }; a.poke('b', 0, 0); assert.equal(a.opened.length, 2, '사라진 뒤에는 처음부터');
  setPrefs({ names: 'off' }); assert.deepEqual(new Set(Object.values(run())), new Set([2])); a.poke('c', 0, 0); assert.equal(a.opened.at(-1), 'c', '끄기에서는 바로 메뉴 (이름표는 안 보인다)'); assert.equal(run().c, 2);
  setPrefs({ names: 'all' });
});

test('마피아 게임을 하는 동안에는 설정과 상관없이 전부 보인다', async () => {
  const { a, run } = await crowd(); setPrefs({ names: 'off' });
  a.mafia.game = { st: 'play', players: { a: { alive: true } } }; assert.deepEqual(run(), { a: 0, b: 0, c: 0, d: 0, far: 0 });
  a.mafia.game = { st: 'play', players: { b: { alive: true } } }; assert.equal(run().b, 2, '구경꾼에게는 설정대로'); setPrefs({ names: 'all' });
});

test('그리기: 자동 낚시 표시 · 칭호 · 벌칙 칭호 · 펫 이름은 1 부터, 이름은 2 에서 숨긴다', () => {
  const src = readFileSync(new URL('../src/game/render.ts', import.meta.url), 'utf8');
  for (const s of ['if (!e.quiet && snowActive(e.snowBrokenAt', 'const ts = e.quiet ? null : titleStyle(', 'if (e.quiet !== 2) drawLabel(ctx, name', 'if (!e.quiet && e.fishing && (e.fishing.auto', '(e.quiet ? null : e.pet)']) assert.ok(src.includes(s), s);
});
