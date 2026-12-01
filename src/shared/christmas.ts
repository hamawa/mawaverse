// 크리스마스 트리 (시즌 이벤트). 순수 규칙·상수·경로만 둔다: 다른 파일을 불러오는 것은 ./maps 뿐이라 Node 내장 테스트가 그대로 불러 쓴다.
// 낚시로 장식 재료를 얻고(개인 보관), 광장의 공용 트리에 넣어 키운다 (처음에는 맵마다 하나씩이었다: 아래 "트리 자리"). 재료는 지갑(wallet)과 별개로 시즌 하위 경로에 둔다:
//   christmas/{시즌}/inv/{uid}              = { l, b, r, at, dm, dk }  내 재료 (전구·방울·리본 개수, at = 마지막 획득 서버 시각). 팔 수도 선물할 수도 없다.
//                                             dm·dk = 마지막 넣기의 맵·재료 칸: 넣기 쓰기에만 바뀌고, 규칙이 "트리·기여 칸이 바뀐 맵·칸은 정확히 이것 하나"를 newData 로 대조하는 데 쓴다
//   christmas/{시즌}/tree/{맵}              = { l, b, r }       그 맵 트리에 들어간 재료 합계 (공용)
//   christmas/{시즌}/contrib/{맵}/{uid}     = { n, l, b, r, t, o, at }  기여자 기록 (n 닉네임만. 실명 없음, t 낸 개수 합, o 마지막 넣기 작업 번호)
// 시즌마다 경로가 갈라져 있어 끝난 시즌의 기록은 건드리지 않는다. 시즌은 기기 시계가 아니라 서버 시각(serverNow)을 넘겨 고른다.
import { MAIN_MAP_ID, GARDEN_MAP_ID, GOLD_MINE_MAP_ID, WINTER_MAP_ID } from './maps';

export type XmasMaterial = 'lights' | 'bells' | 'ribbon';
export type MatKey = 'l' | 'b' | 'r';
export type Mats = Record<MatKey, number>;

export const XMAS_MATERIALS: readonly XmasMaterial[] = ['lights', 'bells', 'ribbon'];
export const MAT_KEYS: readonly MatKey[] = ['l', 'b', 'r'];
export const MATERIAL_INFO: Record<XmasMaterial, { key: MatKey; name: string; icon: string }> = {
  lights: { key: 'l', name: '전구', icon: '💡' },
  bells: { key: 'b', name: '방울', icon: '🔔' },
  ribbon: { key: 'r', name: '리본', icon: '🎀' },
};
export const matKeyOf = (m: XmasMaterial): MatKey => MATERIAL_INFO[m].key;

// 꽝이 아닌 낚시 한 번마다 독립으로 15%, 걸리면 세 가지 중 하나 (균등). 물고기 선택·등급·코인·대회 배수와 무관하다
export const DROP_CHANCE = 0.15;
export function rollMaterial(rand: () => number = Math.random): XmasMaterial | null {
  if (!(rand() < DROP_CHANCE)) return null;
  return XMAS_MATERIALS[Math.min(XMAS_MATERIALS.length - 1, Math.floor(rand() * XMAS_MATERIALS.length))];
}
// 낚시 한 줄 소식 끝에 덧붙이는 짧은 글 (2026-12-01: 재료마다 토스트를 띄우면 자동 낚시에 하루 300번꼴로 뜬다)
export const dropTag = (m: XmasMaterial): string => `🎄 ${MATERIAL_INFO[m].icon} ${MATERIAL_INFO[m].name} +1`;
export const dropText = (m: XmasMaterial): string => `🎄 ${MATERIAL_INFO[m].icon} ${MATERIAL_INFO[m].name}을(를) 얻었어요! (트리 장식 재료)`;

