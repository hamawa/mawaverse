// 마피아 (어몽어스식) 진행. 설계는 shared/mafia.ts 머리말 참고.
// 참가자 공통: 로비 참가/탈퇴, 미션(F 5초), 시체 신고·긴급 소집, 투표, 유령 처리. 마피아: E(밀치기 키)로 옆 사람 처치 (2026-12-10 에 F 에서 옮겼다: killTarget).
// 방장(또는 방장이 끊겼을 때 이어받은 사람): 시작(역할 배정), 회의 집계, 승패 판정, 종료 뒤 정리.
import { ref, get, set, update, onValue, serverTimestamp } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import {
  MAFIA_MIN, MAFIA_MAX, TASKS_PER_PLAYER, TASK_HOLD_MS, KILL_CD_MS, MEET_DISCUSS_MS, MEET_VOTE_MS, MEET_RESULT_MS, GAME_MAX_MS, END_SHOW_MS, WIN_COINS,
  TASK_DEFS, mafiaCountFor, taskProgress, aliveCount, tallyVotes, type MafiaGame, type Role, type TaskDef,
  fogMs, nearTaskSpot, meetDecided, FIRE_MS, FIRE_HOLD_MS, FIRE_AFTER_MS, FIRE_GRACE_MS, firePair, sabCooldownMs, sabState, type MafiaSab, START_NOTE_MS,
} from '../shared/mafia';
import { nearZone, type Zone } from './map';
import type { WorldCtx } from './state';
import { MAIN_MAP_ID } from '../shared/maps';
import { sfx } from './audio';

export interface TaskSpot { def: TaskDef; x: number; y: number }
export type MafiaAction =
  | { kind: 'task'; spot: TaskSpot; fake: boolean }
  | { kind: 'report'; uid: string; nick: string }
  | { kind: 'fire'; spot: TaskSpot; i: number }
  | { kind: 'button' };

export class MafiaMgr {
  game: MafiaGame | null = null;
  role: Role | null = null;                 // 내 역할 (mafia/roles/{uid})
  private unsubs: (() => void)[] = [];
  spots: TaskSpot[] = [];
  private board: Zone | undefined;          // 긴급 소집 버튼 자리 (게시판)
  private lastKill = -1e9;
  private holdStart = 0;                    // 미션 F 누르기 시작 (performance.now)
  private holdSpot: TaskSpot | null = null;
  private holdFake = false;
  private holdStep = -1;                    // 버티기를 시작할 때 하고 있던 걸음 (me.moveStart. 서서 시작했으면 -1). 그 걸음이 끝나는 것은 "움직였다"로 치지 않는다
  private holdFire = -1;                    // 불 끄는 중인 자리 (0·1. 아니면 -1)
  sab: MafiaSab | null = null;              // 걸려 있는 사보타지 (mafia/sab)
  private sabSeen = 0;                      // 알린 사보타지의 시각 (내가 건 것은 추정값 → 서버 값으로 두 번 온다: 가까운 시각은 같은 것으로 본다)
  private fireDoneSeen = 0;
  mates = new Set<string>();                // 같은 편 마피아 (내가 마피아일 때만 채운다)
  private matesFor = '';
  private matesDone = '';                   // 동료를 다 읽은 판 (matesFor 와 같아지면 끝난 것. 시작 알림이 기다린다)
  private startShown = false;               // 이 판의 시작 알림(내 직업)을 띄웠다
  ghostRoles: Record<string, Role> | null = null; // 유령이 된 뒤 읽은 전원의 직업 (유령에게만 보여 준다)
  private ghostTries = 0;
  onInvite: ((nick: string) => void) | null = null; // 초대를 받았다 (world 가 알림을 띄운다)
  private invSeen = 0;
  private tallying = false;
  private lastHostAct = -1e9;
  private endHandled = '';                  // 종료 처리한 게임 at
  private lobbyToastFor = '';
  private wasGhost = false;
  private listeners = new Set<() => void>();
  private cleanupTimer = 0;

  constructor(private w: WorldCtx) {}

  start(): void {
    const w = this.w;
    // 미션 자리: 지정 좌표에 그 오브젝트가 있으면 거기, 아니면 맵에서 처음 나오는 칸 (모두 같은 기본 맵이라 같은 자리. 다른 맵에서 들어와도 기본 맵 기준)
    const m = w.mainMap;
    for (const def of TASK_DEFS) {
      const at = def.at;
      if (at && at[0] < m.w && at[1] < m.h && m.objects[at[1] * m.w + at[0]] === def.obj) { this.spots.push({ def, x: at[0], y: at[1] }); continue; }
      const i = m.objects.indexOf(def.obj);
      if (i >= 0) this.spots.push({ def, x: i % m.w, y: Math.floor(i / m.w) });
    }
    this.board = m.zones.find((z) => z.kind === 'board');
    this.unsubs.push(onValue(ref(db, 'mafia/game'), (s) => { this.game = (s.val() as MafiaGame | null) || null; this.onGame(); }));
    this.unsubs.push(onValue(ref(db, `mafia/roles/${w.uid}`), (s) => { const v = s.val(); this.role = v === 'm' || v === 'c' ? v : null; this.loadMates(); this.announce(); this.emit(); }));
    this.unsubs.push(onValue(ref(db, 'mafia/sab'), (s) => { const v = s.val() as MafiaSab | null; this.sab = v && typeof v.at === 'number' ? v : null; this.onSab(); this.emit(); }));
    // 초대 (2026-11-20): 로비에 있는 사람이 mafia/inv/{내 uid} 에 적는다. 받으면 알리고 바로 지운다
    this.unsubs.push(onValue(ref(db, `mafia/inv/${w.uid}`), (s) => {
      const v = s.val() as { f?: string; n?: string; at?: number } | null;
      if (!v || typeof v.at !== 'number') return;
      set(ref(db, `mafia/inv/${w.uid}`), null).catch(() => {});
      if (v.at === this.invSeen || serverNow() - v.at > 60000) return;
      this.invSeen = v.at;
      if (this.game?.st === 'lobby' && !this.isParticipant(w.uid)) this.onInvite?.(String(v.n || '누군가').slice(0, 20));
    }));
  }
  stop(): void { this.unsubs.forEach((u) => u()); this.unsubs = []; this.listeners.clear(); clearTimeout(this.cleanupTimer); }
  listen(f: () => void): () => void { this.listeners.add(f); return () => this.listeners.delete(f); }
  private emit(): void { this.listeners.forEach((f) => f()); }

