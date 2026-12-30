// 채팅 지우기 시험 (2026-12-22, v106. 설계는 src/shared/erase.ts). 실행: node --test tests/erase.test.mjs
// 진짜 World·Chat·채팅창 코드(ui.ts)를 메모리 데이터베이스에 붙이고, 서버 도우미의 진짜 액션(worker/src/chat.ts)이 그 데이터베이스를 고치게 해서
// 여러 사람의 화면에서 글이 실제로 지워지는지 본다. 화면(DOM)만 가짜다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

registerHooks({ // 서버 도우미를 부르는 곳을 이 파일의 server() 로 잇는다 (world-lib 이 게임 코드를 읽기 전에 걸어야 한다)
  resolve(spec, ctx, next) {
    if (spec === '../firebase/server') return { url: 'data:text/javascript,export const SERVER_URL = "https://api.test"; export const serverUrlOf = () => SERVER_URL; export const callServer = (a, b) => globalThis.__server(a, b);', shortCircuit: true };
    return next(spec, ctx);
  },
});
const { DB, reset, field, enter, settle } = await import('./world-lib.mjs');
const { Hud, closeMenu, closeOverlays, enterTaken } = await import('../src/game/ui.ts');
const { MafiaHud } = await import('../src/game/mafiaui.ts');
const { ERASE_HINT } = await import('../src/game/pressui.ts');
const E = await import('../src/shared/erase.ts');
const { chatDelete } = await import('../worker/src/chat.ts');
const { ref, update } = globalThis.__rtdb;

// ── 가짜 화면: 채팅창이 쓰는 만큼만 ──
class Node {
  constructor(tag = '', text = '') { this.tag = tag; this.own = text; this.childNodes = []; this.dataset = {}; this.style = {}; this.cls = new Set(); this.parent = null; this.scrollTop = 0; this.clientHeight = 100; }
  get children() { return this.childNodes.filter((n) => n.tag); }
  get firstElementChild() { return this.children[0] ?? null; }
  get scrollHeight() { return Math.max(this.clientHeight, this.children.length * 20); }
  set className(v) { this.cls = new Set(v.split(' ').filter(Boolean)); }
  get classList() { const c = this.cls; return { add: (...a) => a.forEach((x) => c.add(x)), remove: (...a) => a.forEach((x) => c.delete(x)), contains: (x) => c.has(x), toggle: (x, on = !c.has(x)) => (on ? c.add(x) : c.delete(x)) }; }
  set textContent(v) { this.childNodes = []; this.own = String(v); }
  get textContent() { return this.own + this.childNodes.map((n) => n.textContent).join(''); }
  setAttribute() {} addEventListener() {} getBoundingClientRect() { return { width: 100, height: 60 }; }
  append(...ns) { for (const n of ns) { const x = typeof n === 'string' ? new Node('', n) : n; x.parent = this; this.childNodes.push(x); } }
  remove() { if (this.parent) this.parent.childNodes = this.parent.childNodes.filter((n) => n !== this); this.parent = null; }
  contains(n) { return n === this || this.childNodes.some((c) => c.contains(n)); }
  querySelector(sel) { for (const c of this.childNodes) { if (c.cls.has(sel.slice(1))) return c; const d = c.querySelector(sel); if (d) return d; } return null; }
}
const body = new Node('body');
Object.assign(globalThis.document, { body, createElement: (t) => new Node(t), createTextNode: (s) => new Node('', s) });
const click = (el, on = el) => { let stop = false; const ev = { target: on, clientX: 5, clientY: 5, preventDefault() {}, stopPropagation() { stop = true; } }; if (on !== el) on.onclick?.(ev); if (!stop) el.onclick?.(ev); };
const menu = () => body.children.find((n) => n.cls.has('ctx-menu')) ?? null;
const dialog = () => body.children.find((n) => n.cls.has('modal-bg')) ?? null; // 정말 지울지 묻는 창
const buttons = (n) => (n.tag === 'button' ? [n] : n.children.flatMap(buttons));

