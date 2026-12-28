// Realtime Database 를 관리자 권한으로 읽고 쓴다 (REST). 관리자 권한은 보안 규칙을 거치지 않으므로, 검사는 부르는 쪽(액션)이 한다.
//
// 요청 하나하나가 Firebase 다운로드 한도(월 10GB)에 든다(연결을 여는 비용 포함). 그래서
//   · 읽기는 꼭 필요한 것만, 가능한 한 좁은 경로로.
//   · 여러 경로를 고칠 때는 update() 한 번으로 (원자적이기도 하다).
//
// 동시에 온 요청: "읽고 → 계산하고 → 쓰는" 사이에 값이 바뀌면 안 되는 곳(코인 등)은 cas() 를 쓴다.
// 읽을 때 받은 표(ETag)와 지금 값의 표가 같을 때만 쓰기가 되고, 다르면 다시 읽어서 되풀이한다 (SDK 의 트랜잭션과 같은 방식).
// 조건부 쓰기는 한 경로에만 된다(REST 의 PUT·DELETE). 여러 경로를 조건부로 한 번에 고치는 방법은 없다:
// 값이 걸린 경로 하나를 cas() 로 먼저 확정하고, 나머지는 그 뒤에 update() 로 적는다.
import { reach } from './env';
import type { Conf, Fetcher } from './env';

export class DbError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** 서버가 채우는 값 */
export const SERVER_TIME = { '.sv': 'timestamp' } as const;
export const increment = (n: number) => ({ '.sv': { increment: n } });

export type CasStep<T> = { value: unknown; result: T } | { abort: T };

export interface Db {
  /** 한 경로 읽기. shallow 면 자식의 열쇠만 받는다(값은 true). by: 자식 가운데 그 칸의 값이 같은 것만 받는다 ([칸, 값]. 규칙에 그 칸의 .indexOn 이 있어야 한다) */
  get(path: string, opt?: { shallow?: boolean; by?: [child: string, value: string] }): Promise<unknown>;
  /** 한 경로를 표(ETag)와 함께 읽기 */
  read(path: string): Promise<{ value: unknown; etag: string }>;
  /** 한 경로 덮어쓰기 (null 이면 지운다) */
  put(path: string, value: unknown): Promise<void>;
  /** 읽을 때의 표와 같을 때만 덮어쓰기. 그 사이에 바뀌었으면 false */
  putIf(path: string, value: unknown, etag: string): Promise<boolean>;
  /** 여러 경로를 한 번에 고친다 (전부 되거나 전부 안 된다). 열쇠가 경로, 값이 null 이면 지운다 */
  update(updates: Record<string, unknown>): Promise<void>;
  /** 읽고 → 계산하고 → 그대로일 때만 쓰기. 바뀌었으면 처음부터 다시 (tries 번까지) */
  cas<T>(path: string, step: (current: unknown) => CasStep<T>, tries?: number): Promise<{ committed: boolean; result: T }>;
  /** 이 요청에서 DB 에 보낸 요청 수 (진단용) */
  stats: { reads: number; writes: number };
}

// Firebase 열쇠에 못 쓰는 글자. 사용자 입력이 경로에 섞여 다른 곳을 가리키지 못하게 막는다
const BAD_KEY = /[.#$\[\]\u0000-\u001f\u007f]/;

export function checkPath(path: string): string[] {
  const segs = path.split('/');
  if (!path || segs.some((s) => !s || s.length > 768 || BAD_KEY.test(s))) throw new DbError('DB 경로가 잘못됐습니다', 400);
  return segs;
}

const top = (path: string) => path.split('/')[0];

export function makeDb(conf: Conf, token: () => Promise<string>, fetcher: Fetcher): Db {
  const stats = { reads: 0, writes: 0 };
  const at = (path: string | null, params: Record<string, string> = {}): string => {
    const u = new URL(`${conf.dbBase}/${path === null ? '' : checkPath(path).map(encodeURIComponent).join('/')}.json`);
    if (conf.ns) u.searchParams.set('ns', conf.ns);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    return u.toString();
  };
  const auth = async (extra: Record<string, string> = {}): Promise<Record<string, string>> => ({ Authorization: `Bearer ${await token()}`, ...extra });
  // 오류 글에는 경로의 맨 앞 마디만 넣는다 (uid 가 기록에 남지 않게)
  const fail = (what: string, path: string, r: Response): never => { throw new DbError(`${what} (${top(path)}): HTTP ${r.status}`, r.status); };

  const db: Db = {
    stats,
    async get(path, opt = {}) {
      stats.reads++;
      const r = await reach(fetcher, `DB 읽기 실패 (${top(path)})`, at(path, opt.by ? { orderBy: JSON.stringify(opt.by[0]), equalTo: JSON.stringify(opt.by[1]) } : opt.shallow ? { shallow: 'true' } : {}), { headers: await auth() });
      if (!r.ok) fail('DB 읽기 실패', path, r);
      return r.json();
    },
    async read(path) {
      stats.reads++;
      const r = await reach(fetcher, `DB 읽기 실패 (${top(path)})`, at(path), { headers: await auth({ 'X-Firebase-ETag': 'true' }) });
      if (!r.ok) fail('DB 읽기 실패', path, r);
      const etag = r.headers.get('etag');
      if (!etag) throw new DbError(`DB 읽기 실패 (${top(path)}): 표(ETag)가 없습니다`, 502);
      return { value: await r.json(), etag };
    },
    async put(path, value) {
      stats.writes++;
      const r = await reach(fetcher, `DB 쓰기 실패 (${top(path)})`, at(path, { print: 'silent' }), { method: 'PUT', headers: await auth({ 'Content-Type': 'application/json' }), body: JSON.stringify(value ?? null) });
      if (!r.ok) fail('DB 쓰기 실패', path, r);
    },
    async putIf(path, value, etag) {
      stats.writes++;
      // 조건부 쓰기에는 print=silent 를 붙이면 안 된다 (Firebase 가 400 으로 거절한다: 에뮬레이터에서 확인)
      const r = await reach(fetcher, `DB 쓰기 실패 (${top(path)})`, at(path), { method: 'PUT', headers: await auth({ 'Content-Type': 'application/json', 'if-match': etag }), body: JSON.stringify(value ?? null) });
      if (r.status === 412) return false;
      if (!r.ok) fail('DB 쓰기 실패', path, r);
      return true;
    },
    async update(updates) {
      const keys = Object.keys(updates);
      if (!keys.length) return;
      for (const k of keys) checkPath(k);
      stats.writes++;
      const r = await reach(fetcher, `DB 쓰기 실패 (${top(keys[0])})`, at(null, { print: 'silent' }), { method: 'PATCH', headers: await auth({ 'Content-Type': 'application/json' }), body: JSON.stringify(updates) });
      if (!r.ok) fail('DB 쓰기 실패', keys[0], r);
    },
    async cas(path, step, tries = 5) {
      for (let i = 0; i < tries; i++) {
        const { value, etag } = await db.read(path);
        const next = step(value);
        if ('abort' in next) return { committed: false, result: next.abort };
        if (await db.putIf(path, next.value, etag)) return { committed: true, result: next.result };
        // 누가 먼저 고쳤다: 잠깐 쉬고 다시 (한꺼번에 몰린 요청이 또 부딪히지 않게 쉬는 시간을 흩는다)
        await new Promise((res) => setTimeout(res, 15 + Math.floor(Math.random() * 40 * (i + 1))));
      }
      throw new DbError(`DB 쓰기 실패 (${top(path)}): 동시에 온 요청이 많습니다`, 409);
    },
  };
  return db;
}