  // ---- 조회 ----
  get active(): boolean { return !!this.game && this.game.st !== 'lobby'; }
  get playing(): boolean { return !!this.game && this.game.st === 'play'; }
  isParticipant(uid: string): boolean { return !!this.game?.players?.[uid]; }
  isAlive(uid: string): boolean { return !!this.game?.players?.[uid]?.alive; }
  // 유령: 게임 중(play/end) 참가자인데 죽음
  isGhost(uid: string): boolean { return !!this.game && this.game.st !== 'lobby' && !!this.game.players?.[uid] && !this.game.players[uid].alive; }
  get me(): { in: boolean; alive: boolean; ghost: boolean; mafia: boolean } {
    const uid = this.w.uid;
    return { in: this.isParticipant(uid), alive: this.isAlive(uid), ghost: this.isGhost(uid), mafia: this.role === 'm' };
  }
  isHost(): boolean { return !!this.game && this.game.host === this.w.uid; }
  // 게임 중의 살아 있는 참가자인가: 모두 같은 걸음으로 걷고(달리기·펫 속도 없음) 보이는 범위에 한도가 걸린다 (2026-11-28 건의. world 가 본다). 유령은 풀린다
  inPlay(): boolean { return this.playing && this.isAlive(this.w.uid); }
  private headcount(): number { return Object.keys(this.game?.players || {}).length; } // 참가 인원 (죽은 사람 포함. 안개 시간이 여기서 나온다)
  fogSeconds(): number { return Math.round(fogMs(this.headcount()) / 1000); }          // 이 판의 안개 시간 (알림 글에 쓴다)
  // 내가 진행을 맡아야 하나: 방장이거나, 방장이 접속에 없고 내가 참가자 중 uid 가 가장 앞선 사람
  private acting(): boolean {
    const g = this.game; if (!g) return false;
    if (g.host === this.w.uid) return true;
    if (this.w.players.has(g.host)) return false;
    const ids = Object.keys(g.players || {}).filter((u) => u === this.w.uid || this.w.players.has(u)).sort();
    return ids[0] === this.w.uid;
  }
  // 회의 중(토론·투표·결과 표시)이면 참가자는 제자리
  frozen(): boolean { const g = this.game; return !!g && g.st === 'play' && !!g.meet && this.isAlive(this.w.uid); }
  // 서로 지나칠 수 있나: 유령과 산 사람은 서로 안 보이므로 막지 않는다 (유령끼리·산 사람끼리는 막힘)
  passThrough(otherUid: string): boolean { return !!this.game && this.game.st !== 'lobby' && this.isGhost(otherUid) !== this.isGhost(this.w.uid); }
  // 회의 단계: 'discuss' | 'vote' | 'result' | null, 남은 ms
  meetPhase(): { phase: 'discuss' | 'vote' | 'result'; leftMs: number } | null {
    const mt = this.game?.meet; if (!mt) return null;
    const now = serverNow();
    if (mt.result) return { phase: 'result', leftMs: Math.max(0, mt.result.at + MEET_RESULT_MS - now) };
    const t = now - mt.at;
    if (t < MEET_DISCUSS_MS) return { phase: 'discuss', leftMs: MEET_DISCUSS_MS - t };
    return { phase: 'vote', leftMs: Math.max(0, MEET_DISCUSS_MS + MEET_VOTE_MS - t) };
  }
  myTasks(): { spot: TaskSpot; done: boolean }[] {
    const t = this.game?.tasks?.[this.w.uid]; if (!t) return [];
    return Object.entries(t).map(([id, done]) => ({ spot: this.spots.find((s) => s.def.id === id)!, done })).filter((x) => x.spot);
  }
  private holdMs(): number { return this.holdFire >= 0 ? FIRE_HOLD_MS : TASK_HOLD_MS; }
  holdProgress(): number { return this.holdStart ? Math.max(0, Math.min(1, (performance.now() - this.holdStart) / this.holdMs())) : 0; }
  holdingFire(): boolean { return !!this.holdStart && this.holdFire >= 0; }
  holding(): TaskSpot | null { return this.holdStart ? this.holdSpot : null; }
  killCooldownLeft(): number { return Math.max(0, KILL_CD_MS - (performance.now() - this.lastKill)); }