// ── 서버 도우미: 진짜 액션을 메모리 데이터베이스에 ──
const at = (p) => p.split('/').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), DB.data) ?? null;
const ADMINS = new Set();
let asks = [], seq = 0;
const asServer = (uid) => async (action, req) => {
  asks.push([uid, action, req]);
  try {
    return { ok: true, ...(await chatDelete.run({
      uid, body: req, clock: () => Date.now(), rand: () => ++seq, who: { uid, isAdmin: async () => ADMINS.has(uid) },
      db: { get: async (p) => structuredClone(at(p)), update: async (u) => update(ref(null), Object.fromEntries(Object.entries(u).map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]))) },
    })) };
  } catch (e) { if (!e.code) throw e; return { ok: false, code: e.code }; }
};

// 한 사람이 들어온다: 진짜 World + 진짜 Chat + 진짜 채팅창(가짜 화면 위)
async function join(uid, map, x, admin = false) {
  const w = await enter(uid, map, x, 2);
  if (admin) { w.isAdmin = true; ADMINS.add(uid); }
  w.isTileVisible = () => true;
  const hud = Object.create(Hud.prototype);
  Object.assign(hud, { chatLog: new Node('div'), chatNew: new Node('div'), chatBox: new Node('div'), chatNewCount: 0, chatNewId: '', unread: 0, chatInput: { blur() {} }, focusChat() {},
    h: { chatTo: (to) => w.chat.setPartner(to), canErase: (e) => w.chat.canErase(e), eraseChat: (e) => { globalThis.__server = asServer(uid); return w.chat.erase(e); } } });
  w.hud = hud;
  w.mafiaHud = Object.assign(Object.create(MafiaHud.prototype), { bubbles: new Map(), meet: null });
  w.events.on('log', (e) => hud.appendLog(e));
  w.events.on('erase', (e) => w.onErased(e));
  w.chat.start();
  (DB.data.nicknames ??= {})[uid] = uid;
  w.shown = () => hud.chatLog.children.filter((n) => !n.cls.has('sys')).map((n) => n.textContent.replace(/^\d\d:\d\d(:\d\d)?/, ''));
  w.line = (text) => hud.chatLog.children.find((n) => n.textContent.includes(text));
  return w;
}
async function room() {
  reset(); ADMINS.clear(); asks = []; closeOverlays();
  localStorage.setItem('mv-erase-hint', '9'); // 안내는 따로 본다
  const m = field([]);
  const a = await join('a', m, 2), b = await join('b', m, 4), boss = await join('boss', m, 6, true);
  await settle();
  return { a, b, boss, all: [a, b, boss] };
}
const say = async (w, text) => { w.chat.lastSent = 0; await w.chat.send(text); await settle(); };
const choose = async () => { const b = menu().children.find((n) => n.tag === 'button'); b.onclick(); await settle(); }; // 메뉴에서 고른다
const answer = async (label) => { buttons(dialog()).find((b) => b.textContent === label).onclick(); await settle(); };
const pick = async () => { await choose(); await answer('지우기'); };
const keyOf = (text) => Object.keys(at('logs/chat')).find((k) => at(`logs/chat/${k}`).t === text);

test('내가 보낸 글: 눌러서 지우면 모두의 화면에서 "삭제된 메시지입니다."가 되고 말풍선도 내려간다', async () => {
  const { a, b, boss, all } = await room();
  await say(a, '비밀번호는 1234');
  for (const w of all) assert.deepEqual(w.shown(), ['a: 비밀번호는 1234']);
  const k = keyOf('비밀번호는 1234');
  assert.ok(at(`chat/public/${k}`), '글과 기록은 같은 열쇠다');
  assert.equal(a.me.bubble.text, '비밀번호는 1234'); assert.equal(b.players.get('a').bubble.id, k);
  a.mafiaHud.chat('a', '비밀번호는 1234', k); b.mafiaHud.chat('a', '비밀번호는 1234', k); // 회의 판의 말풍선

  click(a.line('비밀번호'));
  assert.ok(menu().textContent.includes('“비밀번호는 1234”') && menu().textContent.includes('모두의 화면에서 지우기'));
  await pick();
  for (const w of all) assert.deepEqual(w.shown(), ['a: 삭제된 메시지입니다.']);
  assert.equal(a.me.bubble, null); assert.equal(b.players.get('a').bubble, null); assert.equal(boss.players.get('a').bubble, null);
  assert.equal(a.mafiaHud.bubbles.size + b.mafiaHud.bubbles.size, 0);
  assert.equal(at(`chat/public/${k}`), null, '서버에서도 없어진다');
  assert.deepEqual([at(`logs/chat/${k}`).t, at(`logs/chat/${k}/x`)], ['비밀번호는 1234', E.ERASED_BY_AUTHOR], '관리자 페이지의 기록에는 지운 글이라는 표시와 함께 남는다');
  assert.equal(asks.length, 1);

  // 지워진 줄은 다시 눌러도 아무 일이 없고, 그 뒤의 글은 그대로다
  closeMenu(); click(a.hud.chatLog.children[0]); assert.equal(menu(), null);
  await say(b, '네?');
  for (const w of all) assert.deepEqual(w.shown(), ['a: 삭제된 메시지입니다.', 'b: 네?']);
  assert.equal(b.me.bubble.text, '네?');
});

