// 앞마당 농장 (집 뒤뜰 밭). 숫자는 전부 여기에 있고, 규칙(database.rules.json 의 farms 블록)에 같은 값이 글자로 들어 있다 (tests/farm.test.mjs 가 대조)
//
// farms/{uid} = { xn 산 확장 횟수(0~3), j 지금 하는 일(갈기·물주기), fp 농사 포인트(P), fh 지금까지 수확한 횟수, k 날라차기 표식(shared/flyingkick.ts),
//                 pl: { "0".."11": { t 간 서버 시각, c 작물(1 감자·2 딸기·3 상추), at 심은 서버 시각, w 물 준 서버 시각(딸기), d 수확한 서버 시각 } } }
//   (옛 쟁기 칸 ps·pa 는 더 안 쓴다: 읽지 않고, 규칙은 새로 쓰는 것을 막는다. 남아 있는 값은 탈퇴 때 농장과 함께 지워진다)
// - 밭 수: 집 단계마다 2칸 (초가집 2 · 통나무집 4 · 벽돌집 6). 벽돌집만 코인으로 2칸씩 세 번 늘린다 (250,000 · 500,000 · 1,000,000코인, 최대 12칸).
//   산 자리만 쓸 수 있다: 규칙이 갈기에서 번호를 본다. 확장은 쓰기 하나: xn +1 과 지갑 c 가 값만큼 줄어드는 것이 같이 가야 한다 (규칙 farms/xn 이 정확한 값을 본다. 모자라면 지갑 c 가 음수라 통째로 거부)
//   밭은 집 안 맵 아래쪽 앞마당(buildHomeMap)에 놓이고, 손님은 보기만 한다 (규칙: 쓰기는 주인만). 벽돌집 맵에는 12자리가 늘 있고 아직 안 산 자리는 막힌 빈 터다
// - 갈기·딸기 물주기는 일하는 데 5초가 든다 (WORK_MS): 시작하면 j = { i 밭 번호(글자), k 't'|'w', s 서버 시각 } 을 쓰고, 그 자리에서 움직이지 않고 화면을 보고 있는 동안 막대가 찬다.
//   끝내는 쓰기가 t 또는 w 를 서버 시각으로 쓰면서 j 를 같이 지운다. 규칙은 j 가 그 밭·그 일이고 s 로부터 WORK_MS 가 지났고(그리고 WORK_MAX_AGE_MS 안인지) 지워지는지 본다 → 일은 한 번에 하나, 앞당길 수 없다.
//   움직이거나 맵을 나가거나 탭이 가려지면 화면이 일을 접고 j 를 지운다 (서버는 화면을 볼 수 없다: 하는 일을 하지 않고 기다리기만 한 시간은 규칙으로 막을 수 없다)
// - 한 주기 = 갈기 → 심기 → 수확. 수확하면 그 밭은 다시 안 간 땅이 되어 다음 작물도 갈아야 심을 수 있다. 한 밭에 작물 하나. 다 자란 작물은 시들지 않고 쌓이지도 않는다 (수확할 때까지 그대로)
//   상태는 시각 네 개의 앞뒤로만 정한다 (지우는 쓰기가 필요 없다: 규칙이 밭의 칸을 지우는 쓰기를 막는다. 지워서 상태를 되돌려 또 수확하는 길을 없애려고):
//   간 빈 밭 = t 가 있고 (at 이 없거나 t > at) · 자라는 중/다 자람 = c·at 이 있고 t <= at 이고 수확(d >= at)하지 않음 · 그 밖은 안 간 땅(수확한 밭 포함)
// - 갈기: 일을 마치면 t 를 서버 시각으로 적는다. 안 간 땅에만, 한 번에 한 밭. 수확할 때마다 다시 갈아야 한다
// - 심기: 감자·상추는 포인트가 안 든다. 딸기는 필요 농사 포인트 4P 를 내고(fp 가 같은 쓰기에서 줄어든다), 농사 숙련(수확 MASTERY_HARVESTS 번)이 열려야 한다
// - 물주기: 딸기만. 심고 6~12시간 사이에 한 번 (이 창은 규칙의 물주기 쓰기 farms/pl/w 가 지킨다). 줬으면 수확이 정성 보상(4500코인 + 8P), 못 줬으면 기본(2750코인 + 2P)
//   수확(화면의 watered 와 규칙 farms/pl/d)은 이번 작물에 준 물이 있는지만 보고 창의 끝은 보지 않는다:
//   2026-12-04 에 창을 12~36 → 6~12시간으로 줄일 때, 그 전에 옛 창(12~36시간)에서 준 물도 정성 보상을 받게 하려고 (물은 창 안에서만 줄 수 있으니 끝을 다시 볼 까닭이 없다)
// - 수확: d 를 서버 시각으로 적는 쓰기 한 번에 포인트(fp)·횟수(fh)·지갑 코인(c·e)이 같이 간다. 규칙이 다 자랐는지(서버 시각)·보상 숫자·지갑이 는 만큼을 한 번에 대조하고, 같은 쓰기에서 그 밭의 t·c·at·w 를 바꾸는 것을 막는다
// - 날라차기(shared/flyingkick.ts): 발동 한 번이 농사 포인트 5P 를 낸다. fp 와 같은 쓰기에 발동 표식 farms/{uid}/k = { t 서버 시각, u 맞춘 사람 }, 규칙이 둘을 묶는다
import { homeTier, HOME_MAX_TIER } from './home';

