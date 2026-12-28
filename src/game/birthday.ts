// 생일 파티의 화면 쪽 (2026-12-28, v113. 설계는 shared/birthday.ts 머리말): 오늘의 파티를 구독해 광장의 케이크 · 이름 앞의 🎂 · 알림 · 폭죽을 낸다. 창은 bdayui.ts.
//  - 케이크가 놓였는지는 화면마다 서버 시각의 한국 날짜로 본다: 밤 12시가 지나면 저절로 치워진다
//  - 등록·축하 글·촛불 끄기는 서버 도우미에 청하고, 바뀐 것은 구독으로 받는다
import { ref, get, onValue } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { callServer } from '../firebase/server';
import { BDAY_LIST, BDAY_PUB, BDAY_SHOW_MS, bdayOf, isMd, mdText, namesText, openDaysOf, partiesOf, partyDue, partyKept, partyOn, type OpenDay, type Party } from '../shared/birthday';
import { nearTree, type TreeSpot } from '../shared/christmas';
import { kstParts } from '../shared/hours';
import { MAIN_MAP_ID } from '../shared/maps';
import { sfx } from './audio';
import { openMyBday } from './bdayui';
import { fountainSpot } from './christmas';
import type { MapData } from './map';
import { stealthOn } from './prefs';
import { modalOpen } from './ui';
import type { World } from './world';

const LATE_MS = 4000; // 들어오고 이만큼 뒤에: 지난 생일의 창을 띄우거나(다른 창이 떠 있으면 닫힌 뒤에), 예약 실행이 놓친 오늘의 내 파티를 연다
export interface CakeView { x: number; y: number; label: string; lit: boolean; since: number }

export class BdayMgr {
  private list: Party[] = [];
  private first = true;
  private told = new Set<string>(); // 이번 접속에 "오늘은 ○○ 님의 생일"이라고 알린 파티
  private spot: { map: MapData; at: TreeSpot | null } | null = null;
  private unsub: (() => void) | null = null;
  private timer = 0;
  private listeners = new Set<() => void>();
  constructor(private w: World) {}

  start(): void {
    this.unsub = onValue(ref(db, BDAY_PUB), (s) => this.onNode(s.val()), () => {});
    this.timer = window.setTimeout(() => this.late(), LATE_MS);
  }
  stop(): void { this.unsub?.(); this.unsub = null; clearTimeout(this.timer); this.listeners.clear(); }
  listen(f: () => void): () => void { this.listeners.add(f); return () => { this.listeners.delete(f); }; }

  private get day(): number { return kstParts(serverNow()).day; }
  /** 오늘 생일 파티가 열린 사람들 */
  today(): Party[] { if (!this.list.length) return this.list; const d = this.day; return this.list.filter((p) => partyOn(p, d)); }
  /** 내 파티 (촛불을 끌 수 있고 축하 글을 볼 수 있는 동안) */
  mine(): Party | null { const p = this.list.find((x) => x.uid === this.w.uid); return p && partyKept(p, this.day) ? p : null; }
  /** 내 메뉴의 한 줄 */
  menuText(): string { const md = bdayOf(this.w.profile.bday).md; return md ? `🎂 내 생일 (${mdText(md)})` : '🎂 생일 등록'; }
  /** 이름표 앞에 붙는 표시 */
  mark(uid: string): string { return this.list.length && this.today().some((p) => p.uid === uid) ? '🎂' : ''; }
  /** 방금 촛불을 껐나: 광장에 폭죽이 터지는 동안 true */
  get popping(): boolean { if (!this.list.length) return false; const now = serverNow(); return this.list.some((p) => p.b > 0 && now - p.b < BDAY_SHOW_MS); }

  // ---- 광장의 케이크 (분수 자리) ----
  private cakeSpot(): TreeSpot | null {
    const map = this.w.mainMap;
    if (this.spot?.map !== map) this.spot = { map, at: fountainSpot(map) };
    return this.spot.at;
  }
  view(): CakeView | null {
    if (!this.list.length || this.w.mapId !== MAIN_MAP_ID) return null;
    const on = this.today(), s = on.length ? this.cakeSpot() : null;
    if (!s) return null;
    return { x: s.x, y: s.y, label: `🎂 ${namesText(on.map((p) => p.n))}의 생일 케이크`, lit: on.some((p) => !p.b), since: serverNow() - Math.max(...on.map((p) => p.b)) };
  }
  near(x: number, y: number): boolean { return this.list.length > 0 && this.w.mapId === MAIN_MAP_ID && this.today().length > 0 && nearTree(this.cakeSpot(), x, y); }

