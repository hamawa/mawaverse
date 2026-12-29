// 음식·술 캐릭터 둘째 묶음 (2026-12-04, x73~x97) 시험: 목록 자리, 모든 방향·걸음·포즈 그리기, 종마다 그림이 따로 있는지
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

const { PRESETS, presetById } = await import('../src/game/sprites/presets.ts');
const { drawCreature } = await import('../src/game/sprites/creature.ts');
const { drawHuman } = await import('../src/game/sprites/human.ts');
const { FRAME_W, FRAME_H, OUTLINE } = await import('../src/game/sprites/types.ts');

// 저장소 주인이 적어 준 순서 (체리·딸기·망고·보드카·위스키·와인은 시안을 보고 뺐다. 양파는 노란 것과 자색 둘)
const EXPECTED = [
  ['pizza', '피자'], ['burger', '햄버거'], ['fries', '감자튀김'], ['hotdog', '핫도그'], ['avocado', '아보카도'], ['chestnut', '밤'],
  ['bread', '식빵'], ['croissant', '크루아상'], ['baguette', '바게트'], ['onion', '양파'], ['onion', '자색 양파'], ['garlic', '마늘'],
  ['peanut', '땅콩'], ['broccoli', '브로콜리'], ['eggplant', '가지'], ['tomato', '토마토'], ['apple', '사과'], ['apple', '풋사과'],
  ['beer', '맥주'], ['pear', '배'], ['peach', '복숭아'], ['pineapple', '파인애플'], ['banana', '바나나'], ['cheese', '치즈'], ['soju', '소주'],
];
const POSES = ['none', 'wave', 'sleep', 'cry', 'angry', 'laugh', 'yawn', 'jump', 'heart', 'dance', 'push'];
const filled = (b) => b.data.filter(Boolean).length;
const sig = (b) => b.data.map((c) => c || '.').join(',');

test('음식 캐릭터 둘째 묶음: 맨 뒤에 x73~x97 로 붙는다 (앞 번호는 그대로)', () => {
  const tail = PRESETS.slice(172, 197); // 그 뒤(x98~)는 두더지다 (2026-12-10. tests/mine.test.mjs)
  assert.equal(tail.length, EXPECTED.length);
  tail.forEach((p, i) => {
    assert.equal(p.id, `x${73 + i}`);
    assert.equal(p.group, 'x');
    assert.equal(p.params.kind, 'creature');
    assert.deepEqual([p.params.species, p.name], EXPECTED[i]);
  });
  assert.equal(presetById('x72').params.id, 'nugget', '시트 캐릭터의 마지막 번호는 그대로');
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
});

test('음식 캐릭터 둘째 묶음: 모든 방향·걸음·포즈를 그리고, 얼굴은 앞·옆에만 있다', () => {
  for (const p of PRESETS.slice(172, 197)) {
    for (const dir of [0, 1, 3]) for (let frame = 0; frame < 4; frame++) for (const pose of POSES) {
      const b = drawCreature(p.params, dir, frame, pose);
      assert.equal(b.w, FRAME_W); assert.equal(b.h, FRAME_H);
      assert.ok(filled(b) > 120, `${p.name} ${dir}/${frame}/${pose}: 너무 작다`);
      b.autoShade(-0.16).outline(OUTLINE);
    }
    const front = drawCreature(p.params, 0, 0, 'none'), back = drawCreature(p.params, 3, 0, 'none');
    assert.ok(front.data.includes('#222'), `${p.name}: 앞모습에 눈이 있어야 한다`);
    assert.ok(drawCreature(p.params, 1, 0, 'none').data.includes('#222'), `${p.name}: 옆모습에 눈이 있어야 한다`);
    assert.ok(!back.data.includes('#222'), `${p.name}: 뒷모습에는 눈이 없어야 한다`);
    assert.ok(back.data.slice(31 * FRAME_W).some(Boolean), `${p.name}: 발이 아래쪽에 있어야 한다`);
  }
});

