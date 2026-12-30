// 진짜 게임 클래스(src/game/world.ts World)를 Node 에서 돌리는 받침 (2026-12-22, v104). 시험 파일이 아니다: tests/stay.test.mjs 가 불러 쓴다.
// Firebase 는 메모리 안의 작은 데이터베이스로 바꾼다: 여러 World 를 붙이면 서로의 쓰기를 구독으로 받는다 (밀치기·끌기처럼 두 화면이 주고받는 일을 실제 코드로 본다).
// 규칙은 하나만 흉내 낸다: 남이 잡은 자리(occ)에 들어가는 쓰기는 통째로 거부된다. 그 밖의 규칙은 tests/rules-gate.test.mjs(에뮬레이터)가 본다
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// ---- 메모리 데이터베이스 ----
export const DB = { data: {}, writes: [], reads: [], deny: new Set(), subs: new Set(), seq: 0, ordered: false }; // reads: 한 번 읽기(get)로 받은 경로 · deny: 읽기를 거부할 경로
const parts = (p) => String(p || '').split('/').filter(Boolean);
const at = (root, p) => parts(p).reduce((v, k) => (v && typeof v === 'object' ? v[k] : undefined), root) ?? null;
const clean = (v) => { // null 인 칸과 빈 묶음은 없는 것이다
  if (v === null || v === undefined) return undefined;
  if (typeof v !== 'object') return v;
  if (v['.sv'] === 'timestamp') return Date.now();
  const out = {};
  for (const [k, x] of Object.entries(v)) { const c = clean(x); if (c !== undefined) out[k] = c; }
  return Object.keys(out).length ? out : undefined;
};
const put = (p, v) => {
  const ks = parts(p), last = ks.pop();
  let o = DB.data;
  const trail = [];
  for (const k of ks) { trail.push([o, k]); o = o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {}; }
  const inc = v && typeof v === 'object' && '.inc' in v ? (Number(o[last]) || 0) + v['.inc'] : clean(v);
  if (inc === undefined) delete o[last]; else o[last] = inc;
  for (const [po, k] of trail.reverse()) if (po[k] && !Object.keys(po[k]).length) delete po[k];
};
const snap = (path, v) => ({ key: parts(path).pop() ?? null, ref: { path }, val: () => (v === undefined ? null : structuredClone(v)), exists: () => v !== null && v !== undefined, forEach(fn) { for (const [k, x] of Object.entries(v || {})) fn(snap(`${path}/${k}`, x)); } });
const fire = (before) => {
  for (const s of [...DB.subs]) {
    const a = at(before, s.path), b = at(DB.data, s.path);
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    if (s.kind === 'value') { s.cb(snap(s.path, b)); continue; }
    const ka = a && typeof a === 'object' ? a : {}, kb = b && typeof b === 'object' ? b : {};
    if (s.kind === 'added') for (const k of Object.keys(kb)) if (!(k in ka)) s.cb(snap(`${s.path}/${k}`, kb[k]));
    if (s.kind === 'changed') for (const k of Object.keys(kb)) if (k in ka && JSON.stringify(ka[k]) !== JSON.stringify(kb[k])) s.cb(snap(`${s.path}/${k}`, kb[k]));
    if (s.kind === 'removed') for (const k of Object.keys(ka)) if (!(k in kb)) s.cb(snap(`${s.path}/${k}`, ka[k]));
  }
};
// DB.ordered: 진짜 서버처럼 쓰기마다 모두에게 소식을 다 돌린 뒤에 다음 쓰기를 받는다 (2026-12-30). 끄면(기본) 소식을 받다가 낸 쓰기가 그 자리에서 먼저 돌아서,
// 뒤에 있는 구독은 지나간 순간(밀치기가 적혔다 지워진 것 등)을 못 본다. 남의 화면이 그 순간을 봐야 하는 시험에서 켠다
let turn = Promise.resolve();
const write = (fields) => { if (!DB.ordered) return apply(fields); const p = turn.then(() => apply(fields)); turn = p.catch(() => {}); return p; };
const apply = async (fields) => {
  for (const [p, v] of Object.entries(fields)) { const m = /^occ\/(.+)$/.exec(p); if (m && v !== null && at(DB.data, p) !== null && at(DB.data, p) !== v) throw new Error('PERMISSION_DENIED'); }
  DB.writes.push(fields);
  const before = structuredClone(DB.data);
  for (const [p, v] of Object.entries(fields)) put(p, v);
  fire(before);
};
const listen = (kind, r, cb) => {
  const s = { kind, path: r.path, cb };
  DB.subs.add(s);
  const v = r.path === '.info/connected' ? true : r.path === '.info/serverTimeOffset' ? 0 : at(DB.data, r.path);
  if (kind === 'value') cb(snap(r.path, v));
  if (kind === 'added' && v && typeof v === 'object') for (const [k, x] of Object.entries(v)) cb(snap(`${r.path}/${k}`, x));
  return () => DB.subs.delete(s);
};
const mk = (path) => ({ path, key: parts(path).pop() ?? null });
globalThis.__rtdb = {
  ref: (_db, path = '') => mk(path), query: (r) => r, push: (r) => mk(`${r.path}/k${String(++DB.seq).padStart(6, '0')}`),
  set: (r, v) => write({ [r.path]: v }), remove: (r) => write({ [r.path]: null }),
  update: (r, v) => write(Object.fromEntries(Object.entries(v).map(([k, x]) => [r.path ? `${r.path}/${k}` : k, x]))),
  get: async (r) => { DB.reads.push(r.path); if (DB.deny.has(r.path)) throw new Error('PERMISSION_DENIED'); return snap(r.path, at(DB.data, r.path)); },
  runTransaction: async (r, fn) => { const next = fn(structuredClone(at(DB.data, r.path))); if (next === undefined) return { committed: false }; await write({ [r.path]: next }); return { committed: true }; },
  onValue: (r, cb) => listen('value', r, cb), onChildAdded: (r, cb) => listen('added', r, cb), onChildChanged: (r, cb) => listen('changed', r, cb), onChildRemoved: (r, cb) => listen('removed', r, cb),
  onDisconnect: () => ({ remove: async () => {}, set: async () => {}, update: async () => {}, cancel: async () => {} }),
  serverTimestamp: () => ({ '.sv': 'timestamp' }), increment: (n) => ({ '.inc': n }),
  orderByChild: () => 0, orderByKey: () => 0, equalTo: () => 0, startAt: () => 0, endAt: () => 0, endBefore: () => 0, limitToFirst: () => 0, limitToLast: () => 0, getDatabase: () => ({}), connectDatabaseEmulator: () => {},
};

