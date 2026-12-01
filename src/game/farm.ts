// 앞마당 농장 (설계와 데이터 모양은 shared/farm.ts 머리말). 내 farms/{uid} 를 늘 구독하고, 남의 집에 들어가 있는 동안은 그 집의 farms/{주인} 을 본다 (손님은 보기만).
// 쓰기는 전부 내 노드로 가고, 규칙(database.rules.json farms)이 서버 시각·보상 숫자·지갑이 는 만큼을 다시 본다.
import { ref, onValue, update, increment, serverTimestamp } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { dirVec } from './area';
import { objectAt, O_FARM_PLOT } from './map';
import { homeOwnerOf, isHomeMapId } from '../shared/maps';
import { tierOf, HOME_MAX_TIER } from '../shared/home';
import {
  type FarmData, type CropDef, type PlantBlock, type PlotAction, type WorkKind, WORK_MS, WORK_SLACK_MS,
  pointsOf, expansionsOf, plotSpots, plotAtTile, plotView, plantBlock, plotAction, harvestReward, nextExpansion, plotUsable,
} from '../shared/farm';
import type { WorldCtx } from './state';
import type { HomeMgr } from './home';
import type { CropView } from './render';

export type FarmPlant = PlantBlock | 'fail';
export type ExpandResult = 'ok' | 'tier' | 'max' | 'coins' | 'fail';
export type WorkStart = 'ok' | 'busy' | 'locked' | 'state' | 'fail';
// 하고 있는 일 (화면에만 있다. 서버에는 farms/{uid}/j 가 시작 시각을 들고 있다). x·y·dir·mapId: 시작한 자리 (벗어나면 접는다)
interface Work { i: number; kind: WorkKind; startedAt: number; x: number; y: number; dir: number; mapId: string }
const WORK_TICK_MS = 200;
const WORK_PARTS = 6; // 머리 위 막대의 눈금 칸 수 (30초 일이라 5초마다)
const WORK_NAME: Record<WorkKind, string> = { t: '밭 갈기', w: '물 주기' };

export class FarmMgr {
  data: FarmData | null = null;               // 내 농장 (없으면 null)
  private hereData: FarmData | null = null;   // 남의 집에 들어와 있을 때 그 집의 농장
  private unsub: (() => void) | null = null;
  private hereUnsub: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private busy = false;                       // 쓰기가 진행 중 (그 사이에 또 누른 것을 무시)
  private job: Work | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private finishing = false;                 // 끝내기 쓰기가 나가는 중 (이미 마친 일이라 더 접지 않는다)
  private hiddenAtStart = false;              // 시작 쓰기가 나가는 동안 탭이 가려졌다

  constructor(private w: WorldCtx, private home: HomeMgr) {}

  start(): void {
    this.unsub = onValue(ref(db, `farms/${this.w.uid}`), (s) => { this.data = (s.val() as FarmData | null) || null; this.listeners.forEach((f) => f()); }, () => {});
  }
  stop(): void {
    this.cancelWork();
    this.unsub?.(); this.unsub = null;
    this.hereUnsub?.(); this.hereUnsub = null;
    this.listeners.clear();
  }
  listen(f: () => void): () => void { this.listeners.add(f); return () => this.listeners.delete(f); }
  // 맵을 옮겼다 (world.enterMap): 남의 집에 들어왔으면 그 집의 농장을 지켜본다
  entered(mapId: string): void {
    this.cancelWork();
    this.hereUnsub?.(); this.hereUnsub = null; this.hereData = null;
    if (!isHomeMapId(mapId)) return;
    const owner = homeOwnerOf(mapId);
    if (owner === this.w.uid) return;
    this.hereUnsub = onValue(ref(db, `farms/${owner}`), (s) => { this.hereData = (s.val() as FarmData | null) || null; this.listeners.forEach((f) => f()); }, () => {});
  }

