// 첫걸음의 진행 (2026-12-30, v119. 할 일과 설계는 shared/first.ts, 카드는 firstui.ts, 보상은 서버 도우미 worker/src/first.ts)
//  - 처음 온 사람('new'): 끝낸 것을 서버 도우미에 알려 보상을 받는다. 못 알렸으면 30초마다, 다음에 들어왔을 때도 다시 알린다 (끝낸 것은 이 기기에도 적어 둔다).
//  - 연습('try'): 전부터 있던 사람이 도움말에서 연 것. 이 화면에서만 세고 아무것도 보내지 않는다.
//  - 첫걸음을 다 하면 처음 온 사람은 2단계 "장비 갖추기"로 이어진다 (2026-12-30, v120): 끝낸 창에서 고를 때까지 접어 두고, 이미 첫걸음을 끝낸 사람은 들어올 때 카드가 뜬다. 연습에는 2단계가 없다.
//  - 어디로 갈지(goal)는 게임 화면의 노란 화살표와 미니맵의 점으로, 무엇을 누를지(glow)는 그 단추의 노란 테두리로 알린다.
import { get, ref } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { callServer } from '../firebase/server';
import { MAIN_MAP_ID } from '../shared/maps';
import { firstPath, isNewcomer, nextStep, stepsDone, FIRST_TITLE_ID, GEAR, SPROUT_MS, STAGES, STEPS, type Step, type StepId } from '../shared/first';
import { itemById, priceOf, rodTierOf } from '../shared/shop';
import type { Deed } from '../shared/mission';
import { fishSpots, isFishable, isWater, type MapData } from './map';
import { DIG_HINT_RADIUS } from './dig';
import { sfx } from './audio';
import type { World } from './world';

const TICK_MS = 250, RETRY_MS = 30000, CHEER_MS = 1800; // CHEER_MS: 끝낸 것을 "잘했어요!"로 잠깐 보여 준다
export interface Goal { x: number; y: number; label: string } // 화살표가 가리킬 칸
export interface FirstView {
  icon: string; label: string; // 지금 단계의 그림과 이름
  no: number; total: number; title: string; how: string; count: string; // no: 몇 번째를 하고 있나 (1부터)
  marks: ('on' | 'now' | '')[]; cheer: boolean; folded: boolean; tryout: boolean;
}
type Glow = '' | 'walk' | 'buy' | 'chat' | 'f' | `buy-${string}`; // buy-…: 2단계에서 살 것 (styles.css 가 상점의 어느 단추인지 안다)
const LOOK = [{ icon: '🌱', label: '첫걸음' }, { icon: '🛡', label: '장비 갖추기' }] as const;

export class FirstMgr {
  private mode: 'off' | 'new' | 'try' = 'off';
  private stage: 0 | 1 = 0;          // 0 첫걸음 · 1 장비 갖추기 (처음 온 사람만)
  private got = new Set<StepId>();   // 서버가 받았다고 적은 것
  private did = new Set<StepId>();   // 이 기기에서 끝낸 것
  private n = 0;                     // 세고 있는 것 (물고기 3마리)
  private from: StepId | undefined;  // "다른 것 먼저": 이것 다음 것부터 보여 준다
  private folded = false;
  private cheer: { step: Step; until: number } | null = null;
  private asking = new Set<StepId>();
  private retryAt = 0;
  private spots: { map: MapData; list: { x: number; y: number }[] } | null = null; // 낚을 수 있는 자리는 맵마다 한 번 찾는다
  private offs: (() => void)[] = [];
  private listeners = new Set<() => void>();
  private timer = 0;
  private gone = false;
  private shown = '';
  goal: Goal | null = null;
  glow: Glow = '';
  constructor(private w: World) {}

  /** 접속 표시를 올리기 전에: 처음 온 사람이면 받은 기록을 읽는다 (🌱 를 같이 싣는다) */
  async load(): Promise<void> {
    if (!isNewcomer(this.w.profile.createdAt)) return;
    try { this.got = new Set(stepsDone((await get(ref(db, firstPath(this.w.uid)))).val())); } catch { return; }
    try {
      const v = JSON.parse(localStorage.getItem(this.key) || 'null') as { s?: unknown; n?: unknown; f?: unknown } | null;
      this.did = new Set(stepsDone(v)); this.n = typeof v?.n === 'number' && v.n > 0 ? v.n : 0; this.folded = v?.f === true;
    } catch { /* ignore */ }
    this.stage = STEPS.every((s) => this.got.has(s.id)) ? 1 : 0;
    if (this.left()) this.mode = 'new';
  }
  start(): void {
    this.offs.push(this.w.events.on('did', (deed, n) => this.deed(deed, n)));
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }
  stop(): void { this.gone = true; clearInterval(this.timer); for (const f of this.offs) f(); this.offs = []; this.mode = 'off'; this.changed(); this.listeners.clear(); }
  listen(f: () => void): () => void { this.listeners.add(f); return () => { this.listeners.delete(f); }; }