test('음식 캐릭터 둘째 묶음: 종마다 그림이 따로 있다 (모르는 종의 기본 그림으로 떨어지지 않는다)', () => {
  const plain = sig(drawCreature({ kind: 'creature', species: '-', c1: '#e23b3b', c2: '#4d9a3a', c3: '#6b4423', eye: '#2b2b2b' }, 0, 0, 'none'));
  const seen = new Map();
  for (const p of PRESETS.slice(172, 197)) {
    const s = sig(drawCreature(p.params, 0, 0, 'none'));
    assert.notEqual(sig(drawCreature({ ...p.params, species: '-' }, 0, 0, 'none')), s, `${p.name}: 기본 그림과 같다`);
    assert.ok(!seen.has(s), `${p.name} 와 ${seen.get(s)} 의 그림이 같다`);
    seen.set(s, p.name);
  }
  assert.ok(plain.length > 0);
});

test('귤·오렌지 (2026-12-16): 모든 방향·걸음·포즈를 그리고, 눈은 앞·옆에만, 둘이 서로 다르고 기본 그림이 아니다', () => {
  const two = ['x100', 'x101'].map((id) => presetById(id));
  assert.deepEqual(two.map((p) => p.name), ['귤', '오렌지']);
  for (const p of two) {
    assert.ok(p.id.length <= 8, '규칙의 외모 칸은 8자까지다');
    for (const dir of [0, 1, 3]) for (let frame = 0; frame < 4; frame++) for (const pose of POSES) assert.ok(filled(drawCreature(p.params, dir, frame, pose)) > 120, `${p.name} ${dir}/${frame}/${pose}`);
    assert.ok(drawCreature(p.params, 0, 0, 'none').data.includes('#222') && drawCreature(p.params, 1, 0, 'none').data.includes('#222'), `${p.name}: 앞·옆에 눈`);
    assert.ok(!drawCreature(p.params, 3, 0, 'none').data.includes('#222'), `${p.name}: 뒤에는 눈이 없다`);
    assert.notEqual(sig(drawCreature(p.params, 0, 0, 'none')), sig(drawCreature({ ...p.params, species: '-' }, 0, 0, 'none')));
  }
  assert.notEqual(sig(drawCreature(two[0].params, 0, 0, 'none')), sig(drawCreature({ ...two[1].params, c1: two[0].params.c1, c2: two[0].params.c2, c3: two[0].params.c3 }, 0, 0, 'none')), '빛깔만 다른 같은 그림이 아니다');
});

test('가오리·두루미·고래 (2026-12-24): 모든 방향·걸음·포즈를 그리고, 칸 밖으로 잘리지 않고, 눈은 앞·옆에만 있다', () => {
  const three = ['x102', 'x103', 'x104'].map((id) => presetById(id)), seen = new Set();
  assert.deepEqual(three.map((p) => [p.params.species, p.name]), [['stingray', '가오리'], ['crane', '두루미'], ['whale', '고래']]);
  for (const p of three) {
    assert.ok(p.id.length <= 8, '규칙의 외모 칸은 8자까지다');
    for (const dir of [0, 1, 3]) for (let frame = 0; frame < 4; frame++) for (const pose of POSES) {
      const b = drawCreature(p.params, dir, frame, pose), at = `${p.name} ${dir}/${frame}/${pose}`;
      assert.ok(filled(b) > 120, at);
      // 사방에 한 칸은 비어 있어야 외곽선이 들어간다 (넓은 날개·부리·꼬리가 칸 끝까지 간다)
      b.data.forEach((c, i) => { if (c) assert.ok(i % FRAME_W > 0 && i % FRAME_W < FRAME_W - 1 && i >= FRAME_W && i < FRAME_W * (FRAME_H - 1), `${at}: ${i % FRAME_W},${Math.floor(i / FRAME_W)}`); });
    }
    const one = (dir, frame, pose) => drawCreature(p.params, dir, frame, pose);
    assert.ok(one(0, 0, 'none').data.includes('#222') && one(1, 0, 'none').data.includes('#222'), `${p.name}: 앞·옆에 눈`);
    assert.ok(!one(3, 0, 'none').data.includes('#222'), `${p.name}: 뒤에는 눈이 없다`);
    assert.ok(one(3, 0, 'none').data.slice(31 * FRAME_W).some(Boolean), `${p.name}: 발이 아래쪽에 있다`);
    // 얼굴 높이가 보통과 달라서 하트 포즈의 붉은 볼을 제 줄에 그린다 (안 그러면 고래는 몸 밖에 점이 떴다)
    for (const dir of [0, 1]) assert.equal(filled(one(dir, 0, 'heart')), filled(one(dir, 0, 'none')), `${p.name}: 붉은 볼이 몸 밖에 뜨지 않는다`);
    for (const dir of [0, 1, 3]) assert.notEqual(sig(one(dir, 0, 'none')), sig(one(dir, 1, 'none')), `${p.name}: 걸을 때 움직인다`);
    assert.notEqual(sig(one(0, 0, 'none')), sig(drawCreature({ ...p.params, species: '-' }, 0, 0, 'none')), `${p.name}: 기본 그림이 아니다`);
    seen.add(sig(one(0, 0, 'none')));
  }
  assert.equal(seen.size, 3);
  assert.deepEqual([presetById('x69').name, presetById('x69').params.id], ['상어', 'shark'], '전부터 있던 상어는 그대로');
});

