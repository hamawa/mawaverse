// 낚시 칭호와 강태공 (2026-12-23, v107. 단계와 자료의 모양은 shared/fishtitle.ts).
//  - 낚시 칭호: 산 사람만 접속하고 조금 뒤에 제 도감을 한 번 읽어(3KB 안팎) 마릿수를 알고, 그 뒤로는 낚을 때마다 센다 (AchMgr 가 세는 값을 같이 쓴다).
//    문턱에 닿은 순간에만 쓴다: 프로필의 ftt 와 (달고 있으면) 접속 표시의 tl 을 한 번에.
//  - 강태공: 서버 도우미가 적는 fish/king 을 구독한다 (하루에 한 번 바뀐다). 보관함에 넣고 빼는 것도 서버 도우미가 한다: 이 화면은 알리기만 한다.
import { ref, onValue, update } from 'firebase/database';
import { db } from '../firebase/app';
import { FISH_STAGES, FISH_TITLE_ID, KING_PATH, fishStage, kingOf, shownStage, stageText, type FishKing, type FishTitlePick } from '../shared/fishtitle';
import { sfx } from './audio';
import type { World } from './world';

const LOAD_MS = 20000; // 접속하고 이만큼 뒤에 내 마릿수를 읽는다 (업적 수첩의 첫 확인(15초)이 도감을 읽었으면 다시 읽지 않는다)

export class FishTitleMgr {
  king: FishKing | null = null;           // 지금 누적 1등 (아직 못 받았거나 없으면 null)
  private unsub: (() => void) | null = null;
  private timer = 0;
  private listeners = new Set<() => void>();
  constructor(private w: World) {}

  start(): void {
    this.unsub = onValue(ref(db, KING_PATH), (s) => this.onKing(kingOf(s.val())), () => {});
    if (this.owned) this.timer = window.setTimeout(() => { void this.refresh(); }, LOAD_MS);
  }
  stop(): void { this.unsub?.(); this.unsub = null; clearTimeout(this.timer); this.listeners.clear(); }
  listen(f: () => void): () => void { this.listeners.add(f); return () => { this.listeners.delete(f); }; }

  get owned(): boolean { return this.w.wallet.owns(FISH_TITLE_ID); }
  get shown(): number { return shownStage(this.w.profile.ftt); }

  // 내 마릿수를 읽고 이름을 맞춘다 (다른 기기에서 낚아 넘긴 단계, 끊겨서 못 적은 단계)
  private async refresh(): Promise<void> { await this.w.ach.needFish(); if (this.unsub) await this.sync(false); }
  /** 도감에 한 마리 적었다: 문턱에 닿은 순간에만 본다 */
  onFish(): void {
    const c = this.w.ach.fishTotal();
    if (c !== undefined && this.owned && FISH_STAGES.some((s) => s.n === c)) void this.sync(true);
  }
  // crossed: 방금 문턱에 닿았다. 지나온 이름을 골라 둔 사람(k)은 바꾸지 않고, 그 순간에만 알린다
  private async sync(crossed: boolean): Promise<void> {
    const top = fishStage(this.w.ach.fishTotal() ?? 0), p = this.w.profile.ftt, st = FISH_STAGES[top - 1];
    if (!st || top <= this.shown) return;
    if (p?.k) { if (crossed) this.w.toast(`🐟 낚시 ${stageText(st)}! 새 이름을 달 수 있어요: ${st.name} (상점 → 칭호 → 달성 칭호)`); return; }
    if (!(await this.save({ s: top }))) return;
    this.w.toast(`🐟 낚시 ${stageText(st)}! 칭호가 바뀌었어요: ${st.name}`);
    sfx('on');
  }

  /** 막 샀다: 지금 마릿수로 연 가장 높은 이름부터 보인다 (달기 전에 부른다) */
  async bought(count: number): Promise<void> { await this.save({ s: Math.max(1, fishStage(count)) }); }
  /** 이름 고르기: 가장 높은 이름을 고르면 다음 단계에서 저절로 바뀌고, 지나온 이름을 고르면 그 이름으로 둔다 */
  async pick(stage: number, count: number): Promise<boolean> {
    const top = fishStage(count);
    if (!this.owned || !FISH_STAGES[stage - 1] || stage > top) return false;
    return this.save(stage < top ? { s: stage, k: 1 } : { s: stage });
  }
  private async save(ftt: FishTitlePick): Promise<boolean> {
    const w = this.w, on = this.owned && w.wallet.equipped('title') === FISH_TITLE_ID;
    try { await update(ref(db), { [`users/${w.uid}/ftt`]: ftt, ...(on ? { [`players/${w.uid}/tl`]: ftt.s } : {}) }); } catch (e) { console.warn('낚시 칭호 저장 실패', e); return false; }
    w.profile.ftt = ftt;
    for (const f of this.listeners) f();
    return true;
  }

  // 1등이 정해졌거나 바뀌었다. 내가 1등이 된 것과 내려온 것은 접속해 있지 않을 때 일어나도 다음에 들어왔을 때 알린다 (이 브라우저에 적어 둔 표시와 견준다)
  private onKing(k: FishKing | null): void {
    const before = this.king, w = this.w;
    this.king = k;
    for (const f of this.listeners) f();
    if (!k) return;
    const key = `mv-king-${w.uid}`, me = k.u === w.uid;
    let was = false;
    try { was = localStorage.getItem(key) === '1'; if (me !== was) { if (me) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } } catch { was = me; /* 저장소를 못 쓰면 알리지 않는다 */ }
    if (me && !was) w.toast('🎣 낚시 누적 1등이에요! 강태공 칭호를 달 수 있어요 (상점 → 칭호 → 달성 칭호).');
    if (!me && was) w.toast('🎣 낚시 누적 1등이 바뀌어서 강태공 칭호가 넘어갔어요.');
    if (before && before.u !== k.u) void w.nickNow(k.u).then((n) => { if (n && this.unsub) w.chat.systemMessage(`🎣 낚시 누적 1등이 바뀌었어요. 새 강태공: ${n}`); }).catch(() => {});
  }
}
