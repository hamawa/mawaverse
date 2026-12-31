import { mulberry32 } from '../shared/hash';
import { MAIN_MAP_ID, GARDEN_MAP_ID, GOLD_MINE_MAP_ID, WINTER_MAP_ID, isMapId, CLUB_MAP_ID, RACE_PARK_MAP_ID } from '../shared/maps';
import { HOME_TIERS, HOME_MAX_TIER, floorsFor, decoList, type HomeData } from '../shared/home';
import { plotSpots, yardRows } from '../shared/farm';
import type { PondTheme } from '../shared/pond';

// 바닥 타일
export const G = {
  GRASS: 0, PATH: 1, WATER: 2, FLOWER: 3, WOOD: 4, TILE_FLOOR: 5, PLAZA: 6, SAND: 7, CARPET: 8, DARK_FLOOR: 9, GRASS2: 10, PATH2: 11,
} as const;

// 금광 맵의 거대한 금덩어리가 놓인 칸: 지나갈 수 없고, 옆 칸에서 캔다 (mine.ts). 금광 맵 빌더만 쓰므로 관리자 편집기 팔레트(G 의 값들)에는 넣지 않는다
export const G_GOLD = 12;
export const G_ICE = 13;
export const G_ICE_HOLE = 14;
export const G_SNOW = 15;
export const G_MARBLE = 17; // 저택의 대리석 바닥 (저택 전용 바닥재: shared/home.ts FLOORS 의 17. 편집기 팔레트에는 없다)
export const G_PODIUM = 18; // 저택 앞마당의 전시대 (금테 두른 대리석 판): 가장자리의 금테는 render.ts 가 이웃 칸을 보고 고른다 (edgeMask)
export const G_DANCE = 16; // 클럽의 춤추는 바닥: 칸마다 빛깔이 박자에 맞춰 바뀐다 (render.ts 가 직접 그린다. 편집기 팔레트에는 없다)

// 오브젝트 (0 = 없음)
export const O = {
  NONE: 0, TREE: 1, WALL: 2, FENCE: 3, BENCH: 4, TABLE: 5, CHAIR: 6, COFFEE: 7, BOARD_L: 8, BOARD_R: 9, LAMP: 10, BUSH: 11, POT: 12, ROCK: 13,
  FOUNTAIN_TL: 14, FOUNTAIN_TR: 15, FOUNTAIN_BL: 16, FOUNTAIN_BR: 17, SIGN: 18, WALL_WINDOW: 19, MAT: 20, BOOKSHELF: 21, SOFA: 22, VENDING: 23,
  FLOWERBED: 24, HEDGE: 25, PINE: 26, COUNTER: 27, STUMP: 28, WALL_SIDE: 29, TABLE_ROUND: 30, PLANT: 31, UMBRELLA: 32, ARCADE: 33,
} as const;

export const GROUND_NAMES: Record<number, string> = {
  0: '잔디', 1: '길', 2: '물', 3: '꽃밭', 4: '나무 바닥', 5: '타일 바닥', 6: '광장 돌', 7: '모래', 8: '카펫', 9: '어두운 바닥', 10: '진한 잔디', 11: '자갈길',
};
export const OBJECT_NAMES: Record<number, string> = {
  0: '지우기', 1: '나무', 2: '벽', 3: '울타리', 4: '벤치', 5: '테이블', 6: '의자', 7: '커피머신', 8: '게시판(좌)', 9: '게시판(우)', 10: '가로등', 11: '덤불', 12: '화분', 13: '바위',
  14: '분수(좌상)', 15: '분수(우상)', 16: '분수(좌하)', 17: '분수(우하)', 18: '표지판', 19: '창문 벽', 20: '출입 매트', 21: '책장', 22: '소파', 23: '자판기',
  24: '화단', 25: '생울타리', 26: '소나무', 27: '카운터', 28: '그루터기', 29: '옆 벽', 30: '원탁', 31: '화초', 32: '파라솔', 33: '오락기',
};

// 집 안에만 놓이는 가구 (2026-11-17, buildHomeMap). 관리자 편집기 팔레트(O 의 값들)에는 넣지 않는다
export const O_BED = 34;    // 침대: 주인이 보고 F 로 겨울잠
export const O_CHEST = 35;  // 창고 상자: 주인이 보고 F 로 집 창 열기
// 고급 가구 (2026-11-18. 집 안에만 놓인다: shared/home.ts FURNITURE 의 번호와 같아야 한다)
export const O_FIREPLACE = 36, O_AQUARIUM = 37, O_PIANO = 38, O_TV = 39, O_GOLD_VASE = 40, O_GOLD_STATUE = 41;
// 벽지를 바른 벽: 벽지 n(1~3)마다 벽·옆 벽·창문 벽 세 가지 (42부터 차례로)
export const WALLPAPER_BASE = 42, WALLPAPER_COUNT = 3;
// 클럽 (2026-11-18): 스피커(두 칸 높이)와 디제이 탁자
export const O_SPEAKER = 51, O_DJ = 52;
// 바깥 게임으로 가는 오락기 (2026-11-20, 사용자 요청: 동물원 탈출 대소동). zone kind 'link' 와 함께 놓는다. 편집기 팔레트에는 없다 (라이브 맵에는 admin SDK 로 넣는다)
export const O_ARCADE_ZOO = 53;
// 꼬마 트리 (2026-11-21, 크리스마스 한정 가구. 집 안에만 놓인다: shared/home.ts FURNITURE 의 번호와 같아야 한다). 두 칸 높이. 전구와 별은 render.ts 가 얹는다
export const O_XMAS_TREE = 54;
// 앞마당 밭 (shared/farm.ts): 집 안 맵의 앞마당에만 놓인다. 길은 막고, 간 흙·작물은 render.ts 가 얹는다. 편집기 팔레트에는 없다
export const O_FARM_PLOT = 55;
export function wallpaperObjects(n: number | null | undefined): { wall: number; side: number; window: number } | null {
  if (!n || n < 1 || n > WALLPAPER_COUNT || n % 1 !== 0) return null;
  const b = WALLPAPER_BASE + (n - 1) * 3;
  return { wall: b, side: b + 1, window: b + 2 };
}

// 저택 (집 4단계)의 벽·정면·정문·앞마당 (2026-12-14, 저장소 주인 요청: 저택답게). 집 안 맵 빌더만 쓴다. 편집기 팔레트에는 없다
export const MANSION_WALL_BASE = 56; // 벽지 n(0 기본 · 1~3)마다 벽·옆 벽·창문 벽 세 가지 (56부터 차례로 12개)
export const O_MFRONT = 68, O_MFRONT_WIN = 69, O_MFRONT_PILLAR = 70; // 마당에서 보이는 정면 벽: 돌벽 · 창 · 문 옆 기둥
export const O_MDOOR = 71;       // 정문 (지나갈 수 있다)
export const O_GATE_LAMP = 72;   // 대문 기둥과 등 (두 칸 높이)
export const O_ROYAL_BED = 73, O_ROYAL_CHEST = 74; // 저택의 침대·창고 상자 (하는 일은 O_BED·O_CHEST 와 같다)
export const O_TOPIARY = 75;     // 다듬은 정원수 (두 칸 높이)
// 저택의 사람들과 전시용 차: 보이기만 한다 (말을 걸거나 탈 수 없다. 길은 막는다)
export const O_GUARD = 76;                       // 대문 옆의 경호원 (두 칸 높이)
export const O_SERVANT_L = 77, O_SERVANT_R = 78; // 정문 앞의 집사·메이드: 길 쪽으로 허리 숙여 인사한다 (두 칸 높이)
export const O_SHOWCAR = 79, SHOWCAR_W = 5;      // 앞마당 전시대 위의 차 (가로 다섯 칸 79~83: 차는 가운데 네 칸쯤이고 양 끝은 여백 · 두 칸 높이)
// 수상한 낚시터에 놓인, 건드리면 벌칙인 것 (2026-12-24, shared/pond.ts 의 prank): 봄 금도끼 · 여름 수박 · 가을 허수아비. 당한 뒤 한 시간은 뒤의 셋으로 그린다. 편집기 팔레트에는 없다
export const O_GOLD_AXE = 84, O_MELON = 85, O_SCARECROW = 86, O_GOLD_AXE_GONE = 87, O_MELON_PICKED = 88, O_SCARECROW_BARE = 89;
export const PRANK_DONE: Readonly<Record<number, number>> = { [O_GOLD_AXE]: O_GOLD_AXE_GONE, [O_MELON]: O_MELON_PICKED, [O_SCARECROW]: O_SCARECROW_BARE };
export const WALKABLE_OBJECTS = new Set<number>([O.NONE, O.MAT, O_MDOOR]);
// 들어갈 수 없는 바닥. 물은 수영으로 들어갈 수 있으므로 현재 비어 있음
export const SOLID_GROUND = new Set<number>([G_GOLD, G_ICE_HOLE]);
// 2타일 높이로 그려지는 오브젝트 (아랫칸 기준, 윗칸을 덮음)
export const TALL_OBJECTS = new Set<number>([O.TREE, O.PINE, O.LAMP, O.SIGN, O.BOARD_L, O.BOARD_R, O.BOOKSHELF, O.VENDING, O.UMBRELLA, O.ARCADE, O_GOLD_STATUE, O_SPEAKER, O_ARCADE_ZOO, O_XMAS_TREE, O_GATE_LAMP, O_TOPIARY, O_SHOWCAR, O_SHOWCAR + 1, O_SHOWCAR + 2, O_SHOWCAR + 3, O_SHOWCAR + 4, O_GUARD, O_SERVANT_L, O_SERVANT_R, O_SCARECROW, O_SCARECROW_BARE]);

