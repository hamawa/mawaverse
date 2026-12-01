// 크리스마스 트리 보안 규칙 시험 (tools/gen-christmas-rules.cjs). 실행: node --test tests/christmas-rules.test.mjs
// 한계: 이것은 Firebase 가 아니라 이 파일 안의 작은 규칙식 해석기(JS)로 돌린 시험이다. 규칙 언어의 오류=거부, 타입 엄격 비교, 조상 .write 연쇄, 경로의 .validate, 멀티패스 update 의
// "쓴 뒤 전체 모습(newData.parent() 체인)"을 흉내 낸다. 실제 에뮬레이터·서버와 같다는 증명은 아니므로 규칙을 배포하기 전에 에뮬레이터 시험이 따로 필요하다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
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
const require = createRequire(import.meta.url);
const G = require('../tools/gen-christmas-rules.cjs');
const C = await import('../src/shared/christmas.ts');

// ---------------------------------------------------------------- 규칙식 해석기
class RuleError extends Error {}
const fail = (m) => { throw new RuleError(m); };

function tokenize(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "'") { const j = src.indexOf("'", i + 1); toks.push({ t: 'lit', v: src.slice(i + 1, j) }); i = j + 1; continue; }
    let m = /^\d+(\.\d+)?/.exec(src.slice(i));
    if (m) { toks.push({ t: 'lit', v: Number(m[0]) }); i += m[0].length; continue; }
    m = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(src.slice(i));
    if (m) { toks.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
    m = /^(===|!==|==|!=|<=|>=|&&|\|\||[-+*/%<>!?:().,[\]])/.exec(src.slice(i));
    if (!m) throw new Error(`token ${src.slice(i, i + 20)}`);
    toks.push({ t: 'op', v: m[0] }); i += m[0].length;
  }
  return toks;
}

class Snap {
  constructor(root, segs) { this.root = root; this.segs = segs; }
  get raw() { let v = this.root; for (const s of this.segs) { if (v === null || typeof v !== 'object') return undefined; v = v[s]; } return v; }
  child(p) { if (typeof p !== 'string') fail('child arg'); return new Snap(this.root, [...this.segs, ...p.split('/').filter(Boolean)]); }
  parent() { if (!this.segs.length) fail('parent of root'); return new Snap(this.root, this.segs.slice(0, -1)); }
  val() { const v = this.raw; return v === undefined ? null : v; }
  exists() { return this.raw !== undefined; }
  hasChildren(list) { const v = this.raw; if (v === null || typeof v !== 'object') return false; return list ? list.every((k) => k in v) : Object.keys(v).length > 0; }
  isString() { return typeof this.raw === 'string'; }
  isNumber() { return typeof this.raw === 'number'; }
}
const cmpKind = (a, b) => (typeof a === 'number' && typeof b === 'number') || (typeof a === 'string' && typeof b === 'string') || fail('compare types');
const eq = (a, b) => {
  if (a !== null && b !== null && (typeof a === 'object' || typeof b === 'object')) fail('object compare');
  return a === b;
};
const bool = (v) => { if (typeof v !== 'boolean') fail('not boolean'); return v; };
const numOp = (a, b) => (typeof a === 'number' && typeof b === 'number') || fail('arith types');

