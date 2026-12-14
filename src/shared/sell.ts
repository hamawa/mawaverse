// 캔 것 팔기 (2026-12-14, v91, 저장소 주인 요청: "나무랑 금도 캐서 팔 수 있게. 자동으로 캐기가 안 되니까 어느 정도 더 비싸게 팔 수 있게 하면 캐러 다닐 것 같다").
// 상점 장비 탭에서 금덩이·나무를 코인으로 바꾼다. 값과 하루 한도는 저장소 주인이 고른 제안 그대로다: 금덩이 1개 5코인 · 나무 1개 10코인,
// 하루에 금덩이 3,000개 · 나무 1,500개까지 (다 팔면 하루 30,000코인).
//
// 왜 한도가 있나 (그날 라이브): 곡괭이 10단계는 금덩이를 1분에 140개쯤 캔다. 한도가 없으면 시간당 4만 코인이 계속 나와 낚시(가운데 값 하루 5만)보다 큰 수입원이 된다.
//  한도까지 채우는 데 걸리는 시간: 곡괭이 10단계 35분 · 5단계 65분 · 강화 없음 2시간 20분쯤. 열 명이 매일 채우면 주 210만이 더 풀린다 (낚시 주 1,200만의 18%).
//  수입이 과하면 한도를 내릴 것. 값은 가격표(config/prices 의 sellgold · sellwood)라 관리자 설정에서 배포 없이 바꾼다.
//
// 저장과 규칙:
//  - 금덩이: 지갑의 gn 이 줄고 코인(c)과 누적 획득(e)이 같이 는다. 지갑 규칙의 보통 획득 갈래가 "금덩이가 늘지 않았다"를 보게 바꿨다 (전에는 "그대로": gen-rules.cjs 의 gnNoUp).
//  - 나무: 집 자료의 w 가 줄고 지갑은 보통 획득이다 (집 규칙은 나무가 주는 쓰기를 원래 받는다. 금고에서 꺼내기와 같은 모양의 쓰기).
//  - 오늘 판 수는 내 프로필 users/{uid}/sold = { d 한국 날짜의 0시, g 금덩이, w 나무 } 에 같은 쓰기로 적는다 (프로필은 모르는 칸을 막지 않는다).
//  - **값과 한도는 화면이 지킨다.** 지갑 규칙은 획득 금액을 원래 보지 않는다 (2026-11-10). 고친 화면은 한도 없이 팔 수 있지만, 그런 화면은 팔지 않고도 코인을 적을 수 있다.
import { priceOf, SELL_GOLD, SELL_WOOD, type ShopItem } from './shop';
import { kstDayStart } from './util';

export type SellKind = 'gold' | 'wood';
export interface SellDef { kind: SellKind; item: ShopItem; cap: number; icon: string; name: string; key: 'g' | 'w'; where: string }
export const SELLS: Record<SellKind, SellDef> = {
  gold: { kind: 'gold', item: SELL_GOLD, cap: 3000, icon: '🟡', name: '금덩이', key: 'g', where: '금광에서 캘 수 있어요' },
  wood: { kind: 'wood', item: SELL_WOOD, cap: 1500, icon: '🌲', name: '나무', key: 'w', where: '나무를 보고 F 로 캘 수 있어요' },
};
export const SELL_KINDS: readonly SellKind[] = ['gold', 'wood'];
export const SELL_STEPS: readonly number[] = [100, 1000]; // 단추의 수량 (그 밖에 "전부")

// 내 프로필의 판매 기록 (users/{uid}/sold). d 가 오늘이 아니면 지난 날의 기록이다 (오늘 판 수는 0)
export interface SoldMark { d?: number; g?: number; w?: number }
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export const sellDay = (serverNow: number): number => kstDayStart(serverNow); // 한도가 다시 차는 기준: 한국 날짜 (서버 시각)
export const sellPrice = (kind: SellKind, prices?: Record<string, number> | null): number => priceOf(SELLS[kind].item, prices);
// 오늘 판 수
export function soldToday(kind: SellKind, mark: SoldMark | null | undefined, day: number): number {
  return mark && mark.d === day ? count(mark[SELLS[kind].key]) : 0;
}
// 지금 팔 수 있는 최대 수: 가진 수와 오늘 남은 한도 가운데 작은 쪽
export function sellRoom(kind: SellKind, have: number, mark: SoldMark | null | undefined, day: number): number {
  return Math.max(0, Math.min(count(have), SELLS[kind].cap - soldToday(kind, mark, day)));
}
// 단추에 내놓을 수량: 100 · 1,000 가운데 팔 수 있는 것, 그리고 전부 (같은 수가 겹치면 한 번만)
export function sellChoices(room: number): number[] {
  const out = SELL_STEPS.filter((n) => n < room);
  if (room > 0) out.push(room);
  return out;
}
// n 개를 팔 때 받는 코인과 새 판매 기록. 팔 수 없으면 null (0 이하 · 정수가 아님 · 가진 것보다 많음 · 한도를 넘음 · 값이 0)
export function sellPlan(kind: SellKind, n: number, have: number, mark: SoldMark | null | undefined, day: number, prices?: Record<string, number> | null): { coins: number; mark: SoldMark } | null {
  if (!Number.isInteger(n) || n <= 0 || n > sellRoom(kind, have, mark, day)) return null;
  const coins = n * sellPrice(kind, prices);
  if (coins <= 0) return null;
  const next: SoldMark = { d: day, g: soldToday('gold', mark, day), w: soldToday('wood', mark, day) };
  next[SELLS[kind].key] = (next[SELLS[kind].key] || 0) + n;
  return { coins, mark: next };
}
// 드는 것과 얻는 것의 글 (텃밭의 글과 같은 식: 얻는 것은 +, 드는 것은 -, 무엇의 숫자인지 붙인다)
const num = (n: number): string => Math.floor(n).toLocaleString('ko-KR');
export const sellGainText = (kind: SellKind, n: number, coins: number): string => `코인 +${num(coins)} · ${SELLS[kind].name} -${num(n)}개`;
