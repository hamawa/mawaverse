// 새해 맞이 시험 (2026-12-07, v83. src/shared/newyear.ts · 새해 한정 품목). 실행: node --test tests/newyear.test.mjs
// 서버 검사 규칙과 무관하다: 불꽃놀이·초읽기는 서버 시각에서 계산해 화면에만 그리고, 한정 판매 기간은 화면이 지킨다. 여기서는 일정과 목록이 흔들리지 않는지만 본다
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

const ny = await import('../src/shared/newyear.ts');
const { newYearSeason, fireworkLevel, newYearCount, newYearGreeting, fireworkBursts, FW_MAIN_MS, FW_HOURLY_MS, FW_HOURLY_FROM, FW_SLOT_MS, FW_RISE_MS, FW_LIFE_MS, FW_SPREAD_X, FW_TOP, FW_BOTTOM } = ny;
const { xmasSeason } = await import('../src/shared/season.ts');
const shop = await import('../src/shared/shop.ts');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r/g, '');
// 한국 시각 → 서버 시각 (ms)
const kst = (y, m, d, h = 0, mi = 0, s = 0, ms = 0) => Date.UTC(y, m - 1, d, h - 9, mi, s, ms);

test('새해 한정 판매 철: 12월 26일 ~ 1월 3일 (한국 날짜), 크리스마스 철과 겹치지 않고 바로 이어진다', () => {
  assert.equal(newYearSeason(kst(2026, 12, 25, 23, 59, 59)), false);
  assert.equal(newYearSeason(kst(2026, 12, 26, 0, 0, 0)), true);
  assert.equal(newYearSeason(kst(2026, 12, 31, 12)), true);
  assert.equal(newYearSeason(kst(2027, 1, 1, 0)), true);
  assert.equal(newYearSeason(kst(2027, 1, 3, 23, 59, 59)), true);
  assert.equal(newYearSeason(kst(2027, 1, 4, 0, 0, 0)), false);
  assert.equal(newYearSeason(kst(2027, 6, 15, 12)), false);
  let both = 0, either = 0;
  for (let t = kst(2026, 11, 20); t < kst(2027, 1, 10); t += 3600000) { const a = xmasSeason(t), b = newYearSeason(t); if (a && b) both++; if (a || b) either++; }
  assert.equal(both, 0, '두 철이 겹치지 않는다');
  assert.equal(either, (25 + 9) * 24, '12/1 ~ 1/3 사이에 빈 날이 없다');
  assert.equal(xmasSeason(kst(2026, 12, 25, 23, 59)) && newYearSeason(kst(2026, 12, 26, 0, 0)), true);
});

test('불꽃놀이 일정: 1월 1일 0시부터 10분이 본 공연, 12월 31일 18시 ~ 1월 1일 23시에는 정각마다 1분', () => {
  assert.equal(FW_MAIN_MS, 600000); assert.equal(FW_HOURLY_MS, 60000); assert.equal(FW_HOURLY_FROM, 18);
  assert.equal(fireworkLevel(kst(2026, 12, 31, 17, 0, 10)), 0, '18시 전에는 없다');
  assert.equal(fireworkLevel(kst(2026, 12, 31, 18, 0, 0)), 0.5);
  assert.equal(fireworkLevel(kst(2026, 12, 31, 18, 0, 59, 999)), 0.5);
  assert.equal(fireworkLevel(kst(2026, 12, 31, 18, 1, 0)), 0);
  assert.equal(fireworkLevel(kst(2026, 12, 31, 23, 0, 30)), 0.5);
  assert.equal(fireworkLevel(kst(2026, 12, 31, 23, 59, 59)), 0, '초읽기 동안에는 아직 없다');
  assert.equal(fireworkLevel(kst(2027, 1, 1, 0, 0, 0)), 1);
  assert.equal(fireworkLevel(kst(2027, 1, 1, 0, 9, 59, 999)), 1);
  assert.equal(fireworkLevel(kst(2027, 1, 1, 0, 10, 0)), 0);
  assert.equal(fireworkLevel(kst(2027, 1, 1, 1, 0, 10)), 0.5);
  assert.equal(fireworkLevel(kst(2027, 1, 1, 23, 0, 10)), 0.5);
  assert.equal(fireworkLevel(kst(2027, 1, 1, 23, 1, 10)), 0);
  assert.equal(fireworkLevel(kst(2027, 1, 2, 0, 0, 10)), 0, '1월 2일에는 없다');
  assert.equal(fireworkLevel(kst(2026, 12, 30, 20, 0, 10)), 0);
  assert.equal(fireworkLevel(kst(2026, 12, 7, 0, 0, 10)), 0, '보통 날에는 없다');
  // 이틀 동안 공연은 30번이다: 12/31 의 18~23시 여섯 번 + 1/1 의 0시 본 공연 + 1~23시 스물세 번
  let shows = 0, prev = 0;
  for (let t = kst(2026, 12, 31, 0); t < kst(2027, 1, 2, 0); t += 10000) { const lv = fireworkLevel(t); if (lv > 0 && prev === 0) shows++; prev = lv; }
  assert.equal(shows, 30);
});