export interface Zone {
  id: string;
  kind: 'room' | 'casino' | 'board' | 'label' | 'fish' | 'arcade' | 'portal' | 'mine' | 'link' | 'paddock' | 'teller' | 'track'; // link: 바깥 게임으로 가는 오락기 (옆에서 F → 확인 창 → 새 탭. 어디로 가는지는 zone id 로 shared/links.ts 에서 찾는다), mine: 거대한 금덩어리(금광 맵에만. 그림 한 장으로 그린다), room: 옛 커피 내기 방(2026-11-12 에 없앴다. 저장된 맵에 남아 있어도 아무 동작 없다), casino: 카지노(정원 있음. 들어가면 자리에 고정), fish: 낚시 기록 표지판, arcade: 두더지 잡기 오락기 (옆에서 F), portal: 다른 맵으로 이동, paddock: 예시장(경마공원. 안은 말이 다니는 그림이라 유저가 못 들어간다. 옆에서 F → 출전마 카드), teller: 발매소 창구(경마공원. 옆에서 F → 마권 구매 판), track: 주로·지하마도(경마공원. 말이 다니는 그림이라 유저가 못 들어간다)
  x: number; y: number; w: number; h: number;
  cap?: number;
  door?: { x: number; y: number };
  exit?: { x: number; y: number };
  label?: string;
  targetMap?: string;                       // 포탈(옛 형식): 목적지 하나
  targetSpawn?: { x: number; y: number };
  targets?: PortalDest[];                   // 포탈: 행선지 목록. 2개 이상이면 F 를 눌렀을 때 고르는 창이 뜬다 (2026-11-11)
}
// 포탈 행선지 하나. spawn 이 없으면 그 맵의 시작 자리, label·desc 가 없으면 맵 기본 이름·설명 (portal.ts MAP_INFO)
export interface PortalDest { map: string; spawn?: { x: number; y: number }; label?: string; desc?: string }
export const PORTAL_MAX_DESTS = 6;
// 포탈의 행선지 목록. 옛 형식(targetMap 하나)은 1개짜리로 읽는다: 이미 저장된 맵을 고치지 않아도 된다
export function portalDests(z: { targets?: PortalDest[] | null; targetMap?: string; targetSpawn?: { x: number; y: number } | null }): PortalDest[] {
  if (Array.isArray(z.targets) && z.targets.length) return z.targets;
  return z.targetMap ? [{ map: z.targetMap, ...(z.targetSpawn ? { spawn: z.targetSpawn } : {}) }] : [];
}
function validPortalDest(d: unknown): boolean {
  if (!d || typeof d !== 'object') return false;
  const o = d as Record<string, unknown>;
  if (!isMapId(o.map)) return false;
  if (o.spawn !== undefined && o.spawn !== null) {
    if (typeof o.spawn !== 'object') return false;
    const s = o.spawn as Record<string, unknown>;
    if (!Number.isInteger(s.x) || !Number.isInteger(s.y)) return false;
  }
  if (o.label !== undefined && typeof o.label !== 'string') return false;
  if (o.desc !== undefined && typeof o.desc !== 'string') return false;
  return true;
}

export const RESERVED_MAP_IDS = [MAIN_MAP_ID, 'default', GARDEN_MAP_ID, GOLD_MINE_MAP_ID, WINTER_MAP_ID, CLUB_MAP_ID, RACE_PARK_MAP_ID] as const;

export function isReservedMapId(id: string): boolean {
  return (RESERVED_MAP_IDS as readonly string[]).includes(id);
}

export function validatePortalZone(z: unknown): z is Zone {
  if (!z || typeof z !== 'object') return false;
  const zone = z as Record<string, unknown>;
  if (zone.kind !== 'portal') return false;
  if (typeof zone.id !== 'string' || !zone.id.trim()) return false;
  if (!Number.isInteger(zone.x) || !Number.isInteger(zone.y)) return false;
  if (!Number.isInteger(zone.w) || (zone.w as number) <= 0) return false;
  if (!Number.isInteger(zone.h) || (zone.h as number) <= 0) return false;
  // 행선지: 목록(targets, 1~6개)이 있으면 그것을, 없으면 옛 형식 targetMap 하나를 본다
  if (zone.targets !== undefined && zone.targets !== null) {
    if (!Array.isArray(zone.targets) || zone.targets.length < 1 || zone.targets.length > PORTAL_MAX_DESTS || !zone.targets.every(validPortalDest)) return false;
    if (zone.targetMap !== undefined && !isMapId(zone.targetMap)) return false;
  } else if (typeof zone.targetMap !== 'string' || !isMapId(zone.targetMap)) return false;
  if (zone.targetSpawn !== undefined && zone.targetSpawn !== null) {
    if (typeof zone.targetSpawn !== 'object') return false;
    const ts = zone.targetSpawn as Record<string, unknown>;
    if (!Number.isInteger(ts.x) || !Number.isInteger(ts.y)) return false;
  }
  if (zone.label !== undefined && typeof zone.label !== 'string') return false;
  return true;
}

export function validateZone(z: unknown): z is Zone {
  if (!z || typeof z !== 'object') return false;
  const zone = z as Record<string, unknown>;
  if (typeof zone.id !== 'string' || !zone.id.trim()) return false;
  if (!Number.isInteger(zone.x) || !Number.isInteger(zone.y)) return false;
  if (!Number.isInteger(zone.w) || (zone.w as number) <= 0) return false;
  if (!Number.isInteger(zone.h) || (zone.h as number) <= 0) return false;
  if (zone.kind === 'portal') return validatePortalZone(z);
  const validKinds = new Set(['room', 'casino', 'board', 'label', 'fish', 'arcade', 'link', 'paddock', 'teller', 'track']);
  if (typeof zone.kind !== 'string' || !validKinds.has(zone.kind)) return false;
  return true;
}

export interface MapData {
  id: string;
  name: string;
  w: number;
  h: number;
  ground: number[];
  objects: number[];
  pond?: PondTheme; // 수상한 낚시터이고 지금 어느 철의 모습인지 (buildPondMap 이 넣는다. 다른 맵에는 없다): 낚시·날씨·눈놀이·그림이 전부 이것을 본다
  dirs?: Record<number, number>; // 집 안에 놓은 가구의 방향 (칸 번호 y*w+x → 1 왼쪽 · 2 오른쪽 · 3 뒤. 저장되는 맵에는 없다: buildHomeMap 이 넣는다)
  zones: Zone[];
  spawn: { x: number; y: number };
  version?: number;
  updatedAt?: number;
}

// 탁자 옆 의자는 탁자를 본다 (2026-11-20 사용자 요청: 마주 보고 앉게). 왼쪽·오른쪽에 탁자가 있으면 그쪽을, 위에 있으면 뒤를 본다(등이 보인다). 아래에 있으면 원래대로 앞.
// 방향을 따로 정한 칸은 그대로 둔다. 맵 데이터의 오브젝트 id 는 건드리지 않고 MapData.dirs 만 채운다 (그리기·앉는 방향이 이 값을 본다).
// 집 안에서는 부르지 않는다: 집의 가구 방향은 주인이 꾸미기 모드에서 직접 정한다 (world.setMap)
export function faceChairs(m: MapData): void {
  const table = (x: number, y: number): boolean => { if (!inBounds(m, x, y)) return false; const o = m.objects[y * m.w + x]; return o === O.TABLE || o === O.TABLE_ROUND; };
  const dirs: Record<number, number> = { ...(m.dirs || {}) };
  let n = 0;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const i = y * m.w + x;
    if (m.objects[i] !== O.CHAIR || dirs[i] !== undefined) continue;
    const d = table(x + 1, y) ? 2 : table(x - 1, y) ? 1 : table(x, y - 1) ? 3 : 0;
    if (d) { dirs[i] = d; n++; }
  }
  if (n) m.dirs = dirs;
}

