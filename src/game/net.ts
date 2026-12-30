import type { TossMsg } from '../shared/types';
import type { UserProfile as _UP } from '../shared/types';
import {
  ref, set, update, get, remove, onValue, onChildAdded, onChildChanged, onChildRemoved, onDisconnect, push, serverTimestamp, increment,
} from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow, mergeConfig, syncServerTime, forgetAllOwn } from '../firebase/db';
import { STEP_MS, HEARTBEAT_MS, STALE_MS, AFK_AFTER_MS, CLIENT_VERSION, HOOK_SLIDE_MS, LEAVE_NOTICE_MS } from '../shared/config';
import type { Dir, PlayerState, PushEvent, PullEvent, TpEvent } from '../shared/types';
import { dayKey } from '../shared/util';
import { kickFlight, kickUpdate, kickLanded, kickEmoteMatches, kickDashSlide, kickSlide, inWaveReach, waveDir, waveFlight, KICK_EMOTE, KICK_BIND_MS, KICK_LAND_WAIT_MS, KICK_WAVE_WAIT_MS, type KickCue, type Flight, type FlyTile } from '../shared/flyingkick';
import { poseForEmote } from './render';
import { BELL_EMOTE } from './bell';
import { inFront, dirVec } from './area';
import type { WorldCtx, RemotePlayer } from './state';
import { MAIN_MAP_ID, occupancyKey, playerMapId } from '../shared/maps';
import { lastPosOf, mapSwitchUpdate } from './portal';
import { snowActive } from '../shared/snowpenalty';
import { petSeen, seePlayer, BLOW_FRESH_MS } from '../shared/petseen';
import { PET_HURT_MS } from '../shared/pettrait';
import { batGuardField, ANON, type BatKind, cleanPetName, CUSTOM_TITLE_ID, cleanTitleName } from '../shared/shop';
import { FISH_TITLE_ID, shownStage } from '../shared/fishtitle';
import { toneIndex } from '../shared/voice';
import type { TvShare } from '../shared/youtube';

import { sfx, sfxAt, type Sfx } from './audio';
import { stealthOn } from './prefs';
// 남의 동작(이모트)에 붙는 소리: 밀치기·잠자리채·말랑이·삽질(도끼질)·끌기
const EMOTE_SFX: Record<number, Sfx> = { 10: 'push', 11: 'swing', 12: 'toss', 13: 'chop', 14: 'pull', 16: 'push' };

// 착용 중인 꾸미기를 presence 에 싣는다 (짧은 키). 규칙이 "가진 것만" 허용하므로 보유 목록에 없는 건 뺀다 (어긋난 데이터로 입장이 막히지 않게)
// pl: 데리고 있는 펫의 누적 먹이 (지갑 px 값. 규칙이 지갑과 대조). 펫이 없으면 싣지 않는다
function cosmetics(p: _UP, petXp: (id: string) => number): Pick<PlayerState, 'h' | 'hp' | 'wg' | 'bl' | 'nc' | 'fx' | 'tt' | 'ttn' | 'tl' | 'bb' | 'vo' | 'vt' | 'pt' | 'pl' | 'pa' | 'ta' | 'ph' | 'pg' | 'pn'> {
  const own = p.own || {};
  const has = (id?: string | null) => (id && own[id] ? id : null);
  const pt = has(p.eq?.pt);
  return { h: has(p.eq?.h), hp: has(p.eq?.hp), wg: has(p.eq?.wg), bl: has(p.eq?.bl), nc: has(p.eq?.nc), fx: has(p.eq?.fx), tt: has(p.eq?.tt), ttn: (has(p.eq?.tt) === CUSTOM_TITLE_ID && cleanTitleName(p.eq?.ttn)) || null, tl: has(p.eq?.tt) === FISH_TITLE_ID ? shownStage(p.ftt) : null, bb: has(p.eq?.bb), ...voiceMarks(has(p.eq?.vo), p.vt), pt, ...(pt && petXp(pt) > 0 ? { pl: petXp(pt) } : {}), pa: p.eq?.pa && own.pusharmor ? true : null, ta: p.eq?.ta && own.tossarmor ? true : null,
    ph: pt ? has(p.eq?.ph) : null, pg: pt ? has(p.eq?.pg) : null, pn: (pt && cleanPetName(p.eq?.pns?.[pt])) || null }; // 펫 모자·안경·이름 (2026-11-20): 펫을 데리고 있을 때만
}

// 목소리 팩과 그 안에서 고른 목소리 (2026-12-23). 첫 목소리(0번)면 번호를 싣지 않는다
function voiceMarks(pack: string | null, picked?: Record<string, number> | null): { vo: string | null; vt: number | null } {
  return { vo: pack, vt: (pack && toneIndex(pack, picked?.[pack])) || null };
}

// 쓰기가 받아들여졌나 (거부·끊김이면 false)
const sent = (p: Promise<void>): Promise<boolean> => p.then(() => true, () => false);

export class Net {
  private unsubs: (() => void)[] = [];
  private leaveLogKey: string | null = null;
  private lastDirWrite = 0;
  private lastPosSave = 0;
  private joinTs = 0;
  private hbTimer = 0;
  private sweepTimer = 0;
  private reclaimTimer = 0;
  private leaving = false;
  private afk = false;      // 탭이 AFK_AFTER_MS 넘게 뒤에 있어 💤 를 켠 상태
  private afkTimer = 0;
  // 복귀 직후 재동기화 창(2026-11-09): 폰에서 다른 앱에 갔다 오면 연결이 끊겨 있던 동안의 변화가 한꺼번에 들어온다. 그 동안(그리고 뒤쪽에 있는 동안)은
  // 유령 정리와 입퇴장 알림을 멈춘다. 안 그러면 옛 하트비트를 보고 모두를 퇴장 처리했다가 서버가 거부해 다시 입장한 것처럼 보였다
  private quietUntil = 0;   // performance.now 기준. 0 이면 창이 아님
  private relinkUntil = 0;  // 끊겼다 다시 붙은 직후 (performance.now 기준): 그동안 드나든 사람이 한꺼번에 온다
  // 하트비트가 이 시간 넘게 없으면 접속 끊긴 것으로 본다 (규칙의 120초와 같아야 함). 테스트에서 줄일 수 있게 필드로 둠
  staleMs = STALE_MS;

  constructor(private w: WorldCtx) {}

  private playerRef() { return ref(db, `players/${this.w.uid}`); }
  // 지금 맵에서의 내 자리 키
  private occKey(x: number, y: number) { return occupancyKey(this.w.mapId, x, y); }
  private mapField(): Pick<PlayerState, 'm'> { return this.w.mapId === MAIN_MAP_ID ? {} : { m: this.w.mapId }; }
  // 내기 신청을 받지 않는다는 표시 (DuelMgr 가 켜고 끈다. 재등록 때도 다시 싣는다)
  private noDuel = false;
  setNoDuel(on: boolean): void { this.noDuel = on; set(ref(db, `players/${this.w.uid}/nd`), on ? true : null).catch(() => {}); }
  // 낚시 내기 중이라는 표시 (DuelMgr 가 켜고 끈다. 값은 내기가 끝나는 서버 시각. 재등록 때도 다시 싣는다)
  private fishDuelUntil = 0;
  setFishDuel(until: number): void { this.fishDuelUntil = until; set(ref(db, `players/${this.w.uid}/fd`), until > 0 ? until : null).catch(() => {}); }
  private duelField(): Pick<PlayerState, 'nd' | 'fd'> { return { ...(this.noDuel ? { nd: true } : {}), ...(this.fishDuelUntil > serverNow() ? { fd: this.fishDuelUntil } : {}) }; }
  private guardField(): Pick<PlayerState, 'gb'> { return batGuardField(this.w.guardUntil, serverNow()); } // 빠따에 맞아 방어가 깨져 있는 동안 (눈사람 벌칙만으로는 싣지 않는다: sn 이 따로 간다)
  // 눈사람 부순 벌칙(users/{uid}/snowBrokenAt)을 presence sn 에 싣는다. 규칙이 벌칙 중에는 sn 을 저장된 시각과 같게 요구하고 빼는 것을 막는다.
  // snowAt: 알려진 저장 시각(입장 전에 알게 되면 여기 두었다가 join/reclaim 이 통째로 싣는다 — 노드가 없을 때 sn 만 따로 쓰면 유령 노드가 생긴다), snowSent: presence 에 실려 있는 값(0 = 없음)
  private snowAt = 0;
  private snowSent = 0;
  private joined = false;
  private snowField(): Pick<PlayerState, 'sn'> { return snowActive(this.snowAt, serverNow()) ? { sn: this.snowAt } : {}; }
  // 저장된 시각이 바뀌었다 (SnowPenaltyMgr 의 onChange). 입장 전이면 기억만 한다. 걸음마다 부르지 않는다
  setSnowPenalty(brokenAt: number): void {
    if (brokenAt === this.snowAt) return;
    this.snowAt = brokenAt;
    if (this.joined && !this.leaving) this.writeSnow();
  }
  // presence 의 sn 을 지금 상태에 맞춘다 (벌칙 중이면 저장 시각, 끝났으면 지움). 이미 맞으면 extra 만 쓴다. 하트비트가 extra 로 실리고, 끝난 sn 을 거두는 일도 여기서 한다 (별도 타이머 없음)
  private writeSnow(extra: Record<string, unknown> = {}): void {
    const want = snowActive(this.snowAt, serverNow()) ? this.snowAt : 0;
    const patch = want === this.snowSent ? extra : { ...extra, sn: want || null };
    if (!Object.keys(patch).length) return;
    update(this.playerRef(), patch).then(() => { if ('sn' in patch) this.snowSent = want; }).catch(() => {});
  }
  // 눈사람 벌칙 중이면 갑옷·펫 방어가 없다 (World.guardBroken 과 같은 뜻. 월드가 못 알려도 받는 쪽에서 한 번 더 막는다)
  private snowOpen(): boolean { return snowActive(this.w.snowBrokenAt, serverNow()); }
  private guardOpen(): boolean { return this.snowOpen() || this.w.guardBroken(); }
  // 서버에 올라가 있는 내 찌 (내 presence 노드의 f, "x,y"). 내 노드가 없으면(재등록 전) undefined. 낚시가 자기 상태와 견줘 어긋나면 다시 쓴다 (fishing.ts guard)
  private myF: string | null | undefined = undefined;
  seenFishing(): string | null | undefined { return this.myF; }
  private hiddenAt = '';     // 화면이 뒤로 갈 때 마지막으로 저장한 자리 (같으면 다시 쓰지 않는다)
  private pendingSteps = 0;  // 서버 답을 기다리는 걸음 수
  private changing = false;  // 맵 이동 쓰기 중 (재등록이 옛 맵 상태로 덮어쓰지 않게)
  // 지금 칸의 occ 가 내 것인가. 입장·재등록 때 자리를 못 잡았으면(남이 먼저) false: 그 칸을 지우려 하면 규칙이 쓰기를 통째로 거부한다
  private ownsOcc = false;
  get stepping(): boolean { return this.pendingSteps > 0 || this.changing; }
  get holdsTile(): boolean { return this.ownsOcc; } // 지금 서 있는 칸이 서버에서도 내 자리인가 (입장할 때 남이 먼저 잡았으면 false)