function parse(src) {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p], isOp = (v) => toks[p]?.t === 'op' && toks[p].v === v;
  const eat = (v) => { if (!isOp(v)) throw new Error(`expected ${v} at ${p} in ${src.slice(0, 80)}`); p++; };
  const ternary = () => {
    const c = or();
    if (!isOp('?')) return c;
    p++; const a = ternary(); eat(':'); const b = ternary();
    return (e) => (bool(c(e)) ? a(e) : b(e));
  };
  const bin = (next, ops) => () => {
    let l = next();
    while (peek()?.t === 'op' && ops[peek().v]) { const f = ops[peek().v]; p++; const r = next(), ll = l; l = (e) => f(ll, r, e); }
    return l;
  };
  const mul = () => bin(unary, {
    '*': (l, r, e) => { const a = l(e), b = r(e); numOp(a, b); return a * b; },
    '/': (l, r, e) => { const a = l(e), b = r(e); numOp(a, b); return a / b; },
    '%': (l, r, e) => { const a = l(e), b = r(e); numOp(a, b); return a % b; },
  })();
  const add = bin(mul, {
    '+': (l, r, e) => { const a = l(e), b = r(e); if (typeof a === 'string' && typeof b === 'string') return a + b; numOp(a, b); return a + b; },
    '-': (l, r, e) => { const a = l(e), b = r(e); numOp(a, b); return a - b; },
  });
  const rel = bin(add, {
    '<': (l, r, e) => { const a = l(e), b = r(e); cmpKind(a, b); return a < b; },
    '<=': (l, r, e) => { const a = l(e), b = r(e); cmpKind(a, b); return a <= b; },
    '>': (l, r, e) => { const a = l(e), b = r(e); cmpKind(a, b); return a > b; },
    '>=': (l, r, e) => { const a = l(e), b = r(e); cmpKind(a, b); return a >= b; },
  });
  const equality = bin(rel, {
    '==': (l, r, e) => eq(l(e), r(e)), '===': (l, r, e) => eq(l(e), r(e)),
    '!=': (l, r, e) => !eq(l(e), r(e)), '!==': (l, r, e) => !eq(l(e), r(e)),
  });
  const and = bin(equality, { '&&': (l, r, e) => { const a = l(e); bool(a); if (!a) return false; const b = r(e); bool(b); return b; } });
  const or = bin(and, { '||': (l, r, e) => { const a = l(e); bool(a); if (a) return true; const b = r(e); bool(b); return b; } });
  function unary() {
    if (isOp('!')) { p++; const x = unary(); return (e) => { const v = x(e); bool(v); return !v; }; }
    if (isOp('-')) { p++; const x = unary(); return (e) => { const v = x(e); numOp(v, 0); return -v; }; }
    return postfix();
  }
  function postfix() {
    let x = primary();
    while (isOp('.')) {
      p++; const name = toks[p++].v;
      const base = x;
      if (isOp('(')) {
        p++; const args = [];
        while (!isOp(')')) { args.push(ternary()); if (isOp(',')) p++; }
        eat(')');
        x = (e) => { const o = base(e); if (!(o instanceof Snap) || typeof o[name] !== 'function') fail(`no method ${name}`); return o[name](...args.map((a) => a(e))); };
      } else {
        x = (e) => { const o = base(e); if (name === 'length' && typeof o === 'string') return o.length; if (o && typeof o === 'object' && !(o instanceof Snap) && name in o) return o[name]; return fail(`no property ${name}`); };
      }
    }
    return x;
  }
  function primary() {
    const t = toks[p++];
    if (t.t === 'lit') return () => t.v;
    if (t.t === 'op' && t.v === '(') { const x = ternary(); eat(')'); return x; }
    if (t.t === 'op' && t.v === '[') { const items = []; while (!isOp(']')) { items.push(ternary()); if (isOp(',')) p++; } eat(']'); return (e) => items.map((i) => i(e)); }
    if (t.t === 'id') {
      if (t.v === 'true') return () => true;
      if (t.v === 'false') return () => false;
      if (t.v === 'null') return () => null;
      return (e) => { if (!(t.v in e)) fail(`unbound ${t.v}`); return e[t.v]; };
    }
    throw new Error(`parse ${t.v}`);
  }
  const f = ternary();
  if (p !== toks.length) throw new Error(`trailing tokens in ${src.slice(0, 80)}`);
  return f;
}
const cache = new Map();
const evalRule = (src, env) => {
  if (typeof src === 'boolean') return src;
  let f = cache.get(src);
  if (!f) cache.set(src, (f = parse(src)));
  try { const v = f(env); return v === true; } catch (e) { if (e instanceof RuleError) return false; throw e; }
};

// ---- 쓰기·읽기 시뮬레이션
const clone = (o) => JSON.parse(JSON.stringify(o));
function applyUpdate(root, updates) {
  const out = clone(root);
  for (const [path, v] of Object.entries(updates)) {
    const segs = path.split('/');
    let n = out;
    for (const s of segs.slice(0, -1)) { if (n[s] === null || typeof n[s] !== 'object') n[s] = {}; n = n[s]; }
    if (v === null) delete n[segs.at(-1)]; else n[segs.at(-1)] = clone(v);
  }
  const prune = (o) => { for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object') { prune(v); if (!Object.keys(v).length) delete o[k]; } } };
  prune(out);
  return out;
}
const childRule = (node, seg) => {
  if (Object.hasOwn(node, seg) && !seg.startsWith('.') && typeof node[seg] === 'object') return { node: node[seg], wild: null };
  const w = Object.keys(node).find((k) => k.startsWith('$'));
  return w ? { node: node[w], wild: w } : null;
};
function chainOf(rules, segs) {
  let node = rules.rules, vars = {};
  const chain = [{ node, len: 0, vars }];
  for (let i = 0; i < segs.length; i++) {
    const c = childRule(node, segs[i]);
    if (!c) break;
    node = c.node; vars = c.wild ? { ...vars, [c.wild]: segs[i] } : vars;
    chain.push({ node, len: i + 1, vars });
  }
  return chain;
}
const envFor = (auth, now, oldRoot, newRoot, segs, vars) => ({ auth, now, root: new Snap(oldRoot, []), data: new Snap(oldRoot, segs), newData: new Snap(newRoot, segs), ...vars });
function validateTree(node, segs, vars, auth, now, oldRoot, newRoot) {
  const v = new Snap(newRoot, segs).raw;
  if (v === undefined) return true;
  if (node['.validate'] !== undefined && !evalRule(node['.validate'], envFor(auth, now, oldRoot, newRoot, segs, vars))) return false;
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) {
      const c = childRule(node, k);
      if (c && !validateTree(c.node, [...segs, k], c.wild ? { ...vars, [c.wild]: k } : vars, auth, now, oldRoot, newRoot)) return false;
    }
  }
  return true;
}
// 멀티패스 update 한 번: 쓴 자리마다 (조상 .write 중 하나가 참) 이고 (경로의 .validate 와 쓴 하위의 .validate 가 모두 참) 이어야 한다
function canWrite(rules, auth, oldRoot, updates, now) {
  const newRoot = applyUpdate(oldRoot, updates);
  for (const path of Object.keys(updates)) {
    const segs = path.split('/');
    const chain = chainOf(rules, segs);
    const granted = chain.some((c) => c.node['.write'] !== undefined && evalRule(c.node['.write'], envFor(auth, now, oldRoot, newRoot, segs.slice(0, c.len), c.vars)));
    if (!granted) return false;
    for (const c of chain) {
      const s = segs.slice(0, c.len);
      if (c.len < segs.length && c.node['.validate'] !== undefined && new Snap(newRoot, s).exists() && !evalRule(c.node['.validate'], envFor(auth, now, oldRoot, newRoot, s, c.vars))) return false;
    }
    const last = chain.at(-1);
    if (last.len === segs.length && !validateTree(last.node, segs, last.vars, auth, now, oldRoot, newRoot)) return false;
  }
  return true;
}
const canRead = (rules, auth, root, path, now) => {
  const segs = path.split('/');
  return chainOf(rules, segs).some((c) => c.node['.read'] !== undefined && evalRule(c.node['.read'], envFor(auth, now, root, root, segs.slice(0, c.len), c.vars)));
};