// 수확 코인은 PR 의 값의 절반으로 시작한다 (2026-12-01 저장소 주인 결정: 상추 400 · 감자 1,600 · 딸기 2,750 / 물 주면 4,500. 포인트는 그대로).
//  처음 값(800 · 3,200 · 5,500 / 9,000)이면 벽돌집 6칸에서 상추를 매시간 돌려 하루 4~5만, 12칸이면 8~10만이었다 (그날 낚시 수입의 가운데 값이 하루 9만쯤).
//  올릴 때는 CROPS 와 규칙 farms/$uid/pl/$i/d 의 숫자를 같이 (tests/farm.test.mjs 가 대조)
export const HOUR_MS = 3600000;
export const PLOT_MAX = 12;
export const MASTERY_HARVESTS = 10;                // 딸기를 심으려면 이만큼 수확해 봐야 한다 (농사 숙련)
export const WORK_MS = 5000;                       // 갈기·물주기 일 하나의 시간 (규칙 farms/pl/t·w 의 최소 시간과 같아야 한다)
export const WORK_MAX_AGE_MS = 300000;             // 시작한 일은 이 안에 끝내야 한다 (규칙의 300000). 버려진 일이 나중에 이어지지 않게
export const WORK_SLACK_MS = 1000;                 // 화면이 끝내는 쓰기를 보내는 때: WORK_MS 에 이만큼 더 (서버 시각 어림이 서버보다 앞서도 규칙에 걸리지 않게)
export type WorkKind = 't' | 'w';
export const PLOT_EXPAND_COSTS: readonly number[] = [250000, 500000, 1000000]; // 확장 1·2·3번째 값 (규칙 farms/xn 과 같아야 한다)
export const PLOT_EXPAND_STEP = 2;                 // 확장 한 번에 늘어나는 밭 수
export const YARD_ROWS = 6;                        // 집 안 맵 아래에 붙는 앞마당 줄 수 (map.ts buildHomeMap)
// 밭 자리: 방 가로 x, 방 맨 아래 벽 줄에서 몇 줄 아래인가 dy (앞마당 첫 줄이 dy 0). 문 앞 길(가운데 칸)은 비워 둔다. 번호는 단계가 올라도 그대로 쓴다.
// 벽돌집의 6~11번은 확장으로 사는 자리
const PLOT_SPOTS: readonly (readonly (readonly [number, number])[])[] = [
  [[1, 1], [5, 1]],
  [[1, 1], [3, 1], [5, 1], [7, 1]],
  [[1, 1], [3, 1], [8, 1], [10, 1], [1, 3], [10, 3], [3, 3], [8, 3], [5, 1], [7, 1], [5, 3], [7, 3]],
];

export type CropId = 1 | 2 | 3;
export interface CropCare { fromMs: number; toMs: number; coins: number; points: number }
export interface CropDef { id: CropId; key: string; name: string; icon: string; growMs: number; needPoints: number; coins: number; points: number; mastery: boolean; care?: CropCare }
// 자라는 시간 (2026-12-04 저장소 주인 요청: 감자 20 → 8시간, 딸기 44 → 24시간, 딸기 물주기 12~36 → 6~12시간. 보상은 그대로:
//  시간당으로는 여전히 상추가 가장 많다. 상추 400 · 감자 200 · 딸기 정성 187코인)
export const CROPS: readonly CropDef[] = [
  { id: 1, key: 'potato', name: '감자', icon: '🥔', growMs: 8 * HOUR_MS, needPoints: 0, coins: 1600, points: 4, mastery: false },
  { id: 2, key: 'strawberry', name: '딸기', icon: '🍓', growMs: 24 * HOUR_MS, needPoints: 4, coins: 2750, points: 2, mastery: true, care: { fromMs: 6 * HOUR_MS, toMs: 12 * HOUR_MS, coins: 4500, points: 8 } },
  { id: 3, key: 'lettuce', name: '상추', icon: '🥬', growMs: 1 * HOUR_MS, needPoints: 0, coins: 400, points: 2, mastery: false },
];
export function cropById(c: unknown): CropDef | undefined { return CROPS.find((d) => d.id === c); }