  private currentState(): PlayerState {
    const w = this.w;
    return { n: w.profile.nick, a: w.profile.avatar, x: w.me.x, y: w.me.y, d: w.me.dir, s: w.sessionId, e: w.heldEmote() ? { t: w.heldEmote(), at: serverNow(), h: 1 } : null, r: w.me.roomId, j: serverNow(), ...cosmetics(w.profile, (id) => w.wallet.petXp(id)), ...(w.wallet.shownStars > 0 ? { rs: w.wallet.shownStars } : {}), z: this.afk ? true : null, v: CLIENT_VERSION, ...this.mapField(), ...this.guardField(), ...this.snowField(), ...this.duelField(), ...this.cardField(), ...this.sproutField(), ...(this.tv ? { yt: this.tv } : {}), ...(this.tw ? { tw: this.tw } : {}), ...w.homeMarks(), ...(w.sitting() ? { si: true } : {}) };
  }

  // 월드 입장: 현재 접속자 스냅샷을 읽고 빈 타일을 잡은 뒤 presence 등록
  async join(spawnX: number, spawnY: number, dir: Dir = 0): Promise<void> {
    const w = this.w;
    forgetAllOwn(); // 다른 기기에서 하다가 이 페이지로 돌아왔을 수 있다: 외워 둔 도감의 마릿수를 버리고 다시 읽는다 (firebase/db.ts)
    this.markAway();
    if (!this.snowAt) this.snowAt = w.profile.snowBrokenAt || 0; // 입장 직전에 읽은 프로필의 저장 시각 (구독이 아직 안 왔어도 규칙이 요구하는 sn 을 싣는다)
    const st: PlayerState = {
      n: w.profile.nick, a: w.profile.avatar, x: spawnX, y: spawnY, d: dir, s: w.sessionId, e: null, r: null, j: serverNow(), ...cosmetics(w.profile, (id) => w.wallet.petXp(id)), v: CLIENT_VERSION, ...this.mapField(), ...this.guardField(), ...this.snowField(), ...this.duelField(), ...this.cardField(), ...this.sproutField(),
      ...(this.afk ? { z: true } : {}),
      ...(w.sitting() ? { si: true } : {}), // 앉아 있던 사람은 앉은 채로 들어온다 (world.start 가 마지막 자리의 의자에 앉혀 둔다)
    };
    await onDisconnect(this.playerRef()).remove();
    // 자리(occ)와 presence 를 한 번에 올린다. 자리는 규칙이 지킨다(비었거나, 내 것이거나, 적힌 사람이 거기 없을 때만). 방금 누가 그 자리를 잡아 거부되면 자리 없이 들어가고 다음 걸음에서 잡는다
    const node = { ...st, hb: serverTimestamp() };
    try { await update(ref(db), { [`occ/${this.occKey(spawnX, spawnY)}`]: w.uid, [`players/${w.uid}`]: node }); this.ownsOcc = true; }
    catch { await set(this.playerRef(), node); this.ownsOcc = false; }
    this.snowSent = st.sn || 0;
    this.joined = true;
    this.writeSnow(); // 노드를 쓰는 동안 저장 시각이 바뀌었으면 맞춘다
    await set(ref(db, `sessions/${w.uid}`), w.sessionId);
    // 입퇴장 로그 (퇴장 로그는 onDisconnect 로 예약)
    const joinLog = push(ref(db, 'logs/conn'));
    await set(joinLog, { u: w.uid, n: w.profile.nick, type: 'join', ts: serverTimestamp() });
    const leaveLog = push(ref(db, 'logs/conn'));
    this.leaveLogKey = leaveLog.key;
    await onDisconnect(leaveLog).set({ u: w.uid, n: w.profile.nick, type: 'leave', ts: serverTimestamp() });
    await update(ref(db, `users/${w.uid}`), { lastLoginAt: serverTimestamp() });
    this.stat('joins');
    this.joinTs = serverNow();
    this.subscribe();
    // presence 하트비트 + 유령 정리. onDisconnect 는 브라우저 강제 종료/모바일 절전/네트워크 단절 때 늦거나 안 올 수 있다
    this.hbTimer = window.setInterval(() => this.heartbeat(), HEARTBEAT_MS);
    this.sweepTimer = window.setInterval(() => this.sweepStale(), 30000);
    window.setTimeout(() => this.sweepStale(), 3000);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.onVisibility(); // 뒤쪽 탭에서 (자동 새로고침 등으로) 들어온 경우에도 자리 비움 타이머가 돌게
  }

  // 탭이 뒤로 가면 1분 뒤 자리 비움(💤)을 켜고, 돌아오면 끈다. 뒤쪽 탭도 접속은 유지된다(자동 낚시가 돌아야 하므로)
  private onVisibility = (): void => {
    if (this.leaving) return;
    const zRef = ref(db, `players/${this.w.uid}/z`);
    if (document.visibilityState === 'visible') {
      clearTimeout(this.afkTimer); this.afkTimer = 0;
      this.beginQuiet();
      if (this.afk) { this.afk = false; set(zRef, null).catch(() => {}); }
      this.heartbeat();
    } else {
      this.flushStats();
      // 화면이 뒤로 갔다: 지금 자리·방향을 적어 둔다 (2026-11-18). 폰은 뒤에 있는 페이지를 멈추거나 아예 닫아 버리는데, 다시 열렸을 때 같은 자리에서 이어 하게.
      // 평소 저장은 걸음에 묶여 있어(15초에 한 번) 물가에 서서 낚던 자리가 빠져 있을 수 있다. 자리가 그대로면 다시 쓰지 않는다
      const w = this.w, at = `${w.mapId}|${w.me.x}|${w.me.y}|${w.me.dir}`;
      if (this.joined && at !== this.hiddenAt) { this.hiddenAt = at; void this.savePos(); }
      if (this.afk || this.afkTimer) return;
      this.afkTimer = window.setTimeout(() => {
        this.afkTimer = 0;
        if (this.leaving || document.visibilityState === 'visible') return;
        this.afk = true; set(zRef, true).catch(() => {});
      }, AFK_AFTER_MS);
    }
  };

  // 접속 표시를 통째로 쓰기 직전 (입장·재등록): 창을 안 보는 채로 붙는 것이면 1분을 기다리지 않고 처음부터 💤 로 싣는다 (2026-12-23).
  // PC 절전·폰 화면 끔으로 끊겼다가 잠깐 깨어나 저절로 다시 붙을 때, 뒤에 있던 창이 스스로 새로고침했을 때가 그렇다. 남의 화면은 이것을 보고 입장을 알리지 않는다 (noteJoined)
  private markAway(): void {
    if (document.visibilityState === 'visible') return;
    clearTimeout(this.afkTimer); this.afkTimer = 0;
    this.afk = true;
  }

  private heartbeat(): void {
    if (this.leaving) return;
    this.writeSnow({ hb: serverTimestamp() });
  }

