// 광장의 종 (2026-12-30). 분수 옆에 따로 서 있고 언제든 F 로 친다.
// 저장된 광장 맵은 고치지 않는다: 자리를 맵에서 찾아 그 위에 그리고, 길은 world.canStep 이 막는다 (서버의 자리 규칙은 종을 모른다).
// 친 것은 이모트 하나(BELL_EMOTE)로 간다: 새 경로도 새 규칙도 없다. 옛 화면에서는 종도 소리도 없이 아무 일이 없다.
// 한 사람이 5초에 한 번 치고(shared/config.ts BELL_COOLDOWN_MS), 마피아에서 죽은 유령은 못 친다: 종 치는 횟수로 산 사람에게 신호를 보낼 수 있다
import { MAIN_MAP_ID } from '../shared/maps';
import { TREE_SIZE, inTree, nearTree, type TreeSpot } from '../shared/christmas';
import { fountainSpot, G, O, type MapData } from './map';
import type { Engine } from './engine';
import { PixelBuf } from './pixel';

export const BELL_EMOTE = 17;
const BELL_EARSHOT = 30;              // 이만큼(칸) 떨어지면 안 들린다: 광장 어디서나 들리는 거리
const BELL_OFFSETS: readonly (readonly [number, number])[] = [[-4, 0], [4, 0], [-4, -3], [4, -3]]; // 분수에서 종까지. 앞의 것부터 빈자리를 찾는다

const spots = new WeakMap<MapData, TreeSpot | null>();
function findSpot(map: MapData): TreeSpot | null {
  const f = fountainSpot(map);
  if (!f) return null;
  const free = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < map.w && y < map.h && map.ground[y * map.w + x] === G.PLAZA && map.objects[y * map.w + x] === O.NONE
    && !map.zones.some((z) => z.kind !== 'label' && x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) && !(map.spawn.x === x && map.spawn.y === y);
  for (const [dx, dy] of BELL_OFFSETS) {
    const x = f.x + dx, y = f.y + dy;
    if (free(x, y) && free(x + 1, y) && free(x, y + 1) && free(x + 1, y + 1)) return { x, y };
  }
  return null;
}
// 종의 발자국(2×2)의 왼쪽 위 칸. mapId 는 논리 id: 종은 기본 맵에만 있다
export function bellSpot(map: MapData, mapId: string): TreeSpot | null {
  if (mapId !== MAIN_MAP_ID) return null;
  let s = spots.get(map);
  if (s === undefined) { s = findSpot(map); spots.set(map, s); }
  return s;
}
export const inBell = (map: MapData, mapId: string, x: number, y: number): boolean => inTree(bellSpot(map, mapId), x, y);
export const nearBell = (map: MapData, mapId: string, x: number, y: number): boolean => nearTree(bellSpot(map, mapId), x, y);
export const bellVolume = (dist: number): number => Math.max(0, 1 - dist / BELL_EARSHOT) * 0.8;

export interface BellView { x: number; y: number; since: number; waves: number[] } // since: 마지막으로 친 지 얼마나 됐나 (ms) · waves: 아직 퍼지고 있는 파동마다 친 지 얼마나 됐나

// ---- 그림 ----
export const BELL_W = 100, BELL_H = 112;
const CX = 50, GROUND = 107;                          // 그림 안에서 발자국 아래 가운데
export const BELL_ROWS = 2.6, BELL_HALF_COLS = 1.8;   // 발자국 위로 이만큼(칸) 안에 선 사람은 종각 뒤로 가려진다
const HANG_Y = 45, BELL_BUF_W = 38, BELL_BUF_H = 46;  // 종을 매단 곳 · 종 그림의 크기

