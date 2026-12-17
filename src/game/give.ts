// 코인 주기 (2026-12-17, v99. 저장 방식과 한도는 shared/give.ts 머리말). 주기는 사람을 누른 메뉴(world.giveFlow)가 부르고, 받기는 이 화면이 스스로 한다
import { ref, onValue, push, serverTimestamp } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { giveDay, giveLeft, givenToday, giveProblem, giveLogText, gotText, type GiveMsg } from '../shared/give';
import { sfx } from './audio';
import type { World } from './world';

const RETRY_MS = 20000, RETRY_MAX = 5; // 받기가 막혔을 때(끊김 등) 다시 해 보는 간격과 횟수. 그래도 안 되면 다음에 들어왔을 때 받는다

export type GiveResult = 'ok' | 'busy' | 'fail';

export class GiveMgr {
  private inbox: Record<string, GiveMsg> = {};
  private unsub: (() => void) | null = null;
  private taking = false;
  private busy = false;
  private stopped = false;
  private tries = 0;
  private timer = 0;
  constructor(private w: World) {}

  start(): void {
    this.unsub = onValue(ref(db, `give/${this.w.uid}`), (s) => { this.inbox = (s.val() as Record<string, GiveMsg> | null) || {}; void this.drain(); }, () => { /* 읽지 못하면 다음 접속 때 */ });
  }
  stop(): void { this.stopped = true; this.unsub?.(); this.unsub = null; window.clearTimeout(this.timer); }

  left(): number { return giveLeft(this.w.profile.gv, giveDay(serverNow())); } // 오늘 더 줄 수 있는 코인

  // 준다. 부르는 쪽이 금액과 상대를 확인하고 물은 뒤에 부른다 (물어보는 사이에 지갑이 줄었을 수 있어 여기서 한 번 더 본다)
  async send(to: string, toNick: string, n: number): Promise<GiveResult> {
    if (this.busy) return 'busy';
    const w = this.w, uid = w.uid, day = giveDay(serverNow());
    if (to === uid || giveProblem(n, w.wallet.balance, this.left())) return 'fail';
    this.busy = true;
    try {
      const key = push(ref(db, `give/${to}`)).key!;
      const mark = { d: day, s: givenToday(w.profile.gv, day) + n, k: key };
      const ok = await w.wallet.giveCoins(n, {
        [`give/${to}/${key}`]: { f: uid, n: w.profile.nick, a: n, at: serverTimestamp() },
        [`users/${uid}/gv`]: mark,
        [`logs/chat/${key}`]: { u: uid, n: w.profile.nick, c: 'gv', to, toNick, a: n, t: giveLogText(n), ts: serverTimestamp() }, // 관리자 페이지 채팅 로그의 "코인 주기"
      });
      if (ok) w.profile.gv = mark; // 구독으로 돌아오기 전에 바로 쓴다
      return ok ? 'ok' : 'fail';
    } finally { this.busy = false; }
  }

  // 나에게 온 코인을 하나씩 받는다 (규칙이 "지갑이 그 줄의 금액만큼 늘었는가"를 보므로 한 쓰기에 하나)
  private async drain(): Promise<void> {
    if (this.taking || this.stopped) return;
    this.taking = true;
    try {
      for (let key = Object.keys(this.inbox)[0]; key && !this.stopped; key = Object.keys(this.inbox)[0]) {
        const g = this.inbox[key];
        if (!(await this.w.wallet.takeCoins(g.a, { [`give/${this.w.uid}/${key}`]: null }))) { this.retry(); return; }
        delete this.inbox[key];
        this.tries = 0;
        if (this.stopped) return;
        const text = gotText(g.n, g.a);
        this.w.toast(text);
        this.w.events.emit('log', { channel: 'notice', from: '', text, ts: serverNow() });
        sfx('coin');
      }
    } finally { this.taking = false; }
  }
  private retry(): void {
    if (this.stopped || this.tries >= RETRY_MAX) return;
    this.tries++;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { void this.drain(); }, RETRY_MS);
  }
}
