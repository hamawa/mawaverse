// 채팅 전송 시험 (src/game/chat.ts). 실행: node --test tests/chat.test.mjs
// 2026-11-17 제보("귓속말을 빨리 치고 보내면 마지막 한 글자가 전체 채팅으로도 나간다")를 다시 내지 않게:
// 한글 조합 중 Enter 로 입력창의 전송이 두 번 돌 때(글 전체 → 끝 글자) 두 번째가 공개 채팅으로 새지 않는지 본다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Firebase 대신 기록만 하는 가짜. 쓰기는 FB.updates 에 쌓인다
const FB = (globalThis.__fbChat = { updates: [], n: 0, subs: {}, removed: [], server: null });
globalThis.window = globalThis;
const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
const STUBS = {
  'firebase/database': `
    const FB = globalThis.__fbChat;
    export const ref = (_db, path) => ({ path: path ?? '' });
    export const push = () => ({ key: 'k' + (++FB.n) });
    export const update = async (_r, upd) => { FB.updates.push(upd); };
    export const remove = async (r) => { FB.removed.push(r.path); };
    export const get = async () => ({ exists: () => false, val: () => null, forEach: () => {} });
    export const query = (r) => r, orderByChild = () => 0, endAt = () => 0, limitToFirst = () => 0;
    export const onChildAdded = (r, cb) => { FB.subs[r.path] = cb; return () => {}; };
    export const serverTimestamp = () => '__ts';`,
  '../firebase/app': 'export const db = {};',
  '../firebase/db': 'export const serverNow = () => 1_800_000_000_000; export const onNewChild = (path, _since, _n, cb) => { globalThis.__fbChat.subs[path] = cb; return () => {}; };',
  '../firebase/server': 'export const SERVER_URL = "https://api.test"; export const callServer = (a, b) => globalThis.__fbChat.server(a, b);',
};
registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return stub(STUBS[spec]);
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

const { Chat } = await import('../src/game/chat.ts');
const { MSG_MIN_INTERVAL_MS } = await import('../src/shared/config.ts');

// 시각은 시험이 정한다 (chat.ts 는 간격 제한에 Date.now 를 쓴다)
let T = 1_800_000_000_000;
Date.now = () => T;

function setup() {
  FB.updates.length = 0;
  T += 60_000; // 앞 시험의 "방금 보냄"이 남지 않게
  const toasts = [], events = [], bubbles = [], said = []; // said: 목소리로 읽은 글
  const w = {
    uid: 'me', isAdmin: false, profile: { nick: '나' }, me: { x: 3, y: 4 }, mapId: 'main', switching: false,
    players: new Map(), nickOf: (uid) => w.players.get(uid)?.st.n ?? '???',
    toast: (m) => toasts.push(m), setBubble: (uid, b) => bubbles.push([uid, b]), speak: (uid, t) => said.push([uid, t]), events: { emit: (k, e) => events.push([k, e]) }, onMyMap: () => true, isTileVisible: () => true,
  };
  const come = (uid, n) => w.players.set(uid, { uid, st: { n } }), go = (uid) => w.players.delete(uid); // 들어온다 · 나간다
  come('u2', '상대');
  store.clear();
  return { chat: new Chat(w), toasts, w, events, bubbles, said, come, go };
}
const store = new Map(); // 이 탭의 저장소 (새로고침해도 남는다)
globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const paths = () => FB.updates.flatMap((u) => Object.keys(u));
const publicWrites = () => paths().filter((p) => p.startsWith('chat/public/'));
const whisperWrites = () => paths().filter((p) => p.startsWith('chat/whisper/'));

