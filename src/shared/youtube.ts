// 유튜브 링크에서 영상 id 를 뽑는다 (클럽 DJ, 2026-11-19). id 는 영문자·숫자·_·- 열한 글자다 (규칙도 같은 모양만 받는다)
// 받는 모양: youtu.be/ID · youtube.com/watch?v=ID · /shorts/ID · /embed/ID · /live/ID · /v/ID · music.youtube.com/watch?v=ID · m.youtube.com/… · id 만
const ID = /^[A-Za-z0-9_-]{11}$/;
export function youtubeId(text: string): string | null {
  const s = (text || '').trim();
  if (!s) return null;
  if (ID.test(s)) return s;
  let u: URL;
  try { u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
  const ok = (id: string | null | undefined): string | null => (id && ID.test(id) ? id : null);
  if (host === 'youtu.be') return ok(u.pathname.split('/')[1]);
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts[0] === 'watch') return ok(u.searchParams.get('v'));
  if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) return ok(parts[1]);
  return null;
}

// ---- 클럽 노래 예약 (2026-11-20 밤. 진행은 game/dj.ts, 규칙은 club 블록) ----
export const DJ_MY_MAX = 10;               // 한 사람이 걸어 둘 수 있는 예약 (규칙: 예약의 열쇠가 {uid}_0 ~ {uid}_9 열 개뿐이다. 2026-11-23 에 2 → 10, 사용자 요청: 틀어 놓고 딴짓하게)
export const DJ_Q_MAX = 20;                // 예약 전체 한도 (화면이 지킨다: 규칙은 개수를 셀 수 없다. 둘이 한꺼번에 걸면 한두 곡 넘을 수 있다)
export const DJ_Q_TTL_MS = 3 * 3600_000;   // 이보다 오래된 예약은 버린다 (규칙의 10800000: 그때부터 누구든 지울 수 있다)
export const DJ_SKIP_MIN_MS = 10_000;      // 남이 선곡한 곡은 튼 지 이만큼 지나야 넘길 수 있다 (규칙의 10000)
export const DJ_TITLE_MAX = 80;            // 제목 길이 (규칙도 같다)
export const DJ_DEAD_CODES: readonly number[] = [100, 101, 150]; // 플레이어 오류 가운데 누구에게나 안 나오는 것 (없는 영상·재생이 막힌 영상): 다음 곡으로 넘긴다
export interface DjEntry { k: string; v: string; u: string; n: string; at: number; t?: string; p?: 1 }
// 나올 순서: 우선 예약이 먼저, 그 안에서는 먼저 건 것부터. 모양이 틀렸거나 오래된 예약은 뺀다
export function djOrder(raw: Record<string, Omit<DjEntry, 'k'>> | null | undefined, now: number): DjEntry[] {
  const list: DjEntry[] = [];
  for (const [k, e] of Object.entries(raw || {})) {
    if (!e || typeof e.v !== 'string' || typeof e.u !== 'string' || typeof e.at !== 'number' || now - e.at >= DJ_Q_TTL_MS) continue;
    list.push({ k, v: e.v, u: e.u, n: typeof e.n === 'string' ? e.n : '', at: e.at, ...(typeof e.t === 'string' && e.t ? { t: e.t } : {}), ...(e.p ? { p: 1 as const } : {}) });
  }
  return list.sort((a, b) => (b.p || 0) - (a.p || 0) || a.at - b.at || (a.k < b.k ? -1 : 1));
}
// 내 예약을 적을 빈 열쇠 (열 개가 다 차 있으면 null)
export function djSlotKey(uid: string, used: readonly string[]): string | null {
  for (let i = 0; i < DJ_MY_MAX; i++) if (!used.includes(`${uid}_${i}`)) return `${uid}_${i}`;
  return null;
}
// 제목 다듬기: 줄바꿈·겹친 빈칸을 하나로, 길면 자른다
export function djCleanTitle(t: unknown): string { return typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, DJ_TITLE_MAX) : ''; }