  // 복귀 직후: players 를 서버에서 한 번 읽어 재동기화가 끝난 뒤 1.5초까지(최대 15초) 조용히 한다
  private beginQuiet(): void {
    const start = performance.now();
    this.quietUntil = start + 15000;
    const done = () => { this.quietUntil = Math.min(this.quietUntil, performance.now() + 1500); };
    get(ref(db, 'players')).then(done, done);
  }
  // 뒤쪽 탭이거나 복귀 직후 재동기화 창이면 true: 유령 정리·입퇴장 알림을 보류
  private quiet(): boolean { return document.visibilityState !== 'visible' || performance.now() < this.quietUntil; }
  // 입·퇴장을 채팅창에 적지 않을 때. 몰컴 모드는 뒤쪽에 있어도 적는다 (2026-12-28 건의): 게임 창이 다른 창에 완전히 가려지면 브라우저가 뒤쪽 탭이라고 알려 주는데,
  // 몰컴 모드는 그렇게 두고 가끔 들여다보는 것이라 그동안의 입·퇴장이 통째로 빠져 있었다. PC 는 가려져 있어도 소식이 제때 온다. 절전에서 깨어나 다시 붙은 직후만 거른다
  private mute(): boolean { return stealthOn() ? performance.now() < this.relinkUntil : this.quiet(); }

  // 하트비트가 끊긴 캐릭터를 화면과 DB에서 제거. 누구나 시도할 수 있고, 규칙이 stale 여부를 서버 시각으로 다시 검증한다
  private sweepStale(): void {
    if (this.leaving || this.quiet()) return; // 뒤쪽 탭·복귀 직후에는 내 캐시가 옛것이라 판단하지 않는다
    const w = this.w;
    const now = serverNow();
    for (const rp of [...w.players.values()]) {
      // hb 가 없는 노드는 하트비트 도입 전 클라이언트가 쓴 것: 살아 있을 수 있으니 입장 후 12시간이 지난 경우에만 정리
      const last = rp.st.hb ?? rp.st.j ?? 0;
      const limit = rp.st.hb ? this.staleMs : 12 * 3600 * 1000;
      if (now - last <= limit) continue;
      w.players.delete(rp.uid);
      w.events.emit('players');
      this.noteLeft(rp.uid, rp.st.n);
      update(ref(db), { [`players/${rp.uid}`]: null }).catch(() => {});
      this.clearOccOf(rp);
    }
  }

  // 나간 사람의 점유 타일을 서버 값이 그 사람일 때만 비운다 (occ 에는 onDisconnect 가 없어 강제 종료 시 남는다).
  // 트랜잭션은 로컬 캐시가 비어 있으면 서버에 묻지 않고 중단되므로 get 후 remove 로 처리
  private clearOccOf(rp: RemotePlayer): void {
    const occRef = ref(db, `occ/${occupancyKey(playerMapId(rp.st), rp.toX, rp.toY)}`);
    get(occRef).then((s) => { if (s.val() === rp.uid) return remove(occRef); }).catch(() => {});
  }

  private notice(text: string): void {
    if (this.mute()) return; // 뒤쪽에 있는 동안·복귀 직후의 입퇴장 알림은 버린다 (돌아왔을 때 쏟아지지 않게)
    this.w.events.emit('log', { channel: 'notice', from: '', text, ts: serverNow() });
  }
  // 잠깐 끊겼다 돌아온 사람의 입퇴장 알림은 숨긴다 (2026-11-20 건의). 폰은 다른 앱에 갔다 올 때마다, PC 도 절전·연결 끊김 때마다 접속 표시가 지워졌다 다시 써져서
  // 그때마다 "퇴장/입장"이 채팅에 떴다. 퇴장 알림은 LEAVE_NOTICE_MS 뒤에 띄우고, 그 안에 돌아오면 퇴장도 입장도 알리지 않는다. 접속 수와 목록은 바로 바뀐다
  private gone = new Map<string, number>(); // 나간 사람 uid → 퇴장 알림 타이머
  // 자리를 비운 채(💤) 붙은 사람은 본인이 없는 것이라 입장을 알리지 않고 여기 적어 둔다 (2026-12-23, 저장소 주인 요청). 정말 돌아와 💤 가 꺼지는 순간에 알린다.
  // 그 전에 다시 끊기면 퇴장도 알리지 않는다 (안 그러면 절전 중에 붙었다 끊길 때마다 퇴장만 되풀이된다)
  private unseen = new Set<string>();
  private noteLeft(uid: string, nick: string): void {
    clearTimeout(this.gone.get(uid));
    if (this.unseen.delete(uid) || this.mute()) { this.gone.delete(uid); return; }
    this.gone.set(uid, window.setTimeout(() => { this.gone.delete(uid); this.notice(`${nick} 님이 퇴장했습니다.`); }, LEAVE_NOTICE_MS));
  }
  private noteJoined(uid: string, nick: string, away: boolean): void {
    const t = this.gone.get(uid);
    if (t !== undefined) { clearTimeout(t); this.gone.delete(uid); return; } // 방금 나갔던 사람이 돌아왔다: 둘 다 알리지 않는다
    if (away) { this.unseen.add(uid); return; }
    this.notice(`${nick} 님이 입장했습니다.`);
  }

  // 내 presence 노드가 사라졌으면(다른 클라이언트의 유령 정리 등) 잠시 뒤 다시 등록
  private reclaim(): void {
    if (this.leaving || this.reclaimTimer) return;
    this.reclaimTimer = window.setTimeout(async () => {
      this.reclaimTimer = 0;
      if (this.leaving) return;
      if (this.changing) { this.reclaim(); return; } // 맵 이동 쓰기가 끝난 뒤에 새 맵 상태로
      const w = this.w;
      try {
        await onDisconnect(this.playerRef()).remove();
        if (this.changing) { this.reclaim(); return; }
        this.markAway();
        const cur = this.currentState();
        const node = { ...cur, hb: serverTimestamp() };
        try { await update(ref(db), { [`occ/${this.occKey(w.me.x, w.me.y)}`]: w.uid, [`players/${w.uid}`]: node }); this.ownsOcc = true; this.snowSent = cur.sn || 0; }
        catch { await set(this.playerRef(), node); this.ownsOcc = false; this.snowSent = cur.sn || 0; await w.teleportTo(w.me.x, w.me.y); } // 내 자리를 그새 다른 사람이 잡았다: 옆 빈 칸으로
      } catch { /* 다음 정리 주기에 다시 시도됨 */ }
    }, 1500);
  }