// ---- 규칙 묶음: 실제 규칙의 루트는 닫혀 있고 (.read/.write false) christmas 만 붙는다. users 쓰기(탈퇴 삭제)는 이 시험에서만 여는 가짜 칸
const base = () => ({ rules: { '.read': false, '.write': false, users: { $uid: { '.write': "auth != null && auth.uid == $uid" } }, christmas: G.christmasRules() } });
// gen-gate 흉내: auth != null → 승인된 사람(또는 관리자)
const gated = (r) => JSON.parse(JSON.stringify(r).split('auth != null').join("(auth != null && (root.child('admins/' + auth.uid).val() === true || root.child('approved/' + auth.uid).val() === true))"));
const RULES = base();
const GATED = gated(RULES);

// ---------------------------------------------------------------- 고정 데이터와 쓰기 만들기
const S = G.CHRISTMAS_RULE_SEASONS[0];
const T = S.startsAt + 5 * 86_400_000;
const ME = { uid: 'me' }, YOU = { uid: 'you' }, ADM = { uid: 'adm' }, NOBODY = { uid: 'ghost' };
const P = (...a) => ['christmas', S.id, ...a].join('/');
const getAt = (root, path) => path.split('/').reduce((v, s) => (v && typeof v === 'object' ? v[s] : undefined), root);
const nz = (v) => v ?? 0;
function world(extra = {}) {
  return {
    admins: { adm: true },
    approved: { me: true, you: true, adm: true },
    users: { me: { nick: 'Tester' }, you: { nick: 'Other' }, ghost: { nick: 'Ghost' } },
    christmas: { [S.id]: { inv: { me: { l: 5, b: 3, r: 1, at: T - 60_000, dm: 'main', dk: 'l' } }, ...extra } },
  };
}
// shared/christmas.ts 의 fishing 훅과 ChristmasMgr.deposit 이 보내는 쓰기와 같은 칸 구성 (increment 는 현재 값으로 풀어 둔다)
const grant = (root, uid, key, now = T) => ({ [P('inv', uid, key)]: nz(getAt(root, P('inv', uid, key))) + 1, [P('inv', uid, 'at')]: now });
function deposit(root, { uid = 'me', map = 'main', key = 'l', n = 2, op = 'op-1', nick = 'Tester', now = T } = {}) {
  const cur = (path) => nz(getAt(root, path));
  const mine = P('contrib', map, uid);
  return {
    [P('inv', uid, key)]: cur(P('inv', uid, key)) - n,
    [P('inv', uid, 'dm')]: map,
    [P('inv', uid, 'dk')]: key,
    [P('tree', map, key)]: cur(P('tree', map, key)) + n,
    [`${mine}/n`]: nick,
    [`${mine}/${key}`]: cur(`${mine}/${key}`) + n,
    [`${mine}/t`]: cur(`${mine}/t`) + n,
    [`${mine}/o`]: op,
    [`${mine}/at`]: now,
  };
}
const ok = (auth, root, upd, now = T, rules = RULES) => canWrite(rules, auth, root, upd, now);
const without = (upd, ...frags) => Object.fromEntries(Object.entries(upd).filter(([k]) => !frags.some((f) => k.includes(f))));