test('초읽기와 새해 인사: 12월 31일 23:59:50 부터 10 … 1, 0시 정각부터 10초 동안 인사', () => {
  assert.equal(newYearCount(kst(2026, 12, 31, 23, 59, 49, 999)), 0);
  assert.equal(newYearCount(kst(2026, 12, 31, 23, 59, 50)), 10);
  assert.equal(newYearCount(kst(2026, 12, 31, 23, 59, 55, 500)), 5);
  assert.equal(newYearCount(kst(2026, 12, 31, 23, 59, 59, 999)), 1);
  assert.equal(newYearCount(kst(2027, 1, 1, 0, 0, 0)), 0);
  assert.equal(newYearCount(kst(2026, 12, 30, 23, 59, 55)), 0, '12월 31일에만');
  const seen = [];
  for (let t = kst(2026, 12, 31, 23, 59, 45); t < kst(2027, 1, 1, 0, 0, 2); t += 200) { const n = newYearCount(t); if (n && seen[seen.length - 1] !== n) seen.push(n); }
  assert.deepEqual(seen, [10, 9, 8, 7, 6, 5, 4, 3, 2, 1], '0.2초마다 봐도 빠지는 숫자가 없다');
  assert.equal(newYearGreeting(kst(2026, 12, 31, 23, 59, 59, 999)), 0);
  assert.equal(newYearGreeting(kst(2027, 1, 1, 0, 0, 0)), 2027);
  assert.equal(newYearGreeting(kst(2027, 1, 1, 0, 0, 9, 999)), 2027);
  assert.equal(newYearGreeting(kst(2027, 1, 1, 0, 0, 10)), 0);
  assert.equal(newYearGreeting(kst(2028, 1, 1, 0, 0, 3)), 2028, '해마다 그 해를 돌려준다');
});

test('불꽃 한 발 한 발: 서버 시각에서 정해져 모든 화면이 같은 불꽃을 본다', () => {
  const t0 = kst(2027, 1, 1, 0, 3, 0);
  assert.deepEqual(fireworkBursts(t0, 0), []);
  assert.deepEqual(fireworkBursts(t0, 1), fireworkBursts(t0, 1), '같은 시각이면 같은 불꽃');
  // 조금 뒤에 봐도 아직 떠 있는 불꽃은 자리·빛깔이 그대로다
  const a = fireworkBursts(t0, 1), b = fireworkBursts(t0 + 400, 1);
  let shared = 0;
  for (const x of a) { const y = b.find((q) => q.at === x.at); if (y) { shared++; assert.deepEqual(y, x); } }
  assert.ok(shared >= 1);
  let total = 0, half = 0;
  for (let t = t0; t < t0 + 60000; t += FW_SLOT_MS) {
    for (const q of fireworkBursts(t, 1)) {
      assert.ok(t - q.at >= 0 && t - q.at < FW_LIFE_MS, '떠 있는 동안만');
      assert.ok(Math.abs(q.x) <= FW_SPREAD_X / 2 && q.y <= -FW_BOTTOM && q.y >= -FW_TOP, '분수 위쪽 하늘 안');
      assert.ok(q.hue >= 0 && q.hue < 8 && Number.isInteger(q.hue) && q.n >= 14 && q.n < 24 && q.r >= 1.6 && q.r <= 3.2);
      if (q.at === Math.floor(t / FW_SLOT_MS) * FW_SLOT_MS) total++;
    }
    half += fireworkBursts(t, 0.5).filter((q) => q.at === Math.floor(t / FW_SLOT_MS) * FW_SLOT_MS).length;
  }
  assert.ok(total >= 150 && total <= 210, `본 공연은 1초에 세 발쯤 (1분에 ${total}발)`);
  assert.ok(half >= 65 && half <= 115, `정각 공연은 그 절반쯤 (1분에 ${half}발)`);
  assert.ok(FW_RISE_MS < FW_LIFE_MS);
});