  private subscribe(): void {
    const w = this.w;
    const playersRef = ref(db, 'players');
    const apply = (uid: string, st: PlayerState) => {
      if (uid === w.uid) { this.myF = st?.f ? `${st.f.x},${st.f.y}` : null; return; }
      if (!st || typeof st.x !== 'number' || typeof st.n !== 'string') return; // 나간 사람에게 날아간 밀치기·말랑이가 만든 반쪽 노드는 무시 (정리는 sweepStale 이)
      let rp = w.players.get(uid);
      const now = performance.now();
      if (!rp) {
        rp = { uid, st, x: st.x, y: st.y, fromX: st.x, fromY: st.y, toX: st.x, toY: st.y, prevX: st.x, prevY: st.y, moveStart: 0, moveDur: STEP_MS, lastMoveAt: 0, fishAt: 0, pose: 'none', poseAt: 0, emoteId: 0, bubble: null, pushAt: -1, pushDir: 0, hitAt: -1e9, blockAt: -1e9, pet: petSeen() };
        if (st.e?.h) { rp.pose = poseForEmote(st.e.t); rp.poseAt = now; rp.emoteId = st.e.t; } // 내가 들어오기 전부터 이어지고 있던 이모트
        w.players.set(uid, rp);
      } else {
        const prev = rp.st, from: [number, number] = [rp.toX, rp.toY];
        // 남의 하트비트는 서버가 방금 찍은 시각이다: 내 서버 시각 어림이 어긋났는지 견줘 본다 (shared/clock.ts. 기기 시계가 튀는 PC 에서 방어 깨짐 표시가 안 뜨던 일)
        if (typeof st.hb === 'number' && st.hb > (prev.hb || 0)) syncServerTime(st.hb);
        if (playerMapId(prev) !== playerMapId(st)) {
          // 다른 맵으로 옮겼다: 보간·펫 자리·말풍선·동작을 옛 맵에서 끌고 오지 않는다
          Object.assign(rp, { x: st.x, y: st.y, fromX: st.x, fromY: st.y, toX: st.x, toY: st.y, prevX: st.x, prevY: st.y, moveStart: 0, lastMoveAt: 0, fishAt: 0, pose: 'none', poseAt: 0, emoteId: 0, bubble: null, pushAt: -1 });
        } else if (st.x !== rp.toX || st.y !== rp.toY) {
          const dist = Math.abs(st.x - rp.toX) + Math.abs(st.y - rp.toY);
          rp.prevX = rp.toX; rp.prevY = rp.toY; // 떠난 칸 (펫이 따라올 자리)
          const slide = dist > 1 ? this.kickSlideMs(uid, st, rp.toX, rp.toY) : 0;
          if (slide) { rp.fromX = rp.x; rp.fromY = rp.y; rp.moveStart = now; rp.moveDur = slide; } // 날라차기로 달려온 사람·날아간 사람만: 받은 쪽(자기 화면)과 같은 속도로 미끄러진다. 다른 여러 칸 이동은 그대로 건너뛴다
          else if (dist > 1) { rp.x = st.x; rp.y = st.y; rp.fromX = st.x; rp.fromY = st.y; }
          else {
            rp.fromX = rp.x; rp.fromY = rp.y; rp.moveStart = now;
            // 상대가 달리면 위치 갱신 간격이 짧다: 그 간격으로 보간해 실제 속도를 따라간다
            const since = rp.lastMoveAt ? now - rp.lastMoveAt : STEP_MS;
            rp.moveDur = Math.max(STEP_MS / 2, Math.min(STEP_MS, since));
          }
          rp.lastMoveAt = now;
          rp.toX = st.x; rp.toY = st.y;
        }
        if (playerMapId(prev) === playerMapId(st)) seePlayer(rp.pet ??= petSeen(), prev, st, from, { now, server: serverNow(), fishAt: rp.fishAt, slide: rp.moveStart === now ? rp.moveDur : 0 }); // 그 사람의 펫이 반응할 일 (밀림 · 막음 · 낚음)
        if (st.bk && st.bk.t !== prev.bk?.t && serverNow() - st.bk.t < BLOW_FRESH_MS && w.onMyMap(st)) w.petBlocked(st.bk.u, now);
        if (st.e && (!prev.e || st.e.at !== prev.e.at) && (st.e.h || serverNow() - st.e.at < 4000)) { // h: 이어지는 이모트는 오래전에 시작한 것이라도 보인다
          rp.pose = poseForEmote(st.e.t); rp.poseAt = now; rp.emoteId = st.e.t;
          const snd = EMOTE_SFX[st.e.t]; if (snd && w.onMyMap(st) && !w.ghostHidden(uid)) sfxAt(snd, Math.abs(st.x - w.me.x) + Math.abs(st.y - w.me.y)); // 가까이서 난 남의 동작은 작게 들린다. 안 보이는 유령의 것은 빼고 (소리로 신호를 보낼 수 있다. 2026-12-30)
          if (st.e.t === BELL_EMOTE && w.onMyMap(st)) w.bellHeard(uid, st.x, st.y);
        }
        if (st.f && (!prev.f || prev.f.x !== st.f.x || prev.f.y !== st.f.y)) rp.fishAt = now; // 찌 던지는 동작 재생용
        if (st.toss && (!prev.toss || st.toss.t !== prev.toss.t) && serverNow() - st.toss.t < 5000 && w.onMyMap(st) && !w.ghostHidden(st.toss.f)) w.events.emit('toss', uid, st.toss); // 말랑이가 날아간다 (내 맵에서만. 안 보이는 유령이 던진 것은 빼고)
        rp.st = st;
      }
      w.events.emit('players');
    };
    this.unsubs.push(onChildAdded(playersRef, (s) => {
      const st = s.val() as PlayerState;
      apply(s.key!, st);
      // 내가 들어온 뒤에 입장한 사람만 알림 (초기 스냅샷 제외)
      if (s.key !== w.uid && st.j && st.j > this.joinTs - 1000) this.noteJoined(s.key!, st.n, !!st.z);
    }));
    this.unsubs.push(onChildChanged(playersRef, (s) => {
      const st = s.val() as PlayerState;
      apply(s.key!, st);
      if (!st.z && this.unseen.delete(s.key!)) this.noteJoined(s.key!, st.n, false); // 자리를 비운 채 붙어 있던 사람이 정말 돌아왔다
    }));
    this.unsubs.push(onChildRemoved(playersRef, (s) => {
      const uid = s.key!;
      if (uid === w.uid) { this.myF = undefined; this.reclaim(); return; }
      const rp = w.players.get(uid);
      if (!rp) return;
      w.players.delete(uid);
      w.events.emit('players');
      this.noteLeft(uid, rp.st.n);
      this.clearOccOf(rp);
    }));
    let linked = true;
    this.unsubs.push(onValue(ref(db, '.info/connected'), (s) => { const on = s.val() === true; if (on && !linked) this.relinkUntil = performance.now() + 5000; linked = on; }));
    // 동일 계정 중복 로그인 감지
    this.unsubs.push(onValue(ref(db, `sessions/${w.uid}`), (s) => {
      const v = s.val();
      if (v && v !== w.sessionId) w.forceLogout('다른 곳에서 로그인되어 연결이 끊어졌습니다.', true);
    }));
    this.unsubs.push(onValue(ref(db, `kicks/${w.uid}`), (s) => {
      const v = s.val() as { ts: number; reason?: string } | null;
      if (v && v.ts > this.joinTs - 5000) w.forceLogout('관리자에 의해 강퇴되었습니다.' + (v.reason ? ` (${v.reason})` : ''));
    }));
    this.unsubs.push(onValue(ref(db, `bans/${w.uid}`), (s) => {
      if (s.exists()) w.forceLogout('접속이 차단된 계정입니다.');
    }));
    this.unsubs.push(onValue(ref(db, 'config'), (s) => {
      const c = mergeConfig(s.val());
      w.config = c;
      w.events.emit('config', c);
      if (c.maintenance.on && !w.isAdmin) w.forceLogout(c.maintenance.message || '서버 점검 중입니다.');
      else if ((c.minVersion || 0) > CLIENT_VERSION) w.reloadForUpdate(c.minVersion || 0); // 옛 클라이언트는 새 규칙·형식을 못 쓰므로 스스로 새로고침
    }));
    // 밀치기 당함
    // 나에게 날아온 말랑이: 보고 나서 지운다 (push 와 같은 방식)
    this.unsubs.push(onValue(ref(db, `players/${w.uid}/toss`), (s) => {
      if (!s.exists()) return;
      const m = s.val() as TossMsg;
      remove(ref(db, `players/${w.uid}/toss`)).catch(() => {});
      syncServerTime(m.t); // 서버가 찍은 시각: 내 어림이 앞서 있으면 아래에서 "오래된 것"으로 잘못 버린다
      const thrower = w.players.get(m.f);
      if (serverNow() - m.t < 5000 && thrower && w.onMyMap(thrower.st)) w.events.emit('toss', w.uid, m); // 다른 맵에서 날아온 건 무시
    }));
    this.unsubs.push(onValue(ref(db, `players/${w.uid}/push`), (s) => {
      const p = s.val() as PushEvent | null;
      if (!p) return;
      remove(ref(db, `players/${w.uid}/push`)).catch(() => {});
      syncServerTime(p.t);
      if (serverNow() - p.t > 4000) return;
      if (w.me.roomId) return; // 카지노 안에 앉아 있는 동안은 아무도 못 건드린다 (2026-11-12. 빠따도 안 통한다)
      if (w.duelSafe()) return; // 낚시 내기 중: 밀치기·날라차기도 빠따도 안 통한다 (2026-12-07)
      if (w.homeSafe()) return; // 벽돌집 안: 밀치기가 안 통한다 (2026-11-17)
      const pusher = w.players.get(p.f);
      if (!pusher || !w.onMyMap(pusher.st)) return;
      const rx = Math.round(w.me.x - pusher.toX), ry = Math.round(w.me.y - pusher.toY);
      if (Math.abs(p.dx) + Math.abs(p.dy) !== 1) return;
      if (p.k === 1) { this.kickLands(p, performance.now()); return; } // 날라차기: 쓴 사람이 달려와 바로 옆에 선 뒤에 맞는다
      if (p.k === 2) { if (typeof p.p === 'string') this.kickWave(p, performance.now()); return; } // 날라차기 충격파: 맞은 사람이 정말 날아간 뒤에 밀린다
      if (p.n === 2) {
        // 장풍: 미는 사람의 앞 4칸 × 옆 4칸 안에 내가 있어야 한다 (방향은 그 사람이 보는 쪽). 💨 효과는 막혀도 그린다
        if (!inFront(rx, ry, p.dx, p.dy)) return;
        w.events.emit('wave', pusher.toX, pusher.toY, w.me.x, w.me.y);
      } else if (Math.abs(rx) + Math.abs(ry) !== 1 || rx !== p.dx || ry !== p.dy) return; // 보통 밀치기: 바로 옆에서 나를 보고 있어야 함
      // 빠따(b=1): 방어를 깨고 그대로 민다. 이미 깨져 있는 동안에도 방어가 없다 (2026-11-11)
      const who = p.b === 2 ? ANON : pusher.st.n; // 어둠의 빠따(b=2): 누가 쳤는지 알리지 않는다. 아래 안내에도 이름 대신 이것을 쓴다
      if ((p.b === 1 || p.b === 2) && !this.snowOpen() && (w.profile.eq?.pa || w.petGuard())) w.breakGuard(who, p.b === 2); // 눈사람 벌칙 중이면 빠따가 와도 60초 방어 깨짐을 새로 걸지 않는다
      const open = this.guardOpen();
      // 철벽 갑옷: 안 밀린다 (🛡 표시만)
      if (!open && w.profile.eq?.pa) { w.me.blockAt = performance.now(); sfx('block'); w.toast(`🛡 철벽 갑옷이 ${who} 의 밀치기를 막았다.`); return; }
      if (!open && w.petGuard()) {
        // 펫 방어 (Lv8): 안 밀리고, 보통 밀치기는 80% 로 되받아친다 — 민 사람에게 반대 방향 밀치기를 쓴다 (그쪽에서 보면 내가 바로 옆에서 보고 민 것과 같은 모양이라 그대로 검증을 통과). 되받은 것(r)은 다시 되받지 않는다
        w.me.blockAt = performance.now(); sfx('block');
        if (p.n !== 2 && !p.r && w.petReflect()) { this.pushReflect(p.f, -p.dx, -p.dy); w.toast(`🛡 펫이 ${who} 의 밀치기를 되받아쳤다!`); }
        else w.toast(`🛡 펫이 ${who} 의 밀치기를 막았다.`);
        return;
      }
      w.settleIfStalled(); // 뒤쪽 탭이라 화면 갱신이 멈춰 있으면 이전 걸음부터 마무리 (안 그러면 moving 이 풀리지 않아 계속 못 민다)
      if (w.me.locked || w.me.moving) return;
      const nx = w.me.x + p.dx, ny = w.me.y + p.dy;
      const seat = w.canSeat(nx, ny); // 밀리는 쪽 옆 칸이 빈 의자면 거기 앉는다 (2026-12-22, v104)
      if (!seat && !w.canStep(nx, ny, true)) return;
      const pdir: Dir = p.dx === 1 ? 2 : p.dx === -1 ? 1 : p.dy === 1 ? 0 : 3;
      w.me.pushAt = performance.now(); w.me.pushDir = pdir;
      w.me.pushMore = p.n === 2 && !seat ? { dx: p.dx, dy: p.dy, dir: pdir } : null; // 장풍: 도착하면 한 칸 더 (world.afterStep). 의자에 앉았으면 거기서 멈춘다
      if (seat) w.seatBy(nx, ny, pdir, STEP_MS); else w.startStep(nx, ny, pdir);
      sfx('push');
      w.stunAfter(STEP_MS * (w.me.pushMore ? 2 : 1)); // 밀린 사람은 도착 뒤 잠깐 스턴
    }));
    // 끌기 당함: 끄는 사람이 비운 자리(보통 끌기) 또는 끄는 사람의 바로 앞 칸(갈고리)으로 당겨진다
    this.unsubs.push(onValue(ref(db, `players/${w.uid}/pull`), (s) => {
      const p = s.val() as PullEvent | null;
      if (!p) return;
      remove(ref(db, `players/${w.uid}/pull`)).catch(() => {});
      syncServerTime(p.t);
      if (serverNow() - p.t > 4000 || typeof p.x !== 'number' || typeof p.y !== 'number') return;
      if (w.me.roomId) return; // 카지노 안: 끌기·갈고리도 안 통한다
      if (w.duelSafe()) return; // 낚시 내기 중: 끌기·갈고리도 안 통한다
      if (w.homeSafe()) return; // 벽돌집 안: 끌기도 안 통한다
      const puller = w.players.get(p.f);
      if (!puller || !w.onMyMap(puller.st)) return;
      const me = w.me;
      if (p.k === 'hook') {
        // 갈고리: 목적지는 끄는 사람의 바로 앞 칸이고, 나는 그 사람의 앞 4칸 × 옆 4칸 안에 있어야 한다
        const [dx, dy] = dirVec(puller.st.d ?? 0);
        if (p.x !== puller.toX + dx || p.y !== puller.toY + dy) return;
        if (!inFront(me.x - puller.toX, me.y - puller.toY, dx, dy)) return;
        w.events.emit('hook', puller.toX, puller.toY, me.x, me.y);
      } else {
        // 보통 끌기: 목적지는 내 옆 칸이고, 끄는 사람은 거기서 한 칸 물러난 자리에 있어야 한다
        if (Math.abs(me.x - p.x) + Math.abs(me.y - p.y) !== 1) return;
        if (Math.abs(puller.toX - p.x) + Math.abs(puller.toY - p.y) !== 1) return;
      }
      const who = p.b === 2 ? ANON : puller.st.n; // 어둠의 빠따: 이름을 알리지 않는다
      if ((p.b === 1 || p.b === 2) && !this.snowOpen() && (w.profile.eq?.pa || w.petGuard())) w.breakGuard(who, p.b === 2); // 빠따: 방어를 깨고 그대로 끈다
      const open = this.guardOpen();
      if (!open && w.profile.eq?.pa) { me.blockAt = performance.now(); sfx('block'); w.toast(`🛡 철벽 갑옷이 ${who} 의 끌기를 막았다.`); return; }
      if (!open && w.petGuard()) { me.blockAt = performance.now(); sfx('block'); w.toast(`🛡 펫이 ${who} 의 끌기를 막았다.`); return; }
      w.settleIfStalled();
      if (me.locked || me.moving) return;
      const seat = w.canSeat(p.x, p.y); // 끌려가는 칸이 빈 의자면 거기 앉는다 (2026-12-22, v104)
      if (!seat && !w.canStep(p.x, p.y, true)) return;
      const mx = p.x - me.x, my = p.y - me.y;
      const pdir: Dir = Math.abs(mx) >= Math.abs(my) ? (mx > 0 ? 2 : 1) : (my > 0 ? 0 : 3);
      const dist = Math.abs(mx) + Math.abs(my);
      const dur = dist > 1 ? HOOK_SLIDE_MS * dist : STEP_MS;
      me.pushAt = performance.now(); me.pushDir = pdir; me.pushMore = null;
      if (seat) w.seatBy(p.x, p.y, pdir, dur); else w.startStep(p.x, p.y, pdir, { dur });
      sfx('pull');
      w.stunAfter(dur);
    }));
    // 관리자가 나를 광장으로 보냈다
    this.unsubs.push(onValue(ref(db, `players/${w.uid}/tp`), (s) => {
      const p = s.val() as TpEvent | null;
      if (!p) return;
      remove(ref(db, `players/${w.uid}/tp`)).catch(() => {});
      if (serverNow() - p.t > 10000 || typeof p.x !== 'number' || typeof p.y !== 'number' || w.me.locked) return;
      const admin = w.players.get(p.f);
      if (!admin || !w.onMyMap(admin.st)) return; // 지금은 같은 맵 안에서만 보낸다 (좌표가 그 맵 기준)
      w.leaveForTeleport();
      void w.teleportTo(p.x, p.y).then(() => w.toast('🏠 관리자가 광장으로 보냈습니다.'));
    }));
    // 프로필 변화 (닉네임/패배 횟수/보유 등)
    this.unsubs.push(onValue(ref(db, `users/${w.uid}`), (s) => {
      const v = s.val();
      if (!v) return;
      const hadTitle = w.wallet?.titleName(); // 작명 칭호에 지어 둔 글자 (2026-11-27)
      w.profile = { ...w.profile, ...v };
      // 작명 칭호는 그대로 가졌는데 글자만 없어졌다: 관리자가 지운 것이다 (Net.clearTitleName. 내가 팔 때는 보유도 같이 내려간다). 이 화면이 기억하던 글자는 위에서 같이 바뀌었다
      if (hadTitle && w.wallet.owns(CUSTOM_TITLE_ID) && !w.wallet.titleName()) w.toast('관리자가 작명 칭호의 글자를 지웠습니다. 상점에서 다시 지을 수 있어요.', true);
      w.events.emit('profile');
    }));
  }