// ---------------------------------------------------------------- 시험
test('해석기 자체 점검: 오류는 거부, 타입 엄격', () => {
  const env = { auth: null, now: 1, root: new Snap({ a: { b: 'x' } }, []) };
  assert.equal(evalRule('auth != null', env), false);
  assert.equal(evalRule('auth != null && auth.uid == \'me\'', { ...env, auth: { uid: 'me' } }), true);
  assert.equal(evalRule("root.child('a/b').val() === 'x'", env), true);
  assert.equal(evalRule("root.child('a/zz').val() + 1 == 1", env), false); // null + 1 은 오류
  assert.equal(evalRule("root.child('a/zz').val() == null", env), true);
  assert.equal(evalRule("root.child('a/zz').val() == 'x'", env), false);
  assert.equal(evalRule('1 < 2 && (true ? 3 % 2 == 1 : false)', env), true);
  assert.equal(evalRule("root.child('missing').exists() ? false : true", env), true);
});

test('시즌·맵·재료 칸이 shared/christmas.ts 와 같다', () => {
  assert.deepEqual(G.CHRISTMAS_RULE_SEASONS.map((s) => ({ id: s.id, startsAt: s.startsAt, endsAt: s.endsAt })), C.CHRISTMAS_SEASONS.map((s) => ({ id: s.id, startsAt: s.startsAt, endsAt: s.endsAt })));
  assert.deepEqual([...G.CHRISTMAS_RULE_MAPS].sort(), [...C.CHRISTMAS_MAP_IDS].sort());
  assert.deepEqual([...G.MATERIAL_KEYS], [...C.MAT_KEYS]);
  assert.equal(S.startsAt, Date.UTC(2026, 11, 1) - 9 * 3600_000); // 12/1 00:00 KST (2026-12-01 저장소 주인 결정: 크리스마스 철과 같은 기간)
  assert.equal(S.endsAt, Date.UTC(2026, 11, 26) - 9 * 3600_000); // 12/25 24:00 KST
  // 규칙 트리가 TS 의 경로 배치와 같은 층에 있다
  for (const p of [C.invPath(S.id, 'me'), C.treePath(S.id, 'main'), C.contribPath(S.id, 'main', 'me')]) {
    const segs = p.split('/');
    assert.equal(chainOf(RULES, segs).at(-1).len, segs.length, p);
  }
});

test('규칙 구조: .write 는 잎 세 곳뿐, 조상 덮어쓰기 없음, 읽기 범위, indexOn', () => {
  const found = [];
  const walk = (n, path) => {
    for (const [k, v] of Object.entries(n)) {
      if (k === '.write' || k === '.read') { found.push([path.join('/'), k]); assert.equal(typeof v, 'string'); assert.equal(v.split('auth != null').length - 1, 1, `${path.join('/')} ${k}`); }
      else if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, [...path, k]);
    }
  };
  walk(G.christmasRules(), []);
  assert.deepEqual(found.sort().map((x) => x.join(' ')), [
    `${S.id}/contrib .read`, `${S.id}/contrib/$map/$uid .write`, `${S.id}/inv/$uid .read`, `${S.id}/inv/$uid .write`, `${S.id}/tree $map`.replace(' $map', '') + ' .read', `${S.id}/tree/$map .write`,
  ].sort());
  assert.deepEqual(G.christmasRules()[S.id].contrib.$map['.indexOn'], ['t']);
  const r = G.christmasRules();
  assert.equal(r['.read'], undefined); assert.equal(r['.write'], undefined);
  assert.equal(r[S.id]['.read'], undefined); assert.equal(r[S.id]['.write'], undefined);
});

test('읽기: 내 재료는 본인·관리자만, 트리·기여는 승인된 사람, 최상위는 아무도 못 읽음', () => {
  const w = world();
  for (const rules of [RULES, GATED]) {
    assert.equal(canRead(rules, ME, w, P('inv', 'me'), T), true);
    assert.equal(canRead(rules, ADM, w, P('inv', 'me'), T), true);
    assert.equal(canRead(rules, YOU, w, P('inv', 'me'), T), false);
    assert.equal(canRead(rules, null, w, P('inv', 'me'), T), false);
    for (const p of [P('tree', 'main'), P('contrib', 'main'), P('contrib', 'main', 'me')]) {
      assert.equal(canRead(rules, YOU, w, p, T), true, p);
      assert.equal(canRead(rules, null, w, p, T), false, p);
    }
    for (const p of ['christmas', `christmas/${S.id}`, P('inv'), P('tree'), P('contrib')]) {
      if (p === P('tree') || p === P('contrib')) continue; // 맵 전체 목록은 승인된 사람에게 열려 있다 (닉네임·합계뿐)
      for (const a of [ME, ADM, YOU]) assert.equal(canRead(rules, a, w, p, T), false, `${a.uid} ${p}`);
    }
  }
  assert.equal(canRead(GATED, NOBODY, w, P('tree', 'main'), T), false, '승인 안 된 사람');
  assert.equal(canRead(GATED, NOBODY, w, P('contrib', 'main'), T), false);
});