  // 지금 보이는 집의 농장 (내 집이면 내 것)
  shown(): FarmData | null { return this.home.inMine() ? this.data : this.home.inHome() ? this.hereData : null; }
  get working(): boolean { return this.busy; }
  get points(): number { return pointsOf(this.data); }
  // 지금 하는 일 (갈기·물주기). 화면 표시용
  get work(): { i: number; kind: WorkKind } | null { return this.job ? { i: this.job.i, kind: this.job.kind } : null; }
  workProgress(now = serverNow()): number { return this.job ? Math.max(0, Math.min(1, (now - this.job.startedAt) / WORK_MS)) : 0; }
  // 머리 위 진행 막대 (나무 캐기와 같은 막대. 2026-12-01 저장소 주인 요청). 일을 안 하는 중이면 undefined. 눈금은 5초마다
  progress(now = serverNow()): { p: number; parts: number } | undefined { return this.job ? { p: this.workProgress(now), parts: WORK_PARTS } : undefined; }
  // 그 밭 앞에서 F 가 하는 일 (shared/farm.ts plotAction)
  action(i: number, now = serverNow()): PlotAction { return plotAction(this.home.inMine(), this.usable(i), plotView(this.shown(), i, now), this.job?.i === i); }
  // 그 밭을 쓸 수 있나 (집 단계의 밭과 산 확장 안). 남의 집이면 그 집의 것
  usable(i: number): boolean { return plotUsable(tierOf(this.home.here()), this.shown(), i); }

  // 바로 앞에 선 밭 (집 안 앞마당. 남의 집이어도 보인다)
  facing(): { i: number; x: number; y: number } | null {
    const w = this.w, me = w.me;
    if (!this.home.inHome() || w.switching || me.moving || me.locked) return null;
    const [dx, dy] = dirVec(me.dir);
    const x = me.x + dx, y = me.y + dy;
    if (objectAt(w.map, x, y) !== O_FARM_PLOT) return null;
    const i = plotAtTile(tierOf(this.home.here()), x, y);
    return i >= 0 ? { i, x, y } : null;
  }
  // 밭 앞에 섰을 때의 F 안내 글자
  hintText(i: number): string {
    const now = serverNow(), v = plotView(this.shown(), i, now);
    if (!this.usable(i)) return this.home.inMine() ? '🔒 F 밭 늘리기' : '🔒 아직 열지 않은 밭';
    if (!this.home.inMine()) return v.crop ? `🌱 ${v.crop.icon} ${v.crop.name} (구경만 가능)` : '🌱 밭 (구경만 가능)';
    if (this.job?.i === i) return `⏳ ${WORK_NAME[this.job.kind]} ${Math.floor(this.workProgress(now) * WORK_MS / 1000)}/${WORK_MS / 1000}초 · 움직이면 취소`;
    return v.kind === 'raw' ? `F 밭 갈기 (${WORK_MS / 1000}초)` : v.kind === 'empty' ? 'F 심기' : v.kind === 'ready' ? `F ${v.crop?.icon ?? ''} 수확` : v.canStartWater ? 'F 밭 보기 (물 주기 가능)' : `F 밭 보기 (${Math.ceil(v.leftMs / 60000)}분 남음)`;
  }
  // 그리기용 (render crops)
  views(now: number): CropView[] {
    if (!this.home.inHome()) return [];
    const fd = this.shown();
    return plotSpots(tierOf(this.home.here())).map((s) => {
      const v = plotView(fd, s.i, now);
      return { x: s.x, y: s.y, locked: !this.usable(s.i), tilled: v.kind !== 'raw', icon: v.crop?.icon ?? '', stage: v.progress, ready: v.kind === 'ready' };
    });
  }