export function inBounds(m: MapData, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < m.w && y < m.h;
}
export function groundAt(m: MapData, x: number, y: number): number { return inBounds(m, x, y) ? m.ground[y * m.w + x] : G.WATER; }
export function objectAt(m: MapData, x: number, y: number): number { return inBounds(m, x, y) ? m.objects[y * m.w + x] : O.WALL; }
export function isWater(m: MapData, x: number, y: number): boolean { return inBounds(m, x, y) && m.ground[y * m.w + x] === G.WATER; }
export function isFishable(m: MapData, x: number, y: number): boolean {
  return inBounds(m, x, y) && (isWater(m, x, y) || groundAt(m, x, y) === G_ICE_HOLE); // 얼음 구멍은 겨울의 수상한 낚시터에만 있다
}
// 서서 낚을 수 있는 자리와 그때 볼 방향, (x, y) 에서 가까운 순서로 (물에 들어가 있는 칸은 뺀다: 헤엄치면서는 못 낚는다)
export function fishSpots(m: MapData, x: number, y: number): { x: number; y: number; dir: 0 | 1 | 2 | 3 }[] {
  const out: { x: number; y: number; dir: 0 | 1 | 2 | 3; d: number }[] = [];
  for (let b = 0; b < m.h; b++) for (let a = 0; a < m.w; a++) {
    if (!isWalkable(m, a, b) || isWater(m, a, b)) continue;
    const dir = ([0, 1, 2, 3] as const).find((d) => isFishable(m, a + (d === 2 ? 1 : d === 1 ? -1 : 0), b + (d === 0 ? 1 : d === 3 ? -1 : 0)));
    if (dir !== undefined) out.push({ x: a, y: b, dir, d: Math.hypot(a - x, b - y) });
  }
  return out.sort((p, q) => p.d - q.d);
}
// 보간된(소수) 타일 좌표에서 물에 잠긴 정도 0..1. 물가를 드나들 때 부드럽게 가라앉고 떠오르도록 이웃 타일과 섞는다
export function waterDepth(m: MapData, fx: number, fy: number): number {
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const w = (x: number, y: number) => (isWater(m, x, y) ? 1 : 0);
  const top = w(x0, y0) * (1 - tx) + w(x0 + 1, y0) * tx;
  const bottom = w(x0, y0 + 1) * (1 - tx) + w(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

export function isWalkable(m: MapData, x: number, y: number): boolean {
  if (!inBounds(m, x, y)) return false;
  if (SOLID_GROUND.has(m.ground[y * m.w + x])) return false;
  // 경마공원: 주로·지하마도·예시장 안은 말의 그림이 다니는 자리라 유저가 못 들어간다 (펜스로 막힌 예시장은 zone 으로 한 번 더 막는다)
  for (const z of m.zones) if ((z.kind === 'track' || z.kind === 'paddock') && zoneContains(z, x, y)) return false;
  return WALKABLE_OBJECTS.has(m.objects[y * m.w + x]);
}

// 정원이 있는 방(카지노) 중 (x,y)를 품은 것
export function roomAt(m: MapData, x: number, y: number): Zone | undefined {
  return m.zones.find((z) => z.kind === 'casino' && x >= z.x && y >= z.y && x < z.x + z.w && y < z.y + z.h);
}
// 카지노에 들어온 사람을 앉힐 자리: 방 안의 걸을 수 있는 빈 칸 중 문에서 가장 먼 칸. 문 칸은 다음 사람이 들어올 수 있게 비워 둔다 (2026-11-12)
export function roomSeat(m: MapData, z: Zone, occupied: (x: number, y: number) => boolean): { x: number; y: number } | null {
  const door = z.door || { x: z.x + Math.floor(z.w / 2), y: z.y + z.h - 1 };
  let best: { x: number; y: number } | null = null, bestD = -1;
  for (let y = z.y; y < z.y + z.h; y++) for (let x = z.x; x < z.x + z.w; x++) {
    if ((x === door.x && y === door.y) || !isWalkable(m, x, y) || occupied(x, y)) continue;
    const d = Math.abs(x - door.x) + Math.abs(y - door.y);
    if (d > bestD) { bestD = d; best = { x, y }; }
  }
  return best;
}
export function zoneContains(z: Zone, x: number, y: number): boolean {
  return x >= z.x && y >= z.y && x < z.x + z.w && y < z.y + z.h;
}
export function nearZone(z: Zone, x: number, y: number, dist = 1): boolean {
  return x >= z.x - dist && y >= z.y - dist && x < z.x + z.w + dist && y < z.y + z.h + dist;
}
export function portalNear(m: MapData, x: number, y: number): Zone | undefined {
  const near = m.zones.filter((z) => z.kind === 'portal' && nearZone(z, x, y));
  if (near.length === 0) return undefined;
  return near.find((z) => zoneContains(z, x, y)) || near[0];
}
export function labelAt(m: MapData, x: number, y: number): string | undefined {
  return m.zones.find((z) => z.kind === 'label' && zoneContains(z, x, y))?.label;
}

// 가까운 빈 타일 찾기 (BFS). 물은 건너뛴다: 스폰이나 순간이동으로 물속에 떨어지지 않도록
export function findFreeTile(m: MapData, sx: number, sy: number, occupied: (x: number, y: number) => boolean, avoidRooms = true): { x: number; y: number } {
  const seen = new Set<string>();
  const q: [number, number][] = [[sx, sy]];
  seen.add(`${sx},${sy}`);
  while (q.length) {
    const [x, y] = q.shift()!;
    if (isWalkable(m, x, y) && !isWater(m, x, y) && !occupied(x, y) && !(avoidRooms && roomAt(m, x, y))) return { x, y };
    for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
      if (!seen.has(k) && inBounds(m, nx, ny) && seen.size < 4000) { seen.add(k); q.push([nx, ny]); }
    }
  }
  return { x: sx, y: sy };
}

// 분수(2×2)의 왼쪽 위 칸. 분수 네 칸이 제 모양으로 놓인 곳을 맵에서 찾는다: 없으면 null.
// 라이브 기본 맵은 관리자 편집본이라 좌표를 코드에 적지 않는다 (분수를 옮기면 큰 트리·케이크·종도 따라간다)
export function fountainSpot(map: MapData): { x: number; y: number } | null {
  for (let y = 0; y < map.h - 1; y++) for (let x = 0; x < map.w - 1; x++) {
    if (objectAt(map, x, y) === O.FOUNTAIN_TL && objectAt(map, x + 1, y) === O.FOUNTAIN_TR && objectAt(map, x, y + 1) === O.FOUNTAIN_BL && objectAt(map, x + 1, y + 1) === O.FOUNTAIN_BR) return { x, y };
  }
  return null;
}
// 앉을 수 있는 가구인가 (벤치 · 의자 · 소파)
export function isSeatAt(m: MapData, x: number, y: number): boolean { const o = objectAt(m, x, y); return o === O.BENCH || o === O.CHAIR || o === O.SOFA; }

// 접속할 때 서는 자리 (2026-12-22, v104, 저장소 주인 제보: 강제 새로고침을 하면 광장 말고 다른 맵의 사람들이 시작 자리에 모인다).
//  - 마지막 자리가 의자면 그 의자에 다시 앉는다(sit). 전에는 "걸어서 못 들어가는 칸"이라고 버리고 맵의 시작 자리로 보냈다: 정원 벤치에 앉아 낚시하던 사람들이 그랬다.
//    그새 누가 그 의자에 앉았으면 의자 옆의 빈 칸
//  - 카지노 방 안이었으면 그 방의 문 앞 (방의 자리와 판은 다시 들어가서 잡는다)
//  - 걸을 수 있는 칸이면 그 칸 (누가 있으면 옆의 빈 칸). 그 밖에는(가구가 놓였거나 맵이 바뀌었다) 맵의 시작 자리
// taken: 다른 사람이 있거나 막혀 있는 칸
export function startSpot(m: MapData, last: { x: number; y: number } | null | undefined, taken: (x: number, y: number) => boolean): { x: number; y: number; sit: boolean } {
  const near = (p: { x: number; y: number }) => ({ ...findFreeTile(m, p.x, p.y, taken, true), sit: false });
  if (!last || !inBounds(m, last.x, last.y)) return near(m.spawn);
  const room = roomAt(m, last.x, last.y);
  if (room) return near(room.exit || { x: room.x, y: room.y + room.h });
  if (isSeatAt(m, last.x, last.y)) return taken(last.x, last.y) ? near(last) : { x: last.x, y: last.y, sit: true };
  return near(isWalkable(m, last.x, last.y) ? last : m.spawn);
}

export function emptyMap(id: string, name: string, w: number, h: number): MapData {
  return { id, name, w, h, ground: new Array(w * h).fill(G.GRASS), objects: new Array(w * h).fill(0), zones: [], spawn: { x: Math.floor(w / 2), y: Math.floor(h / 2) }, version: 1 };
}

// 커피 거리의 건물과 장식. 기본 맵 생성과, 관리자 편집본 맵에 같은 거리를 덧씌우는 데(tools) 같이 쓴다.
// 건물은 y 5~9(문은 9번 줄 매트), 길은 y 10~11. 그림방 x 7~14 (2026-11-30), 포커 방 x 17~24, 경마장 x 34~41, 슬롯 방 x 44~51 (2026-11-12). 포커 방 자리에는 커피 내기 10인실이 있었다(같은 날 없앰)
// 방은 모두 kind 'casino' 이고 zone id 로 어떤 판을 띄울지 정한다 (world.ts syncCasinoPanel): casino 경마 · slots 슬롯·홀짝 · poker 인디언 포커 · draw 그림 퀴즈. id 'casino' 는 경마 코드와 rooms/casino 가 쓰니 바꾸지 말 것
export const COFFEE_STREET_ROWS: [number, number] = [3, 11]; // 덧씌울 때 다시 그리는 줄 범위 (포함)
export function buildCoffeeStreet(m: MapData, setO: (x: number, y: number, id: number) => void, building: (x: number, y: number, w: number, h: number, doorX: number, floor: number) => void): void {
  {
    const cw = 6, ch = 3, bw = cw + 2, bh = ch + 2, cx = 17, top = 10 - bh, doorX = cx + Math.floor(bw / 2);
    building(cx, top, bw, bh, doorX, G.WOOD);
    m.zones.push({ id: 'poker', kind: 'casino', x: cx + 1, y: top + 1, w: cw, h: ch + 1, cap: 10, door: { x: doorX, y: 9 }, exit: { x: doorX, y: 10 }, label: '🃏 포커 방' });
  }
  {
    const cw = 6, ch = 3, bw = cw + 2, bh = ch + 2, cx = 34, top = 10 - bh, doorX = cx + Math.floor(bw / 2);
    building(cx, top, bw, bh, doorX, G.CARPET);
    m.zones.push({ id: 'casino', kind: 'casino', x: cx + 1, y: top + 1, w: cw, h: ch + 1, cap: 10, door: { x: doorX, y: 9 }, exit: { x: doorX, y: 10 }, label: '🏇 경마장' });
  }
  {
    const cw = 6, ch = 3, bw = cw + 2, bh = ch + 2, cx = 44, top = 10 - bh, doorX = cx + Math.floor(bw / 2);
    building(cx, top, bw, bh, doorX, G.DARK_FLOOR);
    m.zones.push({ id: 'slots', kind: 'casino', x: cx + 1, y: top + 1, w: cw, h: ch + 1, cap: 10, door: { x: doorX, y: 9 }, exit: { x: doorX, y: 10 }, label: '🎰 슬롯 방' });
  }
  {
    // 그림방 (2026-11-30, 그림 퀴즈: shared/draw.ts). 포커 방 왼쪽 x 7~14. 광장에서 올라오는 길 위(x 26~33)에 두려 했지만 그 자리의 벤치 (30,9) 가 마피아 미션 자리라 옮기지 않았다.
    // zone id 'draw' 는 world.ts syncCasinoPanel 과 규칙의 rooms/draw 가 쓴다
    const cw = 6, ch = 3, bw = cw + 2, bh = ch + 2, cx = 7, top = 10 - bh, doorX = cx + Math.floor(bw / 2);
    building(cx, top, bw, bh, doorX, G.TILE_FLOOR);
    m.zones.push({ id: 'draw', kind: 'casino', x: cx + 1, y: top + 1, w: cw, h: ch + 1, cap: 10, door: { x: doorX, y: 9 }, exit: { x: doorX, y: 10 }, label: '🎨 그림방' });
  }
  // 거리 장식 (건물 x 7~14 · 17~24 · 34~41 · 44~51 은 피한다. 그림방 자리에 있던 가로등 11 · 벤치 14 · 화분 8 · 나무 13 · 덤불 9 는 뺐다)
  for (const x of [3, 27, 55]) setO(x, 9, O.LAMP);
  for (const x of [6, 30, 53]) setO(x, 9, O.BENCH);
  for (const x of [16, 25, 32, 43, 57]) setO(x, 9, O.POT);
  for (const x of [5, 54]) setO(x, 7, O.TREE);
  for (const x of [28]) setO(x, 6, O.BUSH);
}

export function buildDefaultMap(): MapData {
  const W = 60, H = 40;
  const m = emptyMap('default', 'MawaVerse 기본 맵', W, H);
  const rnd = mulberry32(534001398); // 기본 맵 꾸밈의 난수 씨앗 (맵 모양이 바뀌지 않게 고정된 값)
  const setG = (x: number, y: number, id: number) => { if (inBounds(m, x, y)) m.ground[y * W + x] = id; };
  const setO = (x: number, y: number, id: number) => { if (inBounds(m, x, y)) m.objects[y * W + x] = id; };
  const fillG = (x: number, y: number, w: number, h: number, id: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) setG(x + i, y + j, id); };
  const getO = (x: number, y: number) => objectAt(m, x, y);
  const getG = (x: number, y: number) => groundAt(m, x, y);

  // 잔디 변화 + 꽃
  for (let i = 0; i < W * H; i++) {
    const r = rnd();
    if (r < 0.12) m.ground[i] = G.GRASS2;
    else if (r < 0.16) m.ground[i] = G.FLOWER;
  }
  // 테두리 나무
  for (let x = 0; x < W; x++) { setO(x, 0, rnd() < 0.5 ? O.TREE : O.PINE); setO(x, H - 1, rnd() < 0.5 ? O.TREE : O.PINE); }
  for (let y = 0; y < H; y++) { setO(0, y, rnd() < 0.5 ? O.TREE : O.PINE); setO(W - 1, y, rnd() < 0.5 ? O.TREE : O.PINE); }

  // 건물 생성 도우미: 외곽 벽 + 내부 바닥 + 문(아래쪽 벽)
  const building = (x: number, y: number, w: number, h: number, doorX: number, floor: number, side: 'bottom' | 'right' | 'left' = 'bottom') => {
    fillG(x, y, w, h, floor);
    for (let i = 0; i < w; i++) { setO(x + i, y, O.WALL); setO(x + i, y + h - 1, O.WALL); }
    for (let j = 1; j < h - 1; j++) { setO(x, y + j, O.WALL_SIDE); setO(x + w - 1, y + j, O.WALL_SIDE); }
    if (side === 'bottom') { setO(doorX, y + h - 1, O.MAT); setG(doorX, y + h - 1, floor); }
    else if (side === 'right') { setO(x + w - 1, doorX, O.MAT); setG(x + w - 1, doorX, floor); }
    else { setO(x, doorX, O.MAT); setG(x, doorX, floor); }
    // 창문
    for (let i = 2; i < w - 2; i += 3) if (getO(x + i, y) === O.WALL) setO(x + i, y, O.WALL_WINDOW);
  };

  // ---- 중앙 광장 ----
  fillG(20, 14, 20, 13, G.PLAZA);
  setO(29, 17, O.BOARD_L); setO(30, 17, O.BOARD_R);
  m.zones.push({ id: 'board', kind: 'board', x: 29, y: 17, w: 2, h: 1, label: '게시판' });
  setO(29, 22, O.FOUNTAIN_TL); setO(30, 22, O.FOUNTAIN_TR); setO(29, 23, O.FOUNTAIN_BL); setO(30, 23, O.FOUNTAIN_BR);
  for (const [x, y] of [[21, 15], [38, 15], [21, 25], [38, 25]]) setO(x, y, O.LAMP);
  for (const [x, y] of [[24, 19], [35, 19], [24, 24], [35, 24]]) setO(x, y, O.BENCH);
  for (const [x, y] of [[23, 15], [36, 15], [23, 26], [36, 26]]) setO(x, y, O.PLANT);
  m.zones.push({ id: 'lbl-plaza', kind: 'label', x: 20, y: 14, w: 20, h: 13, label: '중앙 광장' });

  // ---- 커피 거리 (북쪽): 🃏 포커 방 + 🏇 경마장 + 🎰 슬롯 방 (커피 내기 방은 2026-11-12 에 없앴다) ----
  fillG(1, 10, 58, 2, G.PATH);
  fillG(29, 12, 2, 2, G.PATH);
  buildCoffeeStreet(m, setO, building);
  m.zones.push({ id: 'lbl-coffee', kind: 'label', x: 1, y: 3, w: 58, h: 9, label: '커피 거리' });

  // ---- 라운지 (서쪽) ----
  building(3, 15, 14, 12, 20, G.WOOD, 'right');
  fillG(17, 20, 3, 1, G.PATH);
  fillG(8, 19, 4, 5, G.CARPET);
  setO(4, 16, O.VENDING); setO(5, 16, O.COFFEE); setO(6, 16, O.COUNTER);
  setO(8, 16, O.SOFA); setO(9, 16, O.SOFA); setO(11, 16, O.SOFA); setO(12, 16, O.SOFA);
  setO(14, 16, O.BOOKSHELF); setO(15, 16, O.BOOKSHELF);
  setO(7, 21, O.TABLE_ROUND); setO(6, 21, O.CHAIR); setO(8, 21, O.CHAIR);
  setO(12, 21, O.TABLE_ROUND); setO(11, 21, O.CHAIR); setO(13, 21, O.CHAIR);
  setO(4, 25, O.PLANT); setO(15, 25, O.PLANT); setO(4, 20, O.POT); setO(15, 23, O.POT);
  m.zones.push({ id: 'lbl-lounge', kind: 'label', x: 3, y: 15, w: 14, h: 12, label: '라운지' });
  setO(18, 19, O.SIGN);

  // ---- 공원 (동쪽) ----
  fillG(40, 20, 5, 1, G.PATH);
  fillG(44, 16, 1, 10, G.PATH2); fillG(53, 16, 1, 10, G.PATH2);
  fillG(44, 16, 10, 1, G.PATH2); fillG(44, 25, 10, 1, G.PATH2);
  fillG(45, 17, 8, 8, G.GRASS);
  fillG(46, 18, 6, 5, G.WATER);
  fillG(45, 17, 8, 1, G.SAND); fillG(45, 23, 8, 2, G.SAND); fillG(45, 18, 1, 5, G.SAND); fillG(52, 18, 1, 5, G.SAND);
  setO(45, 17, O.ROCK); setO(52, 17, O.ROCK); setO(45, 24, O.ROCK); setO(52, 24, O.ROCK);
  setO(46, 24, O.BENCH); setO(51, 24, O.BENCH);
  for (let i = 0; i < 26; i++) {
    const x = 41 + Math.floor(rnd() * 17), y = 13 + Math.floor(rnd() * 24);
    if (getO(x, y) === 0 && getG(x, y) !== G.PATH && getG(x, y) !== G.PATH2 && getG(x, y) !== G.WATER && getG(x, y) !== G.SAND && !(x >= 44 && x <= 53 && y >= 16 && y <= 25))
      setO(x, y, rnd() < 0.5 ? O.TREE : rnd() < 0.5 ? O.PINE : O.BUSH);
  }
  for (const [x, y] of [[42, 14], [56, 14], [42, 30], [56, 30]]) setO(x, y, O.FLOWERBED);
  for (const [x, y] of [[48, 28], [50, 28]]) setO(x, y, O.STUMP);
  setO(43, 20, O.LAMP); setO(54, 20, O.LAMP);
  // 낚시 기록 표지판 (연못 서쪽 모래밭)
  setO(45, 20, O.SIGN);
  m.zones.push({ id: 'fishsign', kind: 'fish', x: 45, y: 20, w: 1, h: 1, label: '낚시 기록' });
  // 광장 오른쪽 위 구석의 두더지 잡기 오락기
  for (const [ax, ay] of [[38, 15], [37, 15], [38, 16], [21, 15]]) {
    if (m.objects[ay * m.w + ax] === O.NONE) {
      setO(ax, ay, O.ARCADE); m.zones.push({ id: 'arcade', kind: 'arcade', x: ax, y: ay, w: 1, h: 1, label: '두더지 잡기' });
      // 그 옆에 동물원 탈출 오락기 (2026-11-20. zone id 'zoo' 가 shared/links.ts 의 주소를 가리킨다). 왼쪽 칸의 화초는 치우고 그 자리에 (사용자 결정. 라이브 맵도 같다)
      for (const zx of [ax - 1, ax + 1]) { const zo = m.objects[ay * m.w + zx]; if (zo === O.NONE || (zx === ax - 1 && zo === O.PLANT)) { setO(zx, ay, O_ARCADE_ZOO); m.zones.push({ id: 'zoo', kind: 'link', x: zx, y: ay, w: 1, h: 1, label: '동물원 탈출 대소동' }); break; } }
      break;
    }
  }
  m.zones.push({ id: 'lbl-park', kind: 'label', x: 40, y: 13, w: 19, h: 25, label: '공원' });

  // ---- 정원 / 야외 카페 (남쪽) ----
  fillG(29, 27, 2, 3, G.PATH);
  for (let x = 20; x < 40; x++) if (x < 29 || x > 30) setO(x, 29, O.HEDGE);
  fillG(20, 30, 20, 8, G.GRASS);
  fillG(29, 30, 2, 7, G.PATH);
  setO(24, 32, O.TABLE_ROUND); setO(23, 32, O.CHAIR); setO(25, 32, O.CHAIR); setO(24, 31, O.UMBRELLA);
  setO(35, 32, O.TABLE_ROUND); setO(34, 32, O.CHAIR); setO(36, 32, O.CHAIR); setO(35, 31, O.UMBRELLA);
  setO(26, 35, O.BENCH); setO(33, 35, O.BENCH);
  for (let x = 21; x < 39; x += 2) if (x < 28 || x > 31) setO(x, 37, O.FLOWERBED);
  setO(21, 31, O.LAMP); setO(38, 31, O.LAMP);
  for (let y = 30; y < 38; y++) { setO(19, y, O.FENCE); setO(40, y, O.FENCE); }
  m.zones.push({ id: 'lbl-garden', kind: 'label', x: 20, y: 29, w: 20, h: 9, label: '정원' });
  m.zones.push({
    id: 'portal-garden',
    kind: 'portal',
    x: 29,
    y: 36,
    w: 2,
    h: 1,
    label: '포탈 정원 · 공사 중 (출입 금지)',
    targets: [{ map: GARDEN_MAP_ID, spawn: { x: 12, y: 13 } }, { map: GOLD_MINE_MAP_ID }],
  });
  // 상호작용 거리(1칸) 밖까지 둘러야 펜스 너머에서 F로 진입하지 못한다.
  for (let x = 27; x <= 32; x++) { setO(x, 34, O.FENCE); setO(x, 38, O.FENCE); }
  for (let y = 35; y <= 37; y++) { setO(27, y, O.FENCE); setO(32, y, O.FENCE); }

  // 빈 구역에 나무/덤불 조금
  for (let i = 0; i < 40; i++) {
    const x = 1 + Math.floor(rnd() * (W - 2)), y = 1 + Math.floor(rnd() * (H - 2));
    const inPlaza = x >= 19 && x <= 40 && y >= 13 && y <= 29;
    const inStreet = y >= 3 && y <= 12;
    const inLounge = x >= 2 && x <= 20 && y >= 14 && y <= 28;
    const inPark = x >= 40;
    const inGarden = x >= 19 && x <= 40 && y >= 29;
    if (!inPlaza && !inStreet && !inLounge && !inPark && !inGarden && getO(x, y) === 0) setO(x, y, rnd() < 0.6 ? O.TREE : O.BUSH);
  }
  // 광장 밖 산책로
  fillG(29, 27, 2, 1, G.PATH);
  m.spawn = { x: 30, y: 28 };
  return m;
}