// ---- 시즌 ----
// 시즌 하나: 시작(포함)~끝(미포함) 서버 시각. 여기 적힌 것만 시즌이다 (브라우저 시계로 날짜를 계산하지 않는다). 규칙(database.rules)에도 같은 id·시각이 들어간다
export interface ChristmasSeason { id: string; startsAt: number; endsAt: number }
const kst = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d) - 9 * 3600_000; // 한국 시각 0시
export const CHRISTMAS_SEASONS: readonly ChristmasSeason[] = [
  // 2026-12-01 00:00 ~ 2026-12-25 24:00 (KST). 조명·캐롤·한정 판매의 크리스마스 철(shared/season.ts xmasSeason: 12/1~12/25)과 같은 기간이다
  //  (2026-12-01 저장소 주인 결정. PR 의 처음 값은 11/1~12/31 이었다). 규칙 생성기(tools/gen-christmas-rules.cjs)에도 같은 값
  { id: 'xmas2026', startsAt: kst(2026, 12, 1), endsAt: kst(2026, 12, 26) },
];
export function seasonAt(now: number, seasons: readonly ChristmasSeason[] = CHRISTMAS_SEASONS): ChristmasSeason | null {
  return seasons.find((s) => now >= s.startsAt && now < s.endsAt) ?? null;
}
// now 이후 처음 오는 시즌 시작·끝 시각 (열어 둔 탭이 새로고침 없이 시즌에 들어가고 나오게 하는 타이머용). 더 없으면 null
export function nextSeasonEdge(now: number, seasons: readonly ChristmasSeason[] = CHRISTMAS_SEASONS): number | null {
  const edges = seasons.flatMap((s) => [s.startsAt, s.endsAt]).filter((t) => t > now);
  return edges.length ? Math.min(...edges) : null;
}

// ---- 트리 단계 ----
// 재료 합계 (전구+방울+리본). 마지막 값이 완성: 그 뒤로 더 넣어도 기록은 쌓이지만 모양은 그대로.
// 2026-12-01 저장소 주인 결정으로 PR 의 처음 값(50·150·300·600·1000)의 10배: 낚시를 많이 하는 사람이 하루 2,000마리쯤이라 재료가 한 사람당 하루 300개씩 나온다.
//  처음 값이면 네 곳(4,000개)이 이틀이면 끝났다. 10배면 여럿이 2~3주 걸린다
export const TREE_THRESHOLDS: readonly number[] = [500, 1500, 3000, 6000, 10000];
export const TREE_CAP = 10000;
// 단계 n 이면 앞의 n 개가 켜진다 (그리는 쪽 규격: game/xmastree.ts). 금빛 줄 · 선물 · 가지의 눈 · 꼭대기 별 · 반짝임.
// 전구·방울·리본은 단계와 상관없이 달 때마다 보인다 (아래 ornamentCount. 2026-12-01 밤: 처음에는 이 셋이 1~3단계였고, 500개가 모일 때까지 트리가 그대로라 "장식이 안 달린다"는 제보가 왔다)
export const TREE_FEATURES = ['garland', 'gifts', 'snow', 'star', 'sparkle'] as const;
// 달 때마다 보이는 장식: 종류마다 자리가 정해져 있고(전구 48 · 방울 24 · 리본 24) 그 종류를 낸 개수의 제곱근에 비례해 찬다.
//  하나만 달아도 하나가 보이고, 처음에는 빨리 늘다가 뒤로 갈수록 천천히 는다 (1개 → 1 · 10개 → 2 · 100개 → 8 · 1,000개 → 26 · ORNAMENT_FULL → 48: 전구 기준)
export const ORNAMENT_SLOTS: Readonly<Mats> = { l: 48, b: 24, r: 24 };
export const ORNAMENT_FULL = 3334; // 한 종류가 이만큼 모이면 그 종류의 자리가 다 찬다 (TREE_CAP 의 3분의 1)
export function ornamentCount(n: number, slots: number): number {
  if (!(n > 0)) return 0;
  return Math.max(1, Math.min(slots, Math.floor(slots * Math.sqrt(n / ORNAMENT_FULL))));
}

export const emptyMats = (): Mats => ({ l: 0, b: 0, r: 0 });
const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
export function cleanMats(raw: unknown): Mats {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { l: whole(o.l), b: whole(o.b), r: whole(o.r) };
}
export const matTotal = (m: Mats): number => m.l + m.b + m.r;
export const treeStage = (total: number): number => TREE_THRESHOLDS.filter((t) => total >= t).length; // 0~5
export function treeProgress(total: number): { stage: number; shown: number; cap: number; next: number | null } {
  const stage = treeStage(total);
  return { stage, shown: Math.min(total, TREE_CAP), cap: TREE_CAP, next: TREE_THRESHOLDS[stage] ?? null };
}
export const treeFeatures = (stage: number): readonly string[] => TREE_FEATURES.slice(0, Math.max(0, Math.min(stage, TREE_FEATURES.length)));

