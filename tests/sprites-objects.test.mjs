// 사물 캐릭터 10종과 막대 인간·변신 로봇·종이 한 장·무지개 스프링 (2026-12-31, x107~x120. src/game/sprites/objects). 실행: node --test tests/sprites-objects.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) {
        try { return next(`${spec}.ts`, ctx); } catch {}
        return next(`${spec}/index.ts`, ctx);
      }
      throw e;
    }
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, ctx);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});

const { PRESETS, getSprite, clearSpriteCache, FRAME_W, FRAME_H, WALK_FIRST } = await import('../src/game/sprites/index.ts');
const { drawCustom } = await import('../src/game/sprites/custom.ts');

const EXPECTED = [['tv', '브라운관 TV'], ['keycap', '키보드 키'], ['trafficlight', '신호등'], ['toaster', '토스터'], ['tubeman', '바람인형'], ['raincloud', '먹구름'], ['flowerpot', '화분'], ['clawmachine', '인형뽑기 기계'], ['ufo', 'UFO'], ['snowglobe', '스노볼'], ['stickman', '막대 인간'], ['racerbot', '변신 로봇'], ['paper', '종이 한 장'], ['spring', '무지개 스프링']];
const EMOTES = ['wave', 'jump', 'laugh', 'cry', 'sleep', 'yawn', 'angry', 'heart', 'dance'];
const sig = (b) => b.data.map((c) => c || '.').join(',');

const makeCtx = (cv, onDraw = () => {}) => new Proxy({
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), getImageData: (_x, _y, w, h) => ({ data: cv.px ?? new Uint8ClampedArray(w * h * 4) }), putImageData: (img) => { cv.px = img.data; },
  measureText: (t) => ({ width: t.length * 6 }), drawImage: onDraw,
}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });

async function withCanvas(run) {
  const prev = globalThis.document;
  globalThis.document = { createElement: () => { const cv = { width: 0, height: 0, px: null, getContext: () => makeCtx(cv) }; return cv; } };
  clearSpriteCache();
  try { return await run(); } finally { clearSpriteCache(); if (prev === undefined) delete globalThis.document; else globalThis.document = prev; }
}

test('사물 캐릭터: 맨 뒤에 x107~x120 으로 붙는다', () => {
  assert.deepEqual(PRESETS.slice(206).map((p) => [p.id, p.group, p.name, p.params]), EXPECTED.map(([id, name], i) => [`x${107 + i}`, 'x', name, { kind: 'custom', id }]));
});

test('사물 캐릭터: 모든 방향·걸음·이모트를 그리고, 이모트마다 그림이 다르다', () => {
  for (const [id, name] of EXPECTED) {
    for (const dir of [0, 1, 3]) for (let frame = 0; frame < 4; frame++) for (const pose of ['none', 'push', ...EMOTES]) {
      const b = drawCustom(id, dir, frame, pose), at = `${name} ${dir}/${frame}/${pose}`;
      assert.deepEqual([b.w, b.h, b.data.length], [FRAME_W, FRAME_H, FRAME_W * FRAME_H], at);
      assert.ok(b.data.filter(Boolean).length > 120, `${at}: 너무 작다`);
      assert.ok(b.data.every((c) => !c || /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)), `${at}: 읽을 수 없는 빛깔`);
    }
    for (const dir of [0, 1]) {
      const seen = new Map([[sig(drawCustom(id, dir, 0, 'none')), '서 있기']]);
      for (const pose of EMOTES) {
        const s = sig(drawCustom(id, dir, 0, pose));
        assert.ok(!seen.has(s), `${name} ${dir}: ${pose} 와 ${seen.get(s)} 의 그림이 같다`);
        seen.set(s, pose);
      }
    }
    if (id !== 'stickman') assert.notEqual(sig(drawCustom(id, 3, 0, 'none')), sig(drawCustom(id, 0, 0, 'none')), `${name}: 앞과 뒤가 같다`); // 막대 인간은 얼굴이 없어 앞뒤가 같다
  }
});