  // 지금 E(밀치기 키·폰의 밀치기 버튼)로 처치할 수 있는 사람 (2026-12-10 건의 반영). 살아 있는 마피아이고 옆(대각선 포함)에 산 참가자가 있을 때.
  // 전에는 처치도 F 였다: 시체가 옆에 있으면 신고가 먼저라, 시체 옆에서 처치하려고 누른 F 가 회의를 열었다. 지금 F 에는 처치가 없다 (action).
  // 처치 대기 시간 중에도 돌려준다: 그동안의 E 는 "N초 뒤에" 안내만 하고 밀치기로 넘어가지 않는다 (kill 이 알린다)
  // 동료 마피아는 돌려주지 않는다 (2026-12-24 저장소 주인 제보: "마피아끼리 팀킬이 된다"). 동료 앞에서 누른 E 는 보통 밀치기·날라차기다.
  // 동료를 다 읽기 전(게임이 막 시작한 순간. matesDone 이 비어 있다)에는 누가 동료인지 모르므로 아무도 처치하지 못한다
  killTarget(): { uid: string; nick: string } | null {
    const g = this.game, w = this.w, me = w.me;
    if (!g || g.st !== 'play' || this.role !== 'm' || !this.matesDone || !this.isAlive(w.uid) || g.meet || w.mapId !== MAIN_MAP_ID) return null;
    for (const rp of w.players.values()) {
      const x = Math.round(rp.x), y = Math.round(rp.y);
      if (!this.isAlive(rp.uid) || this.isMate(rp.uid) || !w.onMyMap(rp.st) || x === me.x && y === me.y) continue;
      if (Math.max(Math.abs(x - me.x), Math.abs(y - me.y)) <= 1) return { uid: rp.uid, nick: rp.st.n };
    }
    return null;
  }
  // 지금 F 로 할 수 있는 마피아 게임의 행동 (world.canvasHint 가 우선 사용). 처치는 여기 없다 (E: killTarget)
  action(): MafiaAction | null {
    const g = this.game, w = this.w, me = w.me;
    if (!g || g.st !== 'play' || !this.isParticipant(w.uid) || g.meet || w.mapId !== MAIN_MAP_ID) return null; // 미션·시체·소집 자리는 기본 맵 좌표
    const near = (x: number, y: number) => Math.max(Math.abs(x - me.x), Math.abs(y - me.y)) <= 1;
    if (this.isAlive(w.uid)) {
      // 시체 신고
      for (const [uid, b] of Object.entries(g.bodies || {})) if (near(b.x, b.y)) return { kind: 'report', uid, nick: b.n };
      // 불 끄기 (사보타지): 신고 다음으로 먼저. 마피아도 끌 수 있다 (끄는 척)
      const fires = this.fireSpots();
      const fire = fires.findIndex((f) => !f.out && nearTaskSpot(me.x, me.y, f.spot.x, f.spot.y, f.spot.def.obj));
      if (fire >= 0) return { kind: 'fire', spot: fires[fire].spot, i: fire };
      // 긴급 소집 (게시판 옆, 1인 1회). 2026-11-10 분수 → 게시판 (분수는 미션 자리라 소집이 먼저 잡혀 미션을 못 했다). 불이 난 동안에는 못 한다
      if (this.board && !g.used?.[w.uid] && !fires.length && nearZone(this.board, me.x, me.y, 1)) return { kind: 'button' };
    }
    // 미션 (유령도 가능). 마피아는 가짜 미션(동작만)
    const mine = g.tasks?.[w.uid] || {};
    for (const s of this.spots) {
      if (!nearTaskSpot(me.x, me.y, s.x, s.y, s.def.obj)) continue;
      if (this.role === 'm') return { kind: 'task', spot: s, fake: true };
      if (s.def.id in mine && !mine[s.def.id]) return { kind: 'task', spot: s, fake: false };
    }
    return null;
  }

  // ---- 로비 ----
  async createLobby(): Promise<boolean> {
    const w = this.w;
    if (this.game || w.mapId !== MAIN_MAP_ID) return false; // 마피아는 기본 맵에서만 (미션 자리가 기본 맵 좌표)
    try {
      await set(ref(db, 'mafia/game'), { st: 'lobby', host: w.uid, at: serverTimestamp(), players: { [w.uid]: { n: w.profile.nick, a: w.profile.avatar, alive: true, j: serverTimestamp() } } });
      return true;
    } catch (e) { console.warn('lobby create failed', e); return false; }
  }
  async join(): Promise<'ok' | 'full' | 'fail'> {
    const g = this.game, w = this.w;
    if (!g || g.st !== 'lobby') return 'fail';
    if (w.mapId !== MAIN_MAP_ID) return 'fail'; // 마피아는 기본 맵에서만 (화면은 '참가하지 못했어요' 안내)
    if (Object.keys(g.players || {}).length >= MAFIA_MAX) return 'full';
    try { await set(ref(db, `mafia/game/players/${w.uid}`), { n: w.profile.nick, a: w.profile.avatar, alive: true, j: serverTimestamp() }); return 'ok'; } catch { return 'fail'; }
  }
  async leave(): Promise<void> {
    const g = this.game, w = this.w;
    if (!g) return;
    if (g.host === w.uid && g.st === 'lobby') { await this.clearGame(); return; }
    await set(ref(db, `mafia/game/players/${w.uid}`), null).catch(() => {});
  }
  // 방장: 시작. 역할 무작위 배정(6명까지 마피아 1, 7명부터 2), 각자 미션 TASKS_PER_PLAYER 개
  async startGame(): Promise<'ok' | 'few' | 'fail'> {
    const g = this.game, w = this.w;
    if (!g || g.host !== w.uid || g.st !== 'lobby') return 'fail';
    const ids = Object.keys(g.players || {});
    if (ids.length < MAFIA_MIN) return 'few';
    const shuffled = [...ids].sort(() => Math.random() - 0.5);
    const nM = mafiaCountFor(ids.length);
    const roles: Record<string, Role> = {};
    shuffled.forEach((u, i) => { roles[u] = i < nM ? 'm' : 'c'; });
    const tasks: Record<string, Record<string, boolean>> = {};
    for (const u of ids) {
      const pool = [...this.spots].sort(() => Math.random() - 0.5).slice(0, TASKS_PER_PLAYER);
      tasks[u] = Object.fromEntries(pool.map((s) => [s.def.id, false]));
    }
    const players = Object.fromEntries(ids.map((u) => [u, { ...g.players[u], alive: true }]));
    try {
      await update(ref(db), {
        'mafia/roles': roles,
        'mafia/chat': null,
        'mafia/game': { st: 'play', host: w.uid, at: serverTimestamp(), n: 0, players, tasks, bodies: null, meet: null, used: null, end: null },
        'mafia/sab': null,
      });
      return 'ok';
    } catch (e) { console.warn('start failed', e); return 'fail'; }
  }
  private async clearGame(): Promise<void> {
    await update(ref(db), { 'mafia/game': null, 'mafia/roles': null, 'mafia/chat': null, 'mafia/sab': null }).catch(() => {});
  }