export function buildPortalGarden(): MapData {
  const W = 24, H = 20;
  const m = emptyMap(GARDEN_MAP_ID, '포탈 정원', W, H);
  const rnd = mulberry32(734001289);
  const setG = (x: number, y: number, id: number) => { if (inBounds(m, x, y)) m.ground[y * W + x] = id; };
  const setO = (x: number, y: number, id: number) => { if (inBounds(m, x, y)) m.objects[y * W + x] = id; };
  const fillG = (x: number, y: number, w: number, h: number, id: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) setG(x + i, y + j, id); };

  // 잔디 변화 + 꽃
  for (let i = 0; i < W * H; i++) {
    const r = rnd();
    if (r < 0.15) m.ground[i] = G.GRASS2;
    else if (r < 0.22) m.ground[i] = G.FLOWER;
  }
  // 테두리 나무/소나무
  for (let x = 0; x < W; x++) { setO(x, 0, rnd() < 0.5 ? O.TREE : O.PINE); setO(x, H - 1, rnd() < 0.5 ? O.TREE : O.PINE); }
  for (let y = 0; y < H; y++) { setO(0, y, rnd() < 0.5 ? O.TREE : O.PINE); setO(W - 1, y, rnd() < 0.5 ? O.TREE : O.PINE); }

  // 중앙 산책로 (돌길)
  fillG(11, 2, 2, 16, G.PLAZA);
  fillG(4, 9, 16, 2, G.PATH);

  // 연못 (북동쪽)
  fillG(14, 4, 7, 5, G.WATER);
  fillG(13, 3, 9, 1, G.SAND); fillG(13, 9, 9, 1, G.SAND);
  fillG(13, 4, 1, 5, G.SAND); fillG(21, 4, 1, 5, G.SAND);
  setO(14, 9, O.ROCK); setO(20, 9, O.ROCK);
  // 연못 위쪽 한 줄은 전부 벤치 (2026-11-20 사용자 요청: 앉아서 낚시한다. 전에는 가운데 하나와 양 끝 바위였다). 북쪽 잔디에서 벤치를 보고 F 로 앉으면 물을 보게 된다
  for (let x = 14; x <= 20; x++) setO(x, 3, O.BENCH);

  // 정원 화단 및 쉼터 (서쪽)
  setO(3, 3, O.FLOWERBED); setO(7, 3, O.FLOWERBED);
  setO(3, 7, O.FLOWERBED); setO(7, 7, O.FLOWERBED);
  setO(5, 5, O.TABLE_ROUND); setO(4, 5, O.CHAIR); setO(6, 5, O.CHAIR); setO(5, 4, O.UMBRELLA);
  setO(3, 12, O.BENCH); setO(7, 12, O.BENCH);
  setO(5, 14, O.POT);

  // 가로등
  setO(9, 3, O.LAMP); setO(9, 15, O.LAMP); setO(14, 15, O.LAMP);

  // 남쪽 포탈 광장
  fillG(10, 14, 4, 3, G.PATH2);
  fillG(11, 15, 2, 1, G.PLAZA);

  // 라벨 구역
  m.zones.push({ id: 'lbl-garden', kind: 'label', x: 1, y: 1, w: 22, h: 18, label: '포탈 정원' });

  // 복귀 포탈: targetMap 은 'main' (MAIN_MAP_ID), targetSpawn 없음 => main spawn 으로 이동
  m.zones.push({
    id: 'portal-main',
    kind: 'portal',
    x: 11,
    y: 15,
    w: 2,
    h: 1,
    label: '메인 광장',
    targetMap: MAIN_MAP_ID,
  });

  // 수상한 낚시터로 가는 포탈 (동쪽 길가). 행선지가 하나라 고르는 창 없이 바로
  fillG(16, 14, 4, 3, G.PATH2);
  fillG(17, 15, 2, 1, G.PLAZA);
  m.zones.push({ id: 'portal-winter', kind: 'portal', x: 17, y: 15, w: 2, h: 1, label: '수상한 낚시터', targetMap: WINTER_MAP_ID });
  // 클럽으로 가는 포탈 (서쪽 길가, 2026-11-18)
  fillG(4, 14, 4, 3, G.PATH2);
  fillG(5, 15, 2, 1, G.PLAZA);
  setO(5, 14, O.NONE); // 화분이 있던 자리를 비운다 (포탈 앞)
  m.zones.push({ id: 'portal-club', kind: 'portal', x: 5, y: 15, w: 2, h: 1, label: '클럽', targetMap: CLUB_MAP_ID });

  // 스폰 위치: 포탈 앞 안전한 타일 (12, 13)
  m.spawn = { x: 12, y: 13 };
  return m;
}