  // ---- 알림 ----
  private say(text: string): void { this.w.events.emit('log', { channel: 'notice', from: '', text, ts: serverNow() }); }
  private onNode(v: unknown): void {
    const was = this.list, first = this.first, me = this.w.uid;
    this.list = partiesOf(v); this.first = false;
    const news: Party[] = [];
    for (const p of this.today()) {
      const key = `${p.uid}:${p.d}`;
      if (!this.told.has(key)) { this.told.add(key); news.push(p); }
    }
    const others = news.filter((p) => p.uid !== me), my = news.find((p) => p.uid === me);
    if (others.length) this.say(`🎂 오늘은 ${namesText(others.map((p) => p.n))}의 생일이에요! 광장의 케이크에 축하 글을 남겨 보세요.`);
    if (my && !my.b) {
      this.say('🎂 생일 축하해요! 광장에 케이크가 놓였어요. 케이크 옆에서 F 를 누르면 촛불을 끌 수 있어요.');
      if (!this.w.inMafia()) this.w.banner('생일 축하해요!', '🎂 광장에 케이크가 놓였어요');
    }
    for (const p of this.list) {
      const old = was.find((x) => x.uid === p.uid && x.d === p.d);
      if (first || !old) continue;
      if (p.b && !old.b) this.pop(p);
      else if (p.uid === me && p.c > old.c && !p.b) this.w.toast(`🎂 축하 글이 도착했어요! (지금 ${p.c}개)`);
    }
    for (const f of this.listeners) f();
  }
  private pop(p: Party): void {
    this.say(`🎉 ${p.n} 님이 생일 케이크의 촛불을 껐어요! 생일 축하해요!`);
    if (!this.w.inMafia()) { this.w.banner(`${p.n} 님, 생일 축하해요!`, '🎂 광장에 폭죽이 터지고 있어요', 6000); sfx('fanfare'); }
  }
  private late(): void {
    const p = this.mine(), day = this.day;
    if (!p) { if (partyDue(bdayOf(this.w.profile.bday), day)) void callServer('bdayOpen'); return; }
    if (p.b || partyOn(p, day)) return;
    if (modalOpen() || stealthOn() || this.w.inMafia()) { this.timer = window.setTimeout(() => this.late(), LATE_MS); return; } // 그날 첫 접속이면 룰렛 창이 먼저 떠 있다
    openMyBday(this.w); // 생일에 못 들어왔다: 지금이라도 촛불을 끈다
  }

  // ---- 공개한 생일 (v114): 볼 때 한 번 읽는다 ----
  /** 이 사람이 공개한 생일. 공개하지 않았으면(또는 못 읽었으면) null */
  async openDay(uid: string): Promise<string | null> {
    const md: unknown = await get(ref(db, `${BDAY_LIST}/${uid}`)).then((s) => s.val() as unknown, () => null);
    return isMd(md) ? md : null;
  }
  /** 생일을 공개한 사람들 (다가오는 순서). 못 읽었으면 null. 탈퇴한 사람은 닉네임이 없어서 빠진다 */
  async openDays(): Promise<(OpenDay & { n: string })[] | null> {
    try {
      const rows = openDaysOf((await get(ref(db, BDAY_LIST))).val(), this.day), names = await Promise.all(rows.map((r) => this.w.nickNow(r.uid)));
      return rows.flatMap((r, i) => { const n = names[i]; return n ? [{ ...r, n }] : []; });
    } catch { return null; }
  }

  // ---- 서버 도우미에 청하는 것 (돌려주는 값: 'ok' 또는 까닭) ----
  async register(md: string, show = false): Promise<string> {
    const r = await callServer<{ open: boolean; show?: boolean }>('bdaySet', show ? { md, show } : { md });
    if (!r.ok) return r.code;
    this.w.toast(r.open ? '🎂 생일 축하해요! 광장에 케이크가 놓였어요.' : `🎂 생일을 등록했어요. ${mdText(md)}에 광장에 케이크가 놓여요.`);
    if (show && !r.show) this.w.toast('생일 공개는 켜지 못했어요. 한 번 더 눌러 주세요.', true);
    return 'ok';
  }
  async setShow(on: boolean): Promise<string> { const r = await callServer('bdayShow', { on }); return r.ok ? 'ok' : r.code; }
  async wish(to: string, t: string): Promise<string> { const r = await callServer('bdayWish', { to, t }); return r.ok ? 'ok' : r.code; }
  async blow(): Promise<string> { const r = await callServer('bdayBlow'); return r.ok ? 'ok' : r.code; }
  async drop(to: string, w: string): Promise<string> { const r = await callServer('bdayDrop', { to, w }); return r.ok ? 'ok' : r.code; }
}
