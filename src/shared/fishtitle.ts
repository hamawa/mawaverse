// 낚시로 받는 칭호 둘 (2026-12-23, v107, 저장소 주인 요청).
//  1) 낚시 칭호(FISH_TITLE_ID): 낚은 마릿수가 늘면 이름이 저절로 바뀐다 (FISH_STAGES). 10만 마리를 채우면 상점에서 한 번만 산다 (보통 구매. 조건은 shop.ts TITLE_NEEDS).
//     보이는 단계는 프로필 users/{uid}/ftt = { s: 단계(1~7), k?: 1 } 에 적고, 이 칭호를 달고 있을 때만 접속 표시의 tl 에 싣는다 (작명 칭호의 글자 ttn 과 같은 짜임).
//     k: 1 은 "지나온 이름을 내가 골라 두었다"는 표시다: 그동안에는 다음 단계가 돼도 저절로 바꾸지 않는다. 가장 높은 이름을 고르면 k 가 없어지고 다시 저절로 바뀐다.
//     표시용이라 규칙이 마릿수와 대조하지 않는다 (다른 달성 칭호의 조건과 같은 믿음이다).
//  2) 강태공(KING_TITLE_ID): 낚시 누적 1등 한 명만 단다. 사고팔 수 없다 (shop.ts PRIZE_IDS).
//     서버 도우미의 예약 실행이 밤 12시(한국 시각)가 지나면 모두의 도감을 한 번 세서 보관함(users/{uid}/own)에 넣고 뺀다 (worker/src/king.ts). 착용 규칙은 전과 같다 ("가진 것만").
//     누가 1등인지는 fish/king = { u, c, d, at } 에 적는다: 모두가 읽고, 관리자 말고는 화면이 못 쓴다 (fish 의 규칙 그대로다: 새로 넣은 규칙이 없다). 닉네임은 적지 않는다 (읽는 쪽이 그때의 이름을 찾는다).
// 이름은 저장소 주인이 정했다. 그날 라이브(합계만): 10만을 넘은 사람 9명 (20만 이상 3명 · 30만 이상 1명), 1등 31.0만 · 2등 27.7만 · 3등 21.1만. 많이 낚는 사람이 하루 7천 마리쯤이다.
export const FISH_TITLE_ID = 'tt-fish';
export const KING_TITLE_ID = 'tt-fisher'; // 전에는 "낚시 30만 마리" 칭호였다. id 를 그대로 쓴다 (가지고 있던 사람이 한 명이었고, 그 사람이 그날의 누적 1등이었다)
export const KING_PATH = 'fish/king';

export interface FishStage { n: number; name: string; desc: string }
// 단계는 끝에만 더한다 (적어 둔 단계 번호가 이 목록의 자리다). 이름은 8자까지 (이름표 너비)
export const FISH_STAGES: readonly FishStage[] = [
  { n: 100000, name: '낚시터 지박령', desc: '물가에 하도 오래 서 있어서 눌어붙은 사람.' },
  { n: 200000, name: '펭귄 급식 도둑', desc: '펭귄들 점심을 혼자 다 가져간 사람.' },
  { n: 300000, name: '비린내 나는 놈', desc: '손에서 비린내가 안 빠지는 사람.' },
  { n: 400000, name: '인간 원양어선', desc: '혼자서 배 한 척만큼 잡은 사람.' },
  { n: 500000, name: '용궁 출입금지', desc: '물고기를 너무 잡아가서 용궁에서 쫓겨난 사람.' },
  { n: 750000, name: '용왕 지명수배', desc: '그래도 계속 잡아서 용왕이 찾고 있는 사람.' },
  { n: 1000000, name: '용왕', desc: '결국 용왕 자리를 차지한 사람.' },
];

export interface FishTitlePick { s: number; k?: 1 } // users/{uid}/ftt
const okStage = (s: unknown): s is number => typeof s === 'number' && Number.isInteger(s) && s >= 1 && s <= FISH_STAGES.length;
/** 그 마릿수로 연 가장 높은 단계 (0 = 아직 없다) */
export function fishStage(count: number): number { return FISH_STAGES.filter((s) => count >= s.n).length; }
/** 내 칭호가 보일 단계 (적어 둔 것이 없거나 이상하면 첫 단계) */
export function shownStage(p: FishTitlePick | null | undefined): number { return okStage(p?.s) ? p.s : 1; }
/** 단계의 이름. 남의 접속 표시에서 읽은 값도 그대로 넣는다 (이상한 값이면 null: 그리지 않는다) */
export function stageName(s: unknown): string | null { return okStage(s) ? FISH_STAGES[s - 1].name : null; }
/** '10만 마리' */
export const stageText = (s: FishStage): string => `${s.n / 10000}만 마리`;

/** 도감 하나(fish/book/{uid})에 적힌 마릿수의 합. 꽝도 센다 (상점의 조건·업적 수첩과 같은 셈이다) */
export function bookTotal(book: unknown): number {
  if (!book || typeof book !== 'object') return 0;
  return Object.values(book as Record<string, { c?: unknown } | null>).reduce((s, e) => s + (typeof e?.c === 'number' && e.c > 0 ? e.c : 0), 0);
}
export interface FishKing { u: string; c: number; d: number } // u 1등의 uid · c 센 마릿수 · d 센 날(한국 날짜 번호: hours.ts kstParts 의 day)
export function kingOf(v: unknown): FishKing | null {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<FishKing>;
  return typeof o.u === 'string' && o.u && typeof o.c === 'number' ? { u: o.u, c: o.c, d: typeof o.d === 'number' ? o.d : 0 } : null;
}