  // 한 칸 이동: 새 자리 잡기 + 옛 자리 비우기 + 위치·방향을 쓰기 한 번에 보낸다. 그 자리에 다른 사람이 있으면 규칙(occ)이 통째로 거부하고 false.
  // 규칙이 허용하는 경우: 비었거나, 내 것이거나, 적힌 사람이 접속해 있지 않거나 실제로는 다른 칸에 있거나(남은 찌꺼기), 마피아에서 유령과 산 사람 사이.
  // 예전엔 자리 트랜잭션(리슨·쓰기·해제) 뒤에 위치를 따로 써서 한 걸음에 왕복이 5번이었다 (2026-11-10)
  async step(nx: number, ny: number, dir: Dir, ox: number, oy: number): Promise<boolean> {
    const w = this.w;
    const mapId = w.mapId;
    const upd: Record<string, unknown> = { [`occ/${this.occKey(nx, ny)}`]: w.uid, [`players/${w.uid}/x`]: nx, [`players/${w.uid}/y`]: ny, [`players/${w.uid}/d`]: dir };
    if ((ox !== nx || oy !== ny) && this.ownsOcc) upd[`occ/${this.occKey(ox, oy)}`] = null; // 남의 자리는 지우지 않는다 (규칙이 거부해 걸음이 통째로 막힌다)
    this.pendingSteps++;
    try { await update(ref(db), upd); } catch { return false; } finally { this.pendingSteps--; }
    this.ownsOcc = true;
    this.stat('moves');
    const now = Date.now();
    if (now - this.lastPosSave > 15000) { this.lastPosSave = now; update(ref(db, `users/${w.uid}`), { lastPos: lastPosOf(mapId, nx, ny, dir) }).catch(() => {}); }
    return true;
  }

  // 다른 맵으로 옮긴다: 새 자리 점유와 맵·위치를 쓰기 한 번에 (실패하면 원래 맵·자리 그대로, false).
  // 옛 자리는 내가 잡은 자리일 때만 같이 지운다 (ownsOcc. 서버에 다시 묻지 않는다)
  async changeMap(mapId: string, nx: number, ny: number, dir: Dir): Promise<boolean> {
    const w = this.w;
    if (this.stepping || this.leaving) return false;
    this.changing = true;
    try {
      try { await update(ref(db), mapSwitchUpdate(w.uid, { mapId: w.mapId, x: w.me.x, y: w.me.y, ownsOld: this.ownsOcc }, { mapId, x: nx, y: ny, d: dir })); } catch { return false; }
      this.ownsOcc = true;
      this.lastPosSave = Date.now();
      update(ref(db, `users/${w.uid}`), { lastPos: lastPosOf(mapId, nx, ny, dir) }).catch(() => {});
      return true;
    } finally { this.changing = false; }
  }

  // 지금 위치와 방향을 프로필에 저장 (자동 새로고침 직전: 같은 자리·방향으로 돌아오게)
  savePos(): Promise<void> {
    const w = this.w;
    return update(ref(db, `users/${w.uid}`), { lastPos: lastPosOf(w.mapId, w.me.x, w.me.y, w.me.dir) }).catch(() => {});
  }