export function pavilionBuf(): PixelBuf {
  const b = new PixelBuf(BELL_W, BELL_H);
  b.rect(8, 100, 84, 8, '#8f959e'); b.rect(8, 100, 84, 3, '#c3c8cf');   // 돌 기단 두 단
  b.rect(14, 94, 72, 6, '#a5abb4'); b.rect(14, 94, 72, 2, '#d5d9de');
  for (let x = 20; x < 92; x += 18) b.vline(x, 103, 5, '#747a84');
  for (const x of [18, 76]) {                                           // 붉은 기둥
    b.rect(x, 40, 6, 54, '#a83a32'); b.rect(x, 40, 2, 54, '#cf5b4c'); b.rect(x + 5, 40, 1, 54, '#7c2823');
    b.rect(x - 1, 90, 8, 4, '#d5d9de');
  }
  b.rect(16, 38, 68, 6, '#2f7d6b'); b.rect(16, 38, 68, 1, '#5fb39b');   // 단청 들보
  for (let x = 20; x < 82; x += 8) { b.rect(x, 40, 4, 2, '#e8c15a'); b.px(x + 1, 40, '#d2553f'); b.px(x + 2, 41, '#d2553f'); }
  for (let y = 12; y <= 37; y++) {                                      // 기와지붕: 아래로 갈수록 넓고 처마 끝이 들린다
    const t = (y - 12) / 25, half = Math.round(16 + 27 * t * t + 3 * t);
    for (let x = CX - half; x <= CX + half; x++) {
      const lift = Math.round(5 * Math.max(0, (Math.abs(x - CX) - 28) / 20) ** 2);
      b.px(x, y - lift, y > 34 ? '#30363f' : (x - CX + 100) % 5 === 0 ? '#687280' : (x - CX + 100) % 5 === 1 ? '#3c444f' : '#4c5561');
    }
  }
  b.rect(CX - 18, 9, 37, 4, '#30363f'); b.rect(CX - 18, 9, 37, 1, '#828c99');
  b.rect(CX - 20, 6, 4, 6, '#3c444f'); b.rect(CX + 17, 6, 4, 6, '#3c444f'); // 용마루 끝
  return b.outline('#22252b');
}
export function bellBuf(): PixelBuf {
  const b = new PixelBuf(BELL_BUF_W, BELL_BUF_H), cx = 19;
  b.rect(cx - 3, 1, 7, 6, '#7a5a24'); b.rect(cx - 1, 3, 3, 3, null);      // 고리
  for (let y = 6; y <= 43; y++) {
    const t = (y - 6) / 37, half = Math.round(9 + 7 * Math.sqrt(t) - (t > 0.9 ? 1 : 0));
    for (let x = cx - half; x <= cx + half; x++) { const k = (x - cx) / half; b.px(x, y, k < -0.55 ? '#c99a45' : k < -0.2 ? '#e3bb66' : k > 0.6 ? '#78551f' : '#a97c32'); }
  }
  for (const y of [11, 12, 36, 37]) for (let x = 0; x < BELL_BUF_W; x++) if (b.get(x, y)) b.px(x, y, y % 2 ? '#6a4a1a' : '#e9c878'); // 위아래 띠
  for (const x of [cx - 8, cx, cx + 8]) { b.rect(x - 1, 16, 3, 3, '#6a4a1a'); b.px(x, 17, '#e9c878'); }
  b.circle(cx, 28, 3, '#6a4a1a'); b.circle(cx, 28, 2, '#e9c878'); b.px(cx, 28, '#8b6324'); // 종을 치는 자리(당좌)
  return b.outline('#3a2810');
}
let frame: HTMLCanvasElement | null = null, bell: HTMLCanvasElement | null = null;

const RING_MS = 2200;
// cx·ground: 발자국 아래 가운데 (월드 px)
export function drawBell(ctx: CanvasRenderingContext2D, cx: number, ground: number, since: number): void {
  frame ??= pavilionBuf().toCanvas(); bell ??= bellBuf().toCanvas();
  const x0 = Math.round(cx) - CX, y0 = Math.round(ground) - GROUND, px = x0 + CX, py = y0 + HANG_Y;
  const on = since >= 0 && since < RING_MS, fade = on ? 1 - since / RING_MS : 0;
  ctx.drawImage(frame, x0, y0);
  ctx.save();
  ctx.translate(px, py); ctx.rotate(on ? -0.13 * Math.sin(since / 170) * fade * fade : 0);
  ctx.drawImage(bell, -19, -2);
  ctx.restore();
  // 옆에 매단 통나무(당목): 친 순간 종에 닿아 있다가 물러나며 흔들린다
  const back = on ? Math.round(8 * Math.abs(Math.sin(since / 260)) * fade) : 4, lx = px + 17 + back, ly = py + 24;
  ctx.fillStyle = '#d8c7a0'; ctx.fillRect(lx + 4, py - 2, 1, ly - py + 2); ctx.fillRect(lx + 15, py - 2, 1, ly - py + 2);
  ctx.fillStyle = '#3f2a18'; ctx.fillRect(lx - 1, ly - 1, 22, 8);
  ctx.fillStyle = '#8a6034'; ctx.fillRect(lx, ly, 20, 6);
  ctx.fillStyle = '#b98a52'; ctx.fillRect(lx, ly, 20, 2);
}
// "댕~": 소리를 꺼 둔 사람도 울린 것을 알게. 파동과 밤의 어둠 뒤에 그려서 일그러지지도 어두워지지도 않는다
export function drawBellWord(ctx: CanvasRenderingContext2D, cx: number, ground: number, since: number): void {
  if (since < 0 || since >= RING_MS) return;
  const fade = 1 - since / RING_MS, alpha = ctx.globalAlpha, x = Math.round(cx), y = Math.round(ground) - GROUND - 6 - Math.round(10 * (1 - fade));
  ctx.globalAlpha = alpha * Math.min(1, fade * 2);
  ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3; ctx.strokeStyle = '#3a2810'; ctx.fillStyle = '#ffe9a8';
  ctx.strokeText('댕~', x, y); ctx.fillText('댕~', x, y);
  ctx.globalAlpha = alpha;
}
// ---- 종에서 퍼지는 파동: 공간이 진동하며 일그러진다 (2026-12-30 저장소 주인 요청) ----
// 다 그린 화면을 종을 중심으로 한 얇은 고리로 나눠, 고리마다 조금씩 늘이고 비틀어 다시 얹는다. 파동이 지나가는 곳의 바닥·물건·사람이 물결처럼 출렁인다.
// 이름표와 말풍선은 그 뒤에 그리므로 흔들리지 않는다 (render.ts)
export const WAVE_MS = 3000;
export const WAVE_MAX = 6;      // 한꺼번에 그리는 파동의 수 (여럿이 이어 칠 때 오래된 것부터 버린다)
export const WAVE_REACH = 340;  // 끝까지 퍼진 반지름 (월드 px. 열 칸 남짓)
const WAVE_FLAT = 0.62;         // 바닥에 누운 것처럼 세로로 눌러 그린다
const WARP_PACK = 126;          // 파동 한 덩어리의 길이 (월드 px)
const WARP_CRESTS = 3;          // 그 안에 든 물결의 수
const WARP_HUM = 104;           // 종 둘레에서 잔떨림이 남는 반지름 (월드 px)
export const WARP_PX = 6.5;     // 가장 세게 밀리는 양 (월드 px)
export const WARP_STEP = 2;     // 고리 하나의 두께 (월드 px)
const TAU = Math.PI * 2;
const FRONT_FROM = 16, FRONT_WAY = WAVE_REACH + WARP_PACK - FRONT_FROM, FRONT_EASE = 1.35;
const frontOf = (since: number): number => FRONT_FROM + FRONT_WAY * (1 - (1 - since / WAVE_MS) ** FRONT_EASE); // 앞머리가 간 거리: 처음에는 빠르게, 갈수록 느긋하게
const frontAt = (r: number): number => WAVE_MS * (1 - (1 - (r - FRONT_FROM) / FRONT_WAY) ** (1 / FRONT_EASE)); // 앞머리가 r 에 닿는 때 (frontOf 의 반대)