test('획득: 정확히 한 칸 +1 · at=now · 간격 2.5초', () => {
  const w = world();
  assert.equal(ok(ME, w, grant(w, 'me', 'b')), true);
  assert.equal(ok(ME, w, grant(w, 'me', 'r')), true);
  assert.equal(ok(ME, world(), grant(world(), 'me', 'l', T)), true);
  // 처음 받는 사람 (보관함이 없음)
  const fresh = { ...world(), christmas: { [S.id]: {} } };
  assert.equal(ok(ME, fresh, grant(fresh, 'me', 'r')), true);
  // +2, 두 칸, 변화 없음, 감소
  assert.equal(ok(ME, w, { ...grant(w, 'me', 'l'), [P('inv', 'me', 'l')]: 7 }), false);
  assert.equal(ok(ME, w, { ...grant(w, 'me', 'l'), [P('inv', 'me', 'b')]: 4 }), false);
  assert.equal(ok(ME, w, { [P('inv', 'me', 'l')]: 5, [P('inv', 'me', 'at')]: T }), false);
  assert.equal(ok(ME, w, { [P('inv', 'me', 'l')]: 4, [P('inv', 'me', 'at')]: T }), false);
  assert.equal(ok(ME, w, { [P('inv', 'me', 'l')]: 6, [P('inv', 'me', 'b')]: 2, [P('inv', 'me', 'at')]: T }), false, '+1 -1');
  // at: now 아님, 안 씀, 간격
  assert.equal(ok(ME, w, { ...grant(w, 'me', 'l'), [P('inv', 'me', 'at')]: T - 5 }), false);
  assert.equal(ok(ME, w, without(grant(w, 'me', 'l'), '/at')), false);
  const gap = (g) => { const ww = world(); ww.christmas[S.id].inv.me.at = T - g; return ok(ME, ww, grant(ww, 'me', 'l')); };
  assert.equal(gap(G.GRANT_MIN_GAP_MS - 1), false);
  assert.equal(gap(G.GRANT_MIN_GAP_MS), true);
  // 표식 바꾸기, 소수, 다른 칸
  assert.equal(ok(ME, w, { ...grant(w, 'me', 'l'), [P('inv', 'me', 'dm')]: 'winter' }), false);
  assert.equal(ok(ME, w, { ...grant(w, 'me', 'l'), [P('inv', 'me', 'dk')]: 'b' }), false);
  assert.equal(ok(ME, w, { ...grant(w, 'me', 'l'), [P('inv', 'me', 'x')]: 1 }), false, '알 수 없는 칸');
  assert.equal(ok(ME, w, { ...grant(w, 'me', 'l'), [P('inv', 'me', 'dm')]: null }), false);
});

test('획득: 시즌 밖·남의 칸·로그인/승인 없음·같은 쓰기에 트리 끼워 넣기 거부', () => {
  const w = world();
  assert.equal(ok(ME, w, grant(w, 'me', 'l', S.startsAt - 1), S.startsAt - 1), false);
  const start = world(); start.christmas[S.id].inv.me.at = S.startsAt - 2500;
  assert.equal(ok(ME, start, grant(start, 'me', 'l', S.startsAt), S.startsAt), true);
  assert.equal(ok(ME, w, grant(w, 'me', 'l', S.endsAt - 1), S.endsAt - 1), true);
  assert.equal(ok(ME, w, grant(w, 'me', 'l', S.endsAt), S.endsAt), false);
  assert.equal(ok(YOU, w, grant(w, 'me', 'l')), false);
  assert.equal(ok(null, w, grant(w, 'me', 'l')), false);
  assert.equal(ok(NOBODY, w, grant(w, 'ghost', 'l'), T, RULES), true);
  assert.equal(ok(NOBODY, w, grant(w, 'ghost', 'l'), T, GATED), false, '승인 안 된 계정');
  assert.equal(ok(ME, w, grant(w, 'me', 'l'), T, GATED), true);
  assert.equal(ok(ME, w, { ...grant(w, 'me', 'l'), [P('tree', 'main', 'l')]: 1 }), false);
  assert.equal(ok(ME, w, { ...grant(w, 'me', 'l'), [P('contrib', 'main', 'me', 'l')]: 1 }), false);
});

