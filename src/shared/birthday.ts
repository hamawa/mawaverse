// 생일 파티 (2026-12-28, v113, 건의: "생일때 생일이벤트 해주세요 서프라이즈~". 케이크 파티로 하는 것과 선물 10만 와는 저장소 주인이 골랐다)
//  - 등록: 내 메뉴의 "생일 등록"에서 월·일만 고른다 (태어난 해는 묻지 않는다). 한 번 등록하면 바꾸거나 지울 수 없다 (저장소 주인 결정).
//    프로필 users/{uid}/bday = { md: '0508', d? 마지막 파티의 날짜 번호 }: 본인과 관리자만 읽고, 쓰는 것은 서버 도우미뿐이다 (규칙의 users/$uid .validate 가 화면의 쓰기에서는 이 칸이 그대로이기를 요구한다)
//  - 그날(한국 날짜) 0시가 지나면 서버 도우미의 예약 실행이 파티를 연다 (worker/src/bday.ts): srv/pub/bday/{uid} = { n 닉네임, d 날짜 번호, c 축하 글의 수, b? 촛불을 끈 시각, w? 축하 글 }.
//    모든 화면이 이 자리를 구독한다 (game/birthday.ts). 하루 동안 광장의 분수 자리에 케이크가 놓이고(크리스마스 철에는 트리 앞에) 그 사람의 이름 앞에 🎂 가 붙는다
//  - 축하 글: 한 사람이 한 줄 (다시 쓰면 바뀐다). 촛불을 끄기 전에는 아무도 못 읽는 곳(srv/bday/{생일인 사람}/{쓴 사람}. 규칙에 없는 경로다)에 두고 몇 개인지만 보여 준다. 끄는 순간 모두에게 보인다
//  - 촛불 끄기: 생일인 사람만. 광장에 BDAY_SHOW_MS 동안 폭죽이 터지고 선물을 받는다. 그날 못 들어왔으면(주말이 생일인 사람) BDAY_KEEP_DAYS 일 안에 들어와서 꺼도 된다
//  - 파티는 한 사람에 1년에 한 번: 마지막 파티에서 BDAY_GAP_DAYS 일이 안 지났으면 다시 열리지 않는다
//  - 공개 (v114, 저장소 주인 요청: "생일 공개를 할지말지 선택하게 하고 생일 공개한 사람의 생일은 누구나 볼수 있게"): 본인이 켜고 끈다. 언제든 바꿀 수 있고 처음에는 꺼져 있다.
//    켠 사람만 srv/pub/bdayList/{uid} = '0508' 에 실려서 누구나 본다 (프로필 카드와 생일 창의 목록). 켜지 않으면 그날이 되기 전에는 본인에게만 보인다
//  검사와 돈은 전부 서버 도우미가 한다: 액션 bdaySet(등록) · bdayShow(공개 켜고 끄기) · bdayOpen(예약 실행이 놓친 내 파티 열기) · bdayWish(축하 글) · bdayBlow(촛불 끄기) · bdayDrop(축하 글 지우기)
export const BDAY_PUB = 'srv/pub/bday';
export const BDAY_LIST = 'srv/pub/bdayList'; // 생일을 공개한 사람들 (여기 있으면 공개)
export const BDAY_GIFT = 100000;     // 촛불을 끄면 받는 와 (저장소 주인 결정)
export const BDAY_WISH_MAX = 60;     // 축하 글 한 줄의 글자 수 (방명록과 같다)
export const BDAY_KEEP_DAYS = 7;     // 파티한 날부터 이만큼(그날 포함) 촛불을 끌 수 있고 축하 글을 다시 볼 수 있다. 지나면 지운다
export const BDAY_GAP_DAYS = 300;    // 다음 파티까지 적어도 이만큼
export const BDAY_SHOW_MS = 60000;   // 촛불을 끈 뒤 폭죽이 터지는 시간

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export function daysIn(month: number): number { return DAYS[month - 1] ?? 0; }
/** 월·일 → 적어 두는 글자 ('0508'). 없는 날짜면 null */
export function mdOf(month: number, day: number): string | null {
  return Number.isInteger(month) && Number.isInteger(day) && day >= 1 && day <= daysIn(month) ? `${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}` : null;
}
export function isMd(v: unknown): v is string { return typeof v === 'string' && /^\d{4}$/.test(v) && mdOf(Number(v.slice(0, 2)), Number(v.slice(2))) === v; }
export function mdText(md: string): string { return `${Number(md.slice(0, 2))}월 ${Number(md.slice(2))}일`; }