  // 프로필 카드 (2026-12-14, v90. shared/card.ts): 고른 배경·테두리·표정·대표 뱃지와 업적 달성 수를 접속 표시의 cd 한 줄에 싣는다 (전부 기본이면 싣지 않는다).
  // 표시용이라 규칙이 보지 않는다. 접속 표시를 통째로 쓰는 곳(입장·재등록)이 같이 싣고, 달라졌을 때만 그 칸을 고쳐 보낸다
  private cardSent = '';
  // 🌱 처음 온 사람 (2026-12-30. shared/first.ts): 첫인사를 했거나 첫걸음을 끝냈을 때만 그 칸을 고쳐 보낸다
  private sproutSent = 0;
  private sproutField(): { nb?: number } { const nb = this.w.sprout(); this.sproutSent = nb; return nb ? { nb } : {}; }
  syncSprout(): void {
    const nb = this.w.sprout();
    if (!this.joined || nb === this.sproutSent) return;
    this.sproutSent = nb;
    set(ref(db, `players/${this.w.uid}/nb`), nb || null).catch(() => {});
  }
  private cardField(): { cd?: string } { const cd = this.w.cardNow(); this.cardSent = cd; return cd ? { cd } : {}; }
  syncCard(): void {
    const cd = this.w.cardNow();
    if (cd === this.cardSent) return;
    this.cardSent = cd;
    update(this.playerRef(), { cd: cd || null }).catch(() => {});
  }
  // 마와폰으로 따로 보는 영상 (2026-12-23. phone.ts): 같은 영상에서 멈추거나 넘기거나 배속을 바꾼 것이면 그 값만 고쳐 보낸다 (제목까지 다시 보내지 않게)
  // tw: 클럽 방송이나 다른 사람 영상을 보고 있으면 그 표시 (2026-12-28 건의: 같이 보는 사람 목록). 켜고 끌 때만 바뀐다
  private tv: TvShare | null = null;
  private tw: string | null = null;
  setTv(s: TvShare | null, tw: string | null = null): void {
    const old = this.tv, me = `players/${this.w.uid}`, at = `${me}/yt`;
    this.tv = s;
    const fields: Record<string, unknown> = s && old && s.v === old.v && s.t === old.t ? { [`${at}/at`]: s.at, [`${at}/p`]: s.p ?? null, [`${at}/r`]: s.r ?? null } : s || old ? { [at]: s } : {};
    if (tw !== this.tw) fields[`${me}/tw`] = this.tw = tw;
    if (Object.keys(fields).length) update(ref(db), fields).catch(() => {});
  }
  // 내 프로필 창에 그릴 지금의 내 겉모습 (남의 것은 접속 표시로 그린다. 내 접속 표시는 내가 받지 않는다)
  selfLook(): Pick<PlayerState, 'n' | 'a' | 'h' | 'hp' | 'wg' | 'bl' | 'nc' | 'fx' | 'tt' | 'ttn' | 'tl' | 'bb' | 'vo' | 'vt' | 'pt' | 'pl' | 'pa' | 'ta' | 'ph' | 'pg' | 'pn' | 'rs'> {
    const w = this.w;
    return { n: w.profile.nick, a: w.profile.avatar, ...cosmetics(w.profile, (id) => w.wallet.petXp(id)), rs: w.wallet.shownStars > 0 ? w.wallet.shownStars : null };
  }
  // 낚싯대 강화 성이 바뀌었다: 프로필에 보이게 presence 에 싣는다 (2026-11-20)
  setStars(n: number): void { update(this.playerRef(), { rs: n > 0 ? n : null }).catch(() => {}); }
  setDir(dir: Dir): void {
    const now = Date.now();
    if (now - this.lastDirWrite < 120) return;
    this.lastDirWrite = now;
    set(ref(db, `players/${this.w.uid}/d`), dir).catch(() => {});
  }

  // hold: 뗄 때까지 이어지는 이모트 (2026-12-22)
  emote(id: number, hold = false): void {
    set(ref(db, `players/${this.w.uid}/e`), { t: id, at: serverTimestamp(), ...(hold ? { h: 1 } : {}) }).catch(() => {});
  }
  // 방금 보낸 이모트를 이어 가기 · 끝내기 (표시 하나만 켜고 끈다: 이어지는 동안 되풀이해 보내는 것이 없다)
  holdEmote(on: boolean): void {
    set(ref(db, `players/${this.w.uid}/e/h`), on ? 1 : null).catch(() => {});
    this.stat('emotes');
  }