// ---- 브라우저 흉내 (그리는 것은 없다) ----
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const later = (f, ms) => { const t = setTimeout(f, ms); t.unref?.(); return t; }; // 남은 타이머가 시험을 붙잡지 않게
globalThis.window = { addEventListener() {}, removeEventListener() {}, setInterval: () => 0, clearInterval() {}, setTimeout: later, clearTimeout, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, location: { reload() {} } };
globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelector: () => null };

const NAMES = Object.keys(globalThis.__rtdb);
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'firebase/database') return { url: 'stub:rtdb', shortCircuit: true };
    if (spec.startsWith('firebase/')) return { url: 'stub:other', shortCircuit: true };
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) { try { return next(`${spec}.ts`, ctx); } catch { return next(`${spec}/index.ts`, ctx); } }
      throw e;
    }
  },
  load(url, ctx, next) {
    if (url === 'stub:rtdb') return { format: 'module', shortCircuit: true, source: NAMES.map((n) => `export const ${n} = globalThis.__rtdb.${n};`).join('\n') };
    if (url === 'stub:other') return { format: 'module', shortCircuit: true, source: `${['initializeApp', 'getAuth', 'connectAuthEmulator', 'createUserWithEmailAndPassword', 'signInWithEmailAndPassword', 'signOut', 'onAuthStateChanged', 'updatePassword', 'reauthenticateWithCredential', 'deleteUser'].map((n) => `export const ${n} = () => ({});`).join('')} export const EmailAuthProvider = {};` };
    if (!url.startsWith('file:')) return next(url, ctx);
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (url.endsWith('.json')) return { format: 'module', shortCircuit: true, source: `export default ${readFileSync(fileURLToPath(url), 'utf8')}` };
    if (!url.endsWith('.ts')) return next(url, ctx);
    const src = stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }).replace(/import\.meta\.env/g, '({ DEV: false, PROD: true, VITE_FIREBASE_DATABASE_URL: "https://x", VITE_FIREBASE_API_KEY: "x" })');
    return { format: 'module', source: src, shortCircuit: true };
  },
});

const { World } = await import('../src/game/world.ts');
const M = await import('../src/game/map.ts');
export const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); }; // 이어지는 쓰기와 구독이 다 돌 때까지
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 풀밭 맵 하나: seats = [[x, y, 오브젝트, 방향]]
export function field(seats = [], w = 14, h = 9) {
  const m = M.emptyMap('t-field', '시험 풀밭', w, h);
  m.ground.fill(M.G.GRASS); m.objects.fill(0); m.zones = []; m.spawn = { x: 1, y: 7 };
  for (const [x, y, o, d] of seats) { m.objects[y * w + x] = o; if (d) (m.dirs ||= {})[y * w + x] = d; }
  return m;
}
export function reset() { DB.ordered = false; DB.data = {}; DB.writes.length = 0; DB.reads.length = 0; DB.deny.clear(); DB.subs.clear(); store.clear(); }
// 한 사람이 (x, y) 에 dir 을 보고 들어온다. 화면 갱신은 없다: 걸음은 "뒤쪽 탭"의 길로 바로 끝난다 (world.finishMove)
export async function enter(uid, map, x, y, dir = 0, { own = {}, eq = {}, wallet = {}, sit = false, more = {} } = {}) { // more: 프로필의 그 밖의 칸
  const w = new World(null, uid, { nick: uid, avatar: 'm01', id: uid, own, eq, ...more }, false);
  w.said = []; w.lines = [];
  w.toast = (t) => { w.said.push(t); }; w.note = (t) => { w.said.push(t); }; w.banner = (t, s) => { w.said.push(`${t} / ${s}`); };
  w.events.on('log', (e) => w.lines.push(e));
  w.hud = { mobile: false, held: false, setEmoteHeld(on) { this.held = on; } };
  w.campfire = { burningAt: () => false }; w.christmas = { blocks: () => false };
  w.map = map; w.mainMap = map; w.mapId = map.id; w.lastTickAt = -1e9;
  Object.assign(w.wallet.wallet, wallet);
  Object.assign(w.me, { x, y, fromX: x, fromY: y, dispX: x, dispY: y, dir });
  if (sit) w.sitAt = { x, y };
  await w.net.join(x, y, dir);
  await settle();
  return w;
}
export const pres = (uid) => at(DB.data, `players/${uid}`); // 서버에 있는 그 사람의 접속 표시
export { World, M };
