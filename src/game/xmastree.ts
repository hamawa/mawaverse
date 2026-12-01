// 광장의 큰 크리스마스 트리 그림 (2026-12-01 밤, 저장소 주인 요청: 처음의 한 칸짜리 트리가 "너무 조촐하다". 분수 자리에 큼지막하게).
// 나무 몸통은 픽셀 버퍼로 한 번 만들어 두고(단계·방울·리본 수가 바뀔 때만 다시), 깜빡이는 전구와 반짝임만 프레임마다 얹는다.
// 장식은 재료를 달 때마다 보인다 (shared/christmas.ts ornamentCount): 전구·방울·리본마다 자리가 정해져 있고 낸 개수만큼 찬다.
// 단계(TREE_FEATURES)는 그 위에 얹는 것: 금빛 줄 → 선물 → 눈 → 꼭대기 별 → 반짝임.
// 그림 좌표: 너비 BIG_TREE_W, 발밑 가운데가 (CX, GROUND). render.ts 가 분수 발자국의 아래 가운데에 맞춰 그린다
import { PixelBuf } from './pixel';
import { ORNAMENT_SLOTS, ornamentCount, type Mats } from '../shared/christmas';

export const BIG_TREE_W = 168, BIG_TREE_H = 204;
export const BIG_TREE_CX = 84, BIG_TREE_GROUND = 199;
// 가지가 가리는 범위 (칸): 발자국의 아랫줄에서 위로 몇 줄, 가운데에서 좌우로 몇 칸. 그 안에 선 캐릭터는 트리 뒤로 가려진다 (render.ts 가 내 캐릭터일 때 트리를 비치게 그린다)
export const BIG_TREE_ROWS = 5.2, BIG_TREE_HALF_COLS = 2.8;
const CX = BIG_TREE_CX, GROUND = BIG_TREE_GROUND;

const C = {
  outline: '#1d2b22', pine: '#2f8a4a', light: '#4cae66', dark: '#226a3a', deep: '#184f2b',
  trunk: '#7a4e26', trunkDark: '#5e3a1b', tub: '#9a6534', tubDark: '#774a22', tubRim: '#b98045',
  gold: '#f2c23e', goldLight: '#ffe9a0', goldDark: '#c08a1c', snow: '#f4f9ff', snowShade: '#cfe0f2',
  bell: '#f5c842', bellLight: '#fff0a8', bellDark: '#b98314', bow: '#e23b3b', bowDark: '#a81f24', bowLight: '#ff7f7a',
  star: '#ffd84d', starLight: '#fff6c2', starDark: '#d49a1e',
};
// 가지 층 (위에서 아래로). top: 그 층의 꼭대기 줄, bot: 가지 끝이 가장 내려오는 줄, hw: 맨 아래에서의 반 너비
interface Tier { top: number; bot: number; hw: number }
const TIERS: readonly Tier[] = [
  { top: 22, bot: 58, hw: 24 },
  { top: 42, bot: 84, hw: 38 },
  { top: 64, bot: 110, hw: 50 },
  { top: 88, bot: 136, hw: 62 },
  { top: 112, bot: 160, hw: 72 },
  { top: 136, bot: 182, hw: 80 },
];
const TIP = 14, TIP_DEPTH = 8; // 가지 끝의 간격과 깊이 (층의 아래쪽이 톱니처럼 내려온다)
const hash = (x: number, y: number): number => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
const halfAt = (t: Tier, y: number): number => t.hw * (0.1 + 0.9 * Math.max(0, Math.min(1, (y - t.top) / (t.bot - t.top))));
const edgeAt = (t: Tier, dx: number): number => t.bot - Math.round(TIP_DEPTH * Math.abs((((dx + TIP / 2 + 700) % TIP) / TIP) - 0.5) * 2); // 그 세로줄에서 층이 끝나는 줄
const inTier = (t: Tier, dx: number, y: number): boolean => y >= t.top && y <= edgeAt(t, dx) && Math.abs(dx) <= halfAt(t, y);
// 그 층에서 위층에 가리지 않고 보이는 띠의 첫 줄
const bandTop = (i: number): number => (i === 0 ? TIERS[0].top + 10 : TIERS[i - 1].bot + 1);

