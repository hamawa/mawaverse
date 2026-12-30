// 남의 펫의 반응 (2026-12-30, v119, 저장소 주인 요청: 문어의 먹물이 주인에게만 보인다). 진짜 World 여럿을 메모리 데이터베이스에 붙여,
// 구경하는 사람의 화면에서 남의 펫이 주인의 화면과 같은 때에 같은 것을 하는지 본다. 실행: node --test tests/petseen.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DB, M, field, reset, enter, pres, settle, sleep } from './world-lib.mjs';

const { O } = M;
const S = await import('../src/shared/shop.ts');
const T = await import('../src/shared/pettrait.ts');
const P = await import('../src/shared/petseen.ts');
const look = (w, uid, dt = 0) => w.entities(performance.now() + dt).find((e) => e.uid === uid).pet.look; // 그 화면이 dt 뒤에 그릴 그 사람의 펫
const pet = (id, own = {}, wallet = {}) => ({ own: { [id]: true, ...own }, eq: { pt: id, ...(own.pusharmor ? { pa: true } : {}) }, wallet });
const bare = (l) => { const { act, say, hide, puff } = l; return { act: act === undefined ? undefined : 'on', say, hide, puff }; };

test('밀치기·끌기: 맞은 사람의 문어가 구경꾼·민 사람·주인의 화면에서 모두 먹물을 뿜는다. 새로 보내는 것은 없다', async () => {
  for (const [how, dir, act] of [['밀치기', 2, (a) => a.doEmote(10)], ['끌기', 2, (a) => a.doEmote(14)]]) {
    reset(); DB.ordered = true;
    const map = field(), a = await enter('a', map, 4, 4, dir), b = await enter('b', map, 5, 4, 0, pet('petoctopus')), c = await enter('c', map, 9, 6);
    for (const w of [a, b, c]) assert.equal(look(w, 'b').act, undefined, '아직 아무 일도 없다');
    DB.writes.length = 0;
    act(a); await settle(); await sleep(260);
    assert.notDeepEqual([b.me.x, b.me.y], [5, 4], `${how}: 움직였다`);
    for (const [w, who] of [[a, '민 사람'], [b, '주인'], [c, '구경꾼']]) assert.ok(look(w, 'b').act >= 0, `${how} · ${who}`);
    assert.ok(!DB.writes.some((f) => Object.keys(f).some((k) => k.endsWith('/bk'))), '표시를 따로 보내지 않는다');
    for (const w of [a, b, c]) assert.equal(look(w, 'b', T.PET_HURT_MS + 400).act, undefined, '잠깐 하고 만다');
  }
});

test('맞았을 때의 다른 특성: 거북이는 등껍질 속으로, 고슴도치는 몸을 만다. 장풍 · 갈고리 · 날라차기도 같다', async () => {
  for (const [id, key] of [['petturtle', 'hide'], ['pethedgehog', 'act']]) {
    for (const [how, own, at, act] of [['장풍', { wave: true }, [6, 4], (a) => a.doEmote(10)], ['갈고리', { hook: true }, [7, 4], (a) => a.doEmote(14)]]) {
      reset(); DB.ordered = true;
      const map = field(), a = await enter('a', map, 4, 4, 2, { own }), b = await enter('b', map, ...at, 0, pet(id)), c = await enter('c', map, 9, 6);
      act(a); await settle(); await sleep(420);
      assert.notDeepEqual([b.me.x, b.me.y], at, `${id} ${how}: 움직였다`);
      for (const w of [b, c]) assert.ok(look(w, 'b')[key] !== undefined && look(w, 'b')[key] !== false, `${id} · ${how} · ${w.uid}`);
    }
  }
});

test('벽 앞이라 안 밀린 사람 · 스스로 걸은 사람의 펫은 아무 화면에서도 반응하지 않는다', async () => {
  reset(); DB.ordered = true;
  const map = field([[6, 4, O.TREE]]), a = await enter('a', map, 4, 4, 2), b = await enter('b', map, 5, 4, 0, pet('petoctopus')), c = await enter('c', map, 9, 6);
  a.doEmote(10); await settle(); await sleep(260);
  assert.deepEqual([b.me.x, b.me.y], [5, 4]);
  for (const w of [b, c]) assert.equal(look(w, 'b').act, undefined, '안 밀렸다');
  // 밀치기가 헛된 뒤에 다른 쪽으로 걸은 것은 밀린 것이 아니다
  b.me.stunUntil = 0; b.startStep(5, 5, 0); await settle(); await sleep(200);
  assert.equal(pres('b').y, 5);
  assert.equal(look(c, 'b').act, undefined, '옆으로 걸었다');
});