  // 빠따(b=1)가 붙은 타격은 지갑의 빠따를 같은 쓰기에서 줄인다 (규칙이 줄었는지 본다). n: 이번 쓰기에서 쓴 빠따 수
  // 빠따 값: 보통 빠따(b=1)는 지갑 bt, 어둠의 빠따(b=2)는 bd 를 같은 쓰기에서 줄인다 (규칙이 메시지마다 그 칸이 줄었는지 본다).
  // 어둠의 빠따는 맞은 사람에게 이름이 안 남는 대신, 관리자만 읽는 채팅 로그에 누가 누구에게 썼는지 한 줄 남긴다 (c='d'. 같은 쓰기라 요청이 늘지 않는다)
  private batCost(hits: { uid: string; kind: number | undefined }[], how: string): Record<string, unknown> {
    const w = this.w, upd: Record<string, unknown> = {};
    const n1 = hits.filter((h) => h.kind === 1).length, dark = hits.filter((h) => h.kind === 2);
    if (n1 > 0) upd[`wallet/${w.uid}/bt`] = increment(-n1);
    if (dark.length > 0) upd[`wallet/${w.uid}/bd`] = increment(-dark.length);
    for (const h of dark) {
      const key = push(ref(db, 'logs/chat')).key!;
      upd[`logs/chat/${key}`] = { u: w.uid, n: w.profile.nick, c: 'd', to: h.uid, toNick: w.nickOf(h.uid), t: `🌑 어둠의 빠따 (${how})`, ts: serverTimestamp() };
    }
    return upd;
  }
  // 아래 보내기 함수들은 쓰기가 받아들여졌는지를 돌려준다 (거부·끊김이면 false). 빠따를 썼을 때 world.batReport 가 결과를 알리는 데 쓴다
  toss(targetUid: string, m: Omit<TossMsg, 't'>): Promise<boolean> {
    return sent(update(ref(db), { [`players/${targetUid}/toss`]: { ...m, t: serverTimestamp() }, ...this.batCost([{ uid: targetUid, kind: m.b }], '말랑이') }));
  }
  // 말랑이 보따리: 여러 명에게 한 번에 (multi-path 쓰기)
  tossMany(shots: { uid: string; m: Omit<TossMsg, 't'> }[]): Promise<boolean> {
    return sent(update(ref(db), { ...Object.fromEntries(shots.map((s) => [`players/${s.uid}/toss`, { ...s.m, t: serverTimestamp() }])), ...this.batCost(shots.map((s) => ({ uid: s.uid, kind: s.m.b })), '말랑이') }));
  }
  // 끌기: 상대를 (x,y)로 당긴다. hook 이면 갈고리 (규칙이 보유 확인)
  pull(targetUid: string, x: number, y: number, hook = false, bat: BatKind = 0): Promise<boolean> {
    return sent(update(ref(db), { [`players/${targetUid}/pull`]: { f: this.w.uid, x, y, t: serverTimestamp(), ...(hook ? { k: 'hook' } : {}), ...(bat ? { b: bat } : {}) }, ...this.batCost([{ uid: targetUid, kind: bat }], hook ? '갈고리' : '끌기') }));
  }
  // 관리자: 상대를 (x,y)로 보낸다 (광장으로 보내기). 규칙이 관리자만 허용
  sendTo(targetUid: string, x: number, y: number): Promise<void> {
    return set(ref(db, `players/${targetUid}/tp`), { f: this.w.uid, x, y, t: serverTimestamp() });
  }
  // 관리자: 남의 작명 칭호의 글자를 지운다 (2026-11-27). 프로필과 접속 표시를 한 번에: 그 사람 화면은 제 프로필을 구독하고 있어서(아래 subscribe 의 "프로필 변화") 기억하던 글자도 같이 지워진다
  clearTitleName(targetUid: string): Promise<void> {
    return update(ref(db), { [`users/${targetUid}/eq/ttn`]: null, [`players/${targetUid}/ttn`]: null });
  }
  push(targetUid: string, dx: number, dy: number, bat: BatKind = 0): Promise<boolean> {
    return sent(update(ref(db), { [`players/${targetUid}/push`]: { f: this.w.uid, dx, dy, t: serverTimestamp(), ...(bat ? { b: bat } : {}) }, ...this.batCost([{ uid: targetUid, kind: bat }], '밀치기') }));
  }
  // 거북이 등껍질 되받아치기 (2026-11-10): r 표시가 있으면 받는 쪽이 다시 되받지 않는다
  // 날라차기가 닿는 순간: 보낸 사람이 같은 맵에서 달리기를 마치고 내 바로 옆(방향 dx,dy)에 서 있을 때만, 그때의 충돌로 다시 계산해 날아간다 (KICK_LAND_WAIT_MS 안에 못 오면 버린다).
  // 방어는 밀치기와 같다 (2026-12-01 저장소 주인 결정. PR 의 처음 안은 맞은 사람의 갑옷·펫 방어를 뚫었다): 철벽 갑옷·펫 방어가 막는다. 빠따(b)가 실려 왔으면 닿는 순간에 방어를 깨고 맞는다 (2026-12-03. 든든함이 있으면 그것 하나로 버틴다: 밀치기와 같다). 이미 깨져 있는 동안에도 통한다.
  // 구경꾼이 찬 것이면 마피아 게임에 낀 사람은 맞지 않는다 (kickBarred. 참가자끼리는 맞는다: 2026-12-24). 맞으면 누가 찼는지 알린다 (어둠의 빠따가 실렸으면 이름 대신 "누군가"). 카지노·벽돌집 안은 위에서 이미 걸러진다. 값을 낸 쓰기는 규칙이 이미 확인했다
  private kickLands(p: PushEvent, since: number): void {
    const w = this.w;
    if (performance.now() - since > KICK_LAND_WAIT_MS) return;
    const pusher = w.players.get(p.f);
    if (!pusher || !w.onMyMap(pusher.st) || w.me.roomId || w.homeSafe() || w.duelSafe() || w.kickBarred(p.f, w.uid)) return;
    w.settleIfStalled();
    const rx = Math.round(w.me.x - pusher.toX), ry = Math.round(w.me.y - pusher.toY);
    if (rx !== p.dx || ry !== p.dy || !this.arrived(pusher) || w.me.locked || w.me.moving) { window.setTimeout(() => this.kickLands(p, since), 50); return; }
    const who = p.b === 2 ? ANON : pusher.st.n; // 어둠의 빠따(b=2): 누가 찼는지 알리지 않는다. 아래 안내에도 이름 대신 이것을 쓴다
    if ((p.b === 1 || p.b === 2) && !this.snowOpen() && (w.profile.eq?.pa || w.petGuard())) w.breakGuard(who, p.b === 2); // 빠따가 실린 날라차기: 닿는 순간에 방어를 깬다 (기다리는 동안에는 깨지 않는다: 못 닿으면 방어는 그대로다)
    if (this.kickGuarded(who, '날라차기')) return;
    if (this.kickFling(p.dx, p.dy, kickFlight(w.me.x, w.me.y, p.dx, p.dy, this.flyProbe))) w.toast(`🦶 ${who} 의 날라차기에 맞았다.`);
  }
  // 충격파: 이 발동의 것일 때만 받는다. 보낸 사람이 이 값을 낸 시각(p.t) 근처에 날라차기 동작(이모트 16)을 했고, 달리기를 마쳤고,
  // 맞은 칸(보낸 사람 앞 칸)에 서 있던 맞은 사람(p.p)이 이벤트를 받은 뒤에 거기서 날라차기 방향으로 날아간 것을 내 화면에서 본 뒤에야, 맞은 칸에서 멀어지는 쪽으로 밀린다.
  // 갑옷 등으로 안 날아갔거나 달리기만 하고 빗나갔거나 상관없는 이동이면 KICK_WAVE_WAIT_MS 뒤에 버린다. 충격파는 보통 장풍처럼 갑옷·펫 방어에 막힌다
  private kickWave(p: PushEvent, since: number): void {
    const w = this.w;
    if (performance.now() - since > KICK_WAVE_WAIT_MS) return;
    const pusher = w.players.get(p.f), hit = p.p ? w.players.get(p.p) : undefined;
    if (!pusher || !hit || !w.onMyMap(pusher.st) || !w.onMyMap(hit.st) || w.me.roomId || w.homeSafe() || w.duelSafe() || w.kickBarred(p.f, w.uid)) return;
    w.settleIfStalled();
    const impact: [number, number] = [pusher.toX + p.dx, pusher.toY + p.dy];
    const bound = kickEmoteMatches(pusher.st.e, p.t) && this.arrived(pusher) && hit.lastMoveAt >= since && hit.prevX === impact[0] && hit.prevY === impact[1] && kickLanded(impact, p.dx, p.dy, hit.toX, hit.toY);
    if (!bound || w.me.locked || w.me.moving) { window.setTimeout(() => this.kickWave(p, since), 50); return; }
    const rx = Math.round(w.me.x - impact[0]), ry = Math.round(w.me.y - impact[1]);
    const d = inWaveReach(rx, ry) ? waveDir(rx, ry, p.dx, p.dy) : null;
    if (!d || this.kickGuarded(pusher.st.n, '날라차기 충격파')) return;
    if (this.kickFling(d[0], d[1], waveFlight(w.me.x, w.me.y, d[0], d[1], this.flyProbe))) w.toast(`💥 ${pusher.st.n} 의 날라차기 충격파에 밀렸다.`);
  }
  // 남의 화면에서 미끄러뜨릴 이동인가: 날라차기 동작 직후의 달리기, 또는 지금 날라차기를 하고 있는 사람(나 포함)의 맞은 칸에서 날아간 사람 (shared/flyingkick.ts). 그 밖의 여러 칸 이동은 0 (그대로 건너뛴다)
  private kickSlideMs(uid: string, st: PlayerState, fromX: number, fromY: number): number {
    const sNow = serverNow();
    if (st.e?.t === KICK_EMOTE && Math.abs(sNow - st.e.at) < KICK_BIND_MS) { // 동작(이모트)을 먼저 쓰고 걸음을 바로 이어 쓰므로 둘은 같은 순서로 도착한다. 서버 시각 어림 오차만 감안
      const dash = kickDashSlide(fromX, fromY, st.x, st.y, st.d ?? 0, HOOK_SLIDE_MS);
      if (dash) return dash;
    }
    const w = this.w, cues: KickCue[] = [];
    for (const rp of w.players.values()) {
      if (rp.uid === uid || !w.onMyMap(rp.st) || rp.st.e?.t !== KICK_EMOTE || sNow - rp.st.e.at >= KICK_WAVE_WAIT_MS) continue;
      const [dx, dy] = dirVec(rp.st.d ?? 0);
      cues.push({ impact: [rp.toX + dx, rp.toY + dy], dx, dy });
    }
    if (w.me.emoteId === KICK_EMOTE && performance.now() - w.me.poseAt < KICK_WAVE_WAIT_MS) { const [dx, dy] = dirVec(w.me.dir); cues.push({ impact: [w.me.x + dx, w.me.y + dy], dx, dy }); }
    return kickSlide(cues, fromX, fromY, st.x, st.y, HOOK_SLIDE_MS);
  }
  // 달리기를 끝냈나 (남의 화면에서 미끄러지는 중이 아니다). 뒤쪽 탭은 갱신이 멈춰 moveStart 가 안 풀리니 시간으로도 본다
  private arrived(rp: RemotePlayer): boolean { return !rp.moveStart || performance.now() - rp.moveStart >= rp.moveDur; }
  // 철벽 갑옷·펫 방어가 막았나 (방어가 깨져 있으면 안 막는다)
  private kickGuarded(who: string, what: string): boolean {
    const w = this.w;
    if (this.guardOpen()) return false;
    if (w.profile.eq?.pa) { w.me.blockAt = performance.now(); sfx('block'); w.toast(`🛡 철벽 갑옷이 ${who} 의 ${what}를 막았다.`); return true; }
    if (w.petGuard()) { w.me.blockAt = performance.now(); sfx('block'); w.toast(`🛡 펫이 ${who} 의 ${what}를 막았다.`); return true; }
    return false;
  }
  // 날아가는 길의 한 칸: 빈 의자(거기 앉는다) · 지나갈 수 있는 칸 · 막힘
  private flyProbe = (x: number, y: number): FlyTile => (this.w.canSeat(x, y) ? 'seat' : this.w.canStep(x, y, true) ? 'open' : 'blocked');
  // (dx,dy) 쪽으로 날려 보낸다 (갈고리처럼 칸당 HOOK_SLIDE_MS). 길 끝이 빈 의자면 앉는다. 못 날아가면 false
  private kickFling(dx: number, dy: number, { dist, seat }: Flight): boolean {
    const w = this.w;
    if (!dist) return false;
    const kdir: Dir = dx === 1 ? 2 : dx === -1 ? 1 : dy === 1 ? 0 : 3;
    const kdur = dist > 1 ? HOOK_SLIDE_MS * dist : STEP_MS;
    w.me.pushAt = performance.now(); w.me.pushDir = kdir; w.me.pushMore = null;
    const x = w.me.x + dx * dist, y = w.me.y + dy * dist;
    if (seat) w.seatBy(x, y, kdir, kdur); else w.startStep(x, y, kdir, { dur: kdur });
    sfx('push');
    w.stunAfter(kdur);
    return true;
  }
  // 날라차기 한 번: 포인트·발동 표식·(맞춘 사람과 충격파 대상들의) 이벤트가 쓰기 하나로 간다 (shared/flyingkick.ts kickUpdate). bat: 방어 중인 사람을 찰 때 같이 쓰는 빠따 (지갑의 빠따도 같은 쓰기에서 준다). 거부되면(포인트 부족 등) false
  kick(target: { uid: string; dx: number; dy: number }, wave: string[] = [], bat: BatKind = 0): Promise<boolean> {
    return sent(update(ref(db), { ...kickUpdate(this.w.uid, target, serverTimestamp(), increment, wave, bat), ...this.batCost([{ uid: target.uid, kind: bat }], '날라차기') }));
  }
  // 방어 중인 사람을 빠따 없이 밀거나 끌었다: 그 사람에게는 보내지 않고 그만두므로(world.blocked) 원래 나만 안다. 막을 때 반응하는 펫을 데리고 있으면
  // 내 접속 표시에 한 줄 적어 모두의 화면에서 그 펫이 반응하게 한다 (2026-12-30). 연달아 눌러도 반응이 이어지는 동안에는 한 번만 보낸다
  private blockShownAt = -1e9;
  showBlock(uids: string[]): void {
    const now = performance.now();
    if (!uids.length || now - this.blockShownAt < PET_HURT_MS) return;
    this.blockShownAt = now;
    set(ref(db, `players/${this.w.uid}/bk`), { u: uids.join(','), t: serverTimestamp() }).catch(() => {});
  }
  pushReflect(targetUid: string, dx: number, dy: number): void {
    set(ref(db, `players/${targetUid}/push`), { f: this.w.uid, dx, dy, t: serverTimestamp(), r: true }).catch(() => {});
  }
  // 장풍: 범위 안의 여러 명에게 한 번에 (multi-path). n=2 는 규칙이 보유를 확인한다
  pushMany(targets: { uid: string; bat: BatKind }[], dx: number, dy: number): Promise<boolean> {
    return sent(update(ref(db), { ...Object.fromEntries(targets.map((x) => [`players/${x.uid}/push`, { f: this.w.uid, dx, dy, t: serverTimestamp(), n: 2, ...(x.bat ? { b: x.bat } : {}) }])), ...this.batCost(targets.map((x) => ({ uid: x.uid, kind: x.bat })), '장풍') }));
  }
  // 빠따에 맞아 방어가 깨졌다: 풀리는 시각을 presence 에 올려 남들이 막힌다고 보고 건너뛰지 않게 한다
  setGuardBroken(until: number): void {
    set(ref(db, `players/${this.w.uid}/gb`), until).catch(() => {});
  }