test('지우기 전에 한 번 묻는다 (2026-12-30, 저장소 주인 요청: 실수로 누르는 일이 잦다). 그만두면 글이 그대로 남고 아무것도 보내지 않는다', async () => {
  const { a, boss, all } = await room();
  await say(a, '지우면 안 되는 글');
  const line = a.line('지우면 안 되는 글');
  click(line); await choose();
  assert.ok(dialog().textContent.includes('“지우면 안 되는 글” 글을 모두의 화면에서 지울까요? 되돌릴 수 없어요.'), dialog().textContent);
  assert.ok(enterTaken(), '다른 확인 창처럼 Enter 는 "지우기"다 (채팅이 열리지 않는다)');
  assert.ok(!line.cls.has('going')); assert.equal(asks.length, 0, '묻는 동안에는 보내지 않는다');
  await answer('취소');
  assert.equal(dialog(), null); assert.equal(asks.length, 0);
  for (const w of all) assert.deepEqual(w.shown(), ['a: 지우면 안 되는 글']);

  // 그만뒀어도 다시 지울 수 있다. 묻는 사이에 관리자가 먼저 지웠으면 또 보내지 않는다
  click(line); await choose();
  const k = keyOf('지우면 안 되는 글');
  globalThis.__server = asServer('boss'); await boss.chat.erase({ id: k, channel: 'near', uid: 'a', from: 'a', text: '' }); await settle();
  assert.ok(line.cls.has('gone')); const n = asks.length;
  await answer('지우기');
  assert.equal(asks.length, n); assert.deepEqual(a.shown(), ['a: 관리자가 삭제한 메시지입니다.']);
});

test('묻는 글: 무엇이 누구의 화면에서 지워지는지 적고, 긴 글은 앞부분만 보인다', () => {
  const ask = (more) => E.eraseAsk({ channel: 'near', self: true, from: 'a', text: '안녕', ...more });
  assert.equal(ask(), '“안녕” 글을 모두의 화면에서 지울까요? 되돌릴 수 없어요.');
  assert.equal(ask({ channel: 'w' }), '“안녕” 귓속말을 상대 화면에서도 지울까요? 되돌릴 수 없어요.');
  assert.equal(ask({ self: false }), '“안녕” (a) 글을 모두의 화면에서 지울까요? 되돌릴 수 없어요.');
  assert.ok(ask({ text: '😀'.repeat(41) }).startsWith(`“${'😀'.repeat(40)}…” `), '그림 글자가 반으로 잘리지 않는다');
  assert.ok(ask({ text: '가'.repeat(40) }).startsWith(`“${'가'.repeat(40)}” `));
});

test('남의 글: 보통 사람은 누를 수 없고, 요청을 만들어 보내도 서버 도우미가 거절한다. 이름을 누르면 전처럼 귓속말이다', async () => {
  const { a, b, all } = await room();
  await say(a, '안녕');
  const line = b.line('안녕');
  assert.ok(!line.cls.has('can') && a.line('안녕').cls.has('can'));
  click(line); assert.equal(menu(), null);
  click(line, line.querySelector('.n')); assert.deepEqual(b.chat.whom(), { nick: 'a', here: true });
  const r = await asServer('b')('chatDelete', { k: keyOf('안녕') }); await settle();
  assert.deepEqual(r, { ok: false, code: 'notmine' });
  for (const w of all) assert.deepEqual(w.shown(), ['a: 안녕']);
});

