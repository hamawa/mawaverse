// 확성기 (2026-12-23, v107. 설계는 shared/mega.ts 머리말): 서버 도우미가 적는 srv/pub/mega 를 구독해, 누가 외치면 채팅창 한 줄 · 화면 위의 띠 · 목소리로 알린다.
//  - 어느 맵에 있든 접속한 사람 모두가 받는다. 여럿이 이어서 외치면 띠와 목소리는 차례로 나온다 (채팅창 줄은 바로).
//  - 목소리는 게임 소리와 설정의 "확성기 소리"가 켜져 있을 때만. 몰컴 모드에서는 채팅창의 글만 남는다.
//  - 접속하기 전의 방송은 알리지 않는다.
import { ref, onValue } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { callServer } from '../firebase/server';
import { MEGA_FRESH_MS, MEGA_LINES, MEGA_PATH, megaLeft, megaOf, type MegaShout } from '../shared/mega';
import { prefs, stealthOn } from './prefs';
import { hushMega, playMega } from './voice';
import type { World } from './world';

const STRIP_MS = 4500;  // 띠가 떠 있는 가장 짧은 시간
const QUEUE_MAX = 5;

export class MegaMgr {
  private raw: unknown = null;
  private first = true;
  private seen = '';
  private queue: MegaShout[] = [];
  private busy = false;
  private timer = 0;
  private unsub: (() => void) | null = null;
  private listeners = new Set<() => void>();
  constructor(private w: World) {}

  start(): void { this.unsub = onValue(ref(db, MEGA_PATH), (s) => this.onNode(s.val()), () => {}); }
  stop(): void { this.unsub?.(); this.unsub = null; clearTimeout(this.timer); this.queue = []; this.busy = false; this.listeners.clear(); hushMega(); this.w.hud.showMega(null); }
  listen(f: () => void): () => void { this.listeners.add(f); return () => { this.listeners.delete(f); }; }

  /** 내가 다시 쓸 수 있을 때까지 남은 시간 (ms) */
  leftMs(): number { return megaLeft(this.raw, this.w.uid, serverNow()); }
  /** 외친다. 돌려주는 값은 'ok' 또는 까닭 (서버 도우미의 code. 마피아 게임에 끼어 있으면 'mafia') */
  async shout(l: number, v: number): Promise<string> {
    if (this.w.kickBarred()) return 'mafia'; // 게임 중에 정해 둔 대사로 신호를 주고받지 못하게
    const r = await callServer('megaShout', { l, v });
    return r.ok ? 'ok' : r.code;
  }

  private onNode(v: unknown): void {
    const m = megaOf(v), first = this.first, key = m ? `${m.at}:${m.u}` : '';
    this.raw = v; this.first = false;
    for (const f of this.listeners) f();
    if (!m || key === this.seen) return;
    this.seen = key;
    const fresh = serverNow() - m.at < MEGA_FRESH_MS;
    if (first && !fresh) return;
    this.w.events.emit('log', { channel: 'mg', uid: m.u, from: m.n, text: MEGA_LINES[m.l], ts: m.at, self: m.u === this.w.uid });
    if (!fresh) return; // 끊겨 있다가 뒤늦게 받았다: 글만 남긴다
    this.queue.push(m);
    if (this.queue.length > QUEUE_MAX) this.queue.shift();
    void this.next();
  }
  private async next(): Promise<void> {
    if (this.busy) return;
    const m = this.queue.shift();
    if (!m) { this.w.hud.showMega(null); return; }
    this.busy = true;
    this.w.hud.showMega(m.n, MEGA_LINES[m.l]);
    const ms = prefs().mega && !stealthOn() ? await playMega(m.l, m.v) : 0;
    if (!this.unsub) return; // 그 사이에 나갔다
    this.timer = window.setTimeout(() => { this.busy = false; void this.next(); }, Math.max(STRIP_MS, ms + 1000));
  }
}