// 금광 (2026-11-11): 가운데에 거대한 금덩어리 6×5칸 하나. 물·잔디·꽃밭이 없어 낚시도 곤충도 없다. 금덩어리 둘레의 돌길 22칸에 서서 캔다
export function buildGoldMine(): MapData {
  const W = 24, H = 18;
  const m = emptyMap(GOLD_MINE_MAP_ID, '금광', W, H);
  const rnd = mulberry32(918273645);
  const setG = (x: number, y: number, id: number) => { if (inBounds(m, x, y)) m.ground[y * W + x] = id; };
  const setO = (x: number, y: number, id: number) => { if (inBounds(m, x, y)) m.objects[y * W + x] = id; };
  const fillG = (x: number, y: number, w: number, h: number, id: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) setG(x + i, y + j, id); };

  fillG(0, 0, W, H, G.DARK_FLOOR);
  // 테두리 바위벽
  for (let x = 0; x < W; x++) { setO(x, 0, O.ROCK); setO(x, H - 1, O.ROCK); }
  for (let y = 0; y < H; y++) { setO(0, y, O.ROCK); setO(W - 1, y, O.ROCK); }
  // 금덩어리 둘레의 돌길, 그 안에 금덩어리 (지나갈 수 없는 바닥)
  const gold = { x: 9, y: 5, w: 6, h: 5 };
  fillG(gold.x - 1, gold.y - 1, gold.w + 2, gold.h + 2, G.PLAZA);
  fillG(gold.x, gold.y, gold.w, gold.h, G_GOLD);
  m.zones.push({ id: 'gold', kind: 'mine', ...gold, label: '거대한 금덩어리' });
  // 포탈에서 금덩어리까지 돌길
  fillG(11, 11, 2, 6, G.PLAZA);
  // 굴 안 여기저기 바위 (돌길·시작 자리·포탈 둘레는 비운다)
  for (let i = 0; i < 16; i++) {
    const x = 1 + Math.floor(rnd() * (W - 2)), y = 1 + Math.floor(rnd() * (H - 2));
    if (m.ground[y * W + x] !== G.DARK_FLOOR || (x >= 9 && x <= 14 && y >= 11)) continue;
    setO(x, y, O.ROCK);
  }
  setO(6, 3, O.LAMP); setO(17, 3, O.LAMP); setO(6, 11, O.LAMP); setO(17, 11, O.LAMP);

  m.zones.push({ id: 'lbl-mine', kind: 'label', x: 1, y: 1, w: W - 2, h: H - 2, label: '금광' });
  // 복귀 포탈: 행선지가 하나라 고르는 창 없이 바로 기본 맵의 시작 자리로
  m.zones.push({ id: 'portal-main', kind: 'portal', x: 11, y: 15, w: 2, h: 1, label: '메인 광장', targetMap: MAIN_MAP_ID });
  m.spawn = { x: 12, y: 13 };
  return m;
}

// 수상한 낚시터 (2026-12-24, 저장소 주인 요청. 철·물고기·벌칙 거리는 shared/pond.ts). 전의 얼음 낚시터(40×28)에서 쓰이지 않던 눈밭을 걷어 내고 절반 넓이로 줄였다.
// 연못 · 벤치 · 나무 · 가로등 · 바위 · 포탈의 자리는 네 철이 같고 바닥과 놓인 것만 다르다: 철이 바뀌는 순간에 서 있던 사람이 갇히지 않는다 (얼음 위에 있던 사람은 물에 빠져 헤엄친다).
//  - 겨울: 연못이 얼어서 구멍에서만 낚는다(구멍에는 못 들어간다). 왼쪽 아래의 눈밭에서 눈덩이를 굴리고 (winterplay.ts 의 SNOW_SEEDS 도 이 배치를 따른다) 오른쪽 아래에는 부술 수 있는 눈사람 셋이 늘 서 있다
//  - 다른 철: 물가와 가운데 나무다리, 연못 위쪽 벤치에 앉아서 낚는다. 오른쪽 아래에 건드리면 벌칙인 것이 셋 있다
// 맨 아래의 나무 세 줄은 폰 때문이다: 채팅창이 화면 아래 네 줄을 덮어서, 포탈과 벌칙 거리 아래로 네 줄이 남아야 그 위로 올라와 보인다
export const POND_W = 28, POND_H = 20;
const POND_TOP = 4, POND_ROWS: readonly (readonly [number, number])[] = [[9, 18], [8, 19], [7, 20], [7, 20], [7, 20], [7, 20], [8, 19], [9, 18]]; // 연못 한 줄마다의 x 범위 (y 4 ~ 11)
const POND_HOLES: readonly (readonly [number, number])[] = [6, 9].flatMap((y) => [9, 12, 15, 18].map((x) => [x, y] as const));
export const POND_PRANKS: readonly { x: number; y: number }[] = [{ x: 19, y: 14 }, { x: 21, y: 15 }, { x: 23, y: 14 }];
// 봄의 꽃밭 (보이기만 한다: 걸어 다닐 수 있다). 가운데 x·y 와 가로·세로 반지름, 꽃의 종류(pondart.ts FLOWERS 의 차례)
export const POND_BEDS: readonly { x: number; y: number; rx: number; ry: number; kind: number }[] = [
  { x: 3.6, y: 4.4, rx: 2.2, ry: 1.3, kind: 0 }, { x: 3.4, y: 8, rx: 1.9, ry: 1.5, kind: 4 }, { x: 4.4, y: 11, rx: 1.6, ry: 1.1, kind: 2 }, { x: 4, y: 15, rx: 2.8, ry: 1.6, kind: 5 },
  { x: 9.6, y: 14.6, rx: 1.9, ry: 1.1, kind: 1 }, { x: 24.4, y: 4.6, rx: 1.9, ry: 1.4, kind: 1 }, { x: 24.2, y: 8, rx: 1.8, ry: 1.3, kind: 3 }, { x: 24.6, y: 11.4, rx: 1.7, ry: 1.1, kind: 0 },
  { x: 8.6, y: 1.5, rx: 2.4, ry: 0.9, kind: 3 }, { x: 19, y: 1.5, rx: 2.4, ry: 0.9, kind: 2 }, { x: 25.4, y: 15.6, rx: 1.4, ry: 1.2, kind: 4 },
];
export const pondBedAt = (x: number, y: number): number => POND_BEDS.find((b) => ((x - b.x) / b.rx) ** 2 + ((y - b.y) / b.ry) ** 2 <= 1)?.kind ?? -1; // 꽃밭이 아니면 -1
const inPond = (x: number, y: number): boolean => { const r = POND_ROWS[y - POND_TOP]; return !!r && x >= r[0] && x <= r[1]; };
const onDock = (x: number, y: number): boolean => (y === 8 && x >= 10 && x <= 17) || ((x === 13 || x === 14) && y >= 9 && y <= 12); // T 자 나무다리 (아래쪽 끝은 물가까지)
export function buildPondMap(theme: PondTheme): MapData {
  const W = POND_W, H = POND_H, winter = theme === 'winter', tree = winter ? O.PINE : O.TREE;
  const m = emptyMap(WINTER_MAP_ID, '수상한 낚시터', W, H);
  m.pond = theme;
  const rnd = mulberry32(20261224);
  const setG = (x: number, y: number, id: number) => { m.ground[y * W + x] = id; };
  const setO = (x: number, y: number, id: number) => { m.objects[y * W + x] = id; };
  const flowers = theme === 'spring' ? 0.12 : theme === 'summer' ? 0.05 : 0, deep = theme === 'summer' ? 0.55 : 0.8; // 풀밭의 꽃 · 진한 풀이 나오는 정도
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const r = rnd(), wet = inPond(x, y);
    const shore = !wet && [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => inPond(x + dx, y + dy)));
    if (winter) setG(x, y, wet ? G_ICE : G_SNOW);
    else setG(x, y, onDock(x, y) ? G.WOOD : wet ? G.WATER : shore ? G.SAND : r < flowers || (theme === 'spring' && pondBedAt(x, y) >= 0) ? G.FLOWER : r > deep ? G.GRASS2 : G.GRASS);
    if (y === 0 || y >= H - 3 || x === 0 || x === W - 1) setO(x, y, tree);
  }
  if (winter) for (const [x, y] of POND_HOLES) setG(x, y, G_ICE_HOLE);
  for (const [x, y] of [[2, 3], [4, 6], [2, 9], [3, 12], [24, 3], [25, 6], [23, 10], [25, 12]]) setO(x, y, tree);
  for (const x of [10, 11, 13, 14, 16, 17]) setO(x, 3, O.BENCH); // 연못 위쪽: 북쪽에서 벤치를 보고 F 로 앉으면 연못을 본다
  for (const [x, y] of [[6, 3], [21, 3], [6, 12], [21, 12]]) setO(x, y, O.LAMP);
  setO(5, 9, O.ROCK); setO(22, 6, O.ROCK);
  // 왼쪽 아래: 철마다 다른 쉼터 (겨울은 눈덩이를 굴리게 비워 둔다)
  if (theme === 'spring') { setO(4, 15, O.TABLE_ROUND); setO(3, 15, O.CHAIR); setO(5, 15, O.CHAIR); }
  if (theme === 'summer') { setO(4, 15, O.UMBRELLA); setO(3, 15, O.CHAIR); setO(5, 15, O.CHAIR); }
  if (theme === 'autumn') { setO(4, 15, O.STUMP); setO(6, 14, O.STUMP); setO(8, 16, O.BUSH); }
  const prank = theme === 'spring' ? O_GOLD_AXE : theme === 'summer' ? O_MELON : theme === 'autumn' ? O_SCARECROW : O.NONE; // 겨울의 눈사람 셋은 오브젝트가 아니라 눈놀이의 눈사람으로 세운다 (game/snowmen.ts list)
  for (const p of POND_PRANKS) setO(p.x, p.y, prank);
  m.zones.push({ id: 'lbl-pond', kind: 'label', x: 1, y: 1, w: W - 2, h: H - 2, label: '수상한 낚시터' });
  m.zones.push({ id: 'portal-garden', kind: 'portal', x: 13, y: 15, w: 2, h: 1, label: '포탈 정원', targetMap: GARDEN_MAP_ID });
  m.spawn = { x: 13, y: 13 };
  return m;
}

