// 게시판 댓글 수 시험 (src/game/board.ts). Firebase 를 가짜로 바꿔 돌린다. 실행: node --test tests/board.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 가짜 DB: 경로 → 값. 쓰기 횟수를 센다
globalThis.__fb = { data: {}, writes: 0, reads: 0, keys: 0 };
const stub = (src) => ({ url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true });
const STUBS = {
  'firebase/database': `
    const F = globalThis.__fb;
    const put = (p, v) => { if (v === null) { for (const k of Object.keys(F.data)) if (k === p || k.startsWith(p + '/')) delete F.data[k]; } else if (v && v.__inc !== undefined) F.data[p] = (F.data[p] ?? 0) + v.__inc; else F.data[p] = v; };
    export const ref = (_db, path) => ({ path: path ?? '' });
    export const push = () => ({ key: 'k' + (++F.keys) });
    export const get = async (r) => { F.reads++; const v = F.data[r.path]; return { exists: () => v !== undefined, val: () => v ?? null }; };
    export const set = async (r, v) => { F.writes++; put(r.path, v); };
    export const update = async (_r, o) => { F.writes++; for (const [p, v] of Object.entries(o)) put(p, v); };
    export const increment = (n) => ({ __inc: n });
    export const serverTimestamp = () => '__ts';
    export const query = (r) => r;
    export const orderByKey = () => 0, orderByChild = () => 0, equalTo = () => 0, startAt = () => 0, limitToLast = () => 0, endBefore = () => 0;`,
  '../firebase/app': 'export const db = {};',
};
registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS) return stub(STUBS[spec]);
    try { return next(spec, ctx); } catch (e) { if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) return next(`${spec}.ts`, ctx); throw e; }
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, ctx);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});
const FB = globalThis.__fb;
const B = await import('../src/game/board.ts');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const reset = (data) => { FB.data = { ...data }; FB.writes = 0; FB.reads = 0; FB.keys = 0; };
const CC = 'board/posts/p1/cc';

test('댓글 달기·지우기: 수가 하나씩 오르내린다', async () => {
  reset({ [CC]: 0 });
  await B.addComment('p1', 'u1', '가', '안녕');
  await B.addComment('p1', 'u2', '나', '반가워');
  assert.equal(FB.data[CC], 2);
  await B.deleteComment('p1', 'k1');
  assert.equal(FB.data[CC], 1);
  assert.equal(FB.data['board/comments/p1/k1'], undefined);
  assert.ok(FB.data['board/comments/p1/k2']);
});

test('이미 지워진 댓글을 또 지워도 수가 더 줄지 않는다 (음수가 되던 까닭)', async () => {
  reset({ [CC]: 1, 'board/comments/p1/c1': { u: 'u1', n: '가', t: '안녕', ts: 1 } });
  await B.deleteComment('p1', 'c1');
  assert.equal(FB.data[CC], 0);
  const writes = FB.writes;
  await B.deleteComment('p1', 'c1');
  await B.deleteComment('p1', 'c1');
  assert.equal(FB.data[CC], 0, '두 번째부터는 수를 건드리지 않는다');
  assert.equal(FB.writes, writes, '쓰기도 보내지 않는다');
});

test('적힌 수 바로잡기: 실제와 다를 때만 쓴다', async () => {
  reset({ [CC]: -1 });
  await B.syncCommentCount('p1', 1);
  assert.equal(FB.data[CC], 1, '음수로 내려가 있던 수를 실제 수로');
  assert.equal(FB.writes, 1);
  await B.syncCommentCount('p1', 1);
  assert.equal(FB.writes, 1, '같으면 쓰지 않는다');
  reset({});
  await B.syncCommentCount('p1', 0);
  assert.equal(FB.writes, 0, '수가 없고 댓글도 없으면(지워진 글 포함) 쓰지 않는다');
  reset({ [CC]: 3 });
  await B.syncCommentCount('p1', 0);
  assert.equal(FB.data[CC], 0);
});

test('화면: 삭제 단추는 누른 뒤 꺼지고, 목록의 댓글 수는 1 이상일 때만 붙고, 읽기에 실패하면 수를 덮지 않는다', () => {
  const ui = read('src/game/boardui.ts');
  assert.match(ui, /d\.onclick = async \(\) => \{ d\.disabled = true;[^\n]*deleteComment\(r\.id, c\.id\)/);
  assert.match(ui, /\(r\.post\.cc \?\? 0\) > 0 \? ` \[\$\{r\.post\.cc\}\]` : ''/);
  assert.match(ui, /if \(loaded && cs\.length !== \(r\.post\.cc \?\? 0\)\)[^\n]*syncCommentCount\(r\.id, cs\.length\)/);
});
