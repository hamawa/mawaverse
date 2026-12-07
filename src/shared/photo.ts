// 단체 사진 (2026-12-07, v83, 저장소 주인 요청). 지금 게임 화면을 찍어 날짜를 넣고 저장한다. 서버에 쓰지 않는다.
// 여기에는 화면 없이 시험할 수 있는 계산만 둔다 (찍는 쪽은 game/photo.ts)
export const PHOTO_SHOT_EDGE = 2560;  // 찍은 사진의 긴 변 한도 (px). 이보다 크면 비율을 지켜 줄인다
export const PHOTO_COUNT_FROM = 3;    // 초읽기: 3 · 2 · 1 · 찰칵
export const PHOTO_COUNT_MS = 1000;   // 초읽기 한 칸
const KST_MS = 9 * 3600 * 1000;
const two = (n: number): string => String(n).padStart(2, '0');
function kst(serverMs: number): { y: number; mo: number; d: number; h: number; mi: number; s: number } {
  const t = new Date(serverMs + KST_MS);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds() };
}
// 사진 구석에 넣는 글 (한국 시각): "MawaVerse · 2026.12.07 21:30"
export function photoStamp(serverMs: number): string {
  const t = kst(serverMs);
  return `MawaVerse · ${t.y}.${two(t.mo)}.${two(t.d)} ${two(t.h)}:${two(t.mi)}`;
}
// 파일 이름: mawaverse-20261207-213005.png
export function photoFileName(serverMs: number): string {
  const t = kst(serverMs);
  return `mawaverse-${t.y}${two(t.mo)}${two(t.d)}-${two(t.h)}${two(t.mi)}${two(t.s)}.png`;
}
// 찍은 사진의 크기: 긴 변이 한도를 넘으면 비율을 지켜 줄인다
export function photoSize(w: number, h: number, edge = PHOTO_SHOT_EDGE): { w: number; h: number } {
  const long = Math.max(w, h);
  if (long <= edge) return { w: Math.max(1, Math.floor(w)), h: Math.max(1, Math.floor(h)) };
  const k = edge / long;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
// 구석 글자의 크기 (px): 사진 높이에 맞춘다 (폰 사진에서 너무 작지 않게, 큰 화면에서 너무 크지 않게)
export function stampFont(h: number): number { return Math.max(12, Math.min(28, Math.round(h / 55))); }
