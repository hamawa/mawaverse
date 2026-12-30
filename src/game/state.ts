import type { TossMsg } from '../shared/types';
import type { AchFlag } from '../shared/achieve';
import type { Deed } from '../shared/mission';
import type { ContestMgr } from './contest';
import type { CatchLog } from './catchlog';
import type { WalletMgr } from './wallet';
import type { Dir, PlayerState, UserProfile, ServerConfig, RoomState, Channel } from '../shared/types';
import type { MapData } from './map';
import type { Bubble } from './render';
import type { PetSeen } from '../shared/petseen';
import type { Pose } from './sprites';
import type { Engine } from './engine';
import type { Input } from './input';
import type { Emitter } from './emitter';

export interface RemotePlayer {
  uid: string;
  st: PlayerState;
  x: number; y: number;             // 화면 표시용(보간)
  fromX: number; fromY: number;
  toX: number; toY: number;
  prevX: number; prevY: number;     // 마지막 걸음에서 떠난 칸 (펫이 따라올 자리)
  moveStart: number;
  moveDur: number;                  // 이번 한 칸 이동에 쓰는 시간(ms). 상대가 달리면 짧아짐
  lastMoveAt: number;               // 마지막 위치 갱신 시각 (보간 시간 추정용)
  fishAt: number;                   // 찌를 던진 시각 (performance.now). 던지는 동작 재생용
  pose: Pose; poseAt: number; emoteId: number;
  bubble: Bubble | null;
  pushAt: number; pushDir: Dir;
  hitAt: number;                    // 말랑이에 맞은 시각
  blockAt: number;                  // 갑옷으로 막은 시각 (🛡 표시)
  pet?: PetSeen;                    // 그 사람의 펫이 반응할 일 (shared/petseen.ts)
}

export interface LocalPlayer {
  x: number; y: number;             // 논리적 현재 타일(이동 목표)
  fromX: number; fromY: number;
  dispX: number; dispY: number;     // 표시용 보간 좌표
  moveStart: number;
  moveDur: number;                  // 한 칸 이동 시간(ms). Shift 달리기면 STEP_MS/2
  moving: boolean;
  dir: Dir;
  pose: Pose; poseAt: number; emoteId: number;
  bubble: Bubble | null;
  pushAt: number; pushDir: Dir;
  hitAt: number;                    // 말랑이에 맞은 시각 (😵 표시)
  blockAt: number;                  // 갑옷으로 막은 시각 (🛡 표시)
  pushMore: { dx: number; dy: number; dir: Dir } | null; // 장풍에 밀려 도착하면 한 칸 더 밀릴 예정
  stunUntil: number;                // 이 시각까지 이동 불가 (말랑이 스턴)
  lastPushAt: number;               // 밀치기 쿨타임
  locked: boolean;                  // 이동 금지 (지금은 켜는 곳이 없다. 옛 커피 내기 결과 화면용)
  roomId: string | null;
}

export interface LogEntry {
  channel: Channel;
  uid?: string;
  from: string;
  to?: string;
  text: string;
  ts: number;
  self?: boolean;
  id?: string;   // 서버에 적힌 글의 열쇠: 지울 수 있는 채팅(일반 채팅·귓속말)에만 있다
}

export type WorldEvents = {
  log: [LogEntry];
  erase: [{ id: string; uid: string; admin: boolean }]; // 채팅 글이 지워졌다 (uid: 그 글을 쓴 사람 · admin: 관리자가 지웠다)
  toast: [string, boolean?];
  players: [];
  rooms: [];
  config: [ServerConfig];
  profile: [];
  logout: [string];
  toss: [string, TossMsg];          // 누군가(대상 uid)에게 말랑이가 날아갔다
  wave: [number, number, number, number]; // 장풍이 나에게 날아왔다 (fx, fy, tx, ty): 💨 효과용
  hook: [number, number, number, number]; // 갈고리가 나에게 날아왔다 (fx, fy, tx, ty): ⚓ 효과용
  ghost: [boolean];                 // 마피아: 내가 유령이 됐다/풀렸다 (유령 채팅 구독 전환)
  mafiaLobby: [{ nick: string }];   // 마피아 모집이 열렸다 (화면 가운데 알림)
  mafiaSab: [{ kind: number; mafia: boolean }]; // 마피아 사보타지가 걸렸다 (1 안개 · 2 불)
  did: [Deed, number];              // 무엇을 몇 개 했다 (저장된 뒤에. 2026-12-30): 미션과 첫걸음이 센다 (game/mission.ts · game/first.ts)
  ach: [AchFlag];                   // 그 순간에만 알 수 있는 업적이 일어났다 (마피아 승리·그림 퀴즈 1등·경마 적중. game/achieve.ts 가 받아 적는다)
  mafiaRole: [{ mafia: boolean; mates: string[] }]; // 마피아 게임이 시작됐다: 내 직업 (마피아면 동료의 닉네임도. 화면 가운데 알림)
};