  // 쓰기는 늘 루트에서 칸마다 전체 경로로 보낸다: 규칙의 쓰기 조건(밭 칸을 지우는 쓰기 거부)과 .validate 가 칸마다 걸린다
  private async write(fields: Record<string, unknown>): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    try { await update(ref(db), fields); return true; }
    catch (e) { console.warn('농장 쓰기 실패', e); return false; }
    finally { this.busy = false; this.listeners.forEach((f) => f()); }
  }
  private path(rel: string): string { return `farms/${this.w.uid}/${rel}`; }

  // 갈기·물주기는 30초 일이다: 시작하면 farms/{uid}/j 에 밭·일·서버 시각을 적고, 그 자리에서 가만히 30초를 채우면 끝내는 쓰기(t 또는 w 를 서버 시각으로, j 는 지움)를 보낸다.
  // 움직이거나(방향 바꾸기 포함) 맵을 나가거나 탭이 가려지거나 밀려나면 접고 j 를 지운다. 규칙이 s 로부터 30초가 안 지난 끝내기를 거부하므로 앞당길 수 없다.
  // 탭이 가려지면 타이머가 멈춰 있을 수 있어 visibilitychange 가 바로 접는다 (시작 쓰기가 나가는 동안 가려진 것도). 물주기는 30초 일이 창 안에서 끝날 때만 시작한다
  async startWork(i: number, kind: WorkKind): Promise<WorkStart> {
    const w = this.w, me = w.me;
    if (!this.home.inMine() || w.switching || document.hidden) return 'fail';
    if (this.job || this.busy) return 'busy';
    if (!this.usable(i)) return 'locked';
    const sentAt = serverNow(), v = plotView(this.data, i, sentAt);
    if (kind === 't' ? v.kind !== 'raw' : !v.canStartWater) return 'state';
    if (this.facing()?.i !== i) return 'fail';
    const job: Work = { i, kind, startedAt: sentAt, x: me.x, y: me.y, dir: me.dir, mapId: w.mapId };
    this.hiddenAtStart = false;
    document.addEventListener('visibilitychange', this.onVisibility);
    if (!(await this.write({ [this.path('j')]: { i: String(i), k: kind, s: serverTimestamp() } }))) { document.removeEventListener('visibilitychange', this.onVisibility); return 'fail'; }
    const sj = this.data?.j; // 서버가 적은 시작 시각 (보낸 때보다 이르면 쓰지 않는다)
    if (sj && sj.i === String(i) && sj.k === kind && typeof sj.s === 'number') job.startedAt = Math.max(sentAt, sj.s);
    this.job = job;
    if (this.hiddenAtStart || !this.stillThere(job)) { this.cancelWork(); return 'fail'; }
    this.timer = setInterval(() => this.tick(), WORK_TICK_MS);
    this.listeners.forEach((f) => f());
    return 'ok';
  }
  private onVisibility = (): void => {
    if (!document.hidden) return;
    if (!this.job) this.hiddenAtStart = true;
    else if (!this.finishing) this.interrupt(this.job);
  };
  private interrupt(j: Work): void {
    this.cancelWork();
    this.w.toast(`${WORK_NAME[j.kind]}이(가) 취소됐어요. 움직이거나 화면을 벗어나면 처음부터 다시 해야 해요.`, true);
  }
  private stillThere(j: Work): boolean {
    const w = this.w, me = w.me;
    return this.home.inMine() && w.mapId === j.mapId && !w.switching && !me.moving && !me.locked && me.x === j.x && me.y === j.y && me.dir === j.dir;
  }
  private clearJob(): void {
    if (this.timer !== null) clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.timer = null; this.job = null;
    this.listeners.forEach((f) => f());
  }
  // 일을 접는다: 화면의 진행을 지우고 서버의 j 도 지운다 (못 지워도 규칙의 제한 시간이 지나면 못 쓴다)
  cancelWork(): void {
    if (!this.job) return;
    this.clearJob();
    void update(ref(db), { [this.path('j')]: null }).catch(() => {});
  }
  // 일하는 동안 200ms 마다: 자리를 벗어났으면 접고, 30초가 찼으면 끝낸다. 시계는 서버 시각 어림 (인자는 시험용).
  // 하던 일은 지금 창 안인지(canWater)만 본다: 시작할 때 30초가 들어가는지는 canStartWater 가 이미 봤다
  tick(now = serverNow()): void {
    const j = this.job;
    if (!j || this.finishing) return;
    const v = plotView(this.data, j.i, now);
    if (document.hidden || !this.stillThere(j) || (j.kind === 't' ? v.kind !== 'raw' : !v.canWater)) { this.interrupt(j); return; }
    if (now >= j.startedAt + WORK_MS + WORK_SLACK_MS && !this.busy) void this.finishWork(j);
  }
  private async finishWork(j: Work): Promise<void> {
    this.finishing = true;
    const ok = await this.write({ [this.path(`pl/${j.i}/${j.kind}`)]: serverTimestamp(), [this.path('j')]: null });
    this.finishing = false;
    if (this.job !== j) return;
    this.clearJob();
    if (ok) this.w.toast(j.kind === 't' ? '🌱 밭을 갈았어요!' : '💧 물을 줬어요!');
    else { void update(ref(db), { [this.path('j')]: null }).catch(() => {}); this.w.toast(`${WORK_NAME[j.kind]}을(를) 마치지 못했습니다. 다시 해 주세요.`, true); }
  }
  // 심기: 필요 농사 포인트는 같은 쓰기에서 줄어든다
  async plant(i: number, c: CropDef): Promise<FarmPlant> {
    if (!this.home.inMine()) return 'fail';
    const block = plantBlock(this.data, i, c, serverNow());
    if (block !== 'ok') return block;
    const upd: Record<string, unknown> = { [this.path(`pl/${i}/c`)]: c.id, [this.path(`pl/${i}/at`)]: serverTimestamp() };
    if (c.needPoints) upd[this.path('fp')] = increment(-c.needPoints);
    return (await this.write(upd)) ? 'ok' : 'fail';
  }
  // 수확: 수확 시각 d·포인트·횟수·지갑 코인을 쓰기 한 번에. 다 자랐는지는 규칙이 서버 시각으로 다시 본다
  async harvest(i: number): Promise<{ coins: number; points: number; name: string; icon: string } | null> {
    if (!this.home.inMine()) return null;
    const v = plotView(this.data, i, serverNow());
    if (v.kind !== 'ready' || !v.crop) return null;
    const r = harvestReward(v.crop, v.cared), uid = this.w.uid;
    const ok = await this.write({
      [this.path(`pl/${i}/d`)]: serverTimestamp(), [this.path('fp')]: increment(r.points), [this.path('fh')]: increment(1),
      [`wallet/${uid}/c`]: increment(r.coins), [`wallet/${uid}/e`]: increment(r.coins),
    });
    return ok ? { ...r, name: v.crop.name, icon: v.crop.icon } : null;
  }
  // 심은 작물 취소 (자라는 중·다 자란 것): 보상 없이 그 밭이 안 간 땅이 된다. at 은 화면이 취소를 묻던 때 본 작물의 심은 시각이다:
  // 그 사이에 수확하고 다시 심어 다른 작물이 됐으면 규칙이 x 가 지금의 at 과 다르다며 거부한다. 그 밭의 물주기 일이 하는 중이면 같이 접는다
  async cancelCrop(i: number, at: number): Promise<'ok' | 'state' | 'busy' | 'fail'> {
    if (!this.home.inMine() || this.w.switching) return 'fail';
    const v = plotView(this.data, i, serverNow());
    if (!v.crop || v.plantedAt !== at) return 'state';
    if (this.busy) return 'busy';
    const upd: Record<string, unknown> = { [this.path(`pl/${i}/x`)]: at };
    const working = this.job?.i === i;
    if (working || this.data?.j?.i === String(i)) upd[this.path('j')] = null;
    if (!(await this.write(upd))) return 'fail';
    if (working) this.clearJob();
    return 'ok';
  }
  // 밭 늘리기 (벽돌집만): 지갑 c 가 값만큼 줄고 xn 이 +1 인 쓰기 한 번. 지갑이 줄기만 하는 쓰기는 지갑 규칙이 받고(금고 넣기와 같다), 값이 정확한지는 farms/xn 규칙이 본다.
  // 코인이 모자라면 지갑 c 가 음수가 되어 쓰기 전체가 거부된다
  async expand(): Promise<ExpandResult> {
    if (!this.home.inMine()) return 'fail';
    const next = nextExpansion(this.home.tier, this.data);
    if (!next) return this.home.tier >= HOME_MAX_TIER ? 'max' : 'tier';
    if (this.w.wallet.balance < next.cost) return 'coins';
    return (await this.write({ [`wallet/${this.w.uid}/c`]: increment(-next.cost), [this.path('xn')]: expansionsOf(this.data) + 1 })) ? 'ok' : 'fail';
  }
}