export interface PlotData { t?: number; c?: number; at?: number; w?: number; d?: number }
export interface WorkData { i?: string; k?: string; s?: number }
export interface FarmData { xn?: number; j?: WorkData; fp?: number; fh?: number; pl?: Record<string, PlotData> }
const whole = (v: unknown): number => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0);
export const pointsOf = (f: FarmData | null | undefined): number => whole(f?.fp);
export const harvestsOf = (f: FarmData | null | undefined): number => whole(f?.fh);
export const masteryOf = (f: FarmData | null | undefined): boolean => harvestsOf(f) >= MASTERY_HARVESTS;
export const expansionsOf = (f: FarmData | null | undefined): number => Math.min(PLOT_EXPAND_COSTS.length, whole(f?.xn));

// ---- 밭 자리 ----
// 쓸 수 있는 밭 수: 집 단계마다 2칸, 벽돌집은 산 확장마다 2칸 더
export function plotCount(homeTierNo: number, expansions = 0): number {
  if (!homeTier(homeTierNo)) return 0;
  return homeTierNo * 2 + (homeTierNo >= HOME_MAX_TIER ? Math.min(PLOT_EXPAND_COSTS.length, expansions) * PLOT_EXPAND_STEP : 0);
}
// 다음 확장 (없으면 null: 벽돌집이 아니거나 다 샀다)
export function nextExpansion(homeTierNo: number, farm: FarmData | null | undefined): { cost: number; plots: number } | null {
  const n = expansionsOf(farm);
  return homeTierNo >= HOME_MAX_TIER && n < PLOT_EXPAND_COSTS.length ? { cost: PLOT_EXPAND_COSTS[n], plots: plotCount(homeTierNo, n + 1) } : null;
}
export const plotUsable = (homeTierNo: number, farm: FarmData | null | undefined, i: number): boolean => i >= 0 && i < plotCount(homeTierNo, expansionsOf(farm));
// 지도 좌표의 밭 자리 (번호 순. 아직 안 산 자리도 포함). 앞마당은 방(집 단계의 ih + 2 줄) 바로 아래에서 시작한다
export function plotSpots(homeTierNo: number): { i: number; x: number; y: number }[] {
  const t = homeTier(homeTierNo);
  if (!t) return [];
  const top = t.ih + 2;
  return PLOT_SPOTS[t.tier - 1].map(([x, dy], i) => ({ i, x, y: top + dy }));
}
export function plotAtTile(homeTierNo: number, x: number, y: number): number {
  const s = plotSpots(homeTierNo).find((p) => p.x === x && p.y === y);
  return s ? s.i : -1;
}

