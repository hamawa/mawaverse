// 업적 수첩·단체 사진 시험 (2026-12-07, v83. src/shared/achieve.ts, src/shared/photo.ts). 실행: node --test tests/achieve.test.mjs
// 둘 다 서버 검사 규칙과 무관하다: 업적은 화면이 판정해 내 프로필에 적고, 사진은 화면에서만 만든다. 여기서는 계산과 목록이 흔들리지 않는지만 본다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(spec, ctx, next) {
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

const { ACHS, ACH_CATS, ACH_TOTAL, ACH_TITLES, achId, achOf, achRows, achNew, achCount, achLine, achBig } = await import('../src/shared/achieve.ts');
const { TITLES, TITLE_NEEDS } = await import('../src/shared/shop.ts');
const { photoStamp, photoFileName, photoSize, stampFont, PHOTO_SHOT_EDGE } = await import('../src/shared/photo.ts');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('업적 목록: id 가 겹치지 않고, 단계는 작은 값부터 오르며, 모든 갈래에 업적이 있다', () => {
  assert.equal(new Set(ACHS.map((a) => a.id)).size, ACHS.length);
  const marks = ACHS.flatMap((a) => a.steps.map((_, i) => achId(a, i)));
  assert.equal(new Set(marks).size, marks.length, '표시 id 가 겹치지 않는다');
  assert.equal(ACH_TOTAL, marks.length);
  assert.equal(ACH_TOTAL, 68, '단계를 더하거나 빼면 칭호의 개수(ACH_TITLES)도 같이 볼 것');
  for (const a of ACHS) {
    assert.ok(a.steps.length >= 1 && a.steps.every((n, i) => n > 0 && (i === 0 || n > a.steps[i - 1])), a.id);
    assert.ok(/^[a-z]+$/.test(a.id), `${a.id}: 표시 id 는 영문 소문자 + 단계 숫자 (DB 열쇠)`);
    assert.ok(a.name && a.icon && a.goal(a.steps[0]), a.id);
    assert.ok(a.steps.length === 1 && a.steps[0] === 1 ? true : !!a.unit, `${a.id}: 숫자를 채우는 업적에는 단위가 있다`);
    assert.ok(ACH_CATS.some((c) => c.id === a.cat), a.id);
  }
  for (const c of ACH_CATS) assert.ok(ACHS.some((a) => a.cat === c.id), c.id);
  assert.deepEqual(achOf('fish3'), { def: ACHS.find((a) => a.id === 'fish'), step: 2 });
  assert.equal(achOf('fish9'), undefined);
});

test('업적 판정: 지금 기록이 문턱을 넘었거나 이미 적혀 있으면 달성이다', () => {
  const rows = achRows({ fish: 1500, king: 0 }, {});
  const fish = rows.find((r) => r.def.id === 'fish');
  assert.deepEqual([fish.done, fish.value, fish.next], [2, 1500, 10000]);
  const king = rows.find((r) => r.def.id === 'king');
  assert.deepEqual([king.done, king.next], [0, 1]);
  // 아직 못 읽은 기록: 달성도 미달성도 아니다 (적혀 있는 것은 달성)
  const bug = rows.find((r) => r.def.id === 'bug');
  assert.deepEqual([bug.done, bug.value], [0, undefined]);
  assert.equal(achRows({}, { bug1: true, bug2: true }).find((r) => r.def.id === 'bug').done, 2);
  // 한 번 달성한 것은 기록이 내려가도 남는다 (부서진 낚싯대)
  const rod = achRows({ rodStars: 0 }, { rod1: true, rod2: true, rod3: true }).find((r) => r.def.id === 'rod');
  assert.deepEqual([rod.done, rod.next], [3, null]);
});

test('새로 달성한 표시: 채웠는데 안 적힌 것만, 못 읽은 기록은 건너뛴다', () => {
  assert.deepEqual(achNew({ fish: 1500 }, {}), ['fish1', 'fish2']);
  assert.deepEqual(achNew({ fish: 1500 }, { fish1: true }), ['fish2']);
  assert.deepEqual(achNew({ fish: 1500 }, { fish1: true, fish2: true }), []);
  assert.deepEqual(achNew({}, {}), []);
  assert.deepEqual(achNew({ mafiaWin: 1, drawTop: 0 }, {}), ['mafia1']);
  // 판 표시(false)는 달성이 아니다
  assert.deepEqual(achNew({ fish: 100 }, { fish1: false }), ['fish1']);
  // 전부 채우면 전부 나온다
  const full = Object.fromEntries(ACHS.map((a) => [a.key, a.steps[a.steps.length - 1]]));
  assert.equal(achNew(full, {}).length, ACH_TOTAL);
  assert.equal(achRows(full, {}).reduce((s, r) => s + r.done, 0), ACH_TOTAL);
});