  // ---- 행동 ----
  async kill(targetUid: string): Promise<boolean> {
    const g = this.game, w = this.w;
    if (!g || g.st !== 'play' || this.role !== 'm' || !this.isAlive(w.uid) || !this.isAlive(targetUid) || this.isMate(targetUid) || g.meet) return false;
    if (this.killCooldownLeft() > 0) { w.toast(`처치는 ${Math.ceil(this.killCooldownLeft() / 1000)}초 뒤에`, true); return false; }
    const rp = w.players.get(targetUid); if (!rp) return false;
    const p = g.players[targetUid];
    try {
      await update(ref(db), {
        [`mafia/game/players/${targetUid}/alive`]: false,
        [`mafia/game/bodies/${targetUid}`]: { x: Math.round(rp.x), y: Math.round(rp.y), a: p.a, n: p.n, at: serverTimestamp() },
      });
      this.lastKill = performance.now();
      sfx('stab');
      return true;
    } catch (e) { console.warn('kill failed', e); return false; }
  }
  // 미션: F 를 누르고 있는 동안 tick 이 진행도를 올린다. 움직이면 취소
  // 자리에 닿기 직전(마지막 걸음이 끝나기 전)에 누른 F 도 받는다 (2026-11-28 제보: "F 가 안 눌린다").
  // 전에는 그 걸음이 아직 "움직이는 중"이라 시작하자마자 조용히 취소됐다 (안내는 도착할 칸을 기준으로 미리 뜬다. 한 번 톡 누르는 폰에서 특히).
  // 그 걸음이 끝나는 때부터 재고(holdStart 가 조금 뒤다), 그 걸음 말고 새로 움직이면 취소한다 (holdStep)
  private startHold(spot: TaskSpot, fake: boolean, fire: number): void {
    if (this.holdStart) return;
    const me = this.w.me, now = performance.now();
    this.holdStep = me.moving ? me.moveStart : -1;
    this.holdStart = me.moving ? Math.max(now, me.moveStart + me.moveDur) : now;
    this.holdSpot = spot; this.holdFake = fake; this.holdFire = fire;
  }
  beginTask(spot: TaskSpot, fake: boolean): void { this.startHold(spot, fake, -1); }
  beginFire(spot: TaskSpot, i: number): void { this.startHold(spot, false, i); }
  cancelTask(): void { if (this.holdStart) { this.holdStart = 0; this.holdSpot = null; this.holdFire = -1; } }
  // 회의를 여는 쓰기에 같이 싣는다: 걸려 있던 사보타지는 회의가 열리면 풀린다 (지우지 않고 x 표시: 다시 쓰기까지의 대기는 남는다)
  private sabOff(): Record<string, unknown> { return this.sab && !this.sab.x ? { 'mafia/sab/x': true } : {}; }

