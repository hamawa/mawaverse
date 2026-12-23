// 관리자 페이지(src/admin/main.ts)를 메모리 데이터베이스에 붙여 실제로 열어 본다 (2026-12-23). 실행: node --test tests/admin.test.mjs
// 화면(DOM)만 가짜다. 무엇을 내려받았는지는 world-lib 의 DB.reads(한 번 읽기)와 DB.subs(구독)로 본다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
registerHooks({ // 로그인은 "관리자 boss 가 이미 로그인해 있다"로 잇는다
  resolve(spec, ctx, next) {
    if (ctx.parentURL?.endsWith('/src/admin/main.ts')) {
      if (spec === '../firebase/app') return stub('export const isConfigured = true, db = {}, app = { options: { projectId: "x" } };');
      if (spec === '../firebase/auth') return stub('export const waitForAuth = async () => ({ uid: "boss" }), login = async () => "", logout = async () => {}, guestNotesOf = async () => ({}), pwKey = () => "";');
    }
    return next(spec, ctx);
  },
});
const { DB, reset, settle } = await import('./world-lib.mjs');
const { ref, update } = globalThis.__rtdb;

// ── 가짜 화면: 관리자 페이지의 첫 화면이 쓰는 만큼만 ──
const ctx2d = new Proxy({}, { get: () => () => ({ width: 10 }), set: () => true });
class Node {
  constructor(tag = '', text = '') { this.tag = tag; this.own = text; this.childNodes = []; this.style = {}; this.dataset = {}; this.cls = new Set(); this.disabled = false; }
  get children() { return this.childNodes.filter((n) => n.tag); }
  get firstElementChild() { return this.children[0] ?? null; }
  set className(v) { this.cls = new Set(v.split(' ').filter(Boolean)); }
  get classList() { const c = this.cls; return { add: (x) => c.add(x), remove: (x) => c.delete(x), toggle: (x, on = !c.has(x)) => (on ? c.add(x) : c.delete(x)) }; }
  set textContent(v) { this.childNodes = []; this.own = String(v); }
  get textContent() { return this.own + this.childNodes.map((n) => n.textContent).join(''); }
  set innerHTML(v) { this.childNodes = []; this.own = ''; void v; }
  setAttribute() {} addEventListener() {} getContext() { return ctx2d; }
  append(...ns) { for (const n of ns) this.childNodes.push(typeof n === 'string' ? new Node('', n) : n); }
  all(f) { return this.children.flatMap((c) => [...(f(c) ? [c] : []), ...c.all(f)]); }
}
const root = new Node('div');
Object.assign(globalThis.document, { getElementById: (id) => (id === 'app' ? root : null), createElement: (t) => new Node(t), createTextNode: (s) => new Node('', s) });

const cards = () => root.all((n) => n.cls.has('stat'));
const card = (label) => cards().find((c) => c.children.at(-1).textContent === label);
const value = (label) => card(label).firstElementChild.textContent;
const button = (label) => card(label).all((n) => n.tag === 'button')[0];
const tab = async (t) => { root.all((n) => n.tag === 'button').find((b) => b.textContent.includes(t)).onclick(); await settle(); };
const downloaded = (path) => [...DB.reads, ...[...DB.subs].map((s) => s.path)].filter((p) => p === '' || p === path || path.startsWith(`${p}/`)).length; // 그 경로를 통째로 받은 횟수 (윗칸을 받은 것도 센다)
const seed = () => {
  reset();
  DB.data = {
    admins: { boss: true },
    logs: { chat: { a: { t: '1' }, b: { t: '2' }, c: { t: '3' } }, conn: { a: { u: 'x' }, b: { u: 'y' } } },
    board: { posts: { p1: { title: 'a' }, p2: { title: 'b' } } }, chat: { public: { m1: { t: 'hi' } } },
    players: { walker: { n: '걷는사람', x: 3, y: 3 } },
  };
};
seed();
await import('../src/admin/main.ts');
await settle();

test('관리자 페이지를 열어도 쌓인 로그를 내려받지 않는다 (2026-12-23: 열 때마다 10MB 를 받았다)', () => {
  assert.equal(value('현재 접속자'), '1', '첫 화면이 떴다');
  assert.equal(downloaded('logs/chat'), 0, '채팅 로그');
  assert.equal(downloaded('logs/conn'), 0, '입퇴장 로그');
  for (const l of ['입퇴장 로그 수', '채팅 로그 수']) assert.equal(value(l), '눌러서 세기', l);
  assert.equal(value('게시글 수'), '2'); assert.equal(value('공개 채팅 보관'), '1');
  assert.deepEqual(cards().slice(-4).map((c) => c.children.at(-1).textContent), ['입퇴장 로그 수', '채팅 로그 수', '게시글 수', '공개 채팅 보관'], '칸의 순서는 전과 같다');
});

test('누른 칸만 한 번 센다. 누가 걸어다녀도 다시 세거나 칸을 새로 만들지 않는다', async () => {
  const conn = card('입퇴장 로그 수'), chat = card('채팅 로그 수'), b = button('채팅 로그 수');
  const going = b.onclick();
  assert.ok(b.disabled && b.textContent === '세는 중...', '세는 동안에는 또 눌리지 않는다');
  await going;
  assert.equal(value('채팅 로그 수'), '3');
  assert.equal(downloaded('logs/chat'), 1); assert.equal(downloaded('logs/conn'), 0, '누르지 않은 칸은 세지 않는다');
  for (let x = 4; x < 9; x++) await update(ref(null), { 'players/walker/x': x });
  await update(ref(null), { 'players/second': { n: '새사람', x: 5, y: 5 } });
  await settle();
  assert.equal(value('현재 접속자'), '2', '접속자 칸은 바로바로 바뀐다');
  assert.ok(card('입퇴장 로그 수') === conn && card('채팅 로그 수') === chat, '누르는 사이에 단추가 사라지지 않게 같은 칸을 그대로 둔다');
  assert.equal(value('채팅 로그 수'), '3'); assert.equal(downloaded('logs/chat'), 1); assert.equal(downloaded('logs/conn'), 0);
});

test('세지 못했으면 다시 누를 수 있다. 다른 탭에 갔다 와도 스스로 세지 않는다', async () => {
  DB.deny.add('logs/conn');
  await button('입퇴장 로그 수').onclick();
  assert.ok(!button('입퇴장 로그 수').disabled); assert.equal(value('입퇴장 로그 수'), '다시 세기');
  DB.deny.clear();
  await button('입퇴장 로그 수').onclick();
  assert.equal(value('입퇴장 로그 수'), '2');
  DB.reads.length = 0;
  await tab('카지노 방'); await tab('현황');
  assert.equal(value('채팅 로그 수'), '눌러서 세기');
  assert.equal(downloaded('logs/chat') + downloaded('logs/conn'), 0);
});

test('이 시험 파일이 npm test 에 들어 있다', () => {
  assert.ok(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts.test.includes('tests/admin.test.mjs'));
});
