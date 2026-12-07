// 새해 맞이 (2026-12-07, v83, 저장소 주인 요청). 서버에 쓰지 않는다: 전부 서버 시각(한국 날짜)에서 계산해서 모든 화면이 같은 것을 본다.
//  - 새해 한정 품목(shop.ts NEWYEAR_IDS): 12월 26일 ~ 1월 3일에만 판다 (크리스마스 한정과 같은 방식: 화면이 지킨다. 규칙은 날짜를 보지 않는다)
//  - 불꽃놀이: 광장(기본 맵)의 분수 위 하늘. 1월 1일 0시부터 10분이 본 공연이고, 12월 31일 18시 ~ 1월 1일 23시 사이에는 매 정각에 1분씩 뜬다
//    (0시에 접속해 있지 않은 사람도 볼 수 있게)
//  - 초읽기: 12월 31일 23:59:50 부터 10 … 1, 0시 정각에 새해 인사
// 크리스마스 철(12/1~12/25)이 끝난 다음 날부터 이어진다. 기간을 바꾸면 상점 안내 문구(shopui.ts)와 패치 노트도 같이
import { kstMonthDay } from './season';

const KST_MS = 9 * 3600 * 1000;
function kstClock(serverMs: number): { y: number; m: number; d: number; h: number; into: number; s: number } {
  const t = new Date(serverMs + KST_MS);
  // into: 이 시각의 정각부터 흐른 시간 (ms)
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), into: t.getUTCMinutes() * 60000 + t.getUTCSeconds() * 1000 + t.getUTCMilliseconds(), s: t.getUTCSeconds() };
}
// 새해 한정 품목을 파는 철인가
export function newYearSeason(serverMs: number): boolean {
  const { m, d } = kstMonthDay(serverMs);
  return (m === 12 && d >= 26) || (m === 1 && d <= 3);
}

export const FW_MAIN_MS = 10 * 60000; // 새해 0시의 본 공연
export const FW_HOURLY_MS = 60000;    // 정각마다 뜨는 짧은 공연
export const FW_HOURLY_FROM = 18;     // 12월 31일은 이 시각부터 정각마다
// 불꽃놀이 세기: 0 없음 · 0.5 정각의 짧은 공연 · 1 새해 0시의 본 공연
export function fireworkLevel(serverMs: number): number {
  const t = kstClock(serverMs);
  if (t.m === 1 && t.d === 1) return t.h === 0 && t.into < FW_MAIN_MS ? 1 : t.into < FW_HOURLY_MS ? 0.5 : 0;
  if (t.m === 12 && t.d === 31 && t.h >= FW_HOURLY_FROM) return t.into < FW_HOURLY_MS ? 0.5 : 0;
  return 0;
}
// 새해까지 남은 초: 12월 31일 23:59:50 부터 10 … 1, 그 밖에는 0
export function newYearCount(serverMs: number): number {
  const t = kstClock(serverMs);
  return t.m === 12 && t.d === 31 && t.h === 23 && t.into >= 59 * 60000 + 50000 ? 60 - t.s : 0;
}
// 새해 인사를 띄울 때면 그 해 (1월 1일 0시 정각부터 10초 동안), 아니면 0
export function newYearGreeting(serverMs: number): number {
  const t = kstClock(serverMs);
  return t.m === 1 && t.d === 1 && t.h === 0 && t.into < 10000 ? t.y : 0;
}

// ---- 불꽃 한 발 한 발: 서버 시각에서 정한다 (모든 화면이 같은 불꽃을 본다) ----
export interface Burst {
  at: number;   // 쏘아 올린 서버 시각
  x: number;    // 터지는 자리: 가운데에서 옆으로 (칸. -7 ~ 7)
  y: number;    // 가운데에서 위로 (칸. -9 ~ -3)
  hue: number;  // 빛깔 번호 (0 ~ 7)
  n: number;    // 불티의 수
  r: number;    // 퍼지는 반지름 (칸)
}
export const FW_SLOT_MS = 250;   // 이 간격마다 한 발을 쏠지 정한다
export const FW_RISE_MS = 500;   // 올라가는 시간
export const FW_LIFE_MS = 1900;  // 쏘아 올린 뒤 사라질 때까지
export const FW_SPREAD_X = 14, FW_TOP = 9, FW_BOTTOM = 3;
// 칸 번호와 갈래 번호로 정해지는 0 ~ 1 의 수
function rnd(slot: number, k: number): number {
  let x = Math.imul((slot % 4294967296) | 0, 374761393) + Math.imul(k, 668265263);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
// 지금 하늘에 떠 있는 불꽃들. level 1 이면 1초에 세 발쯤, 0.5 면 그 절반
export function fireworkBursts(serverMs: number, level: number): Burst[] {
  if (level <= 0) return [];
  const out: Burst[] = [];
  const last = Math.floor(serverMs / FW_SLOT_MS);
  for (let slot = last - Math.ceil(FW_LIFE_MS / FW_SLOT_MS); slot <= last; slot++) {
    const at = slot * FW_SLOT_MS;
    if (serverMs - at >= FW_LIFE_MS || rnd(slot, 1) > level * 0.75) continue;
    out.push({ at, x: (rnd(slot, 2) - 0.5) * FW_SPREAD_X, y: -FW_BOTTOM - rnd(slot, 3) * (FW_TOP - FW_BOTTOM), hue: Math.floor(rnd(slot, 4) * 8), n: 14 + Math.floor(rnd(slot, 5) * 10), r: 1.6 + rnd(slot, 6) * 1.6 });
  }
  return out;
}