// ---- 장식 자리 (그림 좌표). 종류마다 정해진 순서로 찬다: 한쪽부터가 아니라 나무 전체에 고르게 ----
export interface Slot { x: number; y: number }
function spread<T>(list: T[], seed: number): T[] { // 정해진 씨앗으로 섞는다 (모든 화면에서 같은 순서)
  const out = list.slice();
  let s = seed >>> 0;
  for (let i = out.length - 1; i > 0; i--) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const j = s % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
const PER_TIER = { l: [4, 6, 8, 9, 10, 11], b: [2, 3, 4, 4, 5, 6], r: [2, 3, 4, 4, 5, 6] } as const;
// 전구: 층마다 왼쪽 위에서 오른쪽 아래로 비스듬히 걸린 줄을 따라
function bulbSlots(): Slot[] {
  const out: Slot[] = [];
  TIERS.forEach((t, i) => {
    const n = PER_TIER.l[i], y0 = bandTop(i) + 4, h = halfAt(t, y0 + 6) - 6;
    for (let k = 0; k < n; k++) { const dx = Math.round(-h + ((k + 0.5) * 2 * h) / n); out.push({ x: CX + dx, y: y0 + Math.round(((dx + h) / (2 * h)) * 9) }); }
  });
  return spread(out, 11);
}
// 방울: 가지 끝에 매달린다
function bellSlots(): Slot[] {
  const out: Slot[] = [];
  TIERS.forEach((t, i) => {
    const n = PER_TIER.b[i], tips = Math.floor((t.hw - 8) / TIP); // 가운데에서 좌우로 tips 개씩의 가지 끝
    for (let k = 0; k < n; k++) { const tip = Math.round(-tips + ((k + 0.5) * 2 * tips) / n); out.push({ x: CX + tip * TIP, y: t.bot - 1 }); }
  });
  return spread(out, 23);
}
// 리본: 전구 줄 아래, 층의 띠 가운데쯤에 엇갈려
function bowSlots(): Slot[] {
  const out: Slot[] = [];
  TIERS.forEach((t, i) => {
    const n = PER_TIER.r[i], y0 = bandTop(i) + 15, h = halfAt(t, y0) - 9;
    for (let k = 0; k < n; k++) { const dx = Math.round(-h + ((k + 0.5) * 2 * h) / n + (i % 2 ? 4 : -4)); out.push({ x: CX + dx, y: Math.min(y0 - (k % 2 ? 2 : 0), edgeAt(t, dx) - 5) }); } // 가지 끝 사이의 빈틈에 뜨지 않게
  });
  return spread(out, 37);
}
export const BULB_SLOTS: readonly Slot[] = bulbSlots();
export const BELL_SLOTS: readonly Slot[] = bellSlots();
export const BOW_SLOTS: readonly Slot[] = bowSlots();
export const STAR_AT: Slot = { x: CX, y: 16 }; // 나무 꼭대기에 살짝 겹친다 (더 올리면 광장의 게시판 다리에 닿는다)
// 지금 보이는 장식 수 (재료 합계 → 자리 수)
export function ornamentsShown(mats: Mats): { l: number; b: number; r: number } {
  return { l: ornamentCount(mats.l, ORNAMENT_SLOTS.l), b: ornamentCount(mats.b, ORNAMENT_SLOTS.b), r: ornamentCount(mats.r, ORNAMENT_SLOTS.r) };
}

// ---- 몸통 (픽셀 버퍼) ----
function foliage(b: PixelBuf): void {
  for (let i = TIERS.length - 1; i >= 0; i--) {
    const t = TIERS[i], up = i > 0 ? TIERS[i - 1] : null;
    for (let y = t.top; y <= t.bot; y++) for (let dx = -t.hw; dx <= t.hw; dx++) {
      if (!inTier(t, dx, y)) continue;
      const x = CX + dx, half = halfAt(t, y), rel = (y - t.top) / (t.bot - t.top), h = hash(x, y);
      let c = rel > 0.74 ? C.dark : C.pine;
      if (dx > half * 0.5) c = c === C.pine ? C.dark : C.deep;                       // 오른쪽은 그늘
      else if (dx < half * 0.1 && rel > 0.12 && rel < 0.7 && h % 13 === 0) c = C.light; // 왼쪽 위에는 밝은 잎
      if (h % 29 === 0) c = c === C.light ? C.pine : C.dark;                          // 잎 사이의 어두운 점
      if (up && Math.abs(dx) <= up.hw + 2 && y <= edgeAt(up, dx) + 5) c = C.deep;      // 위층 바로 아래의 그늘
      b.px(x, y, c);
    }
  }
  // 밝은 잎은 두 칸짜리 짧은 줄로 (한 칸 점은 지저분해 보인다)
  for (let y = 0; y < b.h; y++) for (let x = b.w - 2; x >= 0; x--) if (b.get(x, y) === C.light && b.get(x + 1, y) === C.pine) b.px(x + 1, y, C.light);
}
function tub(b: PixelBuf): void {
  b.rect(CX - 7, 176, 14, 12, C.trunk); b.rect(CX + 1, 176, 6, 12, C.trunkDark);
  b.rect(CX - 19, 187, 38, 11, C.tub); b.rect(CX + 4, 187, 15, 11, C.tubDark);
  b.rect(CX - 21, 185, 42, 3, C.tubRim); b.hline(CX - 21, 187, 42, C.tubDark);
  for (const x of [CX - 12, CX - 3, CX + 9]) b.vline(x, 188, 10, C.tubDark);
  b.hline(CX - 19, 193, 38, C.trunkDark);
}
// 금빛 줄: 층마다 비스듬히 두른다 (전구 줄보다 조금 아래)
function garland(b: PixelBuf): void {
  TIERS.forEach((t, i) => {
    const y0 = bandTop(i) + 9;
    for (let dx = -t.hw; dx <= t.hw; dx++) {
      const h = halfAt(t, y0 + 6) - 3;
      if (Math.abs(dx) > h) continue;
      const y = y0 + Math.round(((dx + h) / (2 * h)) * 9 + Math.sin((dx + h) / 5) * 1.5);
      if (!b.get(CX + dx, y) || !b.get(CX + dx, y + 1)) continue;
      b.px(CX + dx, y, (dx + 400) % 4 < 2 ? C.gold : C.goldLight); b.px(CX + dx, y + 1, C.goldDark);
    }
  });
}
function gift(b: PixelBuf, x: number, w: number, h: number, box: string, boxDark: string, band: string): void {
  const y = GROUND - h;
  b.rect(x, y, w, h, box); b.rect(x + Math.ceil(w * 0.62), y, Math.floor(w * 0.38), h, boxDark);
  b.rect(x, y, w, 2, band); b.vline(x + Math.floor(w / 2) - 1, y, h, band); b.vline(x + Math.floor(w / 2), y, h, band);
  b.px(x + Math.floor(w / 2) - 3, y - 2, band); b.px(x + Math.floor(w / 2) - 2, y - 1, band); b.px(x + Math.floor(w / 2) + 1, y - 1, band); b.px(x + Math.floor(w / 2) + 2, y - 2, band); // 매듭
}
function gifts(b: PixelBuf): void {
  gift(b, CX - 50, 18, 14, '#d83a3a', '#a82428', '#ffe07a');
  gift(b, CX - 34, 13, 10, '#3d7fd9', '#2a5ca8', '#ffffff');
  gift(b, CX + 22, 16, 12, '#3aa85a', '#277a3e', '#ff6b6b');
  gift(b, CX + 37, 12, 9, '#9a5bd0', '#6f3da0', '#ffe07a');
}
// 눈: 가지 끝마다 얹힌 눈 뭉치 (군데군데 비운다). 나무 바깥으로는 칠하지 않는다
function snow(b: PixelBuf): void {
  TIERS.forEach((t, i) => {
    const tips = Math.floor((t.hw - 4) / TIP);
    for (let k = -tips; k <= tips; k++) {
      if (hash(k + 50, i) % 4 === 0) continue;
      const cx = CX + k * TIP, cy = t.bot - 10 - (hash(k + 50, i + 3) % 2), rx = 4 + (hash(k + 50, i + 9) % 2);
      for (let dy = -2; dy <= 1; dy++) for (let dx = -rx; dx <= rx; dx++) {
        if ((dx * dx) / (rx * rx) + (dy * dy) / 4 > 1.05) continue;
        if (!b.get(cx + dx, cy + dy)) continue;
        b.px(cx + dx, cy + dy, dy === 1 || dx >= rx - 1 ? C.snowShade : C.snow);
      }
    }
  });
  for (let dy = 0; dy < 4; dy++) for (let dx = -1 - dy; dx <= 1 + dy; dx++) if (b.get(CX + dx, TIERS[0].top + 2 + dy)) b.px(CX + dx, TIERS[0].top + 2 + dy, dx > dy - 1 ? C.snowShade : C.snow); // 꼭대기에도 조금
}
function bell(b: PixelBuf, s: Slot): void {
  const { x, y } = s;
  b.px(x, y, C.bellDark);
  b.rect(x - 1, y + 1, 3, 1, C.bell); b.rect(x - 2, y + 2, 5, 2, C.bell); b.px(x - 1, y + 2, C.bellLight);
  b.px(x + 2, y + 2, C.bellDark); b.px(x + 2, y + 3, C.bellDark); b.rect(x - 2, y + 4, 5, 1, C.bellDark); b.px(x, y + 5, C.bellDark);
}
function bow(b: PixelBuf, s: Slot): void {
  const { x, y } = s;
  b.rect(x - 3, y - 1, 2, 3, C.bow); b.rect(x + 2, y - 1, 2, 3, C.bow); b.px(x - 1, y, C.bow); b.px(x + 1, y, C.bow);
  b.px(x - 3, y - 1, C.bowLight); b.px(x + 2, y - 1, C.bowLight); b.px(x, y, C.bowDark);
  b.px(x - 1, y + 2, C.bowDark); b.px(x + 1, y + 2, C.bowDark); b.px(x - 2, y + 3, C.bow); b.px(x + 2, y + 3, C.bow);
}
// 꼭대기 별 (다섯 꼭짓점. 줄마다 가운데에서의 반 너비)
const STAR_ROWS = [0, 0, 1, 1, 2, 7, 6, 5, 4, 3, 4, 4, 5, 5, 6];
function star(b: PixelBuf): void {
  const top = STAR_AT.y - 7;
  STAR_ROWS.forEach((hw, j) => {
    for (let dx = -hw; dx <= hw; dx++) {
      if (j >= 11 && Math.abs(dx) < (j - 10) * 2) continue; // 아래쪽 가운데는 파인다 (두 다리)
      b.px(CX + dx, top + j, dx < -1 || j < 4 ? C.star : dx > 2 ? C.starDark : C.star);
    }
  });
  b.rect(CX - 1, top + 5, 3, 4, C.starLight); b.px(CX, top + 3, C.starLight);
}

// 단계와 장식 수에 맞는 몸통 그림 (깜빡이는 전구·반짝임 제외). 순수 계산이라 Node 에서도 돈다 (시험·미리보기)
export function bigTreeBuf(stage: number, bells: number, bows: number): PixelBuf {
  const b = new PixelBuf(BIG_TREE_W, BIG_TREE_H);
  tub(b);
  foliage(b);
  if (stage >= 3) snow(b);
  if (stage >= 1) garland(b);
  for (const s of BOW_SLOTS.slice(0, bows)) bow(b, s);
  for (const s of BELL_SLOTS.slice(0, bells)) bell(b, s);
  if (stage >= 2) gifts(b);
  if (stage >= 4) star(b);
  return b.outline(C.outline);
}

// ---- 그리기 (브라우저) ----
let bodyKey = '', body: HTMLCanvasElement | null = null;
function bodyCanvas(stage: number, bells: number, bows: number): HTMLCanvasElement {
  const key = `${stage}|${bells}|${bows}`;
  if (!body || key !== bodyKey) { body = bigTreeBuf(stage, bells, bows).toCanvas(); bodyKey = key; }
  return body;
}
const SPARKS: readonly Slot[] = [{ x: 30, y: 150 }, { x: 138, y: 142 }, { x: 52, y: 96 }, { x: 120, y: 88 }, { x: 70, y: 44 }, { x: 102, y: 60 }, { x: 18, y: 176 }, { x: 150, y: 172 }, { x: 84, y: 120 }, { x: 60, y: 168 }];
export interface TreeLight { x: number; y: number; c: number } // 켜진 불빛의 자리(월드 좌표)와 빛깔 번호 (-1 = 별). render.ts 의 XmasLight 와 같은 모양
// (cx, bottom): 발밑 가운데의 월드 좌표. colors·dim: 전구의 켜진 빛깔과 꺼진 빛깔 (render.ts 의 소나무 전구와 같은 것). lights: 밤에 둘레를 밝힐 불빛을 모을 곳
export function drawBigTree(ctx: CanvasRenderingContext2D, cx: number, bottom: number, mats: Mats, stage: number, now: number, colors: readonly string[], dim: readonly string[], lights: TreeLight[] | null): void {
  const n = ornamentsShown(mats), ox = Math.round(cx) - CX, oy = Math.round(bottom) - GROUND;
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath(); ctx.ellipse(cx, bottom, 62, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.drawImage(bodyCanvas(stage, n.b, n.r), ox, oy);
  for (let i = 0; i < n.l; i++) {
    const s = BULB_SLOTS[i], c = i % colors.length, on = Math.sin(now / 900 + i * 2.4) > -0.5; // 셋 중 둘쯤 켜져 있다
    ctx.fillStyle = '#16241b'; ctx.fillRect(ox + s.x - 2, oy + s.y - 2, 5, 5);
    ctx.fillStyle = on ? colors[c] : dim[c]; ctx.fillRect(ox + s.x - 1, oy + s.y - 1, 3, 3);
    if (on) { ctx.fillStyle = '#ffffff'; ctx.fillRect(ox + s.x - 1, oy + s.y - 1, 1, 1); lights?.push({ x: ox + s.x + 0.5, y: oy + s.y + 0.5, c }); }
  }
  if (stage >= 4) lights?.push({ x: ox + STAR_AT.x + 0.5, y: oy + STAR_AT.y, c: -1 });
  if (stage >= 5) {
    ctx.fillStyle = '#ffffff';
    SPARKS.forEach((s, k) => {
      const ph = Math.floor(now / 260 + k * 3) % 8;
      if (ph > 2) return;
      const x = ox + s.x, y = oy + s.y;
      ctx.fillRect(x, y, 1, 1);
      if (ph === 1) { ctx.fillRect(x - 2, y, 5, 1); ctx.fillRect(x, y - 2, 1, 5); } else { ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); }
    });
    const tw = Math.floor(now / 300) % 4; // 별이 반짝인다
    if (tw < 2) { const x = ox + STAR_AT.x, y = oy + STAR_AT.y - 1; ctx.fillRect(x - 10 - tw, y, 2, 1); ctx.fillRect(x + 9 + tw, y, 2, 1); ctx.fillRect(x, y - 11 - tw, 1, 2); }
  }
}
