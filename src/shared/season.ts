// 계절 (2026-11-19, 사용자 요청). 한국 날짜로 정한다 (서버 시각을 넣는다: 기기 시계가 달라도 모두 같은 계절을 본다). 서버에 쓰지 않는다.
//  - 11월 15일 ~ 1월 31일: 비 대신 눈이 오고(비 오는 날의 물고기는 그대로 낚인다: 사용자 결정), 나무에 단풍이 든다
//  - 4월 1일 ~ 5월 31일: 나무가 벚꽃색
// 소나무는 사계절 초록이고, 집 안·금광·클럽에는 적용하지 않는다 (world.ts). 수상한 낚시터는 제 철의 모습을 따른다 (shared/pond.ts: 3월·6월·9월·12월에 바뀐다)
//  - 12월 1일 ~ 12월 25일: 크리스마스 철 (2026-11-21, 건의 반영). 바깥 맵의 소나무에 전구와 꼭대기 별이 달리고(수상한 낚시터 포함),
//    배경음악이 캐롤로 바뀌고(audio.ts), 상점에 크리스마스 한정 품목이 나온다 (shared/shop.ts XMAS_IDS).
//    눈 한정 곤충(빈 썰매·루돌프·산타)도 이 기간에 눈이 올 때만 나온다 (2026-12-30, shared/bugs.ts bugSnow)
//  - 4월 5일: 식목일 (2026-12-16, 건의 반영). 하루 동안 나무를 캘 수 없다
//  - 12월 24일 ~ 12월 25일: 크리스마스 낚시 2배 (2026-12-08, 건의 반영). 낚시의 점수·코인이 2배다 (shared/contest.ts fishMult)
// 'bloom' 은 날짜로 정하지 않는다: 수상한 낚시터의 봄에만 쓰는 여러 가지 봄꽃 나무 (world.ts weatherTick)
export type TreeLook = 'autumn' | 'blossom' | 'bloom' | null;

const KST_MS = 9 * 3600 * 1000;
// 한국 날짜의 월(1~12)과 일
export function kstMonthDay(serverMs: number): { m: number; d: number } {
  const t = new Date(serverMs + KST_MS);
  return { m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
// 눈이 오는 철인가 (이때는 날씨의 비를 눈으로 그리고 빗소리를 내지 않는다)
export function snowSeason(serverMs: number): boolean {
  const { m, d } = kstMonthDay(serverMs);
  return (m === 11 && d >= 15) || m === 12 || m === 1;
}
// 크리스마스 철인가
export function xmasSeason(serverMs: number): boolean {
  const { m, d } = kstMonthDay(serverMs);
  return m === 12 && d <= 25;
}
// 크리스마스 낚시 2배인가: 한국 날짜로 12월 24일 0시부터 25일 밤 12시까지 (48시간. 해마다 같은 날짜에 저절로 켜지고 꺼진다)
export function xmasDouble(serverMs: number): boolean {
  const { m, d } = kstMonthDay(serverMs);
  return m === 12 && (d === 24 || d === 25);
}
// 식목일인가 (4월 5일. 한국 날짜): 이날은 나무를 캘 수 없다 (2026-12-16, 건의 반영. 화면이 막는다: home.ts beginChop). 해마다 저절로 켜지고 꺼진다
// 크리스마스 이틀 (2026-12-21, 저장소 주인 요청): 한국 날짜 12월 24~25일. 낚시 2배(xmasDouble)와 같은 이틀이다.
//  이 이틀에는 ① 바깥 맵에 하루 종일 눈이 오고(weather.ts weatherLevel) ② 눈 오는 날의 산타가 훨씬 자주 나오고(bugs.ts xmasSanta) ③ 바깥 맵의 풀밭·꽃밭이 눈밭으로 보인다(render 의 snowCover).
//  전부 서버 시각에서 계산한다: 서버에 쓰는 것도 규칙 변경도 없다. 해마다 같은 날짜에 저절로 켜지고 꺼진다
export function xmasEvent(serverMs: number): boolean { return xmasDouble(serverMs); }
export function arborDay(serverMs: number): boolean {
  const { m, d } = kstMonthDay(serverMs);
  return m === 4 && d === 5;
}
// 지금 나무의 빛깔
export function treeLook(serverMs: number): TreeLook {
  if (snowSeason(serverMs)) return 'autumn';
  const { m } = kstMonthDay(serverMs);
  return m === 4 || m === 5 ? 'blossom' : null;
}