// 집 안 (2026-11-17, shared/home.ts): 방 하나짜리 맵. 단계가 오르면 방이 커지고 바닥·가구가 달라진다. 맵 크기가 방 크기라 화면 가운데에 작게 뜬다.
// 문(아래쪽 가운데 매트)이 밖으로 나가는 포탈이다. 행선지는 기본 맵으로 적어 두지만 world.ts 가 "들어오기 전에 있던 자리"로 바꿔서 보낸다
export const HOME_EXIT_ZONE = 'home-exit';
// 가구를 놓을 수 있는 칸인가: 방 안이고, 침대·창고 상자와 그 앞 칸, 문 앞(들어오는 자리)이 아니어야 한다 (주인이 침대·상자·문을 못 쓰게 막지 않도록)
// 클럽 (2026-11-18, 사용자 제안): 가운데 춤추는 바닥, 위쪽 디제이 자리와 스피커, 양옆에 소파와 카운터. 실내라 낮밤·비가 없다.
// 춤추는 펫(CLUB_DANCERS)은 그림만 있고 길을 막지 않는다. 자리 수는 펫 종류 수 이상이어야 한다: 펫마다 한 마리씩 선다 (펫을 더하면 자리도 더할 것. 2026-11-19 앵무새 자리 추가). 이 맵에서는 이모트 1~9 가 전부 춤이 된다 (world.entities, render)
export const CLUB_FLOOR = { x: 6, y: 5, w: 10, h: 6 } as const; // 춤추는 바닥
// 클럽 좌석: 탁자가 놓이는 칸(4인석은 그 칸과 아래 칸)과 몇 인석인지. 왼쪽 4·2·4·2, 오른쪽 2·4·2·4
export const CLUB_SEATS: readonly { x: number; y: number; n: 2 | 4 }[] = [
  { x: 3, y: 4, n: 4 }, { x: 3, y: 7, n: 2 }, { x: 3, y: 9, n: 4 }, { x: 3, y: 12, n: 2 },
  { x: 18, y: 5, n: 2 }, { x: 18, y: 7, n: 4 }, { x: 18, y: 10, n: 2 }, { x: 18, y: 12, n: 4 },
];
export const CLUB_DANCERS: readonly { x: number; y: number }[] = [{ x: 7, y: 6 }, { x: 10, y: 5 }, { x: 14, y: 6 }, { x: 8, y: 9 }, { x: 12, y: 8 }, { x: 14, y: 9 }, { x: 11, y: 10 }, { x: 9, y: 7 }, { x: 12, y: 6 }, { x: 6, y: 8 }, { x: 15, y: 7 }, { x: 10, y: 8 }, { x: 7, y: 10 }, { x: 13, y: 10 },
  { x: 6, y: 5 }, { x: 8, y: 5 }, { x: 13, y: 5 }, { x: 15, y: 5 }, { x: 11, y: 7 }, { x: 13, y: 7 }, { x: 9, y: 10 }, { x: 15, y: 10 }, { x: 7, y: 8 }, { x: 11, y: 9 },
  { x: 9, y: 5 }, { x: 11, y: 6 }, { x: 8, y: 7 }, { x: 14, y: 8 }, { x: 12, y: 9 }, { x: 9, y: 9 }, { x: 6, y: 10 }]; // 자리 순서 = 펫 목록(PET_IDS) 순서. 아랫줄은 2026-12-28 에 펫 열 마리를 더하며 넣었다 (반딧불이·눈덩이·꼬마 해골·두부·돼지 저금통·버섯·주사위 포함)
// DJ 기계에 닿는 자리 (2026-11-20 밤, 사용자 요청: 사방에서. 전에는 탁자 뒤의 두 칸뿐이었다): 디제이 탁자(CLUB_DJ_DECK)의 위·아래·양옆 여섯 칸.
// 여기 서서 F 를 누르면 노래 예약 창이 뜬다 (game/dj.ts). 규칙의 club/q 에 이 좌표가 글자로 들어 있다 (tests/ambience.test.mjs 가 대조)
export const CLUB_DJ_DECK: readonly { x: number; y: number }[] = [{ x: 10, y: 2 }, { x: 11, y: 2 }];
export const CLUB_DJ_SPOTS: readonly { x: number; y: number }[] = [{ x: 10, y: 1 }, { x: 11, y: 1 }, { x: 9, y: 2 }, { x: 12, y: 2 }, { x: 10, y: 3 }, { x: 11, y: 3 }];
// 그 자리에서 닿는 탁자 칸 (안내 글자를 그 칸에 띄운다)
export function djDeckFor(x: number, y: number): { x: number; y: number } | null { return CLUB_DJ_DECK.find((d) => Math.abs(d.x - x) + Math.abs(d.y - y) === 1) || null; }
export function buildClubMap(): MapData {
  const W = 22, H = 16;
  const m = emptyMap(CLUB_MAP_ID, '클럽', W, H);
  const setG = (x: number, y: number, id: number) => { if (inBounds(m, x, y)) m.ground[y * W + x] = id; };
  const setO = (x: number, y: number, id: number) => { if (inBounds(m, x, y)) m.objects[y * W + x] = id; };
  const wall = wallpaperObjects(3)!; // 밤하늘빛 벽
  m.ground.fill(G.DARK_FLOOR);
  for (let x = 0; x < W; x++) { setO(x, 0, wall.wall); setO(x, H - 1, wall.wall); }
  for (let y = 1; y < H - 1; y++) { setO(0, y, wall.side); setO(W - 1, y, wall.side); }
  for (let y = CLUB_FLOOR.y; y < CLUB_FLOOR.y + CLUB_FLOOR.h; y++) for (let x = CLUB_FLOOR.x; x < CLUB_FLOOR.x + CLUB_FLOOR.w; x++) setG(x, y, G_DANCE);
  // 디제이 자리 (위쪽 가운데)와 스피커
  for (const d of CLUB_DJ_DECK) setO(d.x, d.y, O_DJ);
  for (const d of CLUB_DJ_DECK) setG(d.x, d.y - 1, G.CARPET); // 탁자 뒤 두 칸의 카펫 (그림은 전과 같다)
  for (const x of [7, 8, 13, 14]) setO(x, 2, O_SPEAKER);
  setO(2, 2, O_SPEAKER); setO(19, 2, O_SPEAKER);
  // 좌석 (2026-11-20 사용자 요청: 식당처럼 마주 보고 앉는 자리. 전에는 왼쪽에 소파·원탁, 오른쪽에 바 카운터였다).
  // 4인석 = 탁자 두 칸(세로)에 양옆 의자 둘씩, 2인석 = 원탁 하나에 양옆 의자 하나씩. 의자는 맵을 실을 때 탁자 쪽으로 돌아간다 (faceChairs).
  // 벽 쪽 한 줄(x=1·20)과 춤추는 바닥 쪽 한 줄(x=5·16)은 지나다니는 길이다: 그 길에서 의자를 보고 F 로 앉는다
  const four = (x: number, y: number) => { for (const dy of [0, 1]) { setO(x, y + dy, O.TABLE); setO(x - 1, y + dy, O.CHAIR); setO(x + 1, y + dy, O.CHAIR); } };
  const two = (x: number, y: number) => { setO(x, y, O.TABLE_ROUND); setO(x - 1, y, O.CHAIR); setO(x + 1, y, O.CHAIR); };
  for (const s of CLUB_SEATS) (s.n === 4 ? four : two)(s.x, s.y);
  setO(20, 4, O.VENDING);
  // 구석 화초
  setO(1, 1, O.PLANT); setO(W - 2, 1, O.PLANT); setO(1, H - 2, O.PLANT); setO(W - 2, H - 2, O.PLANT);
  // 문 앞 카펫과 나가는 포탈
  for (let y = 11; y <= H - 2; y++) for (let x = 10; x <= 11; x++) setG(x, y, G.CARPET);
  m.zones.push({ id: 'lbl-club', kind: 'label', x: 1, y: 1, w: W - 2, h: H - 2, label: '클럽' });
  m.zones.push({ id: 'portal-garden', kind: 'portal', x: 10, y: H - 2, w: 2, h: 1, label: '포탈 정원', targetMap: GARDEN_MAP_ID, targetSpawn: { x: 5, y: 13 } });
  m.spawn = { x: 10, y: H - 4 };
  return m;
}

