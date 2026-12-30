// 미니맵 (2026-12-29, v118, 저장소 주인 요청: "움직일 때만 잠깐 보였다가 사라지거나 토글로 껐다 켰다 하는 미니맵. 보물상자 구역이 표시되는"). 광장에서만 보인다.
// - 걸을 때만(처음 값): 걷는 동안 보이고 멈춘 지 3초 뒤에 사라진다 · 계속 보기: PC 는 M 키로도 켜고 끈다 · 끄기. 고른 것은 이 브라우저에만 저장한다 (prefs.ts minimap)
// - 끌어서 옮긴다 (2026-12-30, 저장소 주인 요청): 옮긴 자리도 이 브라우저에 저장하고(prefs.ts minimapAt), 설정 창의 "제자리로"가 되돌린다. 끌지 않고 누른 것은 전처럼 게임으로 넘긴다 (밑에 있는 사람을 누를 수 있게)
// - 보이는 것: 나(빨강) · 다른 사람(하늘색) · 포탈(보라 네모) · 오늘의 보물 구역(노란 원. 판 곳은 ✓) · 오늘 판 수
// - 서버로 가는 것이 없다: 이미 받고 있는 접속 표시와 오늘의 보물 자리로 그린다. 보물의 정확한 칸은 알려 주지 않는다 (보물 지도와 같은 원)
// - 마피아: 게임에 낀 사람에게는 안 보이고(동선이 전부 드러난다), 구경하는 사람의 미니맵에는 참가자의 점이 없다 (말로 알려 줄 수 있다. 접속자 목록이 좌표를 안 보여 주는 것과 같은 까닭)
import { el } from '../shared/util';
import type { MapData } from './map';
import type { DigSpot } from './dig';
import { drawMapBase, drawDigSpots } from './digui';
import { prefs, setPrefs, type MinimapAt, type MinimapMode } from './prefs';

export const MINIMAP_LINGER_MS = 3000; // 멈춘 뒤 이만큼 더 보인다
const PAINT_MS = 200;                   // 다시 그리는 간격 (걸음마다가 아니라)
export interface Dot { x: number; y: number }
export interface MiniView { map: MapData; me: Dot; others: Dot[]; spots: DigSpot[]; dug: Set<number>; goal?: Dot | null } // goal: 첫걸음에서 갈 곳 (2026-12-30)

// 지금 보일까 (순수 함수). usable: 광장이고 숨길 까닭이 없다 · movedAt: 마지막으로 걷던 시각
export function minimapShown(mode: MinimapMode, usable: boolean, now: number, movedAt: number): boolean {
  return usable && (mode === 'on' || (mode === 'walk' && now - movedAt < MINIMAP_LINGER_MS));
}
// 한 칸의 크기(px): 큰 맵도 정해 둔 너비·높이 안에 든다
export function minimapScale(w: number, h: number, mobile: boolean): number { return Math.min(mobile ? 124 / w : 190 / w, mobile ? 100 / h : 150 / h, 4); }

// 화면(vw × vh)에 놓인 미니맵(w × h)의 왼쪽 위 자리 → 저장하는 비율 (화면 밖이면 가장자리로)
export function minimapRatio(left: number, top: number, w: number, h: number, vw: number, vh: number): MinimapAt {
  const q = (v: number, room: number): number => (room > 0 ? Math.max(0, Math.min(1, v / room)) : 0);
  return { x: q(left, vw - w), y: q(top, vh - h) };
}
const DRAG_PX = 6;  // 이만큼 움직여야 끄는 것으로 본다
const TAP_MS = 300; // 톡 친 것 (world.ts 의 캔버스와 같다). 더 길게 누르면 브라우저가 contextmenu 를 보낸다

export class MiniMap {
  private root: HTMLElement | null = null;
  private cv: HTMLCanvasElement | null = null;
  private label: HTMLElement | null = null;
  private base: { map: MapData; cv: HTMLCanvasElement } | null = null; // 바닥 그림은 맵이 바뀔 때만 다시 만든다
  private movedAt = -Infinity;
  private paintedAt = -Infinity;
  private before: MinimapMode = 'walk'; // M 으로 끌 때 돌아갈 보기
  private grab: number | null = null; // 누르고 있는 포인터
  private held: MinimapAt | null = null; // 끄는 동안의 자리 (놓을 때 저장한다)
  // view: 지금 그릴 것. 안 보여야 하면 null · press: 끌지 않고 눌렀다 (밑의 게임 화면으로 넘긴다)
  constructor(private mobile: boolean, private view: () => MiniView | null, private press: (x: number, y: number, how: 'tap' | 'menu') => void = () => {}) {}