// ---- 마와폰의 따로 보기 · 다른 사람 영상 같이 보기 (2026-12-23, v107. 진행은 game/phone.ts) ----
// 따로 보는 영상을 남이 같이 볼 수 있게 접속 표시 players/{uid}/yt 에 싣는다. at: 0초였던 서버 시각 · p: 멈춰 있는 지점(초. 있으면 멈춘 채다) · r: 배속(1이면 없다) · t: 제목
export interface TvShare { v: string; at: number; p?: number; r?: number; t?: string }
export const TV_TITLE_MAX = 40; // 접속 표시는 모든 접속자에게 간다: 짧게
// 남의 접속 표시에서 읽은 값의 모양을 거른다 (규칙이 보지 않는 칸이다: 이상하면 없는 것으로 본다)
export function tvShare(raw: unknown): TvShare | null {
  const o = raw && typeof raw === 'object' ? (raw as Partial<TvShare>) : null;
  if (!o || typeof o.v !== 'string' || !ID.test(o.v) || !Number.isFinite(o.at)) return null;
  const t = djCleanTitle(o.t).slice(0, TV_TITLE_MAX);
  return { v: o.v, at: o.at!, ...(Number.isFinite(o.p) && o.p! >= 0 ? { p: o.p } : {}), ...(Number.isFinite(o.r) && o.r! >= 0.25 && o.r! <= 2 && o.r !== 1 ? { r: o.r } : {}), ...(t ? { t } : {}) };
}
// 누구와 같은 영상을 보고 있나 (접속 표시 players/{uid}/tw. 2026-12-28 건의: 같이 보고 있는 사람 목록): 클럽 방송이면 TV_CLUB, 다른 사람 영상이면 그 사람의 uid
export const TV_CLUB = 'club';
export function tvWith(raw: unknown): string { return typeof raw === 'string' && raw.length > 0 && raw.length <= 128 ? raw : ''; }
// 따로 보기의 예약 (2026-12-23, v108, 저장소 주인 요청: 다 같이 보기처럼). 나만 쓰는 목록이라 서버에 적지 않고 이 브라우저에 둔다
export interface TvEntry { v: string; t?: string; p?: 1 }
export const TV_Q_MAX = 20;
// 저장해 둔 목록을 읽는다 (모양이 이상한 것은 버린다)
export function tvQueue(text: string | null): TvEntry[] {
  let raw: unknown;
  try { raw = JSON.parse(text || '[]'); } catch { return []; }
  const out: TvEntry[] = [];
  for (const e of Array.isArray(raw) ? (raw as (Partial<TvEntry> | null)[]) : []) {
    if (!e || typeof e.v !== 'string' || !ID.test(e.v)) continue;
    const t = djCleanTitle(e.t);
    out.push({ v: e.v, ...(t ? { t } : {}), ...(e.p ? { p: 1 as const } : {}) });
  }
  return out.slice(0, TV_Q_MAX);
}
// 줄에 세운다: 우선 예약은 먼저 건 우선 예약의 바로 뒤에, 보통 예약은 맨 뒤에 (다 같이 보기의 djOrder 와 같은 순서)
export function tvAdd(q: readonly TvEntry[], e: TvEntry): TvEntry[] {
  const i = e.p ? q.filter((x) => x.p).length : q.length;
  return [...q.slice(0, i), e, ...q.slice(i)];
}
// 지금 나와야 하는 지점(초)
export function tvAt(s: { at: number; p?: number; r?: number }, now: number): number { return s.p !== undefined ? s.p : Math.max(0, ((now - s.at) / 1000) * (s.r || 1)); }