test('꿀벌 (2026-12-29): 모든 방향·걸음·포즈를 그리고, 칸 밖으로 잘리지 않고, 줄무늬·날개가 있고, 눈은 앞·옆에만 있다', () => {
  const p = presetById('x106'), one = (dir, frame, pose = 'none') => drawCreature(p.params, dir, frame, pose);
  assert.deepEqual([p.params.species, p.name, p.id.length <= 8], ['bee', '꿀벌', true]);
  for (const dir of [0, 1, 3]) for (let frame = 0; frame < 4; frame++) for (const pose of POSES) {
    const b = one(dir, frame, pose), at = `꿀벌 ${dir}/${frame}/${pose}`;
    assert.ok(filled(b) > 120, at);
    b.data.forEach((c, i) => { if (c) assert.ok(i % FRAME_W > 0 && i % FRAME_W < FRAME_W - 1 && i >= FRAME_W && i < FRAME_W * (FRAME_H - 1), `${at}: ${i % FRAME_W},${Math.floor(i / FRAME_W)}`); });
    for (const c of [p.params.c1, p.params.c2, p.params.c3]) assert.ok(b.data.includes(c), `${at}: ${c}`);
  }
  assert.ok(one(0, 0).data.includes('#222') && one(1, 0).data.includes('#222') && !one(3, 0).data.includes('#222'));
  for (const dir of [0, 1]) assert.equal(filled(one(dir, 0, 'heart')), filled(one(dir, 0)), '붉은 볼이 몸 밖에 뜨지 않는다');
  for (const dir of [0, 1, 3]) assert.notEqual(sig(one(dir, 0)), sig(one(dir, 1)), '걸을 때 움직인다');
  assert.notEqual(sig(one(0, 0)), sig(drawCreature({ ...p.params, species: '-' }, 0, 0, 'none')));
});

test('빨간 안경 (2026-12-29): 사람 그림이라 카드 포즈까지 그리고, 안경은 앞·옆에만, 눈을 감아도 안경은 남는다', () => {
  const p = presetById('x105'), one = (dir, frame, pose = 'none') => drawHuman(p.params, dir, frame, pose), red = p.params.accColor;
  assert.equal(p.params.kind, 'human');
  const count = (b, c) => b.data.filter((x) => x === c).length;
  for (const dir of [0, 1, 3]) for (let frame = 0; frame < 4; frame++) for (const pose of [...POSES, 'pwave', 'pcheer', 'pv', 'pheart', 'pdance', 'psit', 'pjump', 'phips', 'pcry', 'pyawn', 'plaugh', 'pback', 'pfish', 'prun', 'psleep']) {
    const b = one(dir, frame, pose);
    assert.ok(filled(b) > 200, `${dir}/${frame}/${pose}`);
    assert.equal(count(b, red), dir === 0 ? 26 : dir === 1 ? 16 : 0, `${dir}/${frame}/${pose}: 안경테`);
  }
  assert.ok(count(one(0, 0), p.params.eye) > count(one(0, 0, 'sleep'), p.params.eye), '감은 눈');
  assert.ok(count(one(0, 0), p.params.brow) >= 6 && count(one(0, 0, 'angry'), p.params.brow) >= 6, '두꺼운 눈썹');
  // 눈썹·볼·새 머리 모양은 이 캐릭터에만 있다 (다른 사람 캐릭터의 그림은 그대로)
  assert.deepEqual(PRESETS.filter((q) => q.params.kind === 'human' && (q.params.hair === 18 || q.params.acc === 10 || q.params.brow || q.params.blush)).map((q) => q.id), ['x105']);
});