test('귓속말과 같은 순간에 끝 글자만 또 오면 공개 채팅으로 나가지 않는다', async () => {
  const { chat, toasts } = setup();
  const first = chat.send('/w 상대 안녕');
  await chat.send('녕'); // 조합 중이던 끝 글자로 입력창의 Enter 처리가 한 번 더 돈 경우
  await first;
  assert.equal(whisperWrites().length, 1, '귓속말은 한 번 나간다');
  assert.deepEqual(publicWrites(), [], '끝 글자가 공개 채팅으로 나가면 안 된다');
  assert.deepEqual(toasts, [], '안내도 띄우지 않는다');
  const sent = FB.updates[0][whisperWrites()[0]];
  assert.equal(sent.t, '안녕');
});

test('귓속말을 보내자마자 온 다른 글은 간격 제한에 걸린다', async () => {
  const { chat, toasts } = setup();
  const first = chat.send('/w 상대 안녕');
  await chat.send('뭐해');
  await first;
  assert.deepEqual(publicWrites(), []);
  assert.deepEqual(toasts, ['너무 빠르게 보내고 있습니다.']);
});

test('공개 채팅도 끝 글자 되풀이는 안내 없이 버리고, 다른 글은 종전대로 안내한다', async () => {
  const { chat, toasts } = setup();
  await chat.send('안녕');
  await chat.send('녕');
  assert.equal(publicWrites().length, 1);
  assert.deepEqual(toasts, []);
  await chat.send('하');
  assert.equal(publicWrites().length, 1);
  assert.deepEqual(toasts, ['너무 빠르게 보내고 있습니다.']);
});

test('간격이 지난 뒤에는 같은 글자도 그대로 보낸다', async () => {
  const { chat, toasts } = setup();
  await chat.send('안녕');
  T += MSG_MIN_INTERVAL_MS;
  await chat.send('녕');
  assert.equal(publicWrites().length, 2);
  assert.deepEqual(toasts, []);
});

// ── 귓속말의 받는 사람 (2026-12-30, v119). 귓속말이 모두에게 새는 길이 없는지 본다 ──
const later = () => { T += 60_000; };
const bodies = (list) => FB.updates.flatMap((u) => Object.entries(u)).filter(([k]) => list.includes(k)).map(([, v]) => v.t);

test('귓속말을 보내면 받는 사람이 정해지고, 이어 치는 글은 그 사람에게만 간다. 상대가 나가면 아무에게도 안 가고, 돌아오면 다시 간다', async () => {
  const { chat, go, come } = setup(), drawn = [];
  chat.onPartner = () => drawn.push(chat.whom());
  await chat.send('/w 상대 안녕'); later();
  assert.deepEqual(chat.whom(), { nick: '상대', here: true });
  await chat.send('이따 봐요'); later();
  assert.deepEqual(bodies(whisperWrites()), ['안녕', '이따 봐요']);
  go('u2'); chat.seePlayers();
  assert.deepEqual(chat.whom(), { nick: '상대', here: false });
  const stop = chat.check('낚시 갈까요');
  assert.match(stop.say, /나가서 보내지 않았어요/); assert.equal(stop.to ?? stop.all, undefined, '모두에게 보내는 단추도 없다');
  await chat.send('낚시 갈까요'); later();
  assert.equal(whisperWrites().length, 2); assert.deepEqual(publicWrites(), [], '모두에게 새지 않는다');
  come('u2', '상대'); chat.seePlayers(); await chat.send('낚시 갈까요'); later();
  assert.deepEqual(bodies(whisperWrites()), ['안녕', '이따 봐요', '낚시 갈까요']);
  assert.deepEqual(drawn, [{ nick: '상대', here: true }, { nick: '상대', here: false }, { nick: '상대', here: true }], '달라졌을 때만 다시 그린다');
  // 풀어야 모두에게 간다
  chat.setPartner(null); await chat.send('다들 안녕'); later();
  assert.deepEqual(bodies(publicWrites()), ['다들 안녕']); assert.equal(chat.whom(), null);
});