// 종에서 r 만큼 떨어진 자리가 지금 얼마나 밀려 보이는가 (월드 px). out 바깥쪽 · side 옆쪽(시계 방향): 둘이 엇박자라 제자리에서 맴돌듯 출렁인다
export function warpAt(r: number, waves: readonly number[]): { out: number; side: number } {
  let out = 0, side = 0;
  if (r >= WAVE_REACH) return { out, side };
  const fade = (1 - r / WAVE_REACH) ** 0.55;
  for (const since of waves) {
    const t = since / WAVE_MS;
    if (t <= 0 || t >= 1) continue;
    if (r < WARP_HUM) side += 1.5 * (1 - r / WARP_HUM) * (1 - t) ** 2 * Math.sin(r / 7 - since / 42); // 웅~ 하고 남는 잔떨림
    const u = (frontOf(since) - r) / WARP_PACK;
    if (u <= 0 || u >= 1) continue;
    const rise = Math.min(1, u / 0.2), env = rise * rise * (3 - 2 * rise) * (1 - Math.max(0, (u - 0.2) / 0.8)) ** 1.1;
    const a = WARP_PX * fade * env, w = u * WARP_CRESTS * TAU;
    out += a * Math.sin(w); side += a * Math.cos(w);
  }
  const near = Math.min(1, r / 40), sum = Math.hypot(out, side), k = near * (sum > WARP_PX ? WARP_PX / sum : 1); // 여럿이 이어 쳐도 이보다 세게 일그러지지는 않는다
  return { out: out * k, side: side * k };
}
// 버거운 기기에서는 스스로 가볍게 그린다: 파동이 퍼지는 동안의 화면 간격을 재서 느린 화면이 이어지면 한 단계씩 내린다 (다시 올리지는 않는다).
// 0 그대로 · 1 고리를 두 배로 굵게, 마지막 두 번만 일그러뜨린다 · 2 일그러뜨리지 않고 물결의 빛만 그린다
export class WarpLoad {
  level = 0;
  private slow = 0;
  private last = -1e9;
  step(now: number): number {
    const dt = now - this.last;
    this.last = now;
    if (dt <= 0 || dt > 400) return this.level; // 처음이거나 창을 떠났다 온 것
    this.slow = dt > 45 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow >= 8 && this.level < 2) { this.level++; this.slow = 0; }
    return this.level;
  }
}
const load = new WarpLoad();
let snap: HTMLCanvasElement | null = null;
// cx·cy: 파동의 가운데 (월드 px) · now: 화면 시각 · lamp: 밤의 불빛 세기 (어두울수록 물결의 빛이 밝다)
export function drawBellWarp(eng: Engine, cx: number, cy: number, waves: readonly number[], now: number, lamp = 0): void {
  const live = waves.filter((s) => s > 0 && s < WAVE_MS);
  if (!live.length) return;
  const { ctx, canvas: cv } = eng, z = eng.scale * eng.dpr, zy = z * WAVE_FLAT, ox = (cx - eng.cam.x) * z, oy = (cy - eng.cam.y) * z;
  const far = Math.min(WAVE_REACH, Math.max(WARP_HUM, ...live.map(frontOf)));
  const pad = (WARP_PX + 2) * z, x0 = Math.max(0, Math.floor(ox - far * z - pad)), y0 = Math.max(0, Math.floor(oy - far * zy - pad));
  const w = Math.min(cv.width, Math.ceil(ox + far * z + pad)) - x0, h = Math.min(cv.height, Math.ceil(oy + far * zy + pad)) - y0;
  if (w <= 0 || h <= 0) return; // 파동이 화면 밖이다
  const level = load.step(now);
  ctx.save();
  if (level < 2) {
    snap ??= document.createElement('canvas');
    if (snap.width < w || snap.height < h) { snap.width = Math.max(snap.width, w); snap.height = Math.max(snap.height, h); }
    snap.getContext('2d', { alpha: false })!.drawImage(cv, x0, y0, w, h, 0, 0, w, h);
    const pat = ctx.createPattern(snap, 'no-repeat'), bent = level ? live.slice(-2) : live, step = level ? WARP_STEP * 2 : WARP_STEP;
    if (pat) {
      pat.setTransform({ a: 1 / z, b: 0, c: 0, d: 1 / zy, e: (x0 - ox) / z, f: (y0 - oy) / zy }); // 찍어 둔 화면을 종이 가운데이고 눌리지 않은 좌표로 편다
      ctx.strokeStyle = pat;
      ctx.imageSmoothingEnabled = false;
      for (let r = step / 2; r < far; r += step) {
        const d = warpAt(r, bent);
        if (Math.abs(d.out) + Math.abs(d.side) < 0.4) continue;
        const k = r / Math.max(1, r - d.out), c = Math.cos(d.side / r) * k, s = Math.sin(d.side / r) * k;
        ctx.setTransform(z * c, zy * s, -z * s, zy * c, ox, oy); // 고리는 돌려도 같은 자리라, 좌표를 늘이고 비틀면 그 안의 그림만 움직인다
        ctx.lineWidth = (step + 0.3) / k;
        ctx.beginPath(); ctx.arc(0, 0, r / k, 0, TAU); ctx.stroke();
      }
    }
  }
  // 물결의 빛과 그늘: 모인 곳은 밝게, 벌어진 곳은 어둡게
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, far + 1);
  for (let r = 0, before = 0; r < far; r += 3) {
    const out = warpAt(r + 1.5, live).out, bend = (out - before) / 3;
    before = out;
    light.addColorStop(r / (far + 1), bend > 0 ? `rgba(255, 222, 130, ${Math.min(0.8, bend * (0.55 + 0.25 * lamp))})` : `rgba(74, 48, 12, ${Math.min(0.4, -bend * 0.26)})`);
  }
  ctx.setTransform(z, 0, 0, zy, ox, oy);
  ctx.fillStyle = light; ctx.beginPath(); ctx.arc(0, 0, far + 1, 0, TAU); ctx.fill();
  ctx.restore();
}
// 파동이 지나간 자리에서 떠오르는 빛 알갱이 (밤에도 보이게 어둠 위에 그린다)
export function drawBellMotes(ctx: CanvasRenderingContext2D, cx: number, cy: number, waves: readonly number[]): void {
  const alpha = ctx.globalAlpha;
  for (const since of waves) for (let k = 0; k < 28; k++) {
    const far = 0.18 + 0.72 * ((k * 0.618) % 1), t = (since - frontAt(WAVE_REACH * far)) / 1300;
    if (t <= 0 || t >= 1) continue;
    const ang = k * 2.399, d = WAVE_REACH * far, s = k % 3 ? 2 : 3;
    const x = Math.round(cx + Math.cos(ang) * d + Math.sin(t * 5 + k) * 4), y = Math.round(cy + Math.sin(ang) * d * WAVE_FLAT - 6 - t * 30);
    ctx.globalAlpha = alpha * Math.sin(t * Math.PI) * 0.9;
    ctx.fillStyle = k % 4 ? '#ffe9a8' : '#ffffff'; ctx.fillRect(x, y, s, s);
  }
  ctx.globalAlpha = alpha;
}
export const bellCenter = (s: TreeSpot): { x: number; y: number } => ({ x: s.x + (TREE_SIZE - 1) / 2, y: s.y + (TREE_SIZE - 1) / 2 });