// 모듈 간 공유되는 월드 컨텍스트 (world.ts 의 World 클래스가 구현)
export interface WorldCtx {
  uid: string;
  profile: UserProfile;
  sessionId: string;
  isAdmin: boolean;
  map: MapData;                          // 지금 있는 맵
  mapId: string;                         // 지금 있는 맵의 논리 id (shared/maps.ts). MapData.id 와 다르다: 기본 맵은 'main'
  mainMap: MapData;                      // 기본 맵 (마피아 미션 자리·보물 지도처럼 기본 맵에만 있는 것)
  onMyMap(st: { m?: string | null }): boolean; // 그 presence 가 나와 같은 맵에 있나
  bellHeard(uid: string, x: number, y: number): void; // 남이 광장의 종을 쳤다 (x·y 는 그 사람이 선 칸. game/bell.ts)
  petBlocked(uids: unknown, now: number): void; // 이 사람들이 방금 방어로 막았다: 그 펫이 반응한다 (shared/petseen.ts)
  readonly switching: boolean;           // 포탈로 맵을 옮기는 중 (목적지 읽기 ~ 쓰기 완료). 이동·낚시·행동·채팅을 멈춘다
  config: ServerConfig;
  players: Map<string, RemotePlayer>;
  me: LocalPlayer;
  rooms: Record<string, RoomState>;
  engine: Engine;
  input: Input;
  wallet: WalletMgr;
  contest: ContestMgr;
  events: Emitter<WorldEvents>;
  joinedAt: number;
  online: boolean;
  toast(msg: string, err?: boolean): void;
  holdCoins(on: boolean): void;          // 위쪽 코인 표시를 잠깐 붙잡는다 (연출이 끝나기 전에 결과가 코인으로 먼저 보이지 않게. 15초면 저절로 풀린다)
  // 내 낚시·채집 소식: 화면 아래 한 줄 알림 + 개인 기록(도감 "내 기록"). 채팅에는 안 남긴다 (2026-11-09)
  catchNote(kind: 'fish' | 'bug' | 'etc', text: string): void;
  catchLog: CatchLog;
  note(text: string): void;              // 한 줄 알림만 (기록 없음)
  fishCaught(size: number): void;        // 물고기를 잡았다 (꽝 제외): 진행 중인 낚시 내기에 내 최고 크기를 적는다
  fishBooked(): void;                    // 도감에 한 마리 적었다 (꽝 포함. 저장이 끝난 뒤): 업적 수첩과 낚시 칭호가 마릿수를 센다 (2026-12-23)
  batReport(ok: Promise<boolean>, hits: { rp: RemotePlayer; kind: 0 | 1 | 2 }[], wait?: number): void; // 빠따를 쓴 결과를 상대의 반응을 보고 한 줄로 알린다 (world.ts batReport)
  banner(title: string, sub?: string): void; // 화면 가운데 큰 배너 (신화 등급 소식)
  raining(): boolean;                        // 지금 내가 있는 곳에 비가 오나 (바깥 맵만. shared/weather.ts)
  snowing(): boolean;                        // 그 비가 눈인가 (눈 오는 철. 눈 한정 종이 나온다)
  sprout(): 0 | 1 | 2;                       // 접속 표시에 싣는 🌱 (처음 온 사람. game/first.ts)
  sitting(): boolean;                        // 벤치·의자·소파에 앉아 있나
  typing(): boolean;                         // 채팅을 치는 중인가 (막 닫은 뒤 잠깐도. ui.ts Hud.typing): 직접 낚시의 입질이 기다린다
  heldEmote(): number;                       // 고정해 둔 이모트 (없으면 0. 2026-12-22)
  forceLogout(reason: string, replaced?: boolean): void;
  isTileVisible(x: number, y: number): boolean;
  playerAt(x: number, y: number): RemotePlayer | null;
  occupied(x: number, y: number): boolean;
  passThrough(uid: string): boolean;     // 마피아 유령과 산 사람은 서로 지나칠 수 있다
  ghostHidden(uid: string): boolean;     // 나에게 안 보이는 유령인가 (유령은 유령에게만 보인다): 그 사람의 동작 소리도 내지 않는다
  nickOf(uid: string): string;
  setBubble(uid: string, bubble: Bubble): void;
  speak(uid: string, text: string): void;   // 채팅 목소리: 그 사람이 목소리 팩을 쓰면 글의 길이만큼 소리가 난다 (2026-12-23. shared/voice.ts)
  teleportTo(x: number, y: number): Promise<void>;
  // 한 칸(또는 갈고리처럼 여러 칸) 이동 시작. pushedDir: 밀려서 움직이는 방향(애니메이션용). dur: 이동 시간(ms), onDone: 점유 결과
  startStep(nx: number, ny: number, pushedDir?: Dir, opts?: { dur?: number; onDone?: (ok: boolean) => void }): void;
  // 밀치기·끌기를 당했다: 도착한 뒤 PUSH_STUN_MS 동안 못 움직이고 😵 가 뜬다
  stunAfter(moveMs: number): void;
  guardUntil: number;                    // 빠따에 맞아 방어가 깨져 있으면 풀리는 서버 시각 (아니면 0 또는 지난 시각)
  snowBrokenAt: number;                  // 눈사람을 부순(다른 철에는 금도끼·수박·허수아비를 건드린) 서버 시각 (0 = 없음). guardUntil(빠따)과 별개로 SNOW_PENALTY_MS 동안 방어가 깨진다
  snowPenaltyActive(): boolean;          // 지금 그 벌칙을 받는 중인가 (낚시: 이때만 따지러 온 신화가 나온다)
  guardBroken(): boolean;                // 지금 방어(갑옷·펫)가 깨져 있나 (빠따 또는 눈사람 벌칙)
  duelSafe(): boolean;                   // 낚시 내기 중이다: 밀치기·끌기·말랑이·빠따·날라차기·눈덩이를 맞지도 쓰지도 않는다 (2026-12-07, shared/duel.ts)
  untouchable(st: PlayerState): boolean; // 그 사람은 건드릴 수 없다: 카지노 안에 있거나 낚시 내기 중이다
  homeSafe(): boolean;                   // 벽돌집 안에 있다: 밀치기·끌기·말랑이가 안 통한다 (2026-11-17, shared/home.ts)
  kickBarred(by: string, to: string): boolean; // 구경꾼(by)은 마피아 게임에 낀 사람(to)을 날라차기로 날릴 수 없다. 참가자끼리는 된다 (2026-12-24)
  homeMarks(): { sd?: number; hz?: boolean }; // presence 에 실을 든든함(sd)·겨울잠(hz) 표시
  cardNow(): string;                     // presence 에 실을 프로필 카드 한 줄 (전부 기본이면 빈 글자. shared/card.ts)
  breakGuard(byNick: string, dark?: boolean): void; // 빠따에 맞았다: GUARD_BREAK_MS 동안 방어 없음. dark: 어둠의 빠따 (누가 쳤는지 알리지 않는다)
  petGuard(): boolean;                   // 펫 Lv8 이상: 밀치기·장풍·말랑이·끌기·갈고리를 갑옷처럼 막는다
  petReflect(): boolean;                 // 막은 보통 밀치기·말랑이를 되받아칠지 (80%)
  leaveForTeleport(): void;             // 순간이동 전 정리: 낚시 취소, 방에 있으면 나감
  canStep(nx: number, ny: number, pushed?: boolean): boolean; // pushed: 밀치기·끌기로 움직이는 걸음 (밀려서는 카지노에 못 들어간다)
  canSeat(x: number, y: number): boolean; // 밀치기·끌기로 앉힐 수 있는 자리인가: 빈 벤치·의자·소파 (2026-12-22)
  seatBy(x: number, y: number, pushedDir: Dir | undefined, dur: number): void; // 그 의자로 옮겨 앉는다 (dur: 옮겨 가는 시간 ms)
  settleIfStalled(): void;              // 화면 갱신이 멈춘 동안(뒤쪽 탭) 끝나지 않은 걸음을 마무리
  reloadForUpdate(min: number): void;   // config/minVersion 이 올라 새로고침이 필요
}