test('넣기: 세 곳이 한 쓰기에서 맞아야 통과', () => {
  const w = world();
  assert.equal(ok(ME, w, deposit(w, {})), true);
  assert.equal(ok(ME, w, deposit(w, { key: 'b', n: 3 })), true);
  assert.equal(ok(ME, w, deposit(w, { key: 'r', n: 1, map: 'winter' })), true);
  assert.equal(ok(ME, w, deposit(w, { map: 'portal-garden' }), T, GATED), true);
  assert.equal(ok(ME, w, deposit(w, { n: 5 })), true, '가진 만큼 전부');
  // 두 번째 넣기 (기여 칸이 이미 있음) + 같은 칸 반복
  const w2 = applyUpdate(w, deposit(w, {}));
  assert.equal(ok(ME, w2, deposit(w2, { op: 'op-2', n: 1 })), true);
  assert.equal(ok(ME, w2, deposit(w2, { op: 'op-2', key: 'b', n: 1 })), true);
  assert.equal(ok(ME, w2, deposit(w2, { op: 'op-1', n: 1 })), false, '직전과 같은 작업 번호 (재시도 이중 반영)');
  assert.equal(ok(ME, w2, deposit(w2, { op: 'op-2', n: 4 })), false, '남은 3개보다 많이');
  // 첫 넣기 뒤 합계·기여가 쌓인다
  assert.equal(getAt(w2, P('tree', 'main', 'l')), 2);
  assert.equal(getAt(w2, P('contrib', 'main', 'me', 't')), 2);
});

test('넣기: 가짜 수량 거부 (0·소수·음수·가진 것보다 많이)', () => {
  const w = world();
  for (const n of [0, -1, 0.5, 6, 1e9]) assert.equal(ok(ME, w, deposit(w, { n })), false, `n=${n}`);
});

test('넣기: 세 곳 중 하나라도 빠지거나 어긋나면 거부', () => {
  const w = world();
  const good = deposit(w, {});
  assert.equal(ok(ME, w, good), true);
  assert.equal(ok(ME, w, without(good, '/tree/')), false, '트리 없이 차감');
  assert.equal(ok(ME, w, without(good, '/contrib/')), false, '기여 없이 차감');
  assert.equal(ok(ME, w, without(good, '/inv/me/l')), false, '차감 없이 트리·기여 증가');
  assert.equal(ok(ME, w, { [P('tree', 'main', 'l')]: 2 }), false, '트리만');
  assert.equal(ok(ME, w, { [P('contrib', 'main', 'me', 'l')]: 2, [P('contrib', 'main', 'me', 't')]: 2, [P('contrib', 'main', 'me', 'n')]: 'Tester', [P('contrib', 'main', 'me', 'o')]: 'x', [P('contrib', 'main', 'me', 'at')]: T }), false, '기여만');
  assert.equal(ok(ME, w, { [P('inv', 'me', 'l')]: 3 }), false, '차감만');
  assert.equal(ok(ME, w, { ...good, [P('tree', 'main', 'l')]: 3 }), false, '트리 과다');
  assert.equal(ok(ME, w, { ...good, [P('tree', 'main', 'l')]: 1 }), false, '트리 부족');
  assert.equal(ok(ME, w, { ...good, [P('contrib', 'main', 'me', 'l')]: 3 }), false, '기여 칸 과다');
  assert.equal(ok(ME, w, { ...good, [P('contrib', 'main', 'me', 't')]: 3 }), false, 't 합 불일치');
  assert.equal(ok(ME, w, { ...good, [P('contrib', 'main', 'me', 't')]: 1 }), false);
  assert.equal(ok(ME, w, { ...good, [P('inv', 'me', 'l')]: 2 }), false, '차감이 더 큼');
  // 기여를 두 배로 부풀리기
  assert.equal(ok(ME, w, { ...good, [P('contrib', 'main', 'me', 'l')]: 4, [P('contrib', 'main', 'me', 't')]: 4 }), false);
});

test('넣기: 닉네임·작업 번호·시각', () => {
  const w = world();
  assert.equal(ok(ME, w, deposit(w, { nick: 'Boss' })), false, '남의/가짜 닉네임');
  assert.equal(ok(ME, w, { ...deposit(w, {}), [P('contrib', 'main', 'me', 'n')]: 5 }), false);
  assert.equal(ok(ME, w, deposit(w, { now: T - 1 })), false, 'at != now');
  assert.equal(ok(ME, w, without(deposit(w, {}), '/at')), false);
  assert.equal(ok(ME, w, deposit(w, { op: 'x'.repeat(G.OP_MAX_LEN) })), true);
  assert.equal(ok(ME, w, deposit(w, { op: 'x'.repeat(G.OP_MAX_LEN + 1) })), false);
  assert.equal(ok(ME, w, deposit(w, { op: '' })), false);
  assert.equal(ok(ME, w, without(deposit(w, {}), '/o')), false);
  const ww = world(); ww.users.me.nick = 'Renamed';
  assert.equal(ok(ME, ww, deposit(ww, { nick: 'Renamed' })), true);
  assert.equal(ok(ME, ww, deposit(ww, { nick: 'Tester' })), false);
});