// 경마공원 (2026-11-23 기여자 기획. 2026-11-24 저장소 주인 요청으로 84×49 → 38×34 로 줄였다: 쓰이지 않던 마방·위너스 서클·지하마도, 따로 있던 예시장, 빈 풀밭을 없앴다).
// 가운데가 본마장이다: 주로(폭 7칸, 맨 바깥 줄은 울타리)가 한 바퀴 돌고, 그 안쪽 전체가 말과 기수의 대기장(예시장)이다. 말은 대기장에서 주로로 바로 나가고 경주 뒤에 대기장 문으로 들어간다.
// 사람은 주로 바깥의 산책로(폭 2칸)를 따라 한 바퀴 돌며 보고, 결승 직선 앞 관람석(기존 앉기)에 앉는다. 발매소 창구는 둘(관람석 뒤 통로 · 북쪽 산책로).
// 말·기수·마필관리사는 대기장과 주로만 다니는 그림이고 유저 칸(occ)을 차지하지 않는다.
// 유저는 'track'·'paddock' zone 에 들어갈 수 없다(isWalkable). 물이 없어 낚시는 없고, 풀밭에는 다른 맵처럼 곤충이 나온다.
// 좌표는 derbyshow.ts(쇼 그림)·world.ts(F·카메라)·tests/maps.test.mjs 가 함께 쓴다. 맵 크기는 보안 규칙에도 들어 있다(tools/gen-rules.cjs derbyBlocks 의 park. tests/derby-rules.test.mjs 가 대조).
export const RACE_PARK_W = 38, RACE_PARK_H = 34;

// 본마장 주로 한 바퀴 (결승선 idx 0 에서 진행 방향 순서. 타일 좌표). 주로 띠의 한가운데 선이다.
// 점 사이는 거의 같은 길이(3칸, 모서리 2.8칸)로 둔다: 쇼가 점 번호 단위로 거리를 재므로 길이가 들쭉날쭉하면 구간마다 속도가 달라 보인다.
// 결승선은 관람석 동쪽 끝 앞이라 마지막 직선(남쪽)을 관람석 앞에서 달린다
export const RACE_LOOP: ReadonlyArray<readonly [number, number]> = [
  [26, 22], [29, 22], [31, 20], [31, 17], [31, 14], [31, 11], [31, 8], [29, 6], [26, 6], [23, 6], [20, 6], [17, 6], [14, 6],
  [11, 6], [8, 6], [6, 8], [6, 11], [6, 14], [6, 17], [6, 20], [8, 22], [11, 22], [14, 22], [17, 22], [20, 22], [23, 22],
];
export const RACE_FINISH_INDEX = 0;
// 거리별 출발대 위치 (주로 위 인덱스. 직선 위에 둔다: 1000m 서쪽 직선 · 1200m·1400m 북쪽 직선 · 1800m 동쪽 직선. 거리가 길수록 결승선에서 먼 쪽에서 출발)
export const RACE_START_INDEX: Record<number, number> = { 1000: 16, 1200: 11, 1400: 8, 1800: 3 };
// 대기장 = 예시장 (주로 안쪽 전체. 말이 다니는 그림이라 유저가 못 들어간다)
export const RACE_PADDOCK = { x: 10, y: 10, w: 18, h: 9 };
// 대기장 안에서 말이 도는 타원 (한가운데·반지름, 타일). 모래 길(가운데 선 x 12~25 · y 12~16) 위를 돈다
export const RACE_PADDOCK_RING = { cx: 18.5, cy: 14, rx: 6.8, ry: 2.5 };
// 대기장 주회 자리 8곳 (마번 1~8 순서의 타원)
export const RACE_PADDOCK_SLOTS: ReadonlyArray<readonly [number, number]> = [
  [14, 12], [18, 11], [23, 12], [25, 14], [23, 16], [18, 17], [14, 16], [12, 14],
];
// 본마장 입장 퍼레이드: 대기장 서쪽 → 주로 서쪽 직선 → 관람석 앞 직선 (마번 순 일렬).
// 둘째 점이 대기장 문(주로 안쪽 가장자리. 확정 뒤 말이 들어가 사라지는 자리)이고 셋째 점에서 주로 한가운데 선에 오른다 (derbyshow.ts 가 이 순서에 기댄다)
export const RACE_PARADE_PATH: ReadonlyArray<readonly [number, number]> = [
  [12, 14], [9, 14], [6, 16], [6, 19], [8, 22], [13, 22], [19, 22], [25, 22],
];
export const RACE_STANDS = { x: 11, y: 28, w: 16, h: 2 }; // 관람석 벤치 범위 (앉는 자리. 북쪽 주로를 본다)
// 발매소 창구 둘 (관람석 뒤 통로 · 북쪽 산책로의 울타리 쪽). 둘 다 창구의 북쪽 칸에 서서 쓴다: 그래야 안내 글자가 맵 위쪽 밖으로 나가지 않는다 (world.ts canvasHint)
export const RACE_TELLERS: ReadonlyArray<readonly [number, number]> = [[18, 32], [18, 2]];
export const RACE_BOARD = { x: 18, y: 14 }; // 전광판 왼쪽 칸 (BOARD_L·BOARD_R 두 칸. 대기장 한가운데)

export function buildRaceParkMap(): MapData {
  const W = RACE_PARK_W, H = RACE_PARK_H;
  const m = emptyMap(RACE_PARK_MAP_ID, '경마공원', W, H);
  const setG = (x: number, y: number, id: number) => { if (inBounds(m, x, y)) m.ground[y * W + x] = id; };
  const setO = (x: number, y: number, id: number) => { if (inBounds(m, x, y)) m.objects[y * W + x] = id; };
  const fillG = (x: number, y: number, w: number, h: number, id: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) setG(x + i, y + j, id); };

  // 산책로: 주로 바깥을 한 바퀴 (폭 2칸). 어디서든 서서 경주를 본다
  fillG(1, 1, 36, 2, G.PATH); fillG(1, 26, 36, 2, G.PATH); fillG(1, 1, 2, 27, G.PATH); fillG(35, 1, 2, 27, G.PATH);

  // 본마장 주로 (폭 7칸의 띠 넷. 바깥 32×23, 안쪽 18×9)
  m.zones.push({ id: 'track-s', kind: 'track', x: 3, y: 19, w: 32, h: 7, label: '본마장' });
  m.zones.push({ id: 'track-n', kind: 'track', x: 3, y: 3, w: 32, h: 7, label: '본마장' });
  m.zones.push({ id: 'track-e', kind: 'track', x: 28, y: 10, w: 7, h: 9, label: '본마장' });
  m.zones.push({ id: 'track-w', kind: 'track', x: 3, y: 10, w: 7, h: 9, label: '본마장' });
  fillG(3, 19, 32, 7, G.SAND); fillG(3, 3, 32, 7, G.SAND); fillG(28, 10, 7, 9, G.SAND); fillG(3, 10, 7, 9, G.SAND);
  // 울타리: 주로의 맨 바깥 줄에 세운다 (사람과 말 사이. 말은 가운데 다섯 줄로 달린다)
  for (let x = 3; x <= 34; x++) { setO(x, 3, O.FENCE); setO(x, 25, O.FENCE); }
  for (let y = 3; y <= 25; y++) { setO(3, y, O.FENCE); setO(34, y, O.FENCE); }

  // 대기장(예시장): 주로 안쪽 전체. 모래 길 한 바퀴(폭 2칸) 위를 말이 돌고, 가운데 잔디에 전광판이 있다
  m.zones.push({ id: 'paddock', kind: 'paddock', x: RACE_PADDOCK.x, y: RACE_PADDOCK.y, w: RACE_PADDOCK.w, h: RACE_PADDOCK.h, label: '대기장' });
  fillG(11, 11, 16, 7, G.SAND); fillG(13, 13, 12, 3, G.GRASS);
  setO(RACE_BOARD.x, RACE_BOARD.y, O.BOARD_L); setO(RACE_BOARD.x + 1, RACE_BOARD.y, O.BOARD_R);
  setO(14, 14, O.BUSH); setO(23, 14, O.BUSH);

  // 관람석: 결승 직선 앞 벤치 두 줄. 북쪽 주로를 본다(앉으면 dir 3). 앞줄은 산책로에서, 뒷줄은 뒤 통로에서 앉는다
  for (let x = RACE_STANDS.x; x < RACE_STANDS.x + RACE_STANDS.w; x++) {
    for (let y = RACE_STANDS.y; y < RACE_STANDS.y + RACE_STANDS.h; y++) {
      setO(x, y, O.BENCH);
      m.dirs = m.dirs ?? {};
      m.dirs[y * W + x] = 3;
    }
  }
  // 관람석 뒤 통로와 입구 (포탈 앞)
  fillG(1, 30, 36, 2, G.PATH);
  fillG(1, 32, 4, 1, G.PATH);
  // 발매소 창구 둘: 창구마다 카운터 두 칸 (왼쪽 칸이 teller zone 이고 옆 한 칸까지 닿으므로 어느 칸 앞에서도 열린다)
  for (const [tx, ty] of RACE_TELLERS) {
    setO(tx, ty, O.COUNTER); setO(tx + 1, ty, O.COUNTER);
    m.zones.push({ id: `teller-${tx}-${ty}`, kind: 'teller', x: tx, y: ty, w: 1, h: 1, label: '발매소' });
  }
  // 가로등·화단·소나무 (가로등은 키가 커서 위 칸을 덮는다: 통로 아래 줄에 둔다)
  setO(8, 32, O.LAMP); setO(29, 32, O.LAMP);
  for (const x of [11, 12, 25, 26]) setO(x, 32, O.FLOWERBED);
  for (const [x, y] of [[0, 0], [37, 0], [0, 33], [37, 33], [0, 16], [37, 16]]) setO(x, y, O.PINE);

  m.zones.push({ id: 'lbl-derby', kind: 'label', x: 1, y: 1, w: W - 2, h: H - 2, label: '🏇 경마공원' });
  // 복귀 포탈: 행선지가 하나라 고르는 창 없이 바로 기본 맵의 시작 자리로
  m.zones.push({ id: 'portal-main', kind: 'portal', x: 2, y: 32, w: 2, h: 1, label: '메인 광장', targetMap: MAIN_MAP_ID });
  m.spawn = { x: 6, y: 30 };
  return m;
}