test('빗금을 빼먹었거나 한글 자판으로 친 귓속말은 모두에게 나가지 않는다', async () => {
  const { chat, go } = setup();
  chat.seePlayers();
  for (const t of ['w 상대 여기 있어요', 'W 상대 여기 있어요', 'ㅈ 상대 여기 있어요', '.w 상대 여기 있어요', '\\w 상대 여기 있어요', '₩ㅈ 상대 여기 있어요']) {
    const s = chat.check(t);
    assert.deepEqual([s?.to?.uid, s?.to?.text, s?.all], ['u2', '여기 있어요', t], t);
    await chat.send(t);
  }
  // 이름까지 틀렸거나 방금 나간 사람이어도 묻는다
  for (const t of ['w 상데 여기 있어요', 'ㅈ 상데 여기 있어요']) assert.equal(chat.check(t).to.uid, 'u2', t);
  go('u2');
  for (const t of ['w 상대 여기 있어요', 'ㅈ 상대 여기 있어요', 'w 아무개 여기 있어요']) { const s = chat.check(t); assert.deepEqual([!!s, s.to, s.all], [true, undefined, t], t); await chat.send(t); }
  assert.deepEqual(FB.updates, [], '아무것도 나가지 않았다');
  // 한글 자판의 /ㅈ 은 /w 다
  const ok = setup(); await ok.chat.send('/ㅈ 상대 안녕'); assert.equal(whisperWrites().length, 1);
});

test('보통 글은 묻지 않는다', () => {
  const { chat } = setup();
  for (const t of ['안녕하세요', 'ㅈ 됐다 ㅋㅋ', 'ㅈㅈ', 'ww', 'w', 'wow 대박', '상대 안녕', '3 w 5', '와 상대 대박', '? 뭐지', '하마와 상대']) assert.equal(chat.check(t), null, t);
});

test('/w 의 실수: 이름을 조금 틀리면 그 사람이냐고 묻고, 없는 사람·빈 이름·나 자신·모르는 명령이면 보내지 않는다', async () => {
  const { chat, come, go } = setup();
  const s = chat.check('/w 상데 안녕'); assert.deepEqual([s.to.uid, s.to.nick, s.to.text, s.all], ['u2', '상대', '안녕', undefined]);
  await chat.choose(s.to.text, s.to); later();
  assert.deepEqual(bodies(whisperWrites()), ['안녕']);
  come('u7', '구름'); const late = chat.check('/w 구룸 잘 가'); assert.equal(late.to.uid, 'u7'); go('u7');
  assert.ok(chat.choose(late.to.text, late.to).say.includes('나가서 보내지 않았어요'), '묻는 사이에 나갔다'); later(); assert.equal(whisperWrites().length, 1); assert.deepEqual(publicWrites(), []);
  chat.setPartner(null);
  for (const t of ['/w 아무개 안녕', '/w', '/w 나 안녕', '/x 안녕', '/r 안녕']) { const q = chat.check(t); assert.ok(q && !q.to && q.all === undefined, t); await chat.send(t); }
  come('u3', '상디'); assert.equal(chat.check('/w 상데 안녕').to, undefined, '비슷한 이름이 둘이면 고르지 않는다');
  assert.equal(whisperWrites().length, 1); assert.deepEqual(publicWrites(), []);
});

test('치는 도중 "/w 닉 " 이 되면 받는 사람으로 옮긴다. 접속하지 않은 이름이나 빈칸을 치기 전에는 건드리지 않는다', () => {
  const { chat } = setup();
  for (const t of ['/w 상대', '/w 아무개 ', '/w ', 'w 상대 ', '안녕', '/r ']) { assert.equal(chat.typed(t), null, t); assert.equal(chat.whom(), null); }
  assert.equal(chat.typed('/w 상대 '), ''); assert.equal(chat.whom().nick, '상대');
  chat.setPartner(null);
  assert.equal(chat.typed('/ㅈ 상대 안녕'), '안녕'); assert.equal(chat.whom().nick, '상대');
});