test('넣기: 다른 맵·여러 맵·여러 재료·다른 사람 칸으로 번지는 쓰기 거부', () => {
  const w = world();
  const good = deposit(w, {});
  // 한 번의 차감으로 두 맵 트리를 채우기 (+ 두 맵 기여)
  const twoTrees = { ...good, [P('tree', 'winter', 'l')]: 2 };
  assert.equal(ok(ME, w, twoTrees), false);
  const twoContribs = { ...good, ...Object.fromEntries(Object.entries(deposit(w, { map: 'winter' })).filter(([k]) => k.includes('/contrib/'))) };
  assert.equal(ok(ME, w, twoContribs), false);
  // 차감은 main 인데 트리·기여는 다른 맵
  const dmMain = { ...deposit(w, { map: 'winter' }), [P('inv', 'me', 'dm')]: 'main' };
  assert.equal(ok(ME, w, dmMain), false, 'dm 이 다른 맵을 가리킴');
  const swapped = { ...without(good, '/tree/'), [P('tree', 'winter', 'l')]: 2 };
  assert.equal(ok(ME, w, swapped), false, '트리만 다른 맵');
  // dk 와 다른 재료 칸을 같이 건드리기
  assert.equal(ok(ME, w, { ...good, [P('tree', 'main', 'b')]: 1 }), false);
  assert.equal(ok(ME, w, { ...good, [P('inv', 'me', 'b')]: 2 }), false, '두 재료 차감');
  assert.equal(ok(ME, w, { ...good, [P('inv', 'me', 'b')]: 4 }), false, '차감하며 다른 재료 늘리기');
  assert.equal(ok(ME, w, { ...good, [P('contrib', 'main', 'me', 'b')]: 1 }), false);
  assert.equal(ok(ME, w, { ...good, [P('inv', 'me', 'dk')]: 'b' }), false, 'dk 와 실제 칸 불일치');
  // 칸을 바꿔 b 로 넣기: 정상
  assert.equal(ok(ME, w, deposit(w, { key: 'b', n: 1 })), true);
  // 맵 모양: 알 수 없는 맵, 알 수 없는 칸
  assert.equal(ok(ME, w, deposit(w, { map: 'evil' })), false);
  assert.equal(ok(ME, w, { ...good, [P('tree', 'main', 'x')]: 1 }), false);
  assert.equal(ok(ME, w, { ...good, [P('contrib', 'main', 'me', 'x')]: 1 }), false);
  // 남의 기여 칸·남의 보관함
  assert.equal(ok(ME, w, { ...good, [P('contrib', 'main', 'you', 'l')]: 2, [P('contrib', 'main', 'you', 't')]: 2, [P('contrib', 'main', 'you', 'n')]: 'Other', [P('contrib', 'main', 'you', 'o')]: 'z', [P('contrib', 'main', 'you', 'at')]: T }), false);
  assert.equal(ok(YOU, w, deposit(w, { uid: 'me' })), false, '남의 보관함 차감');
  assert.equal(ok(YOU, w, deposit(w, { uid: 'you' })), false, '보관함 없음');
  // 이미 반영된 같은 차감은 다시 쓸 수 없다 (같은 쓰기를 다시 보내면 직전과 같은 작업 번호)
  const after = applyUpdate(w, good);
  assert.equal(ok(ME, after, good), false);
});

test('넣기: 시즌 밖과 승인 없음', () => {
  const w = world();
  const late = deposit(w, { now: S.endsAt });
  assert.equal(ok(ME, w, late, S.endsAt), false);
  const early = deposit(w, { now: S.startsAt - 1 });
  assert.equal(ok(ME, w, early, S.startsAt - 1), false);
  assert.equal(ok(ME, w, deposit(w, {}), S.endsAt - 1), false, '쓴 at 과 now 불일치');
  assert.equal(ok(ME, w, deposit(w, { now: S.endsAt - 1 }), S.endsAt - 1), true);
  const w3 = world(); w3.approved = {};
  assert.equal(ok(ME, w3, deposit(w3, {}), T, GATED), false);
  assert.equal(ok(ME, w3, deposit(w3, {}), T, RULES), true, '게이트 없는 규칙 자체는 통과: 승인은 gen-gate 몫');
});

