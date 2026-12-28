// 생일 파티 (2026-12-28, v113). 설계와 화면 쪽 이야기는 src/shared/birthday.ts 머리말.
//  - openBirthdays: 예약 실행이 밤 12시(한국 시각)가 지나면 하루에 한 번. 오늘이 생일인 사람을 프로필에서 찾아 파티를 열고, 지난 파티와 탈퇴한 사람의 것을 치운다.
//    사람을 찾는 읽기는 bday/md 로 걸러서 그 사람의 프로필만 받는다 (규칙의 users .indexOn). 예약 실행이 0시대를 통째로 놓쳤으면 생일인 사람의 화면이 bdayOpen 을 불러서 연다 (game/birthday.ts)
//  - 촛불은 b 를 조건부 쓰기로 먼저 잡은 요청 하나만 끈다: 선물이 두 번 나가지 않는다.
//  - 촛불을 끄는 순간에 온 축하 글도 빠지지 않는다: 글은 "숨은 곳에 적고 → 촛불을 다시 보고 → 꺼졌으면 모두가 보는 곳에도 적는다", 촛불은 "껐다고 적고 → 숨은 곳을 읽어 옮긴다".
// 기록(콘솔)에는 아무것도 찍지 않는다.
import { BDAY_GIFT, BDAY_LIST, BDAY_PUB, bdayOf, cleanWish, isMd, mdsOn, partiesOf, partyDue, partyKept, partyOf, partyOn } from '../../src/shared/birthday';
import type { Bday, Party } from '../../src/shared/birthday';
import { kstParts } from '../../src/shared/hours';
import { attempt, gain } from './coins';
import { ActionError } from './ctx';
import type { Action, Ctx } from './ctx';
import { playing } from './king';
import { increment } from './rtdb';
import type { Db } from './rtdb';

export const BDAY_HID = 'srv/bday';        // 촛불을 끄기 전의 축하 글 (규칙에 없는 경로: 화면은 읽지 못한다)
export const BDAY_MARK = 'ops/bday/day';   // 마지막으로 찾아본 날
/** 밤 12시부터 이만큼(분) 사이에만 찾는다. 5분마다 도니 열두 번의 기회가 있다 */
export const BDAY_WINDOW_MIN = 60;

const nickOf = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 24) : '');
const party = (n: string, d: number): Record<string, unknown> => ({ n, d, c: 0 });

/** skip: 찾을 때가 아니다 · none: 오늘 생일인 사람이 없다 · open: 파티를 열었다 */
export async function openBirthdays(db: Db, clock: () => number): Promise<'skip' | 'none' | 'open'> {
  const { day, min } = kstParts(clock());
  if (min >= BDAY_WINDOW_MIN || (await db.get(BDAY_MARK)) === day) return 'skip';
  const upd: Record<string, unknown> = { [BDAY_MARK]: day };
  const old = partiesOf(await db.get(BDAY_PUB));
  for (const p of old) if (!partyKept(p, day) || !nickOf(await db.get(`users/${p.uid}/nick`))) upd[`${BDAY_PUB}/${p.uid}`] = upd[`${BDAY_HID}/${p.uid}`] = null;
  const list = (await db.get(BDAY_LIST)) as Record<string, unknown> | null;
  if (list) { // 탈퇴한 사람을 공개한 생일의 목록에서 뺀다 (한 사람씩 읽지 않고 프로필의 열쇠만 한 번에 받는다: 한 번 도는 동안 보낼 수 있는 요청 수가 정해져 있다)
    const alive = ((await db.get('users', { shallow: true })) || {}) as Record<string, unknown>;
    for (const uid of Object.keys(list)) if (!(uid in alive)) upd[`${BDAY_LIST}/${uid}`] = null;
  }
  let n = 0;
  for (const md of mdsOn(day)) {
    const found = (await db.get('users', { by: ['bday/md', md] })) as Record<string, { nick?: unknown; bday?: unknown }> | null;
    for (const [uid, prof] of Object.entries(found || {})) {
      const nick = nickOf(prof?.nick);
      if (!nick || !partyDue(bdayOf(prof.bday), day) || !(await playing(db, uid))) continue;
      upd[`${BDAY_PUB}/${uid}`] = party(nick, day);
      upd[`${BDAY_HID}/${uid}`] = null;
      upd[`users/${uid}/bday/d`] = day;
      n++;
    }
  }
  await db.update(upd);
  return n ? 'open' : 'none';
}

const today = (c: Ctx): number => kstParts(c.clock()).day;
const uidOf = (v: unknown): string => {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(v)) throw new ActionError('bad');
  return v;
};
async function partyNow(c: Ctx, uid: string, ok: (p: Party, day: number) => boolean): Promise<Party> {
  const p = partyOf(uid, await c.db.get(`${BDAY_PUB}/${uid}`));
  if (!p || !ok(p, today(c))) throw new ActionError('over');
  return p;
}

// 오늘이 생일이고 아직 안 열렸으면 연다. 열었으면 true
async function openMine(c: Ctx, b: Bday, nick: unknown): Promise<boolean> {
  const day = today(c);
  if (!nickOf(nick) || !partyDue(b, day)) return false;
  await c.db.update({ [`users/${c.uid}/bday/d`]: day, [`${BDAY_PUB}/${c.uid}`]: party(nickOf(nick), day), [`${BDAY_HID}/${c.uid}`]: null });
  return true;
}