test('새해 한정 품목: 넷 (이름표·칭호·말풍선·이펙트), 전부 보관함 품목이고 그리기가 있으며 값은 같은 칸의 크리스마스 한정과 같다', () => {
  const { NEWYEAR_IDS, isNewYearItem, XMAS_IDS, itemById, isOwnItem, ALL_ITEMS, NAME_COLORS, TITLES, BUBBLES, FX } = shop;
  assert.deepEqual([...NEWYEAR_IDS].sort(), ['bb-newyear', 'fireworkfx', 'ncnewyear', 'tt-newyear']);
  for (const id of NEWYEAR_IDS) {
    const it = itemById(id);
    assert.ok(it && ALL_ITEMS.includes(it) && isOwnItem(id) && isNewYearItem(id), id);
    assert.ok(!XMAS_IDS.has(id), `${id}: 크리스마스 한정과 겹치지 않는다`);
    assert.ok(it.desc.endsWith('새해 한정.'), `${id}: 설명에 한정이라고 적는다`);
  }
  assert.ok(NAME_COLORS.some((i) => i.id === 'ncnewyear') && TITLES.some((i) => i.id === 'tt-newyear') && BUBBLES.some((i) => i.id === 'bb-newyear') && FX.some((i) => i.id === 'fireworkfx'));
  for (const [a, b] of [['ncnewyear', 'ncxmas'], ['tt-newyear', 'tt-xmas'], ['bb-newyear', 'bb-xmas'], ['fireworkfx', 'giftfx']]) assert.equal(itemById(a).price, itemById(b).price, `${a} 의 값은 ${b} 와 같다`);
  assert.ok(itemById('tt-newyear').name.length <= 8);
  // 윈도우 10 이 못 그리는 새 이모지를 쓰지 않고(전부 이모지 11 이하), 윈도우에서 어두운 네모로 보이는 🎆 · 🎇 도 쓰지 않는다
  for (const id of NEWYEAR_IDS) assert.ok(['🎉', '🎊', '🧨', '🌅'].includes(itemById(id).icon), id);
  // 그리기
  const cos = read('../src/game/cosmetics.ts'), bub = read('../src/game/bubbles.ts');
  assert.ok(cos.includes("if (nc === 'ncnewyear') return { color: '#ffe9a8',"), '이름표: 빛깔이 흐르지 않는다 (흐르는 이름표는 10만부터)');
  assert.ok(cos.includes("if (it.id === 'tt-newyear') return { text: it.name,"));
  assert.ok(cos.includes("case 'fireworkfx': {") && cos.includes("if (p.kind === 'fireworkfx') {"), '낮의 그림과 밤의 그림');
  assert.equal(cos.split('popAt(p, now)').length - 1, 2, '낮과 밤이 자리 계산 하나를 같이 쓴다');
  assert.ok(cos.includes("if (kind === 'fireworkfx' && seq % 2 === 0) return;"), '폭죽은 한 번 걸러 한 번');
  assert.ok(bub.includes("'bb-newyear': (ctx, x, y, w, h, cx) => {"));
});

test('상점: 새해 한정도 그 철에만 팔고, 철이 지나면 가진 사람에게만 보이며 선물 단추가 없다', () => {
  const ui = read('../src/game/shopui.ts');
  assert.ok(ui.includes('const newYearNow = (): boolean => newYearSeason(serverNow());'));
  assert.ok(ui.includes('const isLimited = (id: string): boolean => isXmasItem(id) || isNewYearItem(id);'));
  assert.ok(ui.includes('const offSeason = (id: string): boolean => isLimited(id) && !inSeason(id);'));
  assert.ok(ui.includes("const limited = offSeason(item.id) ? ' 지금은 다시 살 수 없는 한정 품목입니다.' : '';"));
  assert.ok(ui.includes("const seasonNote = xmasNow() ? XMAS_NOTE : newYearNow() ? NEWYEAR_NOTE : '';"));
  assert.ok(ui.includes('1월 3일까지'), '안내 문구의 날짜가 철과 같다');
});

test('불꽃놀이·초읽기는 화면에만 있다: 서버로 가는 것이 없고 광장에서만 그린다', () => {
  for (const f of ['../src/shared/newyear.ts', '../src/game/fireworks.ts']) assert.ok(!/firebase/.test(read(f)), f);
  const w = read('../src/game/world.ts'), r = read('../src/game/render.ts'), au = read('../src/game/audio.ts');
  const block = w.slice(w.indexOf('// ---- 새해 맞이'), w.indexOf('  private bgTimer = 0;'));
  assert.ok(block.length > 500);
  assert.ok(!/\b(update|set|remove|push|ref|runTransaction|increment)\(/.test(block), '쓰기가 없다');
  assert.ok(block.includes('if (this.mapId !== MAIN_MAP_ID) return undefined;'), '광장에서만');
  assert.ok(block.includes('fountainSpot(this.map)'), '분수 자리를 맵에서 찾는다 (좌표를 코드에 적지 않는다)');
  assert.ok(block.includes('quiet = this.tvBlocked()'), '마피아 게임에 낀 동안에는 알림을 띄우지 않는다');
  assert.ok(w.includes('fireworks: this.fireworksView() });') && w.includes('this.newYearTick(now);'));
  assert.ok(r.includes('if (st.fireworks) { eng.beginWorld(); drawFireworks(ctx, st.fireworks.at,'), '낮밤 덧칠 뒤에 월드 좌표로');
  assert.ok(r.indexOf('if (st.fireworks)') > r.indexOf('drawNight(eng, map, vis, st.night') && r.indexOf('if (st.fireworks)') < r.indexOf('// ---- 화면 좌표 오버레이 ----'));
  // 소리: 잡음을 쓰지 않는다 (잡음은 시작하는 표본이 튄다)
  const line = au.split('\n').find((l) => l.includes("case 'firework':"));
  assert.ok(line && !line.includes('Nz('));
});