test('삭제: 트리 합계는 보존, 일반 사용자는 못 지움 · 개인 기록은 시즌 후/탈퇴 때만', () => {
  const w = applyUpdate(world(), deposit(world(), {}));
  // 트리
  assert.equal(ok(ME, w, { [P('tree', 'main')]: null }), false);
  assert.equal(ok(ME, w, { [P('tree', 'main', 'l')]: null }), false);
  assert.equal(ok(ME, w, { [P('tree')]: null }), false);
  assert.equal(ok(ME, w, { [P('tree', 'main', 'l')]: 0 }), false);
  assert.equal(ok(ME, w, { [P('tree', 'main', 'l')]: 99 }), false);
  assert.equal(ok(ADM, w, { [P('tree', 'main')]: null }), true);
  // 시즌 중 보관함·기여 삭제는 거부 (재료·기록 리셋 금지)
  assert.equal(ok(ME, w, { [P('inv', 'me')]: null }), false);
  assert.equal(ok(ME, w, { [P('contrib', 'main', 'me')]: null }), false);
  assert.equal(ok(ME, w, { [P('inv', 'me', 'l')]: null }), false);
  assert.equal(ok(ME, w, { [P('contrib', 'main', 'me', 't')]: null }), false);
  assert.equal(ok(YOU, w, { [P('inv', 'me')]: null }), false);
  // 탈퇴: 같은 쓰기에서 users/me 가 지워지면 개인 경로 전부 삭제 가능, 트리는 그대로 (클라이언트 auth.withdraw 가 보내는 christmasUserPaths)
  const withdraw = { 'users/me': null, ...Object.fromEntries(C.christmasUserPaths('me').map((p) => [p, null])) };
  assert.equal(ok(ME, w, withdraw), true);
  assert.equal(ok(ME, w, withdraw, T, GATED), true);
  assert.equal(getAt(applyUpdate(w, withdraw), P('tree', 'main', 'l')), 2, '탈퇴해도 트리 합계는 남는다');
  assert.equal(getAt(applyUpdate(w, withdraw), P('contrib', 'main', 'me')), undefined);
  assert.equal(ok(ME, w, { ...withdraw, [P('tree', 'main')]: null }), false, '탈퇴 쓰기에 트리 삭제를 끼워 넣기');
  assert.equal(ok(ME, w, { ...withdraw, [P('inv', 'you')]: null }), false, '남의 보관함');
  assert.equal(ok(YOU, w, withdraw), false, '남이 대신 탈퇴시키기');
  const { 'users/me': _u, ...noProfile } = withdraw;
  assert.equal(ok(ME, w, noProfile), false, '프로필을 안 지우는 삭제');
  // 시즌이 끝나면 본인이 지울 수 있다
  assert.equal(ok(ME, w, noProfile, S.endsAt), true);
  assert.equal(ok(ME, w, { [P('inv', 'me')]: null }, S.endsAt - 1), false);
  assert.equal(ok(YOU, w, noProfile, S.endsAt), false);
  assert.equal(ok(ADM, w, noProfile, T), true);
});

test('관리자: 세 노드를 쓸 수 있지만 모양 검사와 시즌 노드 덮어쓰기 금지는 그대로', () => {
  const w = world();
  assert.equal(ok(ADM, w, { [P('inv', 'me', 'l')]: 50 }), true);
  assert.equal(ok(ADM, w, { [P('inv', 'me', 'l')]: -1 }), false);
  assert.equal(ok(ADM, w, { [P('inv', 'me', 'l')]: 1.5 }), false);
  assert.equal(ok(ADM, w, { [P('inv', 'me', 'dm')]: 'nowhere' }), false);
  assert.equal(ok(ADM, w, { [P('tree', 'nowhere', 'l')]: 1 }), false);
  assert.equal(ok(ADM, w, { [P('tree', 'main', 'l')]: 10 }), true);
  assert.equal(ok(ADM, w, { [P('contrib', 'main', 'me', 'n')]: 'x' }), false, '필수 칸 부족');
  // 최상위·시즌 노드는 관리자도 통째로 쓸 수 없다 (규칙에 .write 를 두지 않음)
  for (const p of ['christmas', `christmas/${S.id}`, P('tree'), P('inv'), P('contrib'), P('contrib', 'main')]) assert.equal(ok(ADM, w, { [p]: null }), false, p);
  assert.equal(ok(ADM, w, { [`christmas/${S.id}`]: { tree: { main: { l: 1 } } } }), false);
  assert.equal(ok(ADM, w, { 'christmas/xmas2099/tree/main/l': 1 }), false, '알 수 없는 시즌');
  assert.equal(ok(ME, w, { 'christmas/xmas2099/inv/me/l': 1, 'christmas/xmas2099/inv/me/at': T }), false);
  assert.equal(ok(ME, w, { [P('other', 'me')]: 1 }), false, '시즌 아래 알 수 없는 노드');
});

test('모양 검사: 기여 기록의 필수 칸·타입·길이', () => {
  const w = world();
  const dep = deposit(w, {});
  assert.equal(ok(ME, w, dep), true);
  assert.equal(ok(ME, w, { ...dep, [P('contrib', 'main', 'me', 'n')]: 'x'.repeat(G.OP_MAX_LEN) }), false, '닉네임 불일치');
  assert.equal(ok(ME, w, { ...dep, [P('inv', 'me', 'at')]: T }), false, '넣기에서 inv.at 변경');
  assert.equal(ok(ME, w, { ...dep, [P('inv', 'me', 'dm')]: 7 }), false);
  assert.equal(ok(ME, w, { ...dep, [P('contrib', 'main', 'me', 'at')]: 'now' }), false);
});
