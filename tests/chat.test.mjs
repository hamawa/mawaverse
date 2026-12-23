// 채팅 전송 시험 (src/game/chat.ts). 실행: node --test tests/chat.test.mjs
// 2026-11-17 제보("귓속말을 빨리 치고 보내면 마지막 한 글자가 전체 채팅으로도 나간다")를 다시 내지 않게:
// 한글 조합 중 Enter 로 입력창의 전송이 두 번 돌 때(글 전체 → 끝 글자) 두 번째가 공개 채팅으로 새지 않는지 본다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Firebase 대신 기록만 하는 가짜. 쓰기는 FB.updates 에 쌓인다. 닉네임 찾기는 실제처럼 한 박자 늦게 답한다
const FB = (globalThis.__fbChat = { updates: [], nicks: { 상대: 'u2', 나: 'me' }, n: 0, subs: {}, removed: [], server: null });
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
  '../firebase/auth': `
    export const uidByNick = async (nick) => { await new Promise((r) => setTimeout(r, 20)); return globalThis.__fbChat.nicks[nick] ?? null; };`,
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
    players: new Map([['u2', {}]]), nickOf: () => '상대',
    toast: (m) => toasts.push(m), setBubble: (uid, b) => bubbles.push([uid, b]), speak: (uid, t) => said.push([uid, t]), events: { emit: (k, e) => events.push([k, e]) }, onMyMap: () => true, isTileVisible: () => true,
  };
  return { chat: new Chat(w), toasts, w, events, bubbles, said };
}
const paths = () => FB.updates.flatMap((u) => Object.keys(u));
const publicWrites = () => paths().filter((p) => p.startsWith('chat/public/'));
const whisperWrites = () => paths().filter((p) => p.startsWith('chat/whisper/'));

test('귓속말과 같은 순간에 끝 글자만 또 오면 공개 채팅으로 나가지 않는다', async () => {
  const { chat, toasts } = setup();
  const first = chat.send('/w 상대 안녕'); // 닉네임을 찾느라 기다리는 중
  await chat.send('녕'); // 조합 중이던 끝 글자로 입력창의 Enter 처리가 한 번 더 돈 경우
  await first;
  assert.equal(whisperWrites().length, 1, '귓속말은 한 번 나간다');
  assert.deepEqual(publicWrites(), [], '끝 글자가 공개 채팅으로 나가면 안 된다');
  assert.deepEqual(toasts, [], '안내도 띄우지 않는다');
  const sent = FB.updates[0][whisperWrites()[0]];
  assert.equal(sent.t, '안녕');
});

test('귓속말 답을 기다리는 사이에 온 다른 글은 간격 제한에 걸린다', async () => {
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

test('귓속말을 보낸 뒤에는 그 상대에게 이어 보내는 명령을 미리 넣어 준다 (끝 글자가 끼어들어도)', async () => {
  const { chat } = setup();
  const first = chat.send('/w 상대 안녕');
  await chat.send('녕');
  await first;
  assert.equal(chat.stickyPrefix(), '/w 상대 ');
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
