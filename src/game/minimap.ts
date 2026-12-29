// 미니맵 (2026-12-29, v118, 저장소 주인 요청: "움직일 때만 잠깐 보였다가 사라지거나 토글로 껐다 켰다 하는 미니맵. 보물상자 구역이 표시되는"). 광장에서만 보인다.
// - 걸을 때만(처음 값): 걷는 동안 보이고 멈춘 지 3초 뒤에 사라진다 · 계속 보기: PC 는 M 키로도 켜고 끈다 · 끄기. 고른 것은 이 브라우저에만 저장한다 (prefs.ts minimap)
// - 보이는 것: 나(빨강) · 다른 사람(하늘색) · 포탈(보라 네모) · 오늘의 보물 구역(노란 원. 판 곳은 ✓) · 오늘 판 수
// - 서버로 가는 것이 없다: 이미 받고 있는 접속 표시와 오늘의 보물 자리로 그린다. 보물의 정확한 칸은 알려 주지 않는다 (보물 지도와 같은 원)
// - 마피아: 게임에 낀 사람에게는 안 보이고(동선이 전부 드러난다), 구경하는 사람의 미니맵에는 참가자의 점이 없다 (말로 알려 줄 수 있다. 접속자 목록이 좌표를 안 보여 주는 것과 같은 까닭)
import { el } from '../shared/util';
import type { MapData } from './map';
import type { DigSpot } from './dig';
import { drawMapBase, drawDigSpots } from './digui';
import { prefs, setPrefs, type MinimapMode } from './prefs';

export const MINIMAP_LINGER_MS = 3000; // 멈춘 뒤 이만큼 더 보인다
const PAINT_MS = 200;                   // 다시 그리는 간격 (걸음마다가 아니라)
export interface Dot { x: number; y: number }
export interface MiniView { map: MapData; me: Dot; others: Dot[]; spots: DigSpot[]; dug: Set<number> }

// 지금 보일까 (순수 함수). usable: 광장이고 숨길 까닭이 없다 · movedAt: 마지막으로 걷던 시각
export function minimapShown(mode: MinimapMode, usable: boolean, now: number, movedAt: number): boolean {
  return usable && (mode === 'on' || (mode === 'walk' && now - movedAt < MINIMAP_LINGER_MS));
}
// 한 칸의 크기(px): 큰 맵도 정해 둔 너비·높이 안에 든다
export function minimapScale(w: number, h: number, mobile: boolean): number { return Math.min(mobile ? 124 / w : 190 / w, mobile ? 100 / h : 150 / h, 4); }

export class MiniMap {
  private root: HTMLElement | null = null;
  private cv: HTMLCanvasElement | null = null;
  private label: HTMLElement | null = null;
  private base: { map: MapData; cv: HTMLCanvasElement } | null = null; // 바닥 그림은 맵이 바뀔 때만 다시 만든다
  private movedAt = -Infinity;
  private paintedAt = -Infinity;
  private before: MinimapMode = 'walk'; // M 으로 끌 때 돌아갈 보기
  // view: 지금 그릴 것. 안 보여야 하면 null
  constructor(private mobile: boolean, private view: () => MiniView | null) {}

  // M 키: 계속 보기를 켜고 끈다. 끄면 그 전에 쓰던 보기로 돌아간다
  toggle(): MinimapMode {
    const cur = prefs().minimap;
    if (cur !== 'on') this.before = cur;
    return setPrefs({ minimap: cur === 'on' ? this.before : 'on' }).minimap;
  }
  tick(now: number, moving: boolean): void {
    if (moving) this.movedAt = now;
    const mode = prefs().minimap;
    // 안 보일 때는 그릴 것을 모으지도 않는다
    const v = minimapShown(mode, true, now, this.movedAt) ? this.view() : null;
    if (!v) { this.hide(); return; }
    if (!this.root) this.build();
    this.root!.classList.add('on');
    if (now - this.paintedAt < PAINT_MS) return;
    this.paintedAt = now;
    this.paint(v);
  }
  dispose(): void { this.root?.remove(); this.root = this.cv = this.label = null; this.base = null; }

  private hide(): void { this.root?.classList.remove('on'); this.paintedAt = -Infinity; }
  private build(): void {
    this.cv = document.createElement('canvas');
    this.label = el('div', { class: 'mm-label' });
    this.root = el('div', { id: 'minimap' }, [this.cv, this.label]);
    (document.getElementById('hud') || document.body).append(this.root);
  }
  private paint(v: MiniView): void {
    const cv = this.cv!, s = minimapScale(v.map.w, v.map.h, this.mobile), dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.round(v.map.w * s), h = Math.round(v.map.h * s), pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; cv.style.width = `${w}px`; cv.style.height = `${h}px`; }
    if (this.base?.map !== v.map) {
      const b = document.createElement('canvas'); b.width = v.map.w * 4; b.height = v.map.h * 4;
      drawMapBase(b.getContext('2d')!, v.map, 4);
      this.base = { map: v.map, cv: b };
    }
    const c = cv.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.base.cv, 0, 0, pw, ph);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawDigSpots(c, v.spots, v.dug, s, 1.5);
    for (const z of v.map.zones) if (z.kind === 'portal') {
      const x = (z.x + z.w / 2) * s, y = (z.y + z.h / 2) * s;
      c.fillStyle = '#b26bff'; c.fillRect(x - 3, y - 3, 6, 6);
      c.strokeStyle = '#fff'; c.lineWidth = 1; c.strokeRect(x - 3, y - 3, 6, 6);
    }
    const dot = (p: Dot, r: number, fill: string, line: string): void => { c.beginPath(); c.arc((p.x + 0.5) * s, (p.y + 0.5) * s, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); c.strokeStyle = line; c.lineWidth = 1; c.stroke(); };
    for (const o of v.others) dot(o, 2.2, '#6fd6ff', 'rgba(0, 30, 60, 0.9)');
    dot(v.me, 3.4, '#ff4d4d', '#fff'); // 나는 맨 위에
    this.label!.textContent = `보물 ${v.dug.size}/${v.spots.length}`;
  }
}