/** 생일 등록 ({ md: '0508', show? 공개하나 }). 한 번만 된다: 이미 등록했으면 set 으로 거절한다. 오늘이 생일이면 그 자리에서 파티를 연다. 돌려주는 것: { open, show? } */
export const bdaySet: Action = {
  async run(c) {
    const md = c.body.md;
    if (!isMd(md)) throw new ActionError('bad');
    const nick = await c.db.get(`users/${c.uid}/nick`);
    if (!nickOf(nick)) throw new ActionError('bad');
    let mine: Bday = {};
    const { committed } = await c.db.cas<boolean>(`users/${c.uid}/bday`, (cur) => {
      if (bdayOf(cur).md) return { abort: false }; // 한꺼번에 두 번 와도 먼저 적힌 것 하나만 남는다
      mine = { ...bdayOf(cur), md };
      return { value: mine, result: true };
    });
    if (!committed) throw new ActionError('set', 409);
    const show = c.body.show === true && (await attempt(() => c.db.put(`${BDAY_LIST}/${c.uid}`, md)).then(() => true, () => false)); // 등록은 이미 됐다: 공개를 못 적었어도 등록은 된 것으로 답한다
    return { open: await openMine(c, mine, nick), ...(show ? { show } : {}) };
  },
};

/** 내 생일 공개를 켜고 끈다 ({ on }). 언제든 바꿀 수 있다. 거절: bad 값이 이상하거나 등록한 생일이 없다 */
export const bdayShow: Action = {
  async run(c) {
    if (typeof c.body.on !== 'boolean') throw new ActionError('bad');
    const { md } = bdayOf(await c.db.get(`users/${c.uid}/bday`));
    if (!md) throw new ActionError('bad');
    await c.db.put(`${BDAY_LIST}/${c.uid}`, c.body.on ? md : null);
    return {};
  },
};

/** 예약 실행이 0시대를 놓쳤을 때: 생일인 사람의 화면이 들어오면서 부른다. 돌려주는 것: { open } */
export const bdayOpen: Action = {
  async run(c) {
    const [b, nick] = await Promise.all([c.db.get(`users/${c.uid}/bday`), c.db.get(`users/${c.uid}/nick`)]);
    return { open: await openMine(c, bdayOf(b), nick) };
  },
};

/** 축하 글 남기기 ({ to 생일인 사람, t 글 }). 한 사람이 한 줄이고 다시 쓰면 바뀐다. 거절: over 파티 날이 아니다 · self 제 케이크 · bad 글이 비었다 */
export const bdayWish: Action = {
  async run(c) {
    const to = uidOf(c.body.to), t = cleanWish(c.body.t);
    if (!t) throw new ActionError('bad');
    if (to === c.uid) throw new ActionError('self');
    const hid = `${BDAY_HID}/${to}/${c.uid}`, pub = `${BDAY_PUB}/${to}`;
    const [p, nick, had] = await Promise.all([partyNow(c, to, partyOn), c.db.get(`users/${c.uid}/nick`), c.db.get(hid)]);
    if (!nickOf(nick)) throw new ActionError('bad');
    const row = { n: nickOf(nick), t, at: c.clock() }, first = had === null && !p.w.some((w) => w.uid === c.uid);
    await c.db.update({ [hid]: row, ...(p.b ? { [`${pub}/w/${c.uid}`]: row } : {}), ...(first ? { [`${pub}/c`]: increment(1) } : {}) });
    if (!p.b && typeof (await c.db.get(`${pub}/b`)) === 'number') await c.db.update({ [`${pub}/w/${c.uid}`]: row }); // 적는 사이에 촛불이 꺼졌다
    return {};
  },
};

/** 촛불 끄기: 내 파티에서 한 번만. 선물을 받고 축하 글이 모두에게 보인다. 거절: over 내 파티가 없다(기간이 지났다) · done 이미 껐다 */
export const bdayBlow: Action = {
  async run(c) {
    const pub = `${BDAY_PUB}/${c.uid}`, hid = `${BDAY_HID}/${c.uid}`;
    if ((await partyNow(c, c.uid, partyKept)).b) throw new ActionError('done');
    const at = c.clock();
    const { committed } = await c.db.cas<boolean>(`${pub}/b`, (cur) => (typeof cur === 'number' ? { abort: false } : { value: at, result: true }));
    if (!committed) throw new ActionError('done');
    try {
      const rows = (await c.db.get(hid)) as Record<string, unknown> | null;
      await c.db.update({ ...gain(c.uid, BDAY_GIFT), ...Object.fromEntries(Object.entries(rows || {}).map(([u, r]) => [`${pub}/w/${u}`, r])) }); // 한 줄씩 적는다: 그 사이에 바로 적힌 글을 덮지 않게
    } catch (e) {
      await attempt(() => c.db.put(`${pub}/b`, null)); // 선물을 못 줬다: 다시 끌 수 있게 되돌린다
      throw e;
    }
    return { gift: BDAY_GIFT };
  },
};

/** 축하 글 지우기 ({ to 생일인 사람, w 쓴 사람 }): 쓴 사람 · 생일인 사람 · 관리자 */
export const bdayDrop: Action = {
  async run(c) {
    const to = uidOf(c.body.to), w = uidOf(c.body.w);
    if (c.uid !== w && c.uid !== to && !(await c.who.isAdmin())) throw new ActionError('admin', 403);
    const hid = `${BDAY_HID}/${to}/${w}`, pub = `${BDAY_PUB}/${to}`;
    const [p, had] = await Promise.all([partyNow(c, to, partyKept), c.db.get(hid)]);
    if (had === null && !p.w.some((x) => x.uid === w)) return {};
    await c.db.update({ [hid]: null, [`${pub}/w/${w}`]: null, [`${pub}/c`]: increment(-1) });
    return {};
  },
};