  /** 도움말의 "첫걸음 해 보기": 하던 것이 있으면 펴고, 없으면 연습을 시작한다 */
  open(): void {
    if (this.mode === 'off') { this.mode = 'try'; this.stage = 0; this.did.clear(); this.got.clear(); this.n = 0; this.from = undefined; }
    this.fold(false);
  }
  /** 접기 · 펴기. 연습은 접으면 그만둔다 */
  fold(on: boolean): void {
    if (on && this.mode === 'try') { this.mode = 'off'; this.cheer = null; }
    this.folded = on;
    this.keep(); this.tick();
  }
  /** 다른 것 먼저 */
  skip(): void { const s = this.step(); if (s) { this.from = s.id; this.tick(); } }

  /** 첫걸음을 하고 있는 중인가 (접어 두면 아니다): 룰렛 창을 저절로 띄우지 않는다. 2단계는 와를 모아 가며 하는 것이라 막지 않는다 */
  get busy(): boolean { return this.mode !== 'off' && this.stage === 0 && !this.folded; }
  get newcomer(): boolean { return this.mode === 'new' && this.stage === 0; }
  /** 접속 표시에 싣는 🌱: 0 없음 · 1 아직 인사 전 · 2 인사했음 */
  sprout(): 0 | 1 | 2 {
    if (!this.newcomer || serverNow() - Number(this.w.profile.createdAt) > SPROUT_MS) return 0;
    return this.done().includes('chat') ? 2 : 1;
  }
  view(): FirstView | null {
    if (this.mode === 'off') return null;
    const c = this.cheer, s = c?.step ?? this.step();
    if (!s) return null;
    const done = this.done(), list = this.list;
    return {
      ...LOOK[this.stage], no: Math.min(list.length, done.length + (c ? 0 : 1)), total: list.length, title: c ? `${c.step.name} 끝!` : s.title, how: c ? '잘했어요!' : this.how(s), count: c ? '' : this.count(s),
      marks: list.map((x) => (done.includes(x.id) ? 'on' : x.id === s.id ? 'now' : '')), cheer: !!c, folded: this.folded, tryout: this.mode === 'try',
    };
  }

  private get key(): string { return `mv-first-${this.w.uid}`; }
  private get list(): readonly Step[] { return STAGES[this.stage]; }
  private left(): boolean { return this.list.some((s) => !this.got.has(s.id)); } // 이 단계에서 아직 안 받은 것이 있나
  private done(): StepId[] { return this.list.map((x) => x.id).filter((id) => this.got.has(id) || this.did.has(id)); }
  private step(): Step | null { return nextStep(this.done(), this.from, this.list); }
  private count(s: Step): string {
    if (s.goal > 1) return `${Math.min(this.n, s.goal)}/${s.goal}`;
    const c = this.cost(s), n = (v: number): string => v.toLocaleString('ko-KR');
    return c ? (c.lack ? `${n(this.w.wallet.balance)}/${n(c.price)}와` : `${n(c.price)}와`) : '';
  }
  // 2단계에서 살 것의 값과 모자란 와. 살 것이 없는 할 일이거나 이미 샀으면 null
  private cost(s: Step): { price: number; lack: number } | null {
    const it = s.item ? itemById(s.item) : undefined, w = this.w;
    if (!it || (s.id === 'auto' ? w.wallet.autoReelActive() : w.wallet.owns(it.id))) return null;
    const price = priceOf(it, w.config.prices);
    return { price, lack: Math.max(0, price - w.wallet.balance) };
  }
  private keep(): void {
    if (this.mode !== 'new') return;
    try { localStorage.setItem(this.key, JSON.stringify({ s: [...this.did].join(','), n: this.n, f: this.folded })); } catch { /* ignore */ }
  }
  private changed(): void {
    const v = JSON.stringify([this.view(), this.glow]);
    if (v === this.shown) return;
    this.shown = v;
    for (const f of this.listeners) f();
  }

