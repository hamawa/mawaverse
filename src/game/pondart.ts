// 수상한 낚시터의 철마다 다른 그림 (2026-12-24, shared/pond.ts): 봄의 꽃밭, 바닥에 떨어진 꽃잎·낙엽, 물 위의 연잎과 연꽃, 바람에 흩날리는 꽃잎·낙엽.
// 보이기만 한다(길·낚시와 무관하고 서버로 가는 것이 없다). 겨울은 눈밭·얼음 타일과 눈(render.ts drawRain)이 대신한다.
import { PixelBuf } from './pixel';
import { TILE } from '../shared/config';
import type { Engine } from './engine';
import { G, pondBedAt, type MapData } from './map';
import type { PondTheme } from '../shared/pond';

// 칸의 좌표에서 뽑는 0~1 (모든 화면이 같은 무늬를 본다)
function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x + 11, 73856093) ^ Math.imul(y + 7, 19349663) ^ Math.imul(s, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const PETALS = ['#ffc6dc', '#ffe3ee', '#ffb0d0', '#fff0a0', '#dcc6fa', '#ffffff'], LEAVES = ['#e8882c', '#d9482b', '#e2b83a', '#c9612e'];
const VARIANTS = 8;
const cache = new Map<string, HTMLCanvasElement>();

// 떨어진 꽃잎·낙엽 n 장
function litter(theme: 'spring' | 'autumn', v: number, n: number): PixelBuf {
  const b = new PixelBuf(TILE, TILE);
  for (let i = 0; i < n; i++) {
    const x = Math.floor(hash(v, i, 3) * (TILE - 4)), y = 1 + Math.floor(hash(v, i, 4) * (TILE - 3)), k = hash(v, i, 5);
    if (theme === 'spring') b.rect(x, y, 3, 2, PETALS[Math.floor(k * PETALS.length)]);
    else { const c = LEAVES[Math.floor(k * LEAVES.length)]; b.rect(x, y, 4, 2, c); b.rect(x + 1, y - 1, 2, 1, c); }
  }
  return b;
}
// 봄의 꽃밭에 피는 꽃: 튤립 넷(빨강 · 노랑 · 보라 · 분홍) · 유채 · 데이지. [몸, 밝은 쪽, 어두운 쪽]
const FLOWERS: readonly (readonly [string, string, string])[] = [['#ee4b52', '#ff8f88', '#bd2f3d'], ['#ffd23f', '#ffee9c', '#d99f1a'], ['#a56ae0', '#d2adf8', '#7a45b5'], ['#ff8fbc', '#ffc8de', '#dc5f93'], ['#ffe14a', '#fff7b8', '#dcae22'], ['#ffffff', '#ffffff', '#d5dbe6']];
const STEM = '#3f8f3a', LEAF = '#58b04c';
// 한 칸에 핀 꽃들의 자리 (서로 8px 넘게 떨어져 있다. 위에 있는 것부터 그린다)
function flowerSpots(v: number): [number, number][] {
  const got: [number, number][] = [];
  for (let i = 0; i < 60 && got.length < 6; i++) {
    const x = 3 + Math.floor(hash(v, i, 8) * 26), y = Math.floor(hash(v, i, 9) * 20);
    if (got.every(([a, b]) => Math.hypot(a - x, (b - y) * 1.2) > 8)) got.push([x, y]);
  }
  return got.sort((a, b) => a[1] - b[1]);
}
function flowerBed(kind: number, v: number): PixelBuf {
  const b = new PixelBuf(TILE, TILE), [c, light, dark] = FLOWERS[kind];
  for (const [x, y] of flowerSpots(v)) {
    b.vline(x, y + 4, 7, STEM); b.px(x - 1, y + 8, LEAF); b.px(x - 2, y + 7, LEAF); b.px(x + 1, y + 9, LEAF); b.px(x + 2, y + 8, LEAF);
    if (kind === 5) { b.rect(x - 1, y, 3, 5, c); b.rect(x - 2, y + 1, 5, 3, c); b.hline(x - 1, y + 4, 3, dark); b.rect(x, y + 1, 1, 2, '#ffc83a'); b.rect(x - 1, y + 2, 3, 1, '#ffc83a'); } // 데이지
    else if (kind === 4) { b.rect(x - 2, y + 1, 5, 2, c); b.rect(x - 1, y - 1, 3, 2, c); b.px(x - 1, y - 1, light); b.px(x + 1, y + 1, light); b.px(x - 2, y + 4, c); b.px(x + 2, y + 4, c); b.px(x + 2, y + 2, dark); b.px(x, y + 3, dark); } // 유채
    else { b.rect(x - 2, y, 5, 4, c); b.px(x - 1, y, null); b.px(x + 1, y, null); b.vline(x - 2, y, 3, light); b.px(x, y, light); b.vline(x + 2, y + 1, 3, dark); b.hline(x - 1, y + 4, 3, dark); } // 튤립
  }
  return b;
}
// 물 위의 연잎 한 장 (한쪽이 갈라져 있다). flower 면 그 위에 연꽃
function lilyPad(v: number, flower: boolean): PixelBuf {
  const b = new PixelBuf(TILE, TILE), cx = 11 + Math.floor(hash(v, 1, 6) * 9), cy = 13 + Math.floor(hash(v, 2, 7) * 8);
  b.ellipse(cx, cy + 1, 9, 6, '#1f6b3c'); b.ellipse(cx, cy, 9, 6, '#3f9a55'); b.ellipse(cx - 3, cy - 2, 3, 1, '#62b873');
  for (let i = 0; i < 9; i++) for (let j = -Math.floor(i / 4); j <= Math.floor(i / 4); j++) b.px(cx + 1 + i, cy + j, null); // 갈라진 자리로 물이 보인다
  if (flower) {
    for (const [dx, dy] of [[-5, -3], [2, -3], [-4, -6], [1, -6], [-1, -7]]) b.rect(cx + dx, cy + dy, 3, 3, dy === -3 ? '#ff8fbc' : '#ffb6d3');
    b.rect(cx - 2, cy - 4, 3, 2, '#ffe07a');
  }
  return b;
}
// 그 칸의 바닥에 얹을 그림 (없으면 null)
function overlay(theme: PondTheme, ground: number, x: number, y: number): HTMLCanvasElement | null {
  if (theme === 'winter') return null;
  const water = ground === G.WATER, r = hash(x, y, 1), v = Math.floor(hash(x, y, 2) * VARIANTS);
  let key: string, make: () => PixelBuf;
  if (theme === 'summer') {
    if (!water || r >= 0.34) return null;
    const flower = r < 0.15;
    key = `pad${flower ? 1 : 0}:${v}`; make = () => lilyPad(v, flower);
  } else if (theme === 'spring' && ground === G.FLOWER && pondBedAt(x, y) >= 0) {
    const kind = pondBedAt(x, y);
    key = `bed${kind}:${v}`; make = () => flowerBed(kind, v);
  } else {
    if (r >= (theme === 'spring' ? (water ? 0.7 : 0.6) : water ? 0.55 : 0.85)) return null;
    const n = theme === 'spring' ? (water ? 4 : 3) : water || ground === G.SAND || ground === G.WOOD ? 2 : 5; // 낙엽은 풀밭에 많이, 물·모래·다리에는 조금
    key = `${theme}${n}:${v}`; make = () => litter(theme, v, n);
  }
  let cv = cache.get(key);
  if (!cv) { cv = make().toCanvas(); cache.set(key, cv); }
  return cv;
}
// 바닥 타일 바로 위, 오브젝트·캐릭터 아래에 그린다 (월드 좌표)
export function drawPondFloor(ctx: CanvasRenderingContext2D, map: MapData, vis: { x0: number; y0: number; x1: number; y1: number }): void {
  if (!map.pond) return;
  for (let y = vis.y0; y <= vis.y1; y++) for (let x = vis.x0; x <= vis.x1; x++) {
    const cv = overlay(map.pond, map.ground[y * map.w + x], x, y);
    if (cv) ctx.drawImage(cv, x * TILE, y * TILE);
  }
}
// 바람에 흩날리는 꽃잎(봄)·낙엽(가을). 화면 좌표. 눈·비(render.ts drawRain)와 같은 방식: 번호와 시각으로 자리를 계산하고 상태를 두지 않는다
export function drawPondDrift(eng: Engine, theme: PondTheme, now: number): void {
  if (theme !== 'spring' && theme !== 'autumn') return;
  const { ctx } = eng, W = eng.w, H = eng.h, colors = theme === 'spring' ? PETALS : LEAVES, frac = (n: number) => n - Math.floor(n);
  const n = Math.round(26 * Math.max(1, (W * H) / 480000)); // 넓은 화면일수록 많이
  for (let i = 0; i < n; i++) {
    const sp = 0.018 + frac(i * 0.137) * 0.02, fall = frac(i * 0.3819 + (now * sp) / H); // px/ms: 눈보다 느리다
    const x = Math.round(frac(i * 0.6180339 - (now * sp * 0.6) / W + Math.sin(now / 1300 + i) * 0.008) * (W + 20)) - 10, y = Math.round(fall * (H + 20)) - 10;
    const w = Math.floor(now / 260 + i) % 3 === 0 ? 2 : 4; // 돌면서 떨어지는 것처럼 너비가 바뀐다
    ctx.fillStyle = 'rgba(40,40,40,0.2)'; ctx.fillRect(x + 1, y + 2, w, 3);
    ctx.fillStyle = colors[i % colors.length]; ctx.fillRect(x, y, w, 3);
  }
}
