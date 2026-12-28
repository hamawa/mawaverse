// 생일 케이크 그림 (2026-12-28, v113. 저장소 주인이 시안을 보고 고른 모습). 광장의 분수 자리(2×2 칸)에 분수 대신 그린다 (render.ts).
// 케이크는 한 번만 만들어 두고, 촛불(흔들린다)과 끈 뒤의 연기만 프레임마다 얹는다
import { PixelBuf } from './pixel';

export const CAKE_W = 108, CAKE_H = 116;
const CX = 53, GROUND = 112;              // 그림 안에서 발자국 아래 가운데
export const CAKE_ROWS = 2.9, CAKE_HALF_COLS = 1.9; // 발자국 위로 이만큼(칸) 안에 선 사람은 케이크 뒤로 가려진다
const CANDLES: readonly (readonly [number, number, string])[] = [[43, 21, '#6fb7ff'], [53, 18, '#ffd84d'], [63, 21, '#ff8fb3']]; // 가운데 x · 심지 y · 줄무늬 빛깔
const SMOKE_MS = 5000;

// 한 단: 옆면 · 흘러내린 크림 · 윗면
function tier(b: PixelBuf, rx: number, ry: number, top: number, h: number, side: string, dark: string, drip: string): void {
  for (let y = top; y <= top + h; y++) b.ellipse(CX, y, rx, ry, side);
  for (let y = top; y <= top + h + ry; y++) for (let x = CX + Math.round(rx * 0.62); x <= CX + rx; x++) if (b.get(x, y) === side) b.px(x, y, dark);
  for (let x = CX - rx; x <= CX + rx; x++) {
    const edge = Math.round(ry * Math.sqrt(Math.max(0, 1 - ((x - CX) / rx) ** 2))), len = 4 + Math.round(3 * Math.abs(Math.sin((x - CX + 100) * 0.42)));
    for (let k = 0; k <= len; k++) b.px(x, top + edge + k, k === len ? '#f4b8c8' : drip);
  }
  b.ellipse(CX, top, rx, ry, '#fff6ee');
  b.ellipse(CX, top - 1, rx - 3, Math.max(1, ry - 2), '#ffffff');
}
function berry(b: PixelBuf, x: number, y: number): void {
  b.circle(x, y, 3, '#e6394f');
  b.px(x - 1, y - 1, '#ff8f9c'); b.px(x + 1, y + 1, '#b81f35'); b.px(x, y + 1, '#ffe08a');
  b.hline(x - 1, y - 4, 3, '#4fae4a');
}
export function cakeBuf(): PixelBuf {
  const b = new PixelBuf(CAKE_W, CAKE_H);
  b.ellipse(CX, 106, 48, 6, '#aab6c4'); b.ellipse(CX, 104, 48, 6, '#e8eef5'); // 접시
  tier(b, 42, 8, 72, 28, '#ffd9b0', '#eebd8b', '#ff9fbb');
  for (let x = CX - 41; x <= CX + 41; x++) { const e = Math.round(8 * Math.sqrt(Math.max(0, 1 - ((x - CX) / 42) ** 2))); b.px(x, 90 + e, '#e2607f'); b.px(x, 91 + e, '#ffb3c5'); }
  tier(b, 26, 6, 42, 24, '#fff1c9', '#ecd79f', '#8fd6c4');
  for (const [x, y] of [[17, 74], [27, 79], [40, 81], [66, 81], [79, 79], [89, 74], [35, 45], [53, 48], [71, 45]]) berry(b, x, y);
  for (const [x, top, c] of CANDLES) { b.rect(x - 1, top, 3, 41 - top, '#ffffff'); for (let y = top; y < 40; y += 4) b.rect(x - 1, y, 3, 2, c); }
  return b.outline('#4a2f2a');
}
let body: HTMLCanvasElement | null = null;

// cx·ground: 발자국 아래 가운데 (월드 px). lit: 촛불이 켜져 있나 · since: 촛불을 끈 지 얼마나 됐나 (ms. 연기가 잠깐 오른다)
export function drawCake(ctx: CanvasRenderingContext2D, cx: number, ground: number, now: number, lit: boolean, since: number): void {
  if (!body) body = cakeBuf().toCanvas();
  const x0 = Math.round(cx) - CX, y0 = Math.round(ground) - GROUND, alpha = ctx.globalAlpha;
  ctx.drawImage(body, x0, y0);
  CANDLES.forEach(([x, top], i) => {
    const px = x0 + x, py = y0 + top;
    ctx.fillStyle = '#4a2f2a'; ctx.fillRect(px, py - 2, 1, 2); // 심지
    if (lit) {
      const f = Math.floor(now / 130 + i * 1.7) % 4, lean = f === 1 ? 1 : f === 3 ? -1 : 0, tall = f === 2 ? 1 : 0; // 흔들리는 불꽃
      ctx.fillStyle = '#ff9b2e'; ctx.fillRect(px - 2, py - 7, 5, 5); ctx.fillRect(px - 1 + lean, py - 9 - tall, 3, 2 + tall); ctx.fillRect(px + lean, py - 11 - tall, 1, 2); ctx.fillRect(px - 1, py - 2, 3, 1);
      ctx.fillStyle = '#fff2a0'; ctx.fillRect(px - 1, py - 6, 3, 4); ctx.fillRect(px + lean, py - 8, 1, 2);
      return;
    }
    if (since < 0 || since >= SMOKE_MS) return;
    for (let k = 0; k < 4; k++) { // 끈 뒤 피어오르는 연기
      const t = ((since + k * 420 + i * 130) % 1700) / 1700;
      ctx.globalAlpha = alpha * 0.55 * (1 - t) * (1 - since / SMOKE_MS);
      ctx.fillStyle = '#e8ecf0';
      const s = 2 + Math.round(t * 2);
      ctx.fillRect(px - 1 + Math.round(Math.sin(t * 6 + i + k) * 3), py - 4 - Math.round(t * 22), s, s);
    }
    ctx.globalAlpha = alpha;
  });
}