  private deed(deed: Deed, n: number): void {
    const s = this.list.find((x) => x.deed === deed);
    if (this.mode === 'off' || !s || this.done().includes(s.id)) return;
    if (s.id === 'auto' && !this.w.wallet.autoReelActive()) return; // 자동 낚시로 낚인 것만
    if (s.goal > 1) { this.n += n; this.keep(); if (this.n < s.goal) { this.tick(); return; } }
    this.finish(s);
  }
  private finish(s: Step): void {
    this.did.add(s.id); this.keep();
    if (this.from === s.id) this.from = undefined;
    this.cheer = { step: s, until: performance.now() + CHEER_MS };
    if (s.id === 'chat') this.w.net.syncSprout();
    if (this.mode === 'new') void this.claim(s);
    else { sfx('on'); if (this.done().length === this.list.length) this.end(false); }
    this.tick();
  }
  // 보상을 청한다. 몇 번을 청해도 한 번만 들어온다 (서버 도우미가 받은 것을 적는다)
  private async claim(s: Step): Promise<void> {
    if (this.asking.has(s.id)) return;
    this.asking.add(s.id);
    const r = await callServer<{ c: number; fin: boolean }>('firstStep', { s: s.id });
    this.asking.delete(s.id);
    if (this.gone || this.mode !== 'new') return;
    if (r.ok) { sfx('win', { k: r.fin ? 2 : 0 }); this.w.toast(`${LOOK[this.stage].icon} ${s.name}! +${r.c.toLocaleString('ko-KR')}와`); }
    if (r.ok || r.code === 'done') this.got.add(s.id);
    else if (r.code === 'old' || r.code === 'bad') { this.mode = 'off'; this.w.net.syncSprout(); this.changed(); return; } // 받을 수 없는 사람
    else { this.retryAt = performance.now() + RETRY_MS; return; }
    if (!this.left()) this.end(true);
  }
  private end(gift: boolean): void {
    const stage = this.stage;
    this.cheer = null; this.goal = null; this.glow = '';
    if (gift && stage === 0) { this.stage = 1; this.from = undefined; this.folded = true; } // 2단계는 끝낸 창에서 고를 때까지 접어 둔다
    if (!gift || stage === 1 || !this.left()) this.mode = 'off'; else this.keep();
    if (gift && stage === 0) { this.w.net.syncSprout(); void this.wear(); }
    this.changed();
    this.w.firstEnd(gift, stage, this.mode === 'new');
  }
  // 새내기 칭호: 아무 칭호도 안 달았으면 달아 준다 (보관함에 들어온 것을 구독으로 받은 뒤에)
  private async wear(): Promise<void> {
    for (let i = 0; i < 20 && !this.gone; i++) {
      if (this.w.wallet.owns(FIRST_TITLE_ID)) { if (!this.w.wallet.equipped('title')) await this.w.wallet.equip('title', FIRST_TITLE_ID).catch(() => {}); return; }
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  private tick(): void {
    if (this.mode === 'off') { this.goal = null; this.glow = ''; this.changed(); return; }
    const now = performance.now();
    if (this.cheer && now > this.cheer.until) this.cheer = null;
    const done = this.done();
    if (this.stage === 0 && !done.includes('walk') && !this.w.me.moving && this.byWater()) { this.finish(STEPS[0]); return; }
    // 2단계: 낚싯대는 좋은 것부터 하나라도 있으면, 갑옷은 입고 있으면 끝난 것이다 (전에 샀거나 선물 받은 것도). "잘했어요!"를 볼 틈을 두고 하나씩
    const own = this.stage === 1 && !this.cheer ? GEAR.find((x) => !done.includes(x.id) && (x.id === 'rod' ? rodTierOf(this.w.profile.own) > 0 : x.id === 'armor' && this.w.wallet.armorOn('pa'))) : undefined;
    if (own) { this.finish(own); return; }
    if (this.mode === 'try' && !done.includes('dig') && this.w.dig.spots.length > 0 && this.w.dig.dug.size >= this.w.dig.spots.length) { this.finish(STEPS.find((x) => x.id === 'dig')!); return; } // 오늘 것을 벌써 다 판 사람의 연습
    if (this.mode === 'new' && now >= this.retryAt) for (const s of this.list) if (this.did.has(s.id) && !this.got.has(s.id)) void this.claim(s);
    const s = this.cheer || this.folded || this.w.quietNow() ? null : this.step();
    this.goal = s ? this.aim(s) : null;
    this.glow = !s ? '' : s.item ? this.shopGlow(s) : s.id === 'walk' || s.id === 'buy' || s.id === 'chat' ? s.id : this.w.fReady() ? 'f' : '';
    this.changed();
  }

  // 살 수 있거나(와가 충분하다) 사 놓고 안 입은 갑옷이면 상점의 그 단추까지 빛난다
  private shopGlow(s: Step): Glow { const c = this.cost(s); return (c ? !c.lack : s.id === 'armor') ? `buy-${s.id}` : ''; }

  // 물을 낚을 수 있는 자리에 서 있나
  private byWater(): boolean {
    const { map: m, me } = this.w;
    if (me.roomId || isWater(m, me.x, me.y)) return false;
    return ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([a, b]) => isFishable(m, me.x + a, me.y + b));
  }
  private near<T extends { x: number; y: number }>(list: readonly T[]): T | null {
    const { x, y } = this.w.me;
    let best: T | null = null, d = Infinity;
    for (const p of list) { const q = Math.hypot(p.x - x, p.y - y); if (q < d) { d = q; best = p; } }
    return best;
  }
  private portal(label: string): Goal | null { const p = this.near(this.w.map.zones.filter((z) => z.kind === 'portal').map((z) => ({ x: z.x + (z.w - 1) / 2, y: z.y }))); return p && { ...p, label }; }
  private water(): { x: number; y: number } | null {
    const m = this.w.map;
    if (this.spots?.map !== m) this.spots = { map: m, list: fishSpots(m, 0, 0) };
    return this.near(this.spots.list.filter((p) => !this.w.occupied(p.x, p.y))) ?? this.near(this.spots.list); // 남이 서 있는 자리로 부르지 않는다
  }
  private aim(s: Step): Goal | null {
    const w = this.w, me = w.me;
    if (me.roomId) return null;
    if (s.id === 'walk' || s.id === 'fish' || (s.id === 'auto' && w.wallet.autoReelActive())) { if (this.byWater()) return null; const p = this.water(); return p ? { x: p.x, y: p.y, label: '물가' } : this.portal('광장으로'); }
    if (s.id === 'bug') { const b = this.near(w.bugs.views().filter((v) => v.state === 'idle')); return b && { x: b.x, y: b.y, label: '벌레' }; }
    if (s.id === 'trip') return this.portal('포탈');
    if (s.id !== 'dig') return null;
    if (w.mapId !== MAIN_MAP_ID) return this.portal('광장으로');
    const left = w.dig.spots.filter((p) => !w.dig.dug.has(p.i));
    if (this.mode === 'new') { const p = this.near(left); return p && { x: p.x, y: p.y, label: '보물' }; } // 처음 하나는 정확한 칸을 알려 준다
    const c = this.near(left.map((p) => ({ x: p.cx, y: p.cy }))); // 연습에는 보물 지도의 원 가운데만 (다섯 곳을 다 알려 주는 길이 되지 않게)
    return c && Math.hypot(c.x - me.x, c.y - me.y) > DIG_HINT_RADIUS ? { ...c, label: '보물' } : null;
  }
  private how(s: Step): string {
    const w = this.w, touch = w.hud.mobile, f = touch ? 'F 버튼' : 'F';
    if (s.item) {
      const c = this.cost(s);
      if (c?.lack) return `${c.lack.toLocaleString('ko-KR')}와만 더 모으면 살 수 있어요. 낚시나 위쪽 📋 미션으로 모아 보세요.`;
      if (!c && s.id === 'auto') return this.byWater() ? '켜졌어요! 물을 보고 서 있기만 하면 알아서 낚아요.' : '켜졌어요! 화살표를 따라 물가로 가서 물을 보고 서 있으면 알아서 낚아요.';
      if (!c && s.id === 'armor') return '상점 → 장비 → 밀치기·고급 장비에서 철벽 갑옷의 "입기"를 누르세요.';
    }
    if (s.id === 'fish') {
      const v = w.fishing.view();
      if (v) return v.bite ? `지금이에요! ${f}` : `찌를 보고 기다려요. ! 하고 흔들리면 바로 ${f}`;
      if (!this.byWater()) return `화살표를 따라 물가로 가서 물을 보고 ${f}`;
    }
    if (s.id === 'bug' && !w.bugs.views().some((v) => v.state === 'idle')) return '풀밭 가까이에서 잠깐 기다리면 벌레가 나타나요.';
    if (s.id === 'dig' && w.mapId !== MAIN_MAP_ID) return '보물은 광장에 있어요. 포탈을 타고 광장으로 돌아가요.';
    if (s.id === 'dig' && this.mode === 'try') return `노란 원 안을 걷다가 "F 땅 파기"가 나오면 ${f}. 보물 자리는 날마다 다섯 곳이에요.`;
    return touch ? s.touch : s.pc;
  }
}
