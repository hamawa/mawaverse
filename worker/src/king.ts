// 강태공: 낚시 누적 1등 한 명 (2026-12-23, v107. 설계는 src/shared/fishtitle.ts).
//  - 밤 12시(한국 시각)가 지나면 모두의 도감(fish/book)을 한 번 읽어 마릿수를 세고, 1등의 보관함에 강태공을 넣는다. 1등이 바뀌었으면 전 사람의 것은 내린다.
//    누가 1등인지는 fish/king 에 적는다 (화면이 구독한다).
//  - 예약 실행은 5분마다 돌지만 0시대에만 본다 (그 밖에는 DB 를 읽지 않는다). 오늘 이미 셌으면 다시 세지 않고, 실패했으면 다음 5분에 다시 한다.
//  - 전 사람의 보관함 값은 지우지 않고 false 로 내린다: 지우면 예전에 그 칭호를 산 사람의 화면이 "값은 냈는데 등록이 안 된 구매"로 보고 다시 넣을 수 있다 (src/shared/shop.ts shouldDeliver).
// 기록(콘솔)에는 아무것도 찍지 않는다 (uid·마릿수가 남지 않게).
import { KING_PATH, KING_TITLE_ID, bookTotal, kingOf } from '../../src/shared/fishtitle';
import { kstParts } from '../../src/shared/hours';
import { SERVER_TIME } from './rtdb';
import type { Db } from './rtdb';

/** 밤 12시부터 이만큼(분) 사이에만 센다. 5분마다 도니 열두 번의 기회가 있다 */
export const KING_WINDOW_MIN = 60;
/** 1등을 고를 때 위에서부터 몇 사람까지 볼지 (탈퇴·승인 취소·차단된 사람은 건너뛴다) */
const LOOK = 5;

/** skip: 셀 때가 아니다 · none: 줄 사람이 없다 · same: 1등이 그대로다 · new: 1등이 정해졌거나 바뀌었다. force: 시각을 보지 않고 센다 (배포하고 처음 한 번) */
export async function crownKing(db: Db, clock: () => number, force = false): Promise<'skip' | 'none' | 'same' | 'new'> {
  const { day, min } = kstParts(clock());
  if (!force && min >= KING_WINDOW_MIN) return 'skip';
  const cur = kingOf(await db.get(KING_PATH));
  if (!force && cur?.d === day) return 'skip';

  const books = (await db.get('fish/book')) as Record<string, unknown> | null;
  const rows = Object.entries(books || {})
    .map(([u, book]) => ({ u, c: bookTotal(book) }))
    .filter((r) => r.c > 0)
    .sort((a, b) => b.c - a.c || Number(b.u === cur?.u) - Number(a.u === cur?.u)); // 마릿수가 같으면 지금 1등이 지킨다
  let top: { u: string; c: number } | null = null;
  for (const r of rows.slice(0, LOOK)) {
    if (await playing(db, r.u)) { top = r; break; }
  }
  if (!top) return 'none';

  const upd: Record<string, unknown> = {
    [KING_PATH]: { u: top.u, c: top.c, d: day, at: SERVER_TIME },
    [`users/${top.u}/own/${KING_TITLE_ID}`]: true,
  };
  if (cur && cur.u !== top.u) {
    const [nick, worn] = await Promise.all([db.get(`users/${cur.u}/nick`), db.get(`users/${cur.u}/eq/tt`)]);
    if (typeof nick === 'string') { // 탈퇴한 사람이면 건드리지 않는다 (지워진 프로필이 반쪽으로 되살아난다)
      upd[`users/${cur.u}/own/${KING_TITLE_ID}`] = false;
      if (worn === KING_TITLE_ID) {
        upd[`users/${cur.u}/eq/tt`] = null;
        upd[`players/${cur.u}/tt`] = null;
      }
    }
  }
  await db.update(upd);
  return cur?.u === top.u ? 'same' : 'new';
}

/** 지금 게임을 할 수 있는 사람인가: 승인됐거나 관리자이고, 차단되지 않았다 */
export async function playing(db: Db, uid: string): Promise<boolean> {
  const [ok, ban] = await Promise.all([db.get(`approved/${uid}`), db.get(`bans/${uid}`)]);
  return ban === null && (ok === true || (await db.get(`admins/${uid}`)) === true);
}
