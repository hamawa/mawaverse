// 일일 미션 · 주간 미션 (2026-12-30, v119): 날마다 무엇이 나오는가 · 보상의 크기 · 화면이 세고 청하는 일. 보상을 주는 쪽은 tests/worker.test.mjs. 실행: node --test tests/mission.test.mjs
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
const { DB, field, reset, enter, settle } = await import('./world-lib.mjs');

const M = await import('../src/shared/mission.ts');
const { MissionMgr } = await import('../src/game/mission.ts');
const { dayNumberOf } = await import('../src/shared/hours.ts');
const at = (s) => Date.parse(`${s}+09:00`);
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('날마다 셋: 갈래마다 하나씩이고, 이튿날은 셋 다 다르며, 48일 동안 같은 조합이 없다', () => {
  const seen = new Set();
  for (let d = 20800; d < 20848; d++) {
    const l = M.dailyOf(d);
    assert.equal(l.length, 3); l.forEach((m, i) => assert.ok(M.DAILY_POOL[i].includes(m)));
    M.dailyOf(d + 1).forEach((m, i) => assert.notEqual(m.id, l[i].id, `${d}일의 ${m.id}`));
    seen.add(l.map((m) => m.id).join());
  }
  assert.equal(seen.size, 48);
  for (const m of [...M.DAILY_POOL, ...M.WEEKLY_POOL].flat()) assert.ok([...Array(60).keys()].some((d) => M.dailyOf(d).includes(m) || M.weeklyOf(d).includes(m)), `${m.id} 이(가) 나오는 날이 있다`);
});

test('바뀌는 때: 한국 시각 밤 12시, 주간은 월요일 0시', () => {
  assert.equal(M.missionDay(at('2026-12-30T23:59:59')) + 1, M.missionDay(at('2026-12-31T00:00:00')));
  const wk = (s) => M.missionWeek(M.missionDay(at(s)));
  assert.equal(wk('2027-01-03T23:59:59'), wk('2026-12-28T00:00:00')); assert.equal(wk('2027-01-04T00:00:00'), wk('2027-01-03T23:59:59') + 1);
  assert.equal(M.missionDay(at('2026-12-30T00:00:00')), dayNumberOf('2026-12-30'));
});

test('목록: 이름이 겹치지 않고, 셀 수 있는 것만 있고, 보상은 한 가지씩이며, 다 챙긴 한 주가 4만 와어치 안팎이다', async () => {
  const { itemById, priceOf } = await import('../src/shared/shop.ts'), { ROULETTE } = await import('../src/shared/roulette.ts');
  const all = [...M.DAILY_POOL, ...M.WEEKLY_POOL].flat();
  assert.equal(new Set(all.map((m) => m.id)).size, all.length);
  for (const m of all) { assert.ok(m.deed === 'daily' || M.DEEDS.includes(m.deed), m.id); assert.equal(Object.keys(m.gift).length, 1, m.id); assert.ok(m.goal > 0 && m.text.includes(String(m.goal)), m.id); assert.ok(m.id.length <= 20); }
  const w = ROULETTE.reduce((a, s) => a + s.w, 0), spin = ROULETTE.reduce((a, s) => a + s.v * s.w, 0) / w;
  const worth = (g) => (g.c ?? 0) + (g.bait ?? 0) * priceOf(itemById('bait')) + (g.bat ?? 0) * priceOf(itemById('bat')) + (g.spin ?? 0) * spin;
  let sum = 0; const mon = dayNumberOf('2026-12-28');
  for (let d = mon; d < mon + 7; d++) sum += M.dailyOf(d).reduce((a, m) => a + worth(m.gift), 0) + worth(M.DAILY_ALL);
  sum += M.weeklyOf(M.missionWeek(mon)).reduce((a, m) => a + worth(m.gift), 0);
  assert.ok(sum > 30000 && sum < 45000, `한 주 ${Math.round(sum)}와`);
  // 화면이 세는 자리가 다 있다
  const src = ['fishing', 'bugs', 'dig', 'home', 'mine', 'toss', 'chat', 'wallet', 'world'].map((f) => read(`../src/game/${f}.ts`)).join('\n');
  for (const k of M.DEEDS) assert.ok(src.includes(`emit('did', '${k}'`), `${k} 을(를) 알리는 자리`);
});

test('받은 기록: 끝낸 것을 무르면 처음과 같고, 이상한 값이 적혀 있어도 읽는다', () => {
  const d = 20816, s0 = M.missionState(null, d), [a, b, c] = M.dailyOf(d);
  let s = s0; const last = [a, b, c].map((m) => { const f = M.finishMission(s, m.id); s = f.next; return f.rewards; }).at(-1);
  assert.deepEqual([s.daily.length, s.n, s.spins, last.length], [3, 3, 1, 2]);
  assert.equal(M.finishMission(s, a.id), null);
  assert.deepEqual(M.missionState(M.packMissions(s), d), s, '적었다 읽어도 같다');
  const back = M.undoMission(s, last); assert.deepEqual([back.daily, back.n, back.spins], [[a.id, b.id], 2, 0]);
  for (const v of [null, 'x', 5, { d: 'x', dd: 7, sp: -3, n: 1.5 }]) assert.deepEqual(M.missionState(v, d), s0, JSON.stringify(v));
  assert.deepEqual(M.progressOf({ d, dp: { fish: 3, evil: 9, bug: -1, dig: 'x' }, w: 0 }, d), { d, dp: { fish: 3 }, w: M.missionWeek(d), wp: {} });
});