test('관리자: 남의 글을 눌러 지우면 모두에게 "관리자가 삭제한 메시지입니다."로 보인다', async () => {
  const { a, b, boss, all } = await room();
  await say(a, '나쁜 말');
  const line = boss.line('나쁜 말');
  click(line, line.querySelector('.n')); assert.equal(menu(), null, '이름은 관리자에게도 귓속말'); assert.deepEqual(boss.chat.whom(), { nick: 'a', here: true }); boss.chat.setPartner(null);
  line.oncontextmenu({ clientX: 1, clientY: 1, preventDefault() {}, target: line }); // PC 의 오른쪽 단추
  assert.ok(menu().textContent.includes('모두의 화면에서 지우기 (관리자)'));
  const k = keyOf('나쁜 말');
  await pick();
  for (const w of all) assert.deepEqual(w.shown(), ['a: 관리자가 삭제한 메시지입니다.']);
  assert.equal(at(`logs/chat/${k}/x`), E.ERASED_BY_ADMIN);
  // 관리자가 제 글을 지우면 보통 삭제다
  await say(boss, '공지 오타'); click(boss.line('공지 오타')); await pick();
  assert.equal(b.shown().at(-1), 'boss: 삭제된 메시지입니다.'); assert.equal(a.shown().at(-1), 'boss: 삭제된 메시지입니다.');
});

test('귓속말: 보낸 사람이 지우면 상대 화면에서도 지워진다. 받은 사람과 관리자는 지울 수 없다', async () => {
  const { a, b, boss } = await room();
  await say(a, '/w b 우리끼리 얘기');
  assert.deepEqual([a.shown(), b.shown(), boss.shown()], [['[→ b] a: 우리끼리 얘기'], ['[귓속말] a: 우리끼리 얘기'], []]);
  const k = keyOf('우리끼리 얘기');
  assert.ok(!b.line('우리끼리').cls.has('can'));
  assert.equal((await asServer('b')('chatDelete', { k })).code, 'gone'); assert.equal((await asServer('boss')('chatDelete', { k })).code, 'gone');
  click(a.line('우리끼리')); assert.ok(menu().textContent.includes('상대 화면에서도 지우기')); await pick();
  assert.deepEqual([a.shown(), b.shown(), boss.shown()], [['[→ b] a: 삭제된 메시지입니다.'], ['[귓속말] a: 삭제된 메시지입니다.'], []]);
  assert.equal(b.players.get('a').bubble, null); assert.equal(a.me.bubble, null);
  assert.equal(at('chat/whisper/b'), null, '표시는 받자마자 지운다'); assert.equal(at(`logs/chat/${k}/x`), E.ERASED_BY_AUTHOR);
  // 지웠다는 표시는 답장 상대를 바꾸지 않는다: 마지막에 귓속말을 보낸 사람에게 간다
  await say(boss, '/w b 저예요'); await say(a, '/w b 또 저'); await say(boss, '/w b 마지막');
  click(a.line('또 저')); await pick();
  await say(b, '/r 네'); assert.equal(boss.shown().at(-1), '[귓속말] b: 네');
});

test('표시를 흉내 내도 남의 글은 지워지지 않는다: 쓴 사람이 다르면 화면이 무시한다', async () => {
  const { a, b, boss } = await room();
  await say(a, '중요한 말'); await say(a, '/w b 둘만의 말');
  const pub = keyOf('중요한 말'), wh = keyOf('둘만의 말');
  // 규칙은 쓴 사람(u · f)이 본인인 글만 받는다: b 는 제 이름으로만 이런 것을 적을 수 있다
  await update(ref(null), { 'chat/public/fake1': { u: 'b', n: 'b', t: 'x', c: 'near', ts: Date.now(), del: pub, a: 1 }, 'chat/whisper/a/fake2': { f: 'b', fn: 'b', t: 'x', ts: Date.now(), del: wh } });
  await settle();
  assert.deepEqual(a.shown(), ['a: 중요한 말', '[→ b] a: 둘만의 말']); assert.deepEqual(boss.shown(), ['a: 중요한 말']);
  assert.equal(a.players.get('b').bubble, null, '채팅으로 보이지도 않는다');
});

