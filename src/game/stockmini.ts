// 거래소 시세 창 (2026-11-30, 건의 반영: "마와폰처럼 주식도 작게 볼 수 있는 창"). 마와폰을 가진 사람만 켠다 (저장소 주인 결정: 마와폰의 기능).
// 가격과 내 보유는 모든 화면이 이미 구독하고 있어서(StockMgr) 이 창 때문에 더 받는 것은 켤 때 한 번 읽는 바로 앞 가격 세 칸뿐이다.
// - PC: 작은 판 (종목마다 한 줄 + 내가 든 것이 있으면 "지금 다 팔면" 한 줄). 제목 줄을 끌어 옮긴다 (자리는 기억하지 않는다)
// - 폰: 한 줄짜리 띠 (아이콘·가격·등락). 든 것이 있으면 그 아래 한 줄
// 판을 누르면 거래소가 열린다 (사고팔기는 거기서). 켜고 끄기는 거래소 판 아래의 단추와 이 창의 ✕. 켠 것은 이 브라우저에 기억한다.
// 마피아 게임에 낀 동안에는 숨긴다 (유튜브 화면과 같다: host.usable 이 본다)
// 몰컴 모드에서는 이 창이 가려지고, 같은 시세가 몰컴 모드의 판에 나온다 (2026-12-23, 건의 반영. stealth.ts. 이 창을 꺼 두었어도 나온다)
import { el } from '../shared/util';
import { STOCKS, holdGain, settled, type StockDef } from '../shared/stock';
import type { StockMgr } from './stock';