const DAY_MS = 86400000;
/** 한국 날짜 번호(shared/hours.ts kstParts 의 day)에 생일인 월·일들. 2월 29일생은 그날이 없는 해에 2월 28일에 축하한다 */
export function mdsOn(day: number): string[] {
  const t = new Date(day * DAY_MS), md = mdOf(t.getUTCMonth() + 1, t.getUTCDate())!;
  return md === '0228' && new Date((day + 1) * DAY_MS).getUTCMonth() === 2 ? [md, '0229'] : [md];
}
export function dayText(day: number): string { const t = new Date(day * DAY_MS); return `${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일`; }

export interface Bday { md?: string; d?: number } // users/{uid}/bday
export function bdayOf(v: unknown): Bday {
  const o = v && typeof v === 'object' ? (v as Bday) : {};
  return { ...(isMd(o.md) ? { md: o.md } : {}), ...(Number.isInteger(o.d) ? { d: o.d } : {}) };
}
/** 그날 이 사람의 파티를 열 수 있나 */
export function partyDue(b: Bday, day: number): boolean { return !!b.md && mdsOn(day).includes(b.md) && (b.d === undefined || day - b.d >= BDAY_GAP_DAYS); }

export interface Wish { uid: string; n: string; t: string; at: number }
export interface Party { uid: string; n: string; d: number; c: number; b: number; w: Wish[] } // b: 촛불을 끈 시각 (안 껐으면 0)
export function wishesOf(raw: unknown): Wish[] {
  const out: Wish[] = [];
  for (const [uid, r] of Object.entries(raw && typeof raw === 'object' ? (raw as Record<string, Partial<Wish> | null>) : {})) {
    if (r && typeof r.n === 'string' && typeof r.t === 'string' && r.t && typeof r.at === 'number') out.push({ uid, n: r.n.slice(0, 24), t: r.t.slice(0, BDAY_WISH_MAX), at: r.at });
  }
  return out.sort((a, b) => a.at - b.at || (a.uid < b.uid ? -1 : 1));
}
export function partyOf(uid: string, raw: unknown): Party | null {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!o || typeof o.n !== 'string' || !o.n || !Number.isInteger(o.d)) return null;
  return { uid, n: o.n.slice(0, 24), d: o.d as number, c: typeof o.c === 'number' && o.c > 0 ? Math.floor(o.c) : 0, b: typeof o.b === 'number' && o.b > 0 ? o.b : 0, w: wishesOf(o.w) };
}
/** srv/pub/bday 에서 읽은 것 (모양이 이상한 것은 뺀다. 닉네임 순서) */
export function partiesOf(raw: unknown): Party[] {
  return Object.entries(raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}).map(([uid, v]) => partyOf(uid, v)).filter((p): p is Party => !!p).sort((a, b) => a.n.localeCompare(b.n, 'ko') || (a.uid < b.uid ? -1 : 1));
}
/** 그날이 파티 날인가 · 아직 촛불을 끌 수 있는 기간인가 */
export function partyOn(p: Party, day: number): boolean { return p.d === day; }
export function partyKept(p: Party, day: number): boolean { return day >= p.d && day - p.d < BDAY_KEEP_DAYS; }

export interface OpenDay { uid: string; md: string; left: number } // 공개한 생일 하나. left: 다음 생일까지 며칠 (오늘이면 0)
/** 다음 생일까지 며칠 남았나 */
export function daysLeft(md: string, day: number): number {
  let n = 0;
  while (n < 366 && !mdsOn(day + n).includes(md)) n++;
  return n;
}
/** srv/pub/bdayList 에서 읽은 것 (모양이 이상한 것은 뺀다. 다가오는 순서) */
export function openDaysOf(raw: unknown, day: number): OpenDay[] {
  return Object.entries(raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}).flatMap(([uid, md]) => (isMd(md) ? [{ uid, md, left: daysLeft(md, day) }] : []))
    .sort((a, b) => a.left - b.left || (a.uid < b.uid ? -1 : 1));
}
export function leftText(left: number): string { return left === 0 ? '오늘' : left === 1 ? '내일' : `${left}일 뒤`; }

/** 축하 글 다듬기: 줄바꿈과 겹친 빈칸을 하나로, 길면 자른다. 쓸 것이 없으면 빈 글자 */
export function cleanWish(t: unknown): string {
  return typeof t === 'string' ? [...t.normalize('NFC').replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim()].slice(0, BDAY_WISH_MAX).join('').trim() : '';
}
/** 여러 사람의 이름을 한 줄로: "가 님" · "가 · 나 님" · "가 · 나 외 2명" */
export function namesText(names: readonly string[]): string {
  return names.length <= 2 ? `${names.join(' · ')} 님` : `${names.slice(0, 2).join(' · ')} 외 ${names.length - 2}명`;
}