test('걷는 동안의 첫 장: 사물 캐릭터는 걷는 그림, 다른 캐릭터는 전처럼 서 있는 그림이다', () => withCanvas(() => {
  for (let i = 0; i < EXPECTED.length; i++) assert.equal(getSprite(`x${107 + i}`, 0, WALK_FIRST), getSprite(`x${107 + i}`, 0, 2), EXPECTED[i][1]);
  for (const id of ['m01', 'x01', 'x13', 'x62', 'x69']) assert.equal(getSprite(id, 0, WALK_FIRST), getSprite(id, 0, 0), id);
  assert.notDeepEqual(getSprite('x13', 0, 0).px, getSprite('x13', 0, 2).px, '유령은 걸음 0 과 2 가 달라서 바꾸면 안 된다');
  const hasRed = (dir, frame, pose) => { const { px } = getSprite('x109', dir, frame, pose); for (let i = 0; i < px.length; i += 4) if (px[i] > 220 && px[i + 1] < 90 && px[i + 2] < 90) return true; return false; };
  // 밀기나 웃기를 한 바로 뒤에 걸으면 포즈가 잠시 남는다: 그동안에도 초록불이다
  for (const dir of [0, 1, 2]) for (const pose of ['none', 'push', 'jump', 'laugh', 'cry']) assert.deepEqual([0, WALK_FIRST, 1, 2, 3].map((f) => hasRed(dir, f, pose)), [true, false, false, false, false], `신호등은 멈췄을 때만 빨간불이다: ${dir}/${pose}`);
  for (let i = 0; i < EXPECTED.length; i++) for (const frame of [0, 1, 2, 3]) assert.deepEqual(getSprite(`x${107 + i}`, 0, frame, 'push').px, getSprite(`x${107 + i}`, 0, frame).px, `${EXPECTED[i][1]}: 밀면서 걸어도 걷는 그림`);
}));