test('막았을 때: 갑옷·펫 방어로 막은 문어도 모두의 화면에서 먹물을 뿜는다 (미는 쪽이 한 줄 적는다). 연달아 눌러도 한 번만 보낸다', async () => {
  reset(); DB.ordered = true;
  const map = field(), a = await enter('a', map, 4, 4, 2), b = await enter('b', map, 5, 4, 0, pet('petoctopus', { pusharmor: true })), c = await enter('c', map, 9, 6);
  assert.equal(pres('b').pa, true);
  DB.writes.length = 0;
  for (let i = 0; i < 4; i++) a.doEmote(10);
  await settle();
  assert.deepEqual([b.me.x, b.me.y], [5, 4], '안 밀렸다');
  const sent = DB.writes.filter((f) => 'players/a/bk' in f);
  assert.equal(sent.length, 1); assert.equal(sent[0]['players/a/bk'].u, 'b');
  assert.ok(!DB.writes.some((f) => 'players/b/push' in f), '막힐 밀치기는 전처럼 보내지 않는다');
  for (const w of [a, b, c]) assert.ok(look(w, 'b').act >= 0, w.uid);
  assert.ok(b.me.blockAt < 0 && c.players.get('b').blockAt < 0, '🛡 표시는 전처럼 미는 사람에게만');
  // 막을 때 반응하지 않는 펫이면 아무것도 보내지 않는다
  reset(); DB.ordered = true;
  const m2 = field(), a2 = await enter('a', m2, 4, 4, 2); await enter('b', m2, 5, 4, 0, pet('petdog', { pusharmor: true }));
  DB.writes.length = 0; a2.doEmote(10); await settle();
  assert.equal(DB.writes.length, 0);
});

test('낚았을 때: 자동 낚시 중인 사람의 강아지·햄스터·너구리는 남의 화면에서도 가끔 반응하고, 직접 낚은 것은 찌를 거둔 순간에 반응한다', () => {
  const st = (f, more = {}) => ({ x: 3, y: 3, f, ...more }), at = (now, fishAt = 0) => ({ now, server: 1.8e12 + now, fishAt, slide: 0 });
  const s = P.petSeen();
  // 자동: 찌는 그대로인데 한 마리 낚는 시간마다 한 번 (모든 화면이 같은 때에)
  const f = { x: 4, y: 3, a: 1 }, hits = [];
  for (let t = 4000; t < 90000; t += 100) { const c = P.seenCheer(s, 'u', f, t, 1.8e12 + t, 0); if (c < 100) hits.push(t); }
  assert.ok(hits.length >= 9 && hits.length <= 11, `86초에 ${hits.length}번`);
  assert.equal(P.seenCheer(s, 'u', f, 5000, 1.8e12 + 5000, 0), P.seenCheer(P.petSeen(), 'u', f, 777, 1.8e12 + 5000, -9999), '화면마다 같은 때');
  assert.ok(P.seenCheer(s, 'u', f, 5000, 1.8e12 + 5000, 4000) > 1e6, '막 던졌으면 아직이다');
  assert.ok(P.seenCheer(s, 'u', null, 5000, 1.8e12 + 5000, 0) > 1e6, '낚시를 안 하면 없다');
  // 직접: 입질이 올 만큼 지난 찌를 제자리에서 거두면 낚은 것이다
  P.seePlayer(s, st({ x: 4, y: 3 }), st(null), [3, 3], at(20000, 15000));
  assert.equal(P.seenCheer(s, 'u', null, 20300, 1.8e12, 0), 300);
  for (const [why, prev, next, fishAt] of [['너무 일찍 당김', st({ x: 4, y: 3 }), st(null), 19000], ['걸어서 자리를 뜸', st({ x: 4, y: 3 }), { ...st(null), x: 2 }, 10000], ['자동 낚시를 거둠', st(f), st(null), 10000]]) {
    const q = P.petSeen(); P.seePlayer(q, prev, next, [3, 3], at(20000, fishAt));
    assert.ok(P.seenCheer(q, 'u', null, 20300, 1.8e12, 0) > 1e6, why);
  }
});

test('카지노 안 · 낚시 내기 중 · 오래된 소식은 반응이 없고, 든든함으로 버틴 빠따는 막은 것이다', () => {
  const now = 50000, server = 1.8e12, t = { now, server, fishAt: 0, slide: 160 };
  const base = { x: 5, y: 4, d: 0 }, push = { f: 'a', dx: 1, dy: 0, t: server - 50 };
  const go = (st, moveTo) => { const s = P.petSeen(); P.seePlayer(s, base, { ...base, ...st }, [5, 4], t); if (moveTo) P.seePlayer(s, { ...base, ...st }, { ...base, ...st, x: moveTo[0], y: moveTo[1] }, [5, 4], { ...t, now: now + 200 }); return s; };
  assert.equal(go({ push }, [6, 4]).hitAt, now + 360, '도착한 때부터');
  assert.ok(go({ push }, [5, 5]).hitAt < 0, '다른 쪽으로 간 것');
  assert.ok(go({ push, r: 'casino' }, [6, 4]).hitAt < 0, '카지노 안');
  assert.ok(go({ push, fd: server + 60000 }, [6, 4]).hitAt < 0, '낚시 내기 중');
  assert.ok(go({ push: { ...push, t: server - 9000 } }, [6, 4]).hitAt < 0, '오래된 소식');
  const strong = { pa: true, push: { ...push, b: 1 } };
  assert.equal(go({ ...strong, sd: 1 }).blockAt, now, '든든함으로 버텼다');
  assert.ok(go(strong, [6, 4]).hitAt > 0, '든든함이 없으면 빠따에 깨져 밀린다');
  assert.equal(go({ pull: { f: 'a', x: 4, y: 4, t: server - 50 } }, [4, 4]).hitAt, now + 360);
});

test('막을 때 반응하는 펫의 목록이 실제 특성과 같다', () => {
  const m = { idle: 0, hit: 1e9, block: 100, cheer: 1e9, moving: false, perch: false, clock: 5000, night: false, rain: false };
  assert.deepEqual(S.PET_IDS.filter((id) => T.petTrait(id, m).act !== undefined && T.petTrait(id, { ...m, block: 1e9 }).act === undefined), [...T.PET_ALARM]);
});
