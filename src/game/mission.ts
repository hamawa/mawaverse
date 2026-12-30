// 일일 미션 · 주간 미션의 진행 (2026-12-30, v119. 목록과 설계는 shared/mission.ts, 창은 missionui.ts, 보상은 서버 도우미 worker/src/mission.ts).
//  - 일어난 일은 'did' 소식으로 듣고 센다. 이 기기(localStorage)에는 바로, 서버(users/{uid}/mis)에는 5분에 한 번 · 하나를 끝냈을 때 · 창을 떠날 때 적는다: 다른 기기로 옮겨도 이어지게.
//    (잡을 때마다 적으면 자동 낚시에 하루 수천 번이다)
//  - 다 채우면 서버 도우미에 바로 청한다 ("받기"를 누르지 않는다). 못 받았으면 30초마다 다시. 받은 기록은 구독으로 온다: 그것이 오기 전에는 청하지 않는다.
import { onValue, ref, set } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { callServer, SERVER_URL } from '../firebase/server';
import { kstDayStart } from '../shared/util';
import {
  addDeed, dailyOf, giftText, mergeProgress, missionDay, missionPath, missionRows, missionState, progressOf, weeklyOf, DAILY_ALL,
  type Deed, type Mission, type MissionRow, type MissionState, type Progress,
} from '../shared/mission';
import { sfx } from './audio';
import type { World } from './world';

const SAVE_MS = 5 * 60 * 1000, RETRY_MS = 30000, TICK_MS = 5000;

export class MissionMgr {
  private p: Progress = progressOf(null, 0);
  private raw: unknown = null;       // 서버가 적은 받은 기록
  private loaded = false;
  private sending = new Set<string>();
  private refused = new Set<string>(); // 서버 도우미가 "이미 받았다 · 오늘 것이 아니다"라고 한 것 (날짜:미션). 다시 청하지 않는다
  private retryAt = 0;
  private savedAt = 0;               // 서버에 마지막으로 적은 때
  private dirty = false;
  private offs: (() => void)[] = [];
  private timer = 0;
  private gone = false;              // 게임에서 나갔다
  private listeners = new Set<() => void>();
  constructor(private w: World) {}

  start(): void {
    const day = this.today();
    let mine: unknown = null;
    try { mine = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { /* ignore */ }
    this.p = mergeProgress(progressOf(mine, day), progressOf(this.w.profile.mis, day));
    this.savedAt = performance.now();
    this.offs.push(onValue(ref(db, missionPath(this.w.uid)), (s) => { this.raw = s.val(); this.loaded = true; this.changed(); }, () => {}));
    this.offs.push(this.w.events.on('did', (deed, n) => this.did(deed, n)));
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.changed();
  }
  stop(): void { this.gone = true; this.save(true); for (const f of this.offs) f(); this.offs = []; clearInterval(this.timer); this.listeners.clear(); }
  listen(f: () => void): () => void { this.listeners.add(f); return () => { this.listeners.delete(f); }; }

  private get key(): string { return `mv-mis-${this.w.uid}`; }
  private today(): number { return missionDay(serverNow()); }
  state(): MissionState { return missionState(this.raw, this.p.d); }
  rows(): { daily: MissionRow[]; weekly: MissionRow[] } { return missionRows(this.p, this.state()); }
  /** 새 미션이 나올 때까지 남은 시간 (ms): 오늘 · 이번 주 */
  left(): { day: number; week: number } {
    const now = serverNow(), next = kstDayStart(now) - 32400000 + 86400000, d = missionDay(now); // kstDayStart 는 한국 시각으로 옮긴 0시다
    return { day: next - now, week: next - now + (6 - ((d + 3) % 7)) * 86400000 };
  }

  private did(deed: Deed, n: number): void {
    if (!(n > 0)) return;
    this.roll();
    this.p = addDeed(this.p, deed, n);
    this.dirty = true;
    try { localStorage.setItem(this.key, JSON.stringify(this.p)); } catch { /* ignore */ }
    this.changed();
  }
  // 밤 12시를 넘겼으면 새로 센다
  private roll(): boolean {
    const day = this.today();
    if (day === this.p.d) return false;
    this.p = progressOf(this.p, day);
    return true;
  }
  private tick(): void {
    if (this.roll()) this.changed();
    this.claim();
    this.save();
  }
  private changed(): void { this.claim(); for (const f of this.listeners) f(); }

  /** 서버에 센 것을 적는다 (다른 기기에서 이어지게). now: 기다리지 않고 */
  save(now = false): void {
    if (!this.dirty || (!now && performance.now() - this.savedAt < SAVE_MS)) return;
    this.dirty = false; this.savedAt = performance.now();
    set(ref(db, `users/${this.w.uid}/mis`), this.p).catch(() => { this.dirty = true; });
  }

  /** 모아 둔 룰렛을 돌린다: 멈출 칸과 받은 와. 안 됐으면 까닭 */
  async spin(): Promise<{ i: number; v: number } | string> {
    const r = await callServer<{ i: number; v: number }>('bonusSpin');
    if (r.ok) return { i: r.i, v: r.v };
    return r.code === 'none' ? '남은 룰렛이 없어요.' : r.code === 'offline' ? '응답을 받지 못했어요. 와가 들어왔는지 확인한 뒤 다시 해 주세요.' : '지금은 돌리지 못했어요. 잠시 뒤에 다시 해 주세요.';
  }

  // 다 채운 것을 청한다
  private claim(): void {
    if (!this.loaded || !SERVER_URL || performance.now() < this.retryAt) return;
    const { daily, weekly } = this.rows();
    for (const r of [...daily, ...weekly]) if (!r.done && r.m.deed !== 'daily' && r.have >= r.m.goal) void this.ask(r.m);
  }
  private async ask(m: Mission): Promise<void> {
    const d = this.p.d, k = `${d}:${m.id}`;
    if (this.sending.has(k) || this.refused.has(k)) return;
    this.sending.add(k);
    this.save(true);
    const r = await callServer<{ ids: string[] }>('missionDone', { id: m.id, d });
    this.sending.delete(k);
    if (this.gone) return;
    if (r.ok) { this.refused.add(k); this.cheer(r.ids, d); } // 받은 기록이 구독으로 올 때까지 또 청하지 않게
    else if (r.code === 'done' || r.code === 'bad') this.refused.add(k);
    else this.retryAt = performance.now() + RETRY_MS;
  }
  private cheer(ids: string[], day: number): void {
    const all = [...dailyOf(day), ...weeklyOf(missionState(null, day).week)];
    for (const id of ids) {
      const m = all.find((x) => x.id === id);
      const text = id === 'all' ? `🎉 오늘의 미션을 다 했어요! ${giftText(DAILY_ALL)} 돌릴 수 있어요. 위쪽 📋 를 눌러 보세요.` : m ? `📋 미션 완료! ${m.text} → ${giftText(m.gift)}` : '';
      if (!text) continue;
      this.w.toast(text);
      this.w.events.emit('log', { channel: 'sys', from: '', text, ts: serverNow() }); // 알림이 가려지는 몰컴 모드에서도 남게
    }
    sfx('win', { k: ids.includes('all') ? 2 : 0 });
  }
}