  setRoom(roomId: string | null): void {
    set(ref(db, `players/${this.w.uid}/r`), roomId).catch(() => {});
  }
  // 낚시 중이면 찌가 있는 물 타일, 아니면 null. a=1 자동 낚시, r=낚싯대 등급(1~3, 남의 화면에서 색이 다르다. 3 = 킹 낚싯대), s=강화 성(★n 표시. 킹 낚싯대면 킹 성)
  // w=킹 낚싯대의 각성 단계 (2026-12-14. 낚싯대·왕관의 빛깔. 표시용)
  setFishing(t: { x: number; y: number } | null, auto = false, rod = 0, stars = 0, aw = 0): void {
    set(ref(db, `players/${this.w.uid}/f`), t ? { ...t, ...(auto ? { a: 1 } : {}), ...(rod ? { r: rod } : {}), ...(stars ? { s: stars } : {}), ...(aw ? { w: aw } : {}) } : null).catch(() => {});
  }
  // 채광 중 표시 (금광): 곡괭이질마다 쓰지 않고 처음 칠 때 켜고, 자리를 뜨거나 한동안 안 치면 끈다 (mine.ts). 맵을 옮길 때는 mapSwitchUpdate 가 같이 비운다
  // 든든함(빠따 막기 횟수)과 겨울잠 표시 (shared/home.ts). 표시용이라 규칙이 값을 대조하지 않는다
  setHomeMarks(sd: number, hz: boolean): void {
    update(ref(db, `players/${this.w.uid}`), { sd: sd > 0 ? sd : null, hz: hz ? true : null }).catch(() => {});
  }
  // 앉기·일어나기 (2026-11-18): 남들이 가구 위에 앉은 모습으로 그리게 알린다. 맵을 옮길 때는 mapSwitchUpdate 가 같이 비운다
  setSit(on: boolean): void {
    set(ref(db, `players/${this.w.uid}/si`), on ? true : null).catch(() => {});
  }
  setMining(on: boolean): void {
    set(ref(db, `players/${this.w.uid}/mn`), on ? true : null).catch(() => {});
  }
  // 펫의 누적 먹이(경험치)를 presence 에 싣는다 (먹이를 줬거나 펫을 바꿨을 때). 0 이면 지운다
  setPetXp(xp: number): void {
    set(ref(db, `players/${this.w.uid}/pl`), xp > 0 ? xp : null).catch(() => {});
  }
  setAvatar(avatar: string): void {
    update(ref(db), { [`users/${this.w.uid}/avatar`]: avatar, [`players/${this.w.uid}/a`]: avatar }).catch(() => {});
  }

  // 통계(추정치용)는 모았다가 1분에 한 번 보낸다. 걸음·낚시마다 따로 쓰면 그때마다 왕복이 하나씩 는다 (2026-11-10 점심: 분당 130번).
  // 탭이 뒤로 가거나 나갈 때도 보낸다. 탭을 그냥 닫으면 마지막 1분치는 빠질 수 있다 (추정치라 괜찮다)
  private statPending: Record<string, number> = {};
  private statTimer = 0;
  stat(key: string): void {
    this.statPending[key] = (this.statPending[key] || 0) + 1;
    if (!this.statTimer) this.statTimer = window.setTimeout(() => this.flushStats(), 60000);
  }
  private flushStats(): void {
    clearTimeout(this.statTimer); this.statTimer = 0;
    const upd: Record<string, unknown> = {};
    for (const [k, n] of Object.entries(this.statPending)) upd[k] = increment(n);
    this.statPending = {};
    if (Object.keys(upd).length) update(ref(db, `stats/${dayKey()}`), upd).catch(() => {});
  }
  // 최대 동시 접속 기록 (추정치용). 내가 오늘 써 본 값보다 많아졌을 때만, 5초 뒤에도 그만큼 있으면 한 번 쓴다.
  // "지금 값보다 클 때만"은 규칙(stats/$day/peak)이 본다: 이미 더 큰 값이 있으면 거부되고 그걸로 끝.
  // 예전엔 접속자 누가 움직일 때마다 트랜잭션을 걸었는데, stats 는 관리자만 읽을 수 있어 일반 유저는 매번 리슨·쓰기를 거부당했다(2026-11-10 점심 프로파일: 전체 연산의 58%).
  private peakSent = 0;
  private peakDay = '';
  private peakTimer = 0;
  recordPeak(count: number): void {
    const day = dayKey();
    if (day !== this.peakDay) { this.peakDay = day; this.peakSent = 0; }
    if (count <= this.peakSent || this.peakTimer) return;
    this.peakTimer = window.setTimeout(() => {
      this.peakTimer = 0;
      const n = this.w.players.size + 1; // 재접속 직후 잠깐 부풀어 보이는 수는 거른다
      if (n <= this.peakSent || this.leaving) return;
      this.peakSent = n;
      set(ref(db, `stats/${dayKey()}/peak`), n).catch(() => {});
    }, 5000);
  }

  // replaced = 같은 계정이 다른 곳에서 로그인해 이 세션이 밀려난 경우.
  // 이때 players 노드는 새 세션이 쓰고 있으므로 지우면 안 되고, 예약된 onDisconnect 만 취소한다.
  async leave(replaced = false): Promise<void> {
    const w = this.w;
    this.flushStats();
    this.leaving = true;
    this.joined = false;
    clearInterval(this.hbTimer); clearInterval(this.sweepTimer); clearTimeout(this.reclaimTimer); clearTimeout(this.afkTimer); clearTimeout(this.peakTimer);
    for (const t of this.gone.values()) clearTimeout(t);
    this.gone.clear();
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const u of this.unsubs) u();
    this.unsubs = [];
    try {
      if (replaced) {
        // 새 세션이 같은 노드를 쓰고 있으므로 삭제 예약만 취소하고 내 점유 타일만 비운다
        await onDisconnect(this.playerRef()).cancel();
        if (this.leaveLogKey) await onDisconnect(ref(db, `logs/conn/${this.leaveLogKey}`)).cancel();
        if (this.ownsOcc) await update(ref(db), { [`occ/${this.occKey(w.me.x, w.me.y)}`]: null }).catch(() => {});
        return;
      }
      // 실제 삭제를 먼저 보내고 그 다음 onDisconnect 예약을 취소한다. 반대 순서면 연결이 끊기는 중에
      // 취소만 전달되고 삭제가 유실될 수 있다. 취소가 유실되어도 이미 지운 노드 삭제/이미 쓴 로그 재기록은 무해하다.
      const upd: Record<string, unknown> = { [`players/${w.uid}`]: null, [`users/${w.uid}/lastPos`]: lastPosOf(w.mapId, w.me.x, w.me.y, w.me.dir) };
      if (this.ownsOcc) upd[`occ/${this.occKey(w.me.x, w.me.y)}`] = null; // 남의 자리를 지우려 하면 퇴장 쓰기 전체가 거부된다
      if (this.leaveLogKey) upd[`logs/conn/${this.leaveLogKey}`] = { u: w.uid, n: w.profile.nick, type: 'leave', ts: serverTimestamp() };
      await update(ref(db), upd);
      await onDisconnect(this.playerRef()).cancel();
      if (this.leaveLogKey) await onDisconnect(ref(db, `logs/conn/${this.leaveLogKey}`)).cancel();
    } catch { /* ignore */ }
  }

  static async countPlayers(): Promise<number> {
    const s = await get(ref(db, 'players'));
    return s.exists() ? Object.keys(s.val()).length : 0;
  }

  static interpT(moveStart: number, now: number): number {
    return Math.min(1, (now - moveStart) / STEP_MS);
  }
}

export type { RemotePlayer };