  // M 키: 계속 보기를 켜고 끈다. 끄면 그 전에 쓰던 보기로 돌아간다
  toggle(): MinimapMode {
    const cur = prefs().minimap;
    if (cur !== 'on') this.before = cur;
    return setPrefs({ minimap: cur === 'on' ? this.before : 'on' }).minimap;
  }
  tick(now: number, moving: boolean): void {
    if (moving || this.grab !== null) this.movedAt = now; // 잡고 있는 동안과 놓은 뒤 3초도 보인다
    const mode = prefs().minimap;
    // 안 보일 때는 그릴 것을 모으지도 않는다
    const v = minimapShown(mode, true, now, this.movedAt) ? this.view() : null;
    if (!v) { this.hide(); return; }
    if (!this.root) this.build();
    this.root!.classList.add('on');
    if (now - this.paintedAt < PAINT_MS) return;
    this.paintedAt = now;
    this.paint(v);
    this.place();
  }
  dispose(): void { this.root?.remove(); this.root = this.cv = this.label = null; this.base = null; this.grab = null; this.held = null; }

  private hide(): void { this.root?.classList.remove('on'); this.paintedAt = -Infinity; }
  private build(): void {
    this.cv = document.createElement('canvas');
    this.label = el('div', { class: 'mm-label' });
    this.root = el('div', { id: 'minimap', title: '끌어서 옮길 수 있어요' }, [this.cv, this.label]);
    this.drag(this.root);
    // 폰의 조이스틱·버튼보다 뒤에 둔다: 그 위에 놓아도 버튼이 눌린다. 채팅창보다는 앞이라 어디에 놓아도 다시 잡을 수 있다
    (document.getElementById('hud') || document.body).insertBefore(this.root, document.getElementById('mobile'));
  }
  private drag(root: HTMLElement): void {
    let sx = 0, sy = 0, ox = 0, oy = 0, at0 = 0;
    root.addEventListener('pointerdown', (e) => {
      if (this.grab !== null || e.button !== 0) return;
      const r = root.getBoundingClientRect(), a = root.parentElement!.getBoundingClientRect();
      this.grab = e.pointerId; at0 = performance.now(); sx = e.clientX; sy = e.clientY; ox = r.left - a.left; oy = r.top - a.top;
      try { root.setPointerCapture(e.pointerId); } catch { /* 붙잡지 못해도 미니맵 위에서는 끌린다 */ }
      e.preventDefault(); // 터치 뒤에 따라오는 mousedown 을 막는다: 방금 연 메뉴가 바로 닫히지 않게 (world.ts 의 캔버스와 같다)
    });
    root.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.grab || (!this.held && Math.hypot(e.clientX - sx, e.clientY - sy) < DRAG_PX)) return;
      const a = root.parentElement!;
      this.held = minimapRatio(ox + e.clientX - sx, oy + e.clientY - sy, root.offsetWidth, root.offsetHeight, a.clientWidth, a.clientHeight);
      root.classList.add('dragging');
      this.place();
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== this.grab) return;
      this.grab = null;
      const at = this.held;
      this.held = null; root.classList.remove('dragging');
      if (at) setPrefs({ minimapAt: at });
      else if (e.type === 'pointerup' && e.pointerType === 'touch' && performance.now() - at0 < TAP_MS) this.press(e.clientX, e.clientY, 'tap');
    };
    root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
    root.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.held) this.press(e.clientX, e.clientY, 'menu'); });
  }
  // 옮긴 자리에 놓는다. 옮긴 적이 없으면 스타일시트의 처음 자리 (폰에서 다른 표시를 비키는 것도 그쪽이 한다)
  private place(): void {
    const s = this.root!.style, p = this.held ?? prefs().minimapAt;
    if (!p) { s.left = s.top = s.right = s.bottom = ''; return; }
    const a = this.root!.parentElement!, px = (r: number, room: number): string => `${Math.round(r * Math.max(0, room))}px`;
    s.right = s.bottom = 'auto';
    s.left = px(p.x, a.clientWidth - this.root!.offsetWidth); s.top = px(p.y, a.clientHeight - this.root!.offsetHeight);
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
    if (v.goal) { const t = (performance.now() % 1000) / 1000, x = (v.goal.x + 0.5) * s, y = (v.goal.y + 0.5) * s; c.beginPath(); c.arc(x, y, 3 + t * 6, 0, Math.PI * 2); c.strokeStyle = `rgba(255, 216, 77, ${1 - t})`; c.lineWidth = 2; c.stroke(); dot(v.goal, 3, '#ffd84d', '#5b4300'); }
    dot(v.me, 3.4, '#ff4d4d', '#fff'); // 나는 맨 위에
    this.label!.textContent = `보물 ${v.dug.size}/${v.spots.length}`;
  }
}