test('지우는 중에는 흐리게 두고 또 눌러도 한 번만 간다. 실패하면 글이 그대로 남고 까닭을 알린다', async () => {
  const { a, all } = await room();
  await say(a, '천천히');
  const line = a.line('천천히');
  let go; const held = new Promise((r) => { go = r; }), real = a.hud.h.eraseChat;
  a.hud.h.eraseChat = async (e) => { await held; return real(e); };
  click(line); await pick();
  assert.ok(line.cls.has('going')); click(line); assert.equal(menu(), null); assert.equal(asks.length, 0);
  go(); await settle();
  assert.ok(!line.cls.has('going') && line.cls.has('gone')); assert.equal(asks.length, 1);

  await say(a, '못 지우는 글'); a.said.length = 0;
  for (const code of ['offline', 'gone', 'hours']) {
    a.hud.h.eraseChat = (e) => { globalThis.__server = async () => ({ ok: false, code }); return a.chat.erase(e); };
    click(a.line('못 지우는 글')); await pick();
    assert.equal(a.said.at(-1), E.eraseFailText(code));
  }
  for (const w of all) assert.equal(w.shown().at(-1), 'a: 못 지우는 글');
  assert.ok(a.line('못 지우는 글').cls.has('can') && !a.line('못 지우는 글').cls.has('going'), '다시 누를 수 있다');
  // 응답만 못 받은 경우: 또 누르면 이미 지워졌어도 된 것으로 끝난다
  const k = keyOf('못 지우는 글');
  assert.equal((await asServer('a')('chatDelete', { k })).ok, true); const n = DB.writes.length;
  assert.equal((await asServer('a')('chatDelete', { k })).ok, true); assert.equal(DB.writes.length, n, '두 번 적지 않는다');
});

test('로그를 위로 올려 둔 동안의 새 글 알림에도 지운 글이 남지 않는다', async () => {
  const { a, b } = await room();
  for (let i = 0; i < 8; i++) await say(b, `글 ${i}`);
  b.hud.chatLog.scrollTop = 0; // 위로 올려 보는 중
  await say(a, '알림에 뜬 글');
  assert.equal(b.hud.chatNew.textContent, '▾ a: 알림에 뜬 글');
  click(a.line('알림에 뜬 글')); await pick();
  assert.equal(b.hud.chatNew.textContent, '▾ a: 삭제된 메시지입니다.');
  await say(a, '둘째'); await say(a, '셋째'); click(a.line('둘째')); await pick();
  assert.equal(b.hud.chatNew.textContent, '▾ 새 글 3개 · a: 셋째', '알림에 보이는 글이 아니면 그대로');
});

test('처음 두 번만 "누르면 지울 수 있다"고 알려 주고, 한 번 눌러 보면 더 뜨지 않는다', async () => {
  const { a, b } = await room();
  const tips = (w) => w.hud.chatLog.children.filter((n) => n.textContent.includes(ERASE_HINT)).length;
  localStorage.removeItem('mv-erase-hint');
  await say(b, '남의 글'); assert.equal(tips(a), 0, '남이 보낸 글에는 뜨지 않는다'); assert.equal(tips(b), 1);
  await say(b, '두 번째'); await say(b, '세 번째'); assert.equal(tips(b), 2);
  localStorage.removeItem('mv-erase-hint');
  await say(a, '하나'); assert.equal(tips(a), 1); click(a.line('하나')); closeMenu();
  await say(a, '둘'); assert.equal(tips(a), 1);
});

test('지울 수 있는 줄: 일반 채팅과 귓속말뿐이다 (안내 · 소식 · 그림방 · 유령 채팅은 아니다)', () => {
  const can = (channel, self, admin) => E.canErase({ id: 'k', channel, self }, admin);
  assert.deepEqual([can('near', true, false), can('near', false, false), can('near', false, true)], [true, false, true]);
  assert.deepEqual([can('w', true, false), can('w', false, false), can('w', false, true)], [true, false, false]);
  for (const c of ['sys', 'notice', 'dr', 'g']) assert.equal(can(c, true, true), false, c);
  assert.equal(E.canErase({ channel: 'near', self: true }, true), false, '열쇠가 없는 줄');
  const world = readFileSync(new URL('../src/game/world.ts', import.meta.url), 'utf8');
  assert.ok(world.includes("this.events.on('erase', (e) => this.onErased(e));"), '월드가 소식을 잇는다');
});