// ---- 밭 한 칸의 상태 ----
export type PlotKind = 'raw' | 'empty' | 'growing' | 'ready';
export interface PlotView {
  i: number; kind: PlotKind; crop: CropDef | null; readyAt: number; leftMs: number; progress: number;
  cared: boolean;     // 물을 줘서 정성 보상을 받는다
  canWater: boolean;  // 지금 물주기 창 안이다 (하던 일이 이어지는 기준)
  canStartWater: boolean; // 지금 시작하는 일(과 끝내기 여유)이 창이 닫히기 전에 끝난다: 물주기 일은 이때만 시작한다
  waterFromMs: number; // 물주기 창이 열리는 서버 시각 (딸기 외 0)
  waterToMs: number;
}
function watered(c: CropDef, p: PlotData): boolean {
  const care = c.care;
  return !!care && typeof p.at === 'number' && typeof p.w === 'number' && p.w >= p.at + care.fromMs; // 창의 끝은 보지 않는다 (머리말의 물주기)
}
// 간 빈 밭: t 가 있고 (심은 적이 없거나 마지막 갈기가 마지막 심기보다 늦다). 규칙 farms/pl/c·at 의 같은 조건
function tilledEmpty(p: PlotData): boolean { return typeof p.t === 'number' && (typeof p.at !== 'number' || p.t > p.at); }
// 자라는 중·다 자란 밭: 작물을 심었고(갈기보다 늦게) 아직 수확(d >= at)하지 않았다. 규칙 farms/pl/w·d 의 같은 조건
function growing(p: PlotData): boolean {
  return cropById(p.c) !== undefined && typeof p.at === 'number' && typeof p.t === 'number' && p.t <= p.at && !(typeof p.d === 'number' && p.d >= p.at);
}
export function plotView(farm: FarmData | null | undefined, i: number, now: number): PlotView {
  const p = farm?.pl?.[String(i)];
  const none: PlotView = { i, kind: 'raw', crop: null, readyAt: 0, leftMs: 0, progress: 0, cared: false, canWater: false, canStartWater: false, waterFromMs: 0, waterToMs: 0 };
  if (!p) return none;
  if (!growing(p)) return tilledEmpty(p) ? { ...none, kind: 'empty' } : none;
  const c = cropById(p.c)!, at = p.at!;
  const readyAt = at + c.growMs, ready = now >= readyAt;
  const care = c.care, from = care ? at + care.fromMs : 0, to = care ? at + care.toMs : 0;
  const waterGiven = typeof p.w === 'number' && p.w >= at; // 지난 작물 때의 물(w < at)은 세지 않는다
  const canWater = !!care && !ready && !waterGiven && now >= from && now <= to;
  return {
    i, kind: ready ? 'ready' : 'growing', crop: c, readyAt, leftMs: Math.max(0, readyAt - now), progress: Math.max(0, Math.min(1, (now - at) / c.growMs)),
    cared: watered(c, p), canWater, canStartWater: canWater && now + WORK_MS + WORK_SLACK_MS <= to, waterFromMs: from, waterToMs: to,
  };
}
export function harvestReward(c: CropDef, cared: boolean): { coins: number; points: number } {
  return c.care && cared ? { coins: c.care.coins, points: c.care.points } : { coins: c.coins, points: c.points };
}
export type PlantBlock = 'ok' | 'untilled' | 'busy' | 'mastery' | 'points';
export function plantBlock(farm: FarmData | null | undefined, i: number, c: CropDef, now: number): PlantBlock {
  const v = plotView(farm, i, now);
  if (v.kind === 'raw') return 'untilled';
  if (v.kind !== 'empty') return 'busy';
  if (c.mastery && !masteryOf(farm)) return 'mastery';
  if (pointsOf(farm) < c.needPoints) return 'points';
  return 'ok';
}
// 밭 앞에서 F 가 하는 일 (2026-12-01 저장소 주인 요청: 전에는 어느 밭이든 같은 창이 떠서 거기서 다시 단추를 눌러야 했다).
//  잠긴 밭 → 밭 늘리기 창 · 안 간 밭 → 바로 갈기(머리 위 막대) · 간 빈 밭 → 심을 작물 고르기 · 다 자란 밭 → 바로 수확 · 물 줄 수 있으면 바로 물 주기 ·
//  그 밖(자라는 중)과 손님은 밭 보기. 그 밭의 일을 하는 중에는 아무것도 하지 않는다 (움직이면 취소된다)
export type PlotAction = 'view' | 'buy' | 'till' | 'plant' | 'water' | 'harvest' | 'none';
export function plotAction(mine: boolean, usable: boolean, v: PlotView, working: boolean): PlotAction {
  if (!mine) return 'view';
  if (working) return 'none';
  if (!usable) return 'buy';
  if (v.kind === 'raw') return 'till';
  if (v.kind === 'empty') return 'plant';
  if (v.kind === 'ready') return 'harvest';
  return v.canStartWater ? 'water' : 'view';
}
// 갈아야 하는 밭 번호 (쓸 수 있는 밭 안에서): 안 간 땅과 수확을 마친 밭
export function rawPlots(farm: FarmData | null | undefined, homeTierNo: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < plotCount(homeTierNo, expansionsOf(farm)); i++) if (plotView(farm, i, 0).kind === 'raw') out.push(i);
  return out;
}
export const fmtPoints = (n: number): string => `🌾 ${Math.floor(n).toLocaleString('ko-KR')}P`;
// 드는 것·얻는 것을 적는 글 (2026-12-02 저장소 주인 요청: "포인트가 소모되는 건지 아닌지 애매하게 적혀 있다").
//  얻는 것은 + 로, 드는 것은 - 로 적고 무엇의 숫자인지(코인·농사 포인트)를 글자로 붙인다. "💰 400 + 2P"·"필요 4P" 처럼 부호·이름 없이 적지 말 것
export const gainText = (coins: number, points: number): string => `코인 +${Math.floor(coins).toLocaleString('ko-KR')} · 농사 포인트 +${points}P`;
export const plantCostText = (c: CropDef): string => (c.needPoints ? `농사 포인트 -${c.needPoints}P (소모)` : '드는 것 없음');
export function fmtLeft(ms: number): string {
  const m = Math.ceil(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${Math.max(1, m)}분`;
}