test('월드는 걷거나 미끄러지듯 추는 동안 사물 캐릭터를 서 있는 그림으로 그리지 않는다', () => withCanvas(async () => {
  const { render } = await import('../src/game/render.ts');
  let drawn = [];
  const eng = {
    ctx: makeCtx({}, (img) => drawn.push(img)), cam: { x: 0, y: 0 }, scale: 1, dpr: 1, clear() {}, beginWorld() {}, beginScreen() {},
    visibleTiles: () => ({ x0: 0, y0: 0, x1: 2, y1: 2 }), isTileVisible: () => true, worldToScreen: (x, y) => [x, y],
  };
  const map = { id: 't', name: 't', w: 3, h: 3, ground: Array(9).fill(0), objects: Array(9).fill(0), zones: [], spawns: [] };
  const show = (o, now = 1000) => {
    drawn = [];
    render(eng, { map, entities: [{ uid: 'u1', nick: '테스트', avatar: 'x109', x: 1, y: 1, dir: 0, moving: false, moveT: 0, pose: 'none', poseAt: 0, emoteId: 0, bubble: null, isMe: false, pushAt: -1e9, hitAt: -1e9, blockAt: -1e9, pushDir: 0, fishing: null, hat: null, nameColor: null, fx: null, pet: null, ...o }], rooms: {}, now, serverNow: now, hint: null, bugs: [], tosses: [] });
    return [0, 1, 2, 3].flatMap((dir) => [0, 1, 2, 3].filter((f) => drawn.includes(getSprite('x109', dir, f))).map((f) => `${dir}/${f}`));
  };
  assert.deepEqual(show({}), ['0/0']);
  assert.deepEqual([0, 0.3, 0.6, 0.8, 1].map((moveT) => show({ moving: true, moveT })), [['0/2'], ['0/1'], ['0/2'], ['0/3'], ['0/2']]); // 1 은 한 칸을 다 간 순간
  assert.deepEqual([show({ dance: 4 }, 3500), show({ dance: 7 }, 3900)], [['1/2'], ['2/2']], '문워크와 셔플의 첫 장');

  // 변신 로봇(x118): 남의 걸음은 칸 사이에 틈이 있다. 그 틈에 로봇이 비치지 않고, 멈추면 접힌 그림을 거쳐 로봇이 된다
  const look = (now, o = {}) => {
    show({ avatar: 'x118', ...o }, now);
    const pics = { 로봇: [[0]], 접힘: [[0, 'morph']], 자동차: [[1], [2], [3]], 인사: [[0, 'wave']] };
    return Object.keys(pics).filter((k) => pics[k].some(([f, pose]) => drawn.includes(getSprite('x118', 0, f, pose)))).join();
  };
  const step = (moveT) => ({ moving: true, moveT });
  assert.deepEqual([look(10000), look(10010, step(0)), look(10150, step(0.9)), look(10250), look(10300, step(0.1)), look(10440, step(1))], ['로봇', '접힘', '자동차', '자동차', '자동차', '자동차']);
  assert.deepEqual([look(10600), look(10700), look(10800)], ['자동차', '접힘', '로봇']);
  look(20000, step(0)); look(20150, step(0.9));
  assert.equal(look(20170, { pose: 'wave', poseAt: 20160, emoteId: 1 }), '인사', '멈춘 직후의 이모트는 기다리지 않는다');

  // 종이 한 장(x119) · 스프링(x120): 말랑이에 맞은 1초 동안은 무엇을 하든 구겨진(엉킨) 그림이고, 종이는 물에서 종이배다
  const { forcedForm } = await import('../src/game/morph.ts');
  assert.deepEqual([[0, 0], [999, 1], [1000, 0], [-1, 0], [1e9, 0.1]].map(([hit, depth]) => forcedForm('x119', hit, depth)), ['crumple', 'crumple', null, null, 'boat']);
  assert.deepEqual([forcedForm('x120', 500, 1), forcedForm('x120', 1e9, 1), forcedForm('x118', 500, 1), forcedForm('m01', 500, 1)], ['crumple', null, null, null]);
  for (const avatar of ['x119', 'x120']) {
    show({ avatar, hitAt: 30000, ...step(0.5) }, 30050);
    assert.ok([0, 1, 2, 3].some((f) => drawn.includes(getSprite(avatar, 0, f, 'crumple'))), `${avatar}: 걷다가 맞아도 구겨진다`);
  }

  // 스프링은 휘고(1) 활이 됐다가(2) 넘어와(3) 1자(0)로 선다. 한 칸만 가도 끝까지 넘고, 넘을 때마다 위아래가 바뀐다(↓). 이모트를 쓰면 처음으로 돌아온다
  const turn = (now, o = {}) => {
    show({ avatar: 'x120', ...o }, now);
    return ['none', 'flip', 'wave'].flatMap((pose) => [0, 1, 2, 3].filter((f) => drawn.includes(getSprite('x120', 0, f, pose))).map((f) => `${f}${{ none: '', flip: '↓', wave: '인사' }[pose]}`)).join();
  };
  show({ avatar: 'x120', pose: 'wave', poseAt: 60000 }, 60000);
  assert.deepEqual([turn(62000), turn(62010, step(0)), turn(62100, step(0.6)), turn(62180), turn(62200), turn(62260), turn(62400)], ['0', '1', '2', '2', '3', '0↓', '0↓']);
  assert.deepEqual([turn(63000, step(0)), turn(63100, step(0.6)), turn(63250, step(0.5)), turn(63370, step(0.2)), turn(63450)], ['1↓', '2↓', '0', '1', '2'], '이어서 걸으면 바로 다음 번을 넘는다');
  assert.deepEqual([turn(63460, { pose: 'wave', poseAt: 63455, emoteId: 1 }), turn(66000)], ['0인사', '0']);
  const wave = { pose: 'wave', poseAt: 70000, emoteId: 1 };
  assert.deepEqual([turn(70000, wave), turn(70100, { ...wave, ...step(0) }), turn(70260, wave), turn(70300, wave), turn(70500, wave)], ['0인사', '1', '2', '3', '0인사'], '걷기 전에 쓴 이모트가 남아 있어도 넘던 것은 마저 넘는다');
  for (const rest of [{ sit: true }, { dance: 1 }]) {
    show({ avatar: 'x120', ...step(0) }, 80000);
    assert.equal(turn(80400), '0↓');
    show({ avatar: 'x120', ...rest }, 80500);
    assert.equal(turn(80600), '0', '앉거나 춤추고 나면 처음 색으로 선다');
    turn(81000);
  }
}));

test('프로필 카드: 모자와 이름표는 이모트마다 다른 사물 캐릭터의 키를 따른다', () => withCanvas(async () => {
  const { drawPosed } = await import('../src/game/cardpose.ts');
  const top = (id, pose) => Math.floor([...getSprite(id, 0, 0, pose).px].findIndex((v, i) => i % 4 === 3 && v) / 4 / FRAME_W);
  const label = (id, pose) => drawPosed(makeCtx({}), id, [], pose, 0, FRAME_H, 1); // 쓴 것이 없으면 머리 꼭대기
  for (let i = 0; i < EXPECTED.length; i++) for (const pose of ['sleep', 'cry', 'angry', 'heart']) assert.equal(label(`x${107 + i}`, pose), top(`x${107 + i}`, pose), `${EXPECTED[i][1]} ${pose}`);
  assert.ok(top('x111', 'sleep') > top('x111', 'none') + 10, '바람이 빠진 바람인형은 훨씬 낮다');
  assert.equal(label('x76', 'heart'), top('x76', 'none'), '다른 캐릭터는 전처럼 서 있는 키를 본다');
}));