// 넣기 요청 검사: 문제가 있으면 안내 문구, 없으면 null. count 는 1 이상 정수이고 가진 개수 이하
export function checkDeposit(inv: Mats, mat: unknown, count: unknown): string | null {
  if (typeof mat !== 'string' || !Object.hasOwn(MATERIAL_INFO, mat)) return '알 수 없는 재료예요.';
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) return '1개 이상 넣을 수 있어요.';
  if (count > inv[matKeyOf(mat as XmasMaterial)]) return '가지고 있는 재료가 모자라요.';
  return null;
}

// ---- 트리 자리 ----
// 트리는 기본 맵(광장) 한 곳에만 선다 (2026-12-01 밤 저장소 주인 결정. 처음에는 네 맵에 한 칸짜리 작은 트리가 하나씩 있었다: "너무 조촐하다").
// 크리스마스 철 동안 광장의 분수(2×2) 자리에 분수 대신 큰 트리를 그린다: 맵 데이터는 그대로 두고 그릴 때만 바꾼다 (분수 칸은 원래 지나갈 수 없어 길은 그대로다).
// 분수의 좌표는 맵에서 찾는다 (game/christmas.ts fountainSpot: 라이브 기본 맵은 관리자 편집본이라 코드에 적지 않는다). 분수가 없으면 트리도 없다.
// 발자국 둘레 한 칸(대각선 포함 12칸)에서 F 로 연다
export const TREE_MAP_ID = MAIN_MAP_ID;
export const TREE_SIZE = 2; // 발자국의 가로·세로 칸 수 (분수와 같다)
export interface TreeSpot { x: number; y: number } // 발자국의 왼쪽 위 칸
export function inTree(s: TreeSpot | null, x: number, y: number): boolean {
  return !!s && x >= s.x && x < s.x + TREE_SIZE && y >= s.y && y < s.y + TREE_SIZE;
}
export function nearTree(s: TreeSpot | null, x: number, y: number, dist = 1): boolean {
  return !!s && !inTree(s, x, y) && x >= s.x - dist && x < s.x + TREE_SIZE + dist && y >= s.y - dist && y < s.y + TREE_SIZE + dist;
}
// 기록이 있을 수 있는 맵 (경로·규칙·탈퇴 때 지우는 칸). 트리가 서는 곳은 TREE_MAP_ID 하나지만, 처음(v73)에는 다른 세 맵에도 트리가 있었다:
//  그 이름은 규칙(tools/gen-christmas-rules.cjs)에 남아 있고, 탈퇴할 때 그 칸도 같이 지운다 (화면은 이제 기본 맵에만 쓴다)
export const CHRISTMAS_MAP_IDS: readonly string[] = [MAIN_MAP_ID, GARDEN_MAP_ID, GOLD_MINE_MAP_ID, WINTER_MAP_ID];

// ---- 경로 ----
export const invPath = (season: string, uid: string): string => `christmas/${season}/inv/${uid}`;
export const treePath = (season: string, mapId: string): string => `christmas/${season}/tree/${mapId}`;
export const contribRoot = (season: string, mapId: string): string => `christmas/${season}/contrib/${mapId}`;
export const contribPath = (season: string, mapId: string, uid: string): string => `${contribRoot(season, mapId)}/${uid}`;
// 한 사람의 개인정보가 들어 있는 모든 경로 (탈퇴·거절·관리자 삭제에서 지운다). 맵 합계(tree)는 개인정보가 아니라 그대로 둔다
export function christmasUserPaths(uid: string, seasons: readonly ChristmasSeason[] = CHRISTMAS_SEASONS): string[] {
  return seasons.flatMap((s) => [invPath(s.id, uid), ...CHRISTMAS_MAP_IDS.map((m) => contribPath(s.id, m, uid))]);
}