  // ---- 사보타지 (shared/mafia.ts 머리말) ----
  sabNow(): 'none' | 'fog' | 'fire' | 'lost' { const g = this.game; return g && g.st === 'play' && !g.meet ? sabState(this.sab, serverNow(), this.headcount()) : 'none'; }
  sabLeftMs(): number { const s = this.sab, st = this.sabNow(); return s && st === 'fog' ? Math.max(0, fogMs(this.headcount()) - (serverNow() - s.at)) : s && st === 'fire' ? Math.max(0, FIRE_MS - (serverNow() - s.at)) : 0; }
  // 안개가 내 화면을 가리나: 살아 있는 시민 참가자만 (마피아·유령·구경꾼은 그대로 본다)
  fogged(): boolean { const w = this.w; return this.sabNow() === 'fog' && this.isAlive(w.uid) && this.role !== 'm' && w.mapId === MAIN_MAP_ID; }
  // 불이 난 두 자리 (불이 난 동안만. 미션 자리가 맵에 없으면 앞·뒤에서 대신 고른다)
  fireSpots(): { spot: TaskSpot; out: boolean }[] {
    const s = this.sab;
    if (!s || this.sabNow() !== 'fire' || this.spots.length < 2) return [];
    const [ia, ib] = firePair(s.at);
    const a = this.spots.find((x) => x.def.id === ia) ?? this.spots[0], b = this.spots.find((x) => x.def.id === ib && x !== a) ?? this.spots.filter((x) => x !== a).slice(-1)[0];
    return [{ spot: a, out: !!s.a }, { spot: b, out: !!s.b }];
  }
  sabCooldownLeft(kind: number): number {
    const g = this.game, s = this.sab, now = serverNow();
    let left = s ? sabCooldownMs(s.k) - (now - s.at) : 0;
    if (kind === 2 && g) left = Math.max(left, FIRE_AFTER_MS - (now - g.at));
    return Math.max(0, left);
  }
  canSabotage(): boolean { const g = this.game, w = this.w; return !!g && g.st === 'play' && !g.meet && this.role === 'm' && this.isAlive(w.uid); }
  async sabotage(kind: 1 | 2): Promise<boolean> {
    if (!this.canSabotage() || this.sabCooldownLeft(kind) > 0 || this.sabNow() === 'fire') return false;
    try { await set(ref(db, 'mafia/sab'), { k: kind, at: serverTimestamp() }); return true; } catch (e) { console.warn('sabotage failed', e); return false; }
  }
  // 사보타지가 바뀔 때: 새로 걸렸으면 참가자에게 알린다 (화면 가운데 알림은 world 의 'mafiaSab' 이벤트가 띄운다)
  private onSab(): void {
    const s = this.sab, w = this.w;
    if (!s) { this.sabSeen = 0; this.fireDoneSeen = 0; return; }
    if (!this.isParticipant(w.uid) || this.game?.st !== 'play') return;
    if (Math.abs(s.at - this.sabSeen) > 5000 && !s.x && serverNow() - s.at < 10000) { this.sabSeen = s.at; w.events.emit('mafiaSab', { kind: s.k, mafia: this.role === 'm' }); }
    if (s.k === 2 && s.a && s.b && Math.abs(s.at - this.fireDoneSeen) > 5000) { this.fireDoneSeen = s.at; if (!s.x) w.toast('🔥 불을 모두 껐습니다!'); }
  }
  // 같은 편 마피아 (2026-11-20 건의): 마피아는 다른 참가자의 역할을 읽을 수 있다(규칙). 게임마다 한 번 읽는다
  private loadMates(): void {
    const g = this.game, w = this.w;
    if (!g || g.st === 'lobby' || this.role !== 'm') { if (!g || g.st === 'lobby') { this.mates.clear(); this.matesFor = ''; this.matesDone = ''; } return; }
    const key = String(g.host) + '|' + Object.keys(g.players || {}).sort().join(',');
    if (this.matesFor === key) return;
    this.matesFor = key;
    const others = Object.keys(g.players || {}).filter((uid) => uid !== w.uid);
    void Promise.all(others.map((uid) => get(ref(db, `mafia/roles/${uid}`)).then((s) => { if (s.val() === 'm' && this.matesFor === key) { this.mates.add(uid); this.emit(); } }).catch(() => {})))
      .then(() => { if (this.matesFor === key) { this.matesDone = key; this.announce(); } });
  }
  isMate(uid: string): boolean { return this.role === 'm' && this.mates.has(uid) && !!this.game && this.game.st !== 'lobby'; }
  // 게임이 시작되면 내 직업을 화면 가운데에 알린다 (2026-11-30 건의 "마피아끼리 서로 몰라요": 동료 표시는 전부터 있었지만 위쪽 바의 작은 글씨뿐이었다).
  // 내 직업과 (마피아면) 동료를 다 읽은 뒤에 한 번. 시작한 지 START_NOTE_MS 가 넘은 판(게임 중에 새로 들어온 화면)에는 알리지 않는다.
  // "한 번만"의 열쇠로 시작 시각(g.at)을 쓰지 않는다: 방장 화면에는 어림한 값 → 서버 값으로 두 번 온다
  private announce(): void {
    const g = this.game, w = this.w;
    if (!g || g.st !== 'play') { if (!g || g.st === 'lobby') this.startShown = false; return; }
    if (this.startShown || !this.role || !this.isParticipant(w.uid)) return;
    if (this.role === 'm' && this.matesDone !== this.matesFor) return;
    this.startShown = true;
    if (serverNow() - g.at > START_NOTE_MS) return;
    w.events.emit('mafiaRole', { mafia: this.role === 'm', mates: this.namesOf((u) => this.isMate(u)) });
  }
  // 유령은 모든 참가자의 직업을 본다 (2026-11-30 건의. 규칙: 죽은 참가자는 mafia/roles 를 읽을 수 있다). 유령이 된 뒤 한 번 읽는다 (못 읽으면 판이 바뀔 때 다시, 세 번까지)
  private loadGhostRoles(): void {
    const g = this.game, w = this.w;
    if (!g || g.st === 'lobby') { this.ghostRoles = null; this.ghostTries = 0; return; }
    if (this.ghostRoles || this.ghostTries < 0 || this.ghostTries >= 3 || g.st !== 'play' || !this.isGhost(w.uid)) return;
    const tries = this.ghostTries + 1;
    this.ghostTries = -1; // 읽는 중
    get(ref(db, 'mafia/roles')).then((s) => {
      const v = s.val() as Record<string, Role> | null;
      this.ghostTries = tries;
      if (v && this.game && this.game.st !== 'lobby') { this.ghostRoles = v; this.emit(); }
    }).catch(() => { this.ghostTries = tries; });
  }
  // 이 화면이 그 사람을 마피아로 알고 있나 (shared/mafia.ts "직업을 아는 범위"): 끝난 판은 모두에게 공개, 유령은 전원, 마피아는 동료. 그 밖에는 아무도 모른다.
  // 방장이 승패를 가리려고 읽어 둔 역할(rolesCache)은 여기 쓰지 않는다: 방장 자신의 화면에 보이면 안 된다
  knowsMafia(uid: string): boolean {
    const g = this.game;
    if (!g || g.st === 'lobby') return false;
    if (g.st === 'end' && g.end?.m) return !!g.end.m[uid];
    if (this.ghostRoles && this.isGhost(this.w.uid)) return this.ghostRoles[uid] === 'm';
    return this.isMate(uid);
  }
  private namesOf(f: (uid: string) => boolean): string[] {
    return Object.entries(this.game?.players || {}).filter(([u]) => f(u)).sort((a, b) => a[1].j - b[1].j).map(([, p]) => p.n);
  }
  // 위쪽 바·끝난 판의 안내에 한 줄로 적는 글: 끝난 판은 마피아 전원, 마피아에게는 동료, 유령에게는 마피아 전원. 알릴 것이 없으면 ''
  whoLine(): string {
    const g = this.game, w = this.w;
    if (!g || g.st === 'lobby') return '';
    if (g.st === 'end' && g.end?.m) { const all = this.namesOf((u) => !!g.end?.m?.[u]); return all.length ? `🔪 마피아: ${all.join(', ')}` : ''; }
    if (this.role === 'm') { const mates = this.namesOf((u) => this.isMate(u)); return mates.length ? `🔪 동료 마피아: ${mates.join(', ')}` : ''; }
    if (this.ghostRoles && this.isGhost(w.uid)) { const all = this.namesOf((u) => this.ghostRoles?.[u] === 'm'); return all.length ? `🔪 마피아: ${all.join(', ')}` : ''; }
    return '';
  }
  // 내 화면이 아는 마피아가 바뀌었는지 보는 값 (회의 판을 다시 그릴지 정한다)
  knownSig(): string { return Object.keys(this.game?.players || {}).filter((u) => this.knowsMafia(u)).join(','); }
  // 유령은 게임이 끝날 때까지 살아 있는 참가자에게 귓속말을 못 보낸다 (2026-11-30: 유령에게 직업을 보여 주게 되면서. 화면이 막는다)
  ghostMuted(toUid: string): boolean { return this.playing && this.isGhost(this.w.uid) && this.isAlive(toUid); }
  // 초대 (2026-11-20 건의): 로비에 있는 사람이 접속자를 골라 부른다. 한 사람에게 10초에 한 번(규칙)
  async invite(uids: string[]): Promise<number> {
    const g = this.game, w = this.w;
    if (!g || g.st !== 'lobby' || !this.isParticipant(w.uid)) return 0;
    const rs = await Promise.allSettled(uids.slice(0, 20).map((u) => set(ref(db, `mafia/inv/${u}`), { f: w.uid, n: w.profile.nick, at: serverTimestamp() })));
    return rs.filter((r) => r.status === 'fulfilled').length;
  }
  // 시체 신고: 회의를 열면서 그 시체는 바로 치운다 (2026-11-10. 신고 안 된 다른 시체는 회의가 끝날 때 정리)
  async report(bodyUid: string): Promise<boolean> {
    const g = this.game, w = this.w;
    if (!g || g.st !== 'play' || g.meet || !this.isAlive(w.uid)) return false;
    try { await update(ref(db), { 'mafia/game/meet': { by: w.uid, kind: 'report', body: bodyUid, at: serverTimestamp() }, [`mafia/game/bodies/${bodyUid}`]: null, ...this.sabOff() }); return true; } catch { return false; }
  }
  // 미션 표시용 (2026-11-10): 시민·유령은 내 미완료 미션(화살표·금색 테두리), 마피아는 모든 미션 자리(흐린 테두리, 가짜 미션용)
  marks(): { spots: TaskSpot[]; mine: boolean } | null {
    const g = this.game, w = this.w;
    if (!g || g.st !== 'play' || !this.isParticipant(w.uid) || w.mapId !== MAIN_MAP_ID) return null;
    if (this.role === 'm') return { spots: this.spots, mine: false };
    return { spots: this.myTasks().filter((t) => !t.done).map((t) => t.spot), mine: true };
  }
  async callMeeting(): Promise<boolean> {
    const g = this.game, w = this.w;
    if (!g || g.st !== 'play' || g.meet || !this.isAlive(w.uid) || g.used?.[w.uid] || this.sabNow() === 'fire') return false;
    try { await update(ref(db), { 'mafia/game/meet': { by: w.uid, kind: 'button', at: serverTimestamp() }, [`mafia/game/used/${w.uid}`]: true, ...this.sabOff() }); return true; } catch { return false; }
  }
  async vote(target: string): Promise<boolean> {
    const g = this.game, w = this.w;
    if (!g?.meet || g.meet.result || !this.isAlive(w.uid)) return false;
    try { await set(ref(db, `mafia/game/meet/votes/${w.uid}`), target); return true; } catch { return false; }
  }