const ON_KEY = 'mv-stock-mini';
const num = (n: number): string => n.toLocaleString('ko-KR');
type Tone = 'none' | 'up' | 'down' | 'flat';
// 종목마다 적을 것: 가격과 바로 앞 가격에서 바뀐 정도 (시세 창과 몰컴 모드의 판이 같이 쓴다). 아직 가격을 못 받은 종목은 뺀다. 등락을 모르면 비워 둔다
export interface Quote { def: StockDef; val: string; diff: string; tone: Tone }
export function quotesOf(st: Pick<StockMgr, 'prices' | 'prev'>): Quote[] {
  return STOCKS.flatMap((def): Quote[] => {
    const p = st.prices[def.sym];
    if (!p) return [];
    const was = st.prev[def.sym], diff = was === undefined || !settled(p) ? null : p.v - was;
    const pct = diff === null || !was ? 0 : (diff / was) * 100;
    return [{ def, val: num(p.v), tone: diff === null ? 'none' : diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat', diff: diff === null ? '' : diff === 0 ? '–' : `${diff > 0 ? '▲' : '▼'}${Math.abs(pct).toFixed(1)}%` }];
  });
}
// 다음 가격 변동까지 남은 시간
export const leftText = (ms: number): string => { const sec = Math.ceil(ms / 1000); return ms <= 0 ? '곧 바뀜' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
// 내가 든 것: 지금 다 팔면 남는 돈 (살 때·팔 때 수수료를 다 넣은 실제 손익. 거래소 판의 "지금 팔면"을 더한 값). 든 것이 없으면 null
export function mineLine(st: StockMgr): HTMLElement | null {
  const gain = holdGain(st.holds, (sym) => st.price(sym));
  return gain === null ? null : el('div', { class: 'sm-mine' }, [el('span', { text: '내 주식 · 지금 다 팔면 ' }), el('b', { class: gain > 0 ? 'up' : gain < 0 ? 'down' : 'flat', text: `${gain >= 0 ? '+' : ''}${num(gain)}` })]);
}
// usable: 지금 띄울 수 있나 (마와폰이 있고 마피아 게임 중이 아니다). owns: 마와폰이 있나 (거래소 판의 단추가 본다)
export interface StockMiniHost { stock: StockMgr; mobile: boolean; owns(): boolean; usable(): boolean; open(): void }

export class StockMini {
  private root: HTMLElement | null = null;
  private timeEl: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private on = false;
  private timer = 0;
  private off: (() => void) | null = null;
  private pos: { x: number; y: number } | null = null;
  private moved = false; // 끌어 옮긴 직후의 click 은 거래소를 열지 않는다
  constructor(private h: StockMiniHost) {
    try { this.on = localStorage.getItem(ON_KEY) === '1'; } catch { /* ignore */ }
  }

  get wanted(): boolean { return this.on; }
  get usable(): boolean { return this.h.usable(); }
  // 거래소 판의 단추·이 창의 ✕
  toggle(on = !this.on): void {
    this.on = on;
    try { localStorage.setItem(ON_KEY, on ? '1' : '0'); } catch { /* ignore */ }
    if (!on) this.pos = null;
    this.sync();
  }
  // 띄울지 다시 본다 (마와폰을 샀다·팔았다, 마피아 게임이 시작됐다·끝났다)
  sync(): void {
    const want = this.on && this.h.usable();
    if (want && !this.root) this.build();
    else if (!want && this.root) this.destroy();
  }
  dispose(): void { this.destroy(); }

  private build(): void {
    this.timeEl = el('span', { class: 'sm-time' });
    const x = el('button', { class: 'btn small', text: '✕', title: '시세 창 끄기' });
    x.dataset.quiet = '1';
    x.onclick = (e) => { e.stopPropagation(); this.toggle(false); };
    const head = el('div', { class: 'sm-head' }, [el('span', { class: 'sm-title', text: '📈 시세' }), this.timeEl, x]);
    this.body = el('div', { class: 'sm-body' });
    this.root = el('div', { id: 'stock-mini', title: '누르면 거래소가 열려요' }, [head, this.body]);
    this.root.onclick = () => { if (this.moved) { this.moved = false; return; } this.h.open(); };
    (document.getElementById('hud') || document.getElementById('app') || document.body).append(this.root);
    if (!this.h.mobile) this.drag(head);
    // 등락을 아직 모르면 바로 앞 가격을 한 번 읽는다. 접속하자마자 뜬 창은 가격을 받기 전이라, 가격이 올 때마다 다시 부른다 (한 번 읽은 뒤에는 아무 일도 하지 않는다)
    this.off = this.h.stock.listen(() => { void this.h.stock.loadPrev(); this.paint(); });
    this.timer = window.setInterval(() => this.paintTime(), 1000);
    void this.h.stock.loadPrev();
    this.paint();
  }
  private destroy(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = 0; }
    this.off?.(); this.off = null;
    this.root?.remove(); this.root = this.timeEl = this.body = null;
  }
  // PC: 제목 줄을 끌어 옮긴다 (게임 화면 안에서만). 리스너는 제목 줄에만 건다 (포인터 붙잡기)
  private drag(head: HTMLElement): void {
    let id: number | null = null, sx = 0, sy = 0, ox = 0, oy = 0;
    head.addEventListener('pointerdown', (e) => {
      if (!this.root || (e.target as HTMLElement).closest('button')) return;
      const r = this.root.getBoundingClientRect(), a = this.root.parentElement!.getBoundingClientRect();
      id = e.pointerId; sx = e.clientX; sy = e.clientY; ox = r.left - a.left; oy = r.top - a.top;
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) < 4 && !this.moved) return; // 살짝 떨린 것은 누른 것으로 본다
      this.moved = true;
      this.pos = { x: ox + e.clientX - sx, y: oy + e.clientY - sy };
      this.place();
    });
    const end = (e: PointerEvent): void => { if (e.pointerId === id) id = null; };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', (e) => { end(e); this.moved = false; });
  }
  private place(): void {
    const root = this.root;
    if (!root || !this.pos) return;
    const a = root.parentElement!.getBoundingClientRect(), r = root.getBoundingClientRect();
    this.pos = { x: Math.max(0, Math.min(this.pos.x, a.width - r.width)), y: Math.max(0, Math.min(this.pos.y, a.height - r.height)) };
    root.style.left = `${Math.round(this.pos.x)}px`; root.style.top = `${Math.round(this.pos.y)}px`;
  }
  private paintTime(): void {
    if (!this.timeEl) return;
    this.timeEl.textContent = leftText(this.h.stock.untilNext());
  }
  private paint(): void {
    const body = this.body, st = this.h.stock;
    if (!body) return;
    body.innerHTML = '';
    const rows = el('div', { class: 'sm-rows' });
    for (const q of quotesOf(st)) {
      rows.append(el('div', { class: 'sm-row' }, [
        el('span', { class: 'sm-name', text: this.h.mobile ? q.def.icon : `${q.def.icon} ${q.def.name}` }),
        el('b', { class: 'sm-val', text: q.val }),
        el('span', { class: `sm-diff ${q.tone}`, text: q.diff }),
      ]));
    }
    if (!rows.childElementCount) rows.append(el('div', { class: 'sm-mine', text: '거래소가 아직 열리지 않았어요.' }));
    body.append(rows);
    const mine = mineLine(st);
    if (mine) body.append(mine);
    this.paintTime();
    this.place();
  }
}