test('글: 보상과 남은 시간', () => {
  assert.deepEqual([{ c: 10000 }, { bait: 10 }, { bat: 1 }, { spin: 1 }, { spin: 3 }].map(M.giftText), ['+10,000와', '미끼 +10', '빠따 +1', '룰렛 한 번 더', '룰렛 3번 더']);
  assert.deepEqual([30000, 59 * 60000, 3 * 3600000 + 12 * 60000, 2 * 86400000 + 3600000].map(M.untilText), ['1분', '59분', '3시간 12분', '2일 1시간']);
});

// ---- 화면 (진짜 World 의 소식을 듣고, 서버 도우미는 가짜) ----
const realNow = Date.now;
async function player(uid, now, more = {}) {
  let t = now; Date.now = () => t;
  const w = await enter(uid, field(), 3, 3, 0, { more });
  const asked = [], reply = { next: null };
  const mgr = new MissionMgr(w);
  globalThis.__callServer = async (a, b) => { asked.push([a, b.id, b.d]); if (reply.next) { const r = reply.next; reply.next = null; return r; } const s = M.missionState(DB.data.srv?.u?.[uid]?.mi, b.d), f = M.finishMission(s, b.id); if (!f) return { ok: false, code: 'done' }; await globalThis.__rtdb.set({ path: M.missionPath(uid) }, M.packMissions(f.next)); return { ok: true, ids: f.rewards.map((r) => r.mission?.id ?? 'all') }; };
  mgr.start(); await settle();
  return { w, mgr, asked, reply, go: (ms) => { t += ms; } };
}
const did = async (w, deed, n) => { w.events.emit('did', deed, n); await settle(); };

test('화면: 세다가 다 채우면 저절로 청하고 한 번만 받는다. 셋을 다 하면 룰렛이 쌓인다', async () => {
  try {
    reset();
    const now = at('2026-12-30T15:00:00'), D = M.dailyOf(M.missionDay(now)), { w, mgr, asked } = await player('a', now);
    await did(w, D[0].deed, D[0].goal - 1); assert.deepEqual(asked, []);
    assert.equal(mgr.rows().daily[0].have, D[0].goal - 1);
    await did(w, D[0].deed, 1); await did(w, D[0].deed, 5);
    assert.deepEqual(asked, [['missionDone', D[0].id, M.missionDay(now)]]);
    assert.deepEqual([mgr.rows().daily[0].done, mgr.rows().daily[0].have], [true, D[0].goal]);
    assert.ok(w.said.some((t) => t.includes(D[0].text)), '알림'); assert.ok(w.lines.some((l) => l.text.includes(D[0].text)), '채팅창에도 남는다');
    for (const m of D.slice(1)) await did(w, m.deed, m.goal);
    assert.equal(mgr.state().spins, 1); assert.ok(w.said.some((t) => t.includes('오늘의 미션을 다 했어요')));
    mgr.stop();
  } finally { Date.now = realNow; }
});

test('화면: 다른 기기에서 이어서 세고, 밤 12시와 월요일 0시에 새로 센다', async () => {
  try {
    reset();
    const now = at('2027-01-03T23:50:00'), day = M.missionDay(now), D = M.dailyOf(day);
    const a = await player('a', now, { mis: { d: day, dp: { [D[0].deed]: 4 }, w: M.missionWeek(day), wp: { [D[0].deed]: 40 } } });
    assert.equal(a.mgr.rows().daily[0].have, 4, '서버에 적힌 것부터 잇는다');
    await did(a.w, D[0].deed, 2);
    a.mgr.save(true); await settle(); assert.deepEqual([DB.data.users.a.mis.dp[D[0].deed], DB.data.users.a.mis.wp[D[0].deed]], [6, 42]);
    a.go(11 * 60000); const N = M.dailyOf(day + 1), other = N.find((m) => m.deed !== D[0].deed);
    await did(a.w, other.deed, 1);
    assert.equal(a.mgr.rows().daily.find((r) => r.m === other).have, 1);
    assert.ok(a.mgr.rows().daily.every((r) => r.m === other || r.have === 0), '새 날에는 0 부터');
    assert.ok(a.mgr.rows().weekly.every((r) => r.have <= 1), '새 주에도 0 부터');
    a.mgr.stop();
  } finally { Date.now = realNow; }
});

test('화면: 응답을 못 받으면 나중에 다시 청하고, 이미 받았다고 하면 그만둔다', async () => {
  try {
    reset();
    const now = at('2026-12-30T15:00:00'), D = M.dailyOf(M.missionDay(now)), a = await player('a', now), real = performance.now;
    try {
      let p = real.call(performance); performance.now = () => p;
      a.reply.next = { ok: false, code: 'offline' };
      await did(a.w, D[0].deed, D[0].goal); a.mgr.tick(); await settle(); assert.equal(a.asked.length, 1, '바로 되풀이하지 않는다');
      p += 31000; a.reply.next = { ok: false, code: 'done' }; a.mgr.tick(); await settle(); assert.equal(a.asked.length, 2);
      p += 31000; a.mgr.tick(); await settle(); assert.equal(a.asked.length, 2, '이미 받은 것은 또 청하지 않는다');
    } finally { performance.now = real; }
    a.mgr.stop();
  } finally { Date.now = realNow; }
});

test('화면: 다음 미션까지 남은 시간은 밤 12시까지, 이번 주는 월요일 0시까지다', async () => {
  try {
    reset();
    const { mgr } = await player('a', at('2026-12-30T21:30:00')); // 수요일
    assert.deepEqual([M.untilText(mgr.left().day), M.untilText(mgr.left().week)], ['2시간 30분', '4일 2시간']); mgr.stop();
    reset(); const s = await player('b', at('2027-01-03T23:00:00')); assert.deepEqual([s.mgr.left().day, s.mgr.left().week], [3600000, 3600000]); s.mgr.stop();
  } finally { Date.now = realNow; }
});