  // ---- 매 프레임 ----
  tick(now: number): void {
    const g = this.game, w = this.w;
    // 미션 버티기
    if (this.holdStart) {
      const hs = this.holdSpot;
      if ((w.me.moving && w.me.moveStart !== this.holdStep) || !g || g.st !== 'play' || g.meet) this.cancelTask(); // 시작할 때 하던 걸음이 끝나는 것은 봐준다 (startHold)
      else if (!w.me.moving && hs && !nearTaskSpot(w.me.x, w.me.y, hs.x, hs.y, hs.def.obj)) this.cancelTask(); // 그 걸음이 거부돼 되돌아갔다 (자리 옆이 아니다)
      else if (this.holdFire >= 0 && !this.fireSpots().some((f, i) => i === this.holdFire && !f.out)) this.cancelTask(); // 끄던 불이 이미 꺼졌거나 사보타지가 끝났다
      else if (now - this.holdStart >= this.holdMs()) {
        const spot = this.holdSpot!; const fake = this.holdFake; const fire = this.holdFire;
        this.holdStart = 0; this.holdSpot = null; this.holdFire = -1;
        if (fire >= 0) { set(ref(db, `mafia/sab/${fire ? 'b' : 'a'}`), true).catch(() => {}); w.toast('🔥 불을 껐습니다!'); sfx('on'); }
        else if (!fake) {
          set(ref(db, `mafia/game/tasks/${w.uid}/${spot.def.id}`), true).catch(() => {});
          w.toast(`✅ ${spot.def.verb} 완료!`);
        } else w.toast('…그런 척했다.');
      }
    }
    if (!g) return;
    // 참가자가 아무도 접속에 없는 게임(모두 나감)은 2분 뒤 아무나 치운다
    if (!this.acting()) {
      if (!w.players.has(g.host) && g.host !== w.uid && !Object.keys(g.players || {}).some((u) => u === w.uid || w.players.has(u)) && serverNow() - g.at > 120000 && now - this.lastHostAct > 5000) { this.lastHostAct = now; void this.clearGame(); }
      return;
    }
    if (now - this.lastHostAct < 1000) return; // 방장 일은 1초에 한 번
    this.lastHostAct = now;
    // 방장(대행) 일: 방장이 끊겼으면 내가 이어받는다
    if (g.host !== w.uid && !this.w.players.has(g.host)) { update(ref(db), { 'mafia/game/host': w.uid }).catch(() => {}); return; }
    if (g.st === 'play') this.hostPlay(g);
    else if (g.st === 'end' && serverNow() - (g.end?.at || 0) > END_SHOW_MS) { if (!this.cleanupTimer) this.cleanupTimer = window.setTimeout(() => { this.cleanupTimer = 0; void this.clearGame(); }, 500); }
    else if (g.st === 'lobby') {
      // 로비에 방장 혼자 10분 넘게 있으면 접는다
      if (Object.keys(g.players || {}).length <= 1 && serverNow() - g.at > 600000) void this.clearGame();
    }
  }
  private hostPlay(g: MafiaGame): void {
    const now = serverNow();
    if (!this.rolesCache) void this.hostRoles(); // 집계 때 바로 쓸 수 있게 미리 읽어 둔다
    // 회의 집계
    if (g.meet && !g.meet.result && !this.tallying) {
      const alive = Object.entries(g.players).filter(([, p]) => p.alive).map(([u]) => u);
      const votes = g.meet.votes || {};
      const timeUp = now - g.meet.at >= MEET_DISCUSS_MS + MEET_VOTE_MS;
      // 모두 투표했거나, 한 사람에게 과반이 모였거나(남은 표·남은 시간을 기다리지 않는다: 2026-11-28 건의), 시간이 끝났다
      if (meetDecided(votes, alive) || timeUp) {
        this.tallying = true;
        const r = tallyVotes(votes, alive.length);
        // 추방된 사람의 직업을 결과에 같이 적는다 (2026-11-30 건의). 방장이 읽어 둔 역할에서: 아직 못 읽었으면(막 이어받은 화면) 적지 않고, 화면은 직업 없이 보여 준다
        const role = r.out ? this.rolesCache?.[r.out] ?? null : null;
        const upd: Record<string, unknown> = { 'mafia/game/meet/result': { out: r.out, tie: r.tie, counts: r.counts, at: serverTimestamp(), ...(role ? { r: role } : {}) } };
        if (r.out) upd[`mafia/game/players/${r.out}/alive`] = false;
        update(ref(db), upd).catch(() => {}).finally(() => { this.tallying = false; });
      }
    } else if (g.meet?.result && now - g.meet.result.at >= MEET_RESULT_MS) {
      // 결과 표시 끝: 남은 시체 치우고 다시 진행 (신고된 시체는 신고 때 이미 지워졌다)
      update(ref(db), { 'mafia/game/meet': null, 'mafia/game/bodies': null, 'mafia/game/n': (g.n || 0) + 1 }).catch(() => {});
    }
    // 승패 (방장은 역할을 읽을 수 없으므로 마피아 수는 roles 를 읽어야 한다 → 방장만 읽을 수 있게 하지 않고, 시작 때 기억한 역할로 센다)
    void this.checkEnd(g);
  }
  // 방장만 읽을 수 있는 전체 역할: 승패 판정 · 추방된 사람의 직업 · 끝난 판의 마피아 공개에 쓴다 (방장 자신의 화면에는 보여 주지 않는다). 게임마다 한 번 읽는다
  private rolesCache: Record<string, Role> | null = null;
  private rolesAsk: Promise<Record<string, Role> | null> | null = null;
  private rolesGen = 0; // 판이 바뀌면 올린다: 지난 판에서 보낸 읽기의 답이 새 판에 들어가지 않게
  private hostRoles(): Promise<Record<string, Role> | null> {
    if (this.rolesCache) return Promise.resolve(this.rolesCache);
    if (!this.rolesAsk) {
      const gen = this.rolesGen;
      this.rolesAsk = get(ref(db, 'mafia/roles'))
        .then((s) => { const v = (s.val() as Record<string, Role> | null) || null; if (gen === this.rolesGen) this.rolesCache = v; return gen === this.rolesGen ? v : null; })
        .catch(() => null)
        .finally(() => { this.rolesAsk = null; });
    }
    return this.rolesAsk;
  }
  private async checkEnd(g: MafiaGame): Promise<void> {
    // 회의 중에는 끝내지 않는다. 결과가 나온 뒤에도 그 표시(MEET_RESULT_MS)가 끝날 때까지 기다린다 (2026-11-30, 저장소 주인 결정: 추방으로 판이 끝나는 경우
    // 결과 화면이 1초쯤만 보이고 닫혀서 추방된 사람의 직업이 스쳐 지나갔다). 표시가 끝나는 방장 일(hostPlay)이 회의를 치우면서 이 함수를 부른다: 그때 넘어오는 g 에는 지난 결과가 그대로 있어 통과한다
    if (g.meet && (!g.meet.result || serverNow() - g.meet.result.at < MEET_RESULT_MS)) return;
    const now = serverNow();
    const { done, total } = taskProgress(g);
    let win: Role | null = null, reason = '';
    const sb = this.sab;
    if (sb && !g.meet && sabState(sb, now) === 'lost' && now - sb.at >= FIRE_MS + FIRE_GRACE_MS) { win = 'm'; reason = '불을 끄지 못해 마을이 타 버렸다…'; }
    else if (total > 0 && done >= total) { win = 'c'; reason = '미션을 모두 끝냈다!'; }
    else if (now - g.at > GAME_MAX_MS) { win = 'c'; reason = '15분을 버텨냈다!'; }
    else {
      const roles = await this.hostRoles();
      if (roles) {
        const c = aliveCount(g, roles);
        if (c.mafia === 0) { win = 'c'; reason = '마피아를 모두 찾아냈다!'; }
        else if (c.mafia >= c.citizens) { win = 'm'; reason = '마피아가 마을을 장악했다…'; }
      }
    }
    if (!win) return;
    // 끝나면 마피아였던 사람을 공개한다 (2026-11-30 건의): 끝내는 쓰기에 같이 적는다. 역할을 못 읽었으면 공개 없이 끝낸다
    const all = await this.hostRoles();
    if (this.game?.st === 'play') {
      this.game.st = 'end'; // 중복 쓰기 방지
      const m = all ? Object.fromEntries(Object.keys(all).filter((u) => all[u] === 'm').map((u) => [u, true])) : {};
      await update(ref(db), { 'mafia/game/st': 'end', 'mafia/game/end': { win, reason, at: serverTimestamp(), ...(Object.keys(m).length ? { m } : {}) }, 'mafia/game/meet': null }).catch(() => {});
    }
  }

