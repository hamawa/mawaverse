// 새해 불꽃놀이 그리기 (2026-12-07, v83. 일정과 불꽃의 자리는 shared/newyear.ts). 화면에만 있는 효과다: 서버로 가는 것이 없다
import { fireworkBursts, FW_LIFE_MS, FW_RISE_MS } from '../shared/newyear';

// 빛깔: [불티의 빛깔, 둘레 빛에 쓰는 같은 빛깔의 숫자]
const COLORS: readonly (readonly [string, string])[] = [
  ['#ff5a4f', '255, 90, 79'], ['#ffd84d', '255, 216, 77'], ['#6fe3ff', '111, 227, 255'], ['#ff8ad8', '255, 138, 216'],
  ['#8dff8a', '141, 255, 138'], ['#ffffff', '255, 255, 255'], ['#ffa94d', '255, 169, 77'], ['#b79bff', '183, 155, 255'],
];
const GOLD = 1, WHITE = 5; // COLORS 의 자리
// 불티 한 줄기: 끝(머리)에서 한가운데 쪽으로 점 넷. [반지름 비율, 점 크기(px), 밝기]. 꼬리로 갈수록 작고 옅다
// (점 하나씩만 찍으면 흩어진 색종이처럼 보인다: 줄기가 있어야 한가운데에서 터져 나가는 불꽃으로 보인다. 에뮬레이터 화면에서 고쳤다)
const STREAK: readonly (readonly [number, number, number])[] = [[1, 3, 1], [0.9, 2, 0.75], [0.8, 2, 0.5], [0.7, 1, 0.3]];

// 월드 좌표(px)로 그린다 (eng.beginWorld 뒤에). cx·cy: 쏘아 올리는 자리(월드 px), tile: 한 칸의 크기, lamp: 밤의 세기 0~1
// 불티는 제 빛깔로 덮어 그린다: 더해서(lighter) 그리면 밝은 바닥(광장의 돌바닥) 위에서 전부 흰색이 된다. 더하는 것은 밤의 둘레 빛뿐이다
export function drawFireworks(ctx: CanvasRenderingContext2D, serverMs: number, cx: number, cy: number, tile: number, level: number, lamp: number): void {
  const bursts = fireworkBursts(serverMs, level);
  if (!bursts.length) return;
  const night = lamp > 0.3;
  const dot = (x: number, y: number, size: number): void => { ctx.fillRect(Math.round(x) - (size >> 1), Math.round(y) - (size >> 1), size, size); };
  for (const b of bursts) {
    const age = serverMs - b.at, bx = cx + b.x * tile, by = cy + b.y * tile;
    const [color, tone] = COLORS[(!night && b.hue === WHITE ? GOLD : b.hue) % COLORS.length]; // 낮에는 흰 불꽃이 밝은 바닥에 묻힌다: 금빛으로 바꾼다
    if (age < FW_RISE_MS) {
      // 올라가는 불씨: 바닥에서 터질 자리까지, 뒤에 짧은 꼬리
      const t = age / FW_RISE_MS, e = 1 - (1 - t) * (1 - t), x = Math.round(bx), y = Math.round(cy + (by - cy) * e);
      ctx.globalAlpha = 0.95; ctx.fillStyle = '#fff3c4'; ctx.fillRect(x - 1, y - 1, 2, 3);
      ctx.globalAlpha = 0.45; ctx.fillRect(x - 1, y + 2, 2, 6);
      continue;
    }
    const t = (age - FW_RISE_MS) / (FW_LIFE_MS - FW_RISE_MS);     // 터진 뒤 0 ~ 1
    const spread = b.r * tile * (1 - Math.pow(1 - t, 3));         // 빠르게 퍼지고 느려진다
    const fall = t * t * tile * 0.9;                              // 아래로 처진다
    const fade = t < 0.55 ? 1 : (1 - t) / 0.45;
    if (night) {
      // 밤: 불꽃 둘레가 그 빛깔로 옅게 밝다 (터지는 순간에는 더 밝게)
      const halo = Math.max(tile, spread * 1.25), a = (t < 0.15 ? 0.42 - t * 1.2 : 0.24) * fade * lamp;
      const g = ctx.createRadialGradient(bx, by + fall * 0.5, 0, bx, by + fall * 0.5, halo);
      g.addColorStop(0, `rgba(${tone}, ${a})`); g.addColorStop(1, `rgba(${tone}, 0)`);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(bx - halo, by - halo, halo * 2, halo * 2 + fall);
      ctx.globalCompositeOperation = 'source-over';
    }
    for (let i = 0; i < b.n; i++) {
      const ang = (Math.PI * 2 * i) / b.n + b.hue * 0.7, cs = Math.cos(ang), sn = Math.sin(ang);
      const twinkle = t > 0.5 && (i + Math.floor(age / 90)) % 3 === 0 ? 0.35 : 1; // 사라지기 전에 반짝거린다
      if (!night) { ctx.globalAlpha = fade * 0.3 * twinkle; ctx.fillStyle = '#14202a'; dot(bx + cs * spread, by + sn * spread + fall + 1, 3); } // 낮: 밝은 바닥에서도 보이게 옅은 그림자
      ctx.fillStyle = color;
      for (const [k, size, light] of STREAK) { ctx.globalAlpha = fade * light * twinkle; dot(bx + cs * spread * k, by + sn * spread * k + fall * k, size); }
      // 안쪽 겹: 줄기 사이사이에 밝은 불티 (한 줄기 걸러 하나)
      if (i % 2 === 0) {
        const a2 = ang + Math.PI / b.n;
        ctx.globalAlpha = fade * 0.85 * twinkle; ctx.fillStyle = '#fff6d8';
        dot(bx + Math.cos(a2) * spread * 0.5, by + Math.sin(a2) * spread * 0.5 + fall * 0.5, 2);
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}