test('새로고침해도 귓속말하던 상대가 이어진다. 10분이 지났거나 풀었으면 모두에게다', async () => {
  const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms) => { const t = real(f, ms); t.unref?.(); return t; };
  try {
    const { chat, w } = setup();
    await chat.send('/w 상대 안녕');
    const again = () => { const c = new Chat(w); c.start(); c.stop(); return c.whom(); };
    assert.deepEqual(again(), { nick: '상대', here: true });
    w.players.delete('u2'); assert.deepEqual(again(), { nick: '상대', here: false }, '상대도 같이 새로고침되는 중이면 나간 사람으로 보인다');
    T += 11 * 60_000; assert.equal(again(), null);
    chat.setPartner({ uid: 'u2', nick: '상대' }); assert.ok(again()); chat.setPartner(null); assert.equal(again(), null);
  } finally { globalThis.setTimeout = real; }
});

test('받은 귓속말로는 받는 사람이 바뀌지 않는다. /r 로 답하면 정해지고, /all 은 모두에게 보내며 푼다', async () => {
  const { chat } = setup();
  const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms) => { const t = real(f, ms); t.unref?.(); return t; };
  try { chat.start(); } finally { globalThis.setTimeout = real; }
  FB.subs['chat/whisper/me']({ key: 'w1', ref: { path: '' }, val: () => ({ f: 'u2', fn: '상대', t: '속닥', x: 1, y: 1, ts: 7 }) });
  assert.equal(chat.whom(), null);
  await chat.send('/r 응'); later();
  assert.deepEqual([bodies(whisperWrites()), chat.whom().nick], [['응'], '상대']);
  await chat.send('/all 다들 안녕'); later();
  assert.deepEqual([bodies(publicWrites()), chat.whom()], [['다들 안녕'], null]);
  chat.stop();
});

test('마피아 유령은 게임 중에 살아 있는 참가자에게 귓속말을 보낼 수 없다 (2026-11-30)', async () => {
  const { chat, toasts } = setup();
  chat.ghostMute = (uid) => uid === 'u2';
  await chat.send('/w 상대 범인은 그 사람이야');
  assert.deepEqual(whisperWrites(), [], '보내지 않는다');
  assert.deepEqual(publicWrites(), [], '공개 채팅으로도 새지 않는다');
  assert.ok(toasts.some((t) => t.includes('유령')));
  // 막히지 않는 상대에게는 전처럼 간다
  const ok = setup();
  ok.chat.ghostMute = () => false;
  await ok.chat.send('/w 상대 안녕');
  assert.equal(whisperWrites().length, 1);
});

// ── 지우기 (2026-12-22. 여러 화면을 붙여 보는 것은 tests/erase.test.mjs) ──
test('글과 기록은 같은 열쇠로 적고, 그 열쇠가 채팅 줄과 말풍선에 실린다 (지울 때 기록으로 누가 누구에게 쓴 글인지 안다)', async () => {
  const { chat, events, bubbles } = setup();
  await chat.send('안녕하세요');
  const near = publicWrites()[0].split('/').pop();
  assert.deepEqual(paths().filter((p) => p.startsWith('logs/chat/')), [`logs/chat/${near}`]);
  assert.equal(bubbles[0][1].id, near);
  FB.updates.length = 0; T += 60_000;
  await chat.send('/w 상대 둘만');
  const wh = whisperWrites()[0].split('/').pop();
  assert.equal(whisperWrites()[0], `chat/whisper/u2/${wh}`); assert.ok(FB.updates[0][`logs/chat/${wh}`].to === 'u2');
  assert.deepEqual([events.at(-1)[0], events.at(-1)[1].id, events.at(-1)[1].self, bubbles.at(-1)[1].id], ['log', wh, true, wh]);
});