// ---- 클럽 DJ 창의 계산 (2026-11-20. 화면은 game/djui.ts) ----
export const DJ_MIN_EDGE = 200; // 플레이어의 가장 작은 크기 (유튜브 약관: 200×200 이상)
export const DJ_PAD = 14;       // 패널 테두리·안쪽 여백 (플레이어 너비 + 이만큼 = 패널 너비)
// 같은 노래인가: 내가 튼 노래는 시각이 추정값 → 서버 값으로 두 번 온다. 조금 달라진 것은 같은 노래로 본다
export function sameSong(a: { v: string; at: number } | null | undefined, b: { v: string; at: number } | null | undefined): boolean { return !!a && !!b && a.v === b.v && Math.abs(a.at - b.at) <= 1500; }
// 플레이어 너비 → 높이 (16:9, 가장 작게는 DJ_MIN_EDGE)
export function djFrameHeight(w: number): number { return Math.max(DJ_MIN_EDGE, Math.round((w * 9) / 16)); }
// 끌어서 바꾼 너비를 화면 안에 맞춘다 (가장 작게 200. 높이까지 화면에 들어가게)
export function djClampWidth(w: number, viewW: number, viewH: number, headH: number): number {
  const byW = viewW - 16 - DJ_PAD, byH = Math.floor(((viewH - headH - 24) * 16) / 9);
  return Math.max(DJ_MIN_EDGE, Math.min(Math.round(w), byW, Math.max(DJ_MIN_EDGE, byH)));
}
// 끌어 옮긴 창의 세로 자리: 화면 위 버튼 줄(top) 아래부터, 제목 줄이 화면 안에 남는 데까지 (2026-11-20. 화면이 아주 낮으면 아래쪽 한계가 먼저다)
// frameH: 영상의 높이. 아래로는 영상의 절반이 화면 안에 남는 데까지만 내려간다 (2026-11-24. 유튜브 개발자 정책: 화면에 보이지 않는 플레이어로 재생하는 기능을 두면 안 된다.
// 전에는 제목 줄만 남기고 영상이 통째로 화면 아래로 내려갔다). 0 이면 제목 줄만 본다
export function djClampY(y: number, viewH: number, headH: number, top: number, frameH = 0): number {
  const maxY = Math.max(0, viewH - Math.min(headH + 12 + frameH * 0.55, viewH)); // 절반을 조금 넘게 남긴다 (약관의 선이 "절반 넘게"다)
  return Math.max(Math.min(Math.max(0, top), maxY), Math.min(y, maxY));
}
// 폰에서 최소화: 영상을 화면 위에 붙이고 게임 화면을 그만큼 내린다 (2026-11-24, 사용자와 정한 배치. 기준 기기는 아이폰 17 프로: 사파리에서 402×714 쯤).
// 영상은 화면 너비에 맞춘 16:9 (가장 작게는 200). 게임 화면이 DJ_DOCK_GAME_MIN 보다 낮아지면 붙이지 않는다 (null: 그때는 떠 있는 가장 작은 창으로)
export const DJ_DOCK_GAME_MIN = 380;
// below: 그 아래에 남겨야 하는 높이 (게임 화면이면 DJ_DOCK_GAME_MIN, 창을 띄우는 동안이면 ROOM_MIN_H)
export function djDockFrame(viewW: number, viewH: number, barH: number, below = DJ_DOCK_GAME_MIN): { w: number; h: number } | null {
  if (viewW >= viewH) return null; // 가로로 눕힌 화면에서는 붙이지 않는다
  const w = Math.max(DJ_MIN_EDGE, Math.floor(viewW - 16)), room = viewH - below - barH - 14;
  const h = Math.min(djFrameHeight(w), Math.floor(room));
  return h >= DJ_MIN_EDGE ? { w, h } : null;
}
// ---- 유튜브 창을 가리지 않기 (2026-12-28, 건의: "게시판 열 때나, 키보드 올라왔을 때 유튭 정책 검토") ----
// 유튜브 약관의 두 줄이 걸린다. ① 플레이어의 어느 부분 앞에도 다른 것을 겹치면 안 된다 (Required Minimum Functionality, Overlays and frames)
// ② 보고 있는 화면에 없는 플레이어로 재생하면 안 된다 (Developer Policies, background player).
// 전에는 게시판 같은 창이 영상을 덮었고, 폰에서는 키보드가 영상을 화면 밖으로 밀어냈는데 둘 다 소리는 계속 나왔다.
// 그래서 유튜브 창을 맨 앞에 그리고(styles.css), 창·메뉴·알림은 영상을 비킨 자리에 놓는다. 놓을 자리가 없으면 그동안만 영상을 멈추고 치운다 (game/djui.ts layout)
export interface Box { left: number; top: number; right: number; bottom: number }
export const ROOM_GAP = 12;                     // 창 둘레의 여백 (styles.css 의 .modal-bg)
export const ROOM_MIN_W = 300, ROOM_MIN_H = 250; // 창 하나가 쓸 만하게 들어가는 가장 작은 자리
// 영상의 왼쪽·오른쪽·아래·위 가운데 창이 가장 크게 들어가는 곳. 돌려주는 것: 화면의 네 변에서 비워 둘 너비 (그만큼을 뺀 자리의 가운데에 창이 뜬다). 어디도 좁으면 null
export function roomBeside(v: Box, viewW: number, viewH: number): Box | null {
  let best: Box | null = null, most = 0;
  for (const r of [{ left: 0, top: 0, right: viewW - v.left, bottom: 0 }, { left: v.right, top: 0, right: 0, bottom: 0 }, { left: 0, top: v.bottom, right: 0, bottom: 0 }, { left: 0, top: 0, right: 0, bottom: viewH - v.top }]) {
    const w = viewW - r.left - r.right - ROOM_GAP * 2, h = viewH - r.top - r.bottom - ROOM_GAP * 2;
    const size = w >= ROOM_MIN_W && h >= ROOM_MIN_H ? Math.min(w, 720) * Math.min(h, 640) : 0; // 창이 쓰는 것보다 넓은 자리는 더 쳐주지 않는다
    if (size > most) { most = size; best = r; }
  }
  return best;
}
const hits = (m: { x: number; y: number; w: number; h: number }, v: Box): boolean => m.x < v.right && m.x + m.w > v.left && m.y < v.bottom && m.y + m.h > v.top;
// 누른 자리에 뜨는 메뉴가 영상을 덮으면 가장 가까운 옆자리로 비킨다. maxH: 그 자리에서 쓸 수 있는 높이 (넘으면 메뉴 안에서 스크롤한다)
export function dodgeVideo(m: { x: number; y: number; w: number; h: number }, v: Box, viewW: number, viewH: number): { x: number; y: number; maxH: number } {
  const stay = { x: m.x, y: m.y, maxH: viewH - 16 };
  if (!hits(m, v)) return stay;
  let best = stay, least = Infinity;
  for (const s of [{ ...stay, x: v.left - m.w - 6 }, { ...stay, x: v.right + 6 }, { x: m.x, y: v.bottom + 6, maxH: viewH - v.bottom - 14 }, { x: m.x, y: Math.max(8, v.top - 6 - m.h), maxH: v.top - 14 }]) {
    if (s.x < 8 || s.x + m.w > viewW - 8 || s.maxH < 120) continue;
    const y = Math.max(s.y === m.y ? 8 : s.y, Math.min(s.y, viewH - 8 - Math.min(m.h, s.maxH)));
    const cost = Math.hypot(s.x - m.x, y - m.y) + Math.max(0, m.h - s.maxH) * 3; // 스크롤해야 하는 자리는 나중에
    if (cost < least) { least = cost; best = { x: s.x, y, maxH: s.maxH }; }
  }
  return best;
}
// 폰에서 채팅을 치는 동안: 키보드 위에 보이는 자리(높이 viewH)의 맨 위에 영상을 붙이고 그 아래를 채팅이 쓴다. 채팅이 CHAT_MIN_H 보다 낮아지면 null
export const CHAT_MIN_H = 104; // 채팅 두세 줄과 입력칸
export function djTypingFrame(viewW: number, viewH: number, barH: number): { w: number; h: number } | null {
  const most = Math.floor(viewW - 16), room = viewH - barH - 14;
  if (most < DJ_MIN_EDGE || room - DJ_MIN_EDGE < CHAT_MIN_H) return null;
  const h = Math.max(DJ_MIN_EDGE, Math.min(djFrameHeight(most), Math.floor(room - 150)));
  return { w: Math.min(most, Math.round((h * 16) / 9)), h };
}
// 영상이 끝났나: 튼 뒤 흐른 시간이 길이를 넘었거나, 플레이어가 끝났다고 하고(ended) 재생 지점이 끝 근처일 때. 플레이어가 끝났다고만 하고 지점이 앞쪽이면(광고가 끝난 경우 등) 아니다
export function djEnded(wantSec: number, durSec: number, curSec: number, playerEnded: boolean): boolean {
  return durSec > 0 && (wantSec >= durSec - 0.3 || (playerEnded && (curSec >= durSec - 2 || wantSec >= durSec - 2)));
}