  // ---- 게임 노드가 바뀔 때 ----
  private onGame(): void {
    const g = this.game, w = this.w;
    if (!g || g.st === 'lobby') { this.rolesCache = null; this.rolesGen++; }
    if (!g) { this.endHandled = ''; this.lobbyToastFor = ''; }
    this.loadMates();
    this.loadGhostRoles();
    this.announce();
    // 모집 알림 (내가 연 게 아니면 한 번)
    if (g?.st === 'lobby' && g.host !== w.uid && this.lobbyToastFor !== g.host + g.at) {
      this.lobbyToastFor = g.host + g.at;
      if (!this.isParticipant(w.uid)) { w.toast(`🕵 ${g.players?.[g.host]?.n || '누군가'} 님이 마피아 모집 중! 내 메뉴 → 🕵 마피아`); w.events.emit('mafiaLobby', { nick: g.players?.[g.host]?.n || '누군가' }); }
    }
    // 유령 채팅 켜고 끄기
    const ghost = this.isGhost(w.uid);
    if (ghost !== this.wasGhost) { this.wasGhost = ghost; w.events.emit('ghost', ghost); }
    // 종료: 이긴 편이면 코인
    // 종료 처리는 게임마다 한 번: end.at 은 내가 쓴 serverTimestamp 가 로컬 추정값 → 서버값으로 바뀌며 두 번 올 수 있어 게임 시작 시각(g.at)으로 구분한다
    if (g?.st === 'end' && g.end && this.endHandled !== String(g.at) && this.isParticipant(w.uid)) {
      this.endHandled = String(g.at);
      const won = (this.role === 'm') === (g.end.win === 'm');
      if (won) { void w.wallet.earn(WIN_COINS); w.events.emit('ach', 'mafiaWin'); } // 업적 수첩: 마피아 승리 (2026-12-07)
      const who = this.whoLine();
      w.events.emit('log', { channel: 'sys', from: '', text: `🕵 마피아 게임 종료: ${g.end.win === 'm' ? '마피아 승리' : '시민 승리'} (${g.end.reason})${who ? ` · ${who}` : ''}${won ? ` · 💰+${WIN_COINS}` : ''}`, ts: serverNow() });
    }
    if (g?.st !== 'play') this.cancelTask();
    this.emit();
  }
}