export function homeCanPlace(tierNo: number, x: number, y: number): boolean {
  const t = HOME_TIERS[Math.max(1, Math.min(HOME_MAX_TIER, Math.floor(tierNo) || 1)) - 1];
  const W = t.iw + 2, H = t.ih + 2, door = Math.floor(W / 2);
  if (x < 1 || y < 1 || x > W - 2 || y > H - 2) return false;
  if ((x === 1 || x === W - 2) && (y === 1 || y === 2)) return false;
  return !(x === door && y === H - 2);
}
// 저택의 겉모습 (2026-12-14, 저장소 주인 요청: 벽돌집을 크기만 키운 모습이라 "뭔가 부족하다"). 보이는 것만 바뀌고 하는 일은 벽돌집과 같다.
//   방: 벽 (벽지 빛깔은 벽면에 그대로 남는다) · 금빛 침대와 상자          정면: 돌벽 · 꽃 상자 창 · 정문 양옆의 기둥과 등
//   앞마당: 생울타리 · 돌길 · 길 오른쪽의 꽃 · 대문 기둥의 등 · 정면 양 끝의 정원수 · 대문 옆의 경호원 둘 · 정문 앞에서 인사하는 집사와 메이드
//          길 왼쪽에는 밭 16칸 (shared/farm.ts PLOT_SPOTS), 오른쪽에는 전시대(가로 5 · 세로 3칸)와 그 가운데 줄의 차
// 놓아 둔 가구·고른 바닥재·박제 자리는 건드리지 않는다. 사람들과 차는 오브젝트라 그 칸은 지나갈 수 없다 (전시대의 앞줄·뒷줄은 걸어 다닌다)
function dressMansion(m: MapData, W: number, H: number, YH: number, door: number, wl: number): void {
  const setG = (x: number, y: number, g: number) => { if (inBounds(m, x, y)) m.ground[y * W + x] = g; };
  const setO = (x: number, y: number, o: number) => { if (inBounds(m, x, y)) m.objects[y * W + x] = o; };
  const b = MANSION_WALL_BASE + wl * 3;
  for (let x = 0; x < W; x++) {
    const d = Math.abs(x - door);
    setO(x, 0, x > 1 && x < W - 2 && x % 3 === 2 ? b + 2 : b);
    setO(x, H - 1, d === 0 ? O_MDOOR : d === 1 ? O_MFRONT_PILLAR : d === 3 || d === 5 ? O_MFRONT_WIN : O_MFRONT);
  }
  for (let y = 1; y < H - 1; y++) { setO(0, y, b + 1); setO(W - 1, y, b + 1); }
  setO(1, 1, O_ROYAL_BED); setO(W - 2, 1, O_ROYAL_CHEST);
  for (let y = H; y < YH; y++) {
    setG(door, y, G.PLAZA); setO(0, y, O.HEDGE); setO(W - 1, y, O.HEDGE);
    if (y < YH - 1) setG(door + 1, y, G.FLOWER); // 길 왼쪽은 밭이 길까지 닿는다
  }
  for (let x = 0; x < W; x++) { const d = Math.abs(x - door); if (d) setO(x, YH - 1, d === 1 ? O_GATE_LAMP : d === 2 ? O_GUARD : O.HEDGE); }
  setO(1, H, O_TOPIARY); setO(W - 2, H, O_TOPIARY);
  setO(door - 1, H, O_SERVANT_L); setO(door + 1, H, O_SERVANT_R);
  for (let y = H + 1; y <= H + 3; y++) for (let x = door + 2; x < door + 2 + SHOWCAR_W; x++) setG(x, y, G_PODIUM);
  for (let i = 0; i < SHOWCAR_W; i++) setO(door + 2 + i, H + 2, O_SHOWCAR + i);
}
// 같은 바닥이 이어지는 쪽: 1 위 · 2 오른쪽 · 4 아래 · 8 왼쪽 (전시대의 금테를 두를 가장자리를 고른다)
export function edgeMask(m: MapData, x: number, y: number): number {
  const id = m.ground[y * m.w + x];
  const at = (xx: number, yy: number) => inBounds(m, xx, yy) && m.ground[yy * m.w + xx] === id;
  return (at(x, y - 1) ? 1 : 0) | (at(x + 1, y) ? 2 : 0) | (at(x, y + 1) ? 4 : 0) | (at(x - 1, y) ? 8 : 0);
}
// deco: 그 집의 꾸미기 값(homes/{uid} 의 d·fl). 가구를 하나라도 놓았으면 단계별 기본 가구는 치우고 놓은 것만 보여 준다. 바닥재를 골랐으면 방 전체를 그것으로 깐다
export function buildHomeMap(id: string, tierNo: number, label: string, deco?: HomeData | null): MapData {
  const t = HOME_TIERS[Math.max(1, Math.min(HOME_MAX_TIER, Math.floor(tierNo) || 1)) - 1];
  const W = t.iw + 2, H = t.ih + 2, YH = H + yardRows(t.tier); // 방 아래에 앞마당이 붙는다 (H 줄이 앞마당 첫 줄, 맨 아래 줄이 울타리와 출입구. 저택은 한 줄 더 깊다)
  const m = emptyMap(id, label, W, YH);
  const setG = (x: number, y: number, g: number) => { if (inBounds(m, x, y)) m.ground[y * W + x] = g; };
  const setO = (x: number, y: number, o: number) => { if (inBounds(m, x, y)) m.objects[y * W + x] = o; };
  const floor = floorsFor(t.tier).some((f) => f.g === deco?.fl) ? deco!.fl! : null;
  const placed = decoList(deco).filter((p) => homeCanPlace(t.tier, p.x, p.y));
  m.ground.fill(floor ?? (t.tier === 1 ? G.SAND : t.tier === 2 ? G.WOOD : G.TILE_FLOOR)); // 벽돌집·저택은 타일 바닥에 양탄자
  const wp = wallpaperObjects(deco?.wl) ?? { wall: O.WALL, side: O.WALL_SIDE, window: O.WALL_WINDOW }; // 벽지
  for (let x = 0; x < W; x++) { setO(x, 0, x > 1 && x < W - 2 && x % 3 === 2 ? wp.window : wp.wall); setO(x, H - 1, wp.wall); }
  for (let y = 1; y < H - 1; y++) { setO(0, y, wp.side); setO(W - 1, y, wp.side); }
  const door = Math.floor(W / 2);
  setO(door, H - 1, O.MAT);
  for (let y = H; y < YH; y++) for (let x = 0; x < W; x++) setG(x, y, x === door ? G.PATH : G.GRASS);
  for (let y = H; y < YH; y++) { setO(0, y, O.FENCE); setO(W - 1, y, O.FENCE); }
  for (let x = 0; x < W; x++) setO(x, YH - 1, O.FENCE);
  setO(door, YH - 1, O.MAT);
  for (const p of plotSpots(t.tier)) setO(p.x, p.y, O_FARM_PLOT);
  setO(1, 1, O_BED); setO(W - 2, 1, O_CHEST);
  if (t.tier >= 3 && floor === null) for (let y = 2; y <= H - 3; y++) for (let x = 3; x <= W - 4; x++) setG(x, y, G.CARPET);
  if (placed.length) for (const p of placed) { setO(p.x, p.y, p.o); if (p.r) (m.dirs ||= {})[p.y * W + p.x] = p.r; }
  else if (t.tier === 2) { setO(4, 2, O.TABLE); setO(5, 2, O.CHAIR); setO(1, H - 2, O.PLANT); }
  else if (t.tier >= 3) { setO(4, 1, O.BOOKSHELF); setO(5, 3, O.TABLE_ROUND); setO(4, 3, O.CHAIR); setO(2, H - 2, O.SOFA); setO(W - 2, H - 2, O.PLANT); }
  if (t.tier >= 4) dressMansion(m, W, H, YH, door, wallpaperObjects(deco?.wl) ? deco!.wl! : 0);
  m.zones.push({ id: 'lbl-home', kind: 'label', x: 1, y: 1, w: W - 2, h: H - 2, label });
  m.zones.push({ id: HOME_EXIT_ZONE, kind: 'portal', x: door, y: YH - 1, w: 1, h: 1, label: '밖으로', targetMap: MAIN_MAP_ID });
  m.spawn = { x: door, y: YH - 2 };
  return m;
}

// 집 맵에서 앞마당이 시작되는 줄 (방의 앞벽 바로 아래. 집 맵이 아니면 null). 앞마당은 바깥이라 눈·비가 온다 (2026-12-22, v104)
export function homeYardTop(m: MapData): number | null {
  const room = m.zones.find((z) => z.id === 'lbl-home');
  return room ? room.y + room.h + 1 : null;
}

// 저장된 맵 데이터 검증/보정
export function sanitizeMap(raw: Partial<MapData> | null, fallback: MapData): MapData {
  if (!raw || typeof raw.w !== 'number' || typeof raw.h !== 'number' || !Array.isArray(raw.ground) || !Array.isArray(raw.objects)) return fallback;
  if (raw.ground.length !== raw.w * raw.h || raw.objects.length !== raw.w * raw.h) return fallback;
  const zones: Zone[] = [];
  if (Array.isArray(raw.zones)) {
    for (const z of raw.zones) {
      if (validateZone(z)) zones.push(z);
    }
  }
  return {
    id: raw.id || fallback.id,
    name: raw.name || fallback.name,
    w: raw.w, h: raw.h,
    ground: raw.ground.map((v) => (typeof v === 'number' ? v : 0)),
    objects: raw.objects.map((v) => (typeof v === 'number' ? v : 0)),
    zones: Array.isArray(raw.zones) ? zones : fallback.zones,
    spawn: raw.spawn && Number.isInteger(raw.spawn.x) && Number.isInteger(raw.spawn.y) ? raw.spawn : fallback.spawn,
    version: raw.version || 1,
    updatedAt: raw.updatedAt,
  };
}