test('그림방 안의 채팅과 마피아 유령 채팅은 공개 채팅으로 새지 않고, 지우기에 쓰는 열쇠도 싣지 않는다', async () => {
  const { chat, bubbles } = setup();
  chat.roomChat = (text, key) => ({ [`draw/o/c/${key}`]: { t: text } });
  await chat.send('붕어빵'); assert.deepEqual([paths().length, paths()[0].startsWith('draw/o/c/'), publicWrites()], [1, true, []]);
  FB.updates.length = 0; T += 60_000; chat.roomChat = () => null; chat.isGhost = () => true;
  await chat.send('유령끼리'); assert.deepEqual(paths().map((p) => p.split('/').slice(0, 2).join('/')), ['mafia/chat', 'logs/chat']);
  assert.equal(bubbles.at(-1)[1].id, undefined);
});

test('지웠다는 표시는 채팅 줄로 보이지 않고 지우기 소식이 된다 (일반 채팅·귓속말). 보통 글에는 열쇠가 실린다', () => {
  const { chat, events, bubbles } = setup();
  const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms) => { const t = real(f, ms); t.unref?.(); return t; };
  try { chat.start(); } finally { globalThis.setTimeout = real; }
  const pub = FB.subs['chat/public'], wh = FB.subs['chat/whisper/me'];
  const snap = (key, v, path = '') => ({ key, ref: { path }, val: () => v });
  pub(snap('k1', { u: 'u2', n: '상대', t: '글', c: 'near', x: 1, y: 1, ts: 5 }));
  assert.deepEqual([events[0][0], events[0][1].id, events[0][1].text, bubbles[0][1].id], ['log', 'k1', '글', 'k1']);
  pub(snap('x1', { u: 'u2', n: '상대', t: '삭제', c: 'near', ts: 6, del: 'k1' })); pub(snap('x2', { u: 'u2', n: '상대', t: '삭제', c: 'near', ts: 6, del: 'k0', a: 1 }));
  assert.deepEqual(events.slice(1), [['erase', { id: 'k1', uid: 'u2', admin: false }], ['erase', { id: 'k0', uid: 'u2', admin: true }]]);
  FB.removed.length = 0;
  wh(snap('w1', { f: 'u2', fn: '상대', t: '속닥', x: 1, y: 1, ts: 7 }, 'chat/whisper/me/w1')); wh(snap('x3', { f: 'u2', fn: '상대', t: '삭제', ts: 8, del: 'w1' }, 'chat/whisper/me/x3'));
  assert.deepEqual([events[3][0], events[3][1].id, events[4]], ['log', 'w1', ['erase', { id: 'w1', uid: 'u2', admin: false }]]);
  assert.deepEqual(FB.removed, ['chat/whisper/me/w1', 'chat/whisper/me/x3'], '표시도 받자마자 치운다');
  assert.equal(bubbles.length, 2, '표시는 말풍선이 되지 않는다');
  chat.stop();
});

test('지우기 요청: 열쇠만 보내고, 되면 소식을 낸다. 안 되면 까닭을 알리고 소식을 내지 않는다', async () => {
  const { chat, events, toasts, w } = setup();
  const asked = [], mine = { channel: 'w', uid: 'me', from: '나', text: 'x', ts: 1, self: true, id: 'k9' }, other = { channel: 'near', uid: 'u2', from: '상대', text: 'x', ts: 1, self: false, id: 'k8' };
  assert.deepEqual([chat.canErase(mine), chat.canErase(other)], [true, false]); w.isAdmin = true; assert.equal(chat.canErase(other), true);
  FB.server = async (a, b) => { asked.push([a, b]); return { ok: true }; };
  assert.equal(await chat.erase(mine), true); assert.equal(await chat.erase(other), true);
  assert.deepEqual(asked, [['chatDelete', { k: 'k9' }], ['chatDelete', { k: 'k8' }]]);
  assert.deepEqual(events, [['erase', { id: 'k9', uid: 'me', admin: false }], ['erase', { id: 'k8', uid: 'u2', admin: true }]]);
  events.length = 0; FB.server = async () => ({ ok: false, code: 'offline' });
  assert.equal(await chat.erase(mine), false); assert.deepEqual(events, []); assert.match(toasts.at(-1), /확인하지 못했어요/);
});