test('달성 수: 적힌 표시 가운데 목록에 있는 것만 센다', () => {
  assert.equal(achCount(null), 0);
  assert.equal(achCount({ fish1: true, fish2: true, nope1: true, bug1: false }), 2);
});

test('알림 글: 단계가 여럿이면 별, 금액은 만 단위', () => {
  assert.equal(achLine('fish2'), '🎣 낚시꾼 ★★ · 물고기 1,000마리 낚기');
  assert.equal(achLine('mafia1'), '🕵 마피아 승리 · 마피아 게임에서 이기기');
  assert.equal(achLine('house3'), '🏠 내 집 마련 ★★★ · 벽돌집 짓기');
  assert.equal(achLine('nope1'), '');
  assert.deepEqual([achBig(100), achBig(1500), achBig(100000), achBig(10000000)], ['100', '1,500', '10만', '1,000만']);
});

test('달성 칭호: 수첩의 개수와 상점의 조건이 같고, 가장 높은 것도 전체 단계 안이다', () => {
  assert.deepEqual(ACH_TITLES.map((t) => t.id), ['tt-ach1', 'tt-ach2', 'tt-ach3']);
  for (const t of ACH_TITLES) {
    const need = TITLE_NEEDS[t.id];
    assert.ok(TITLES.some((x) => x.id === t.id && x.price === 1000), t.id);
    assert.deepEqual([need.what, need.n, need.unit], ['ach', t.n, '개'], t.id);
    assert.ok(TITLES.find((x) => x.id === t.id).desc.includes(`업적 ${t.n}개`), `${t.id}: 설명의 숫자`);
    assert.ok(t.n < ACH_TOTAL, t.id);
  }
  assert.ok(ACH_TITLES.every((t, i) => i === 0 || t.n > ACH_TITLES[i - 1].n));
});

test('업적은 코인을 주지 않고, 그 순간에만 알 수 있는 셋은 일어난 자리에서 알린다', () => {
  const mgr = read('../src/game/achieve.ts');
  assert.ok(!/earn\(|increment\(/.test(mgr), '업적 관리자는 지갑을 건드리지 않는다');
  assert.ok(mgr.includes('users/${this.w.uid}/ach'), '프로필 아래에 적는다 (규칙을 고치지 않는다)');
  for (const [file, s] of [['../src/game/mafia.ts', "w.events.emit('ach', 'mafiaWin')"], ['../src/game/draw.ts', "w.events.emit('ach', 'drawTop')"], ['../src/game/wallet.ts', "this.w.events.emit('ach', 'derbyHit')"]]) assert.ok(read(file).includes(s), file);
});

test('단체 사진: 날짜는 한국 시각으로 적고, 긴 변이 한도를 넘으면 비율을 지켜 줄인다', () => {
  const at = Date.UTC(2026, 11, 7, 12, 30, 5); // 한국 시각 12월 7일 21:30:05
  assert.equal(photoStamp(at), 'MawaVerse · 2026.12.07 21:30');
  assert.equal(photoFileName(at), 'mawaverse-20261207-213005.png');
  assert.equal(photoStamp(Date.UTC(2026, 11, 31, 15, 0, 0)), 'MawaVerse · 2027.01.01 00:00');
  assert.deepEqual(photoSize(1920, 950), { w: 1920, h: 950 });
  assert.deepEqual(photoSize(1206, 2142), { w: 1206, h: 2142 });
  const big = photoSize(3840, 1900);
  assert.deepEqual(big, { w: PHOTO_SHOT_EDGE, h: Math.round(1900 * (PHOTO_SHOT_EDGE / 3840)) });
  assert.ok(Math.abs(big.w / big.h - 3840 / 1900) < 0.01);
  assert.ok(stampFont(400) >= 12 && stampFont(4000) <= 28);
  // 사진은 서버로 가지 않는다
  assert.ok(!/firebase/.test(read('../src/game/photo.ts')));
});
