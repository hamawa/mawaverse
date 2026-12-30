import type { ContestCfg } from './contest';
import type { Equip, GiftMark } from './shop';
import type { CardPick } from './card';
import type { SoldMark } from './sell';
import type { GiveMark } from './give';
import type { FishTitlePick } from './fishtitle';
import type { TvShare } from './youtube';
import type { Bday } from './birthday';

export type Dir = 0 | 1 | 2 | 3; // 0 아래, 1 왼쪽, 2 오른쪽, 3 위

export interface UserProfile {
  id: string;
  nick: string;
  avatar: string;
  losses: number;
  createdAt: number;
  lastLoginAt?: number;
  lastLoss?: { room: string; round: number } | null;
  lastMsg?: number;
  lastAll?: number;
  lastPos?: { x: number; y: number; d?: Dir; m?: string } | null; // d: 바라보던 방향 (다시 들어올 때 복원), m: 맵 id (없으면 기본 맵)
  own?: Record<string, boolean>;   // 상점에서 산 꾸미기 (품목 id → true). false 는 가졌다가 판 것 (2026-11-26. 가진 것으로 치지 않는다)
  eq?: Equip | null;                // 착용 중인 꾸미기
  gifts?: Record<string, true>;    // 선물로 받은 품목 (보낸 사람이 own 과 함께 적는다)
  gift?: GiftMark | null;          // 마지막으로 받은 선물 (알림용)
  mis?: unknown;                   // 미션에서 오늘 · 이번 주에 센 것 (2026-12-30. shared/mission.ts progressOf)
  ach?: Record<string, boolean>;   // 업적 수첩의 달성 표시 (2026-12-07. 표시 id → true. shared/achieve.ts)
  card?: CardPick | null;          // 프로필 카드에 고른 것 (2026-12-14. 배경·테두리·표정·대표 업적. shared/card.ts)
  sold?: SoldMark | null;          // 캔 것 팔기의 오늘 판 수 (2026-12-14. d 한국 날짜의 0시 · g 금덩이 · w 나무. shared/sell.ts)
  gv?: GiveMark | null;            // 코인 주기의 오늘 준 합계 (2026-12-17. d 한국 날짜의 0시 · s 합계 · k 마지막 열쇠. shared/give.ts. 하루 한도는 규칙도 본다)
  wc?: number;                     // 지금까지 캔 나무 (2026-12-16. 나무꾼·환경파괴범 칭호의 조건. home.ts 가 나무를 받는 쓰기에 같이 올린다. 처음 값은 shared/home.ts woodPast)
  vt?: Record<string, number> | null; // 목소리 팩마다 고른 목소리의 번호 (2026-12-23. 팩 id → 번호. shared/voice.ts)
  ftt?: FishTitlePick | null;      // 낚시 칭호가 보일 단계 (2026-12-23. s 단계 1~7 · k 지나온 이름을 골라 두었다. shared/fishtitle.ts)
  brk?: Record<string, number>;    // 강화하다 낚싯대가 부서진 횟수 (2026-12-22. 칸 이름은 shared/shop.ts breakKey: rod2 명품 · rod3-{각성 단계} 킹)
  bday?: Bday | null;              // 생일 (2026-12-28. md 월·일 · d 마지막 파티의 날짜 번호. 한 번 등록하면 못 바꾼다. 쓰는 것은 서버 도우미뿐: shared/birthday.ts)
  snowBrokenAt?: number;           // 눈사람을 마지막으로 부순 서버 시각 (벌칙 SNOW_PENALTY_MS. 쓰기는 규칙이 now 와 같을 때만 받는다)
}

export interface PushEvent { f: string; dx: number; dy: number; t: number; n?: number; r?: boolean; b?: number; k?: 1 | 2; p?: string; i?: string } // k=1: 날라차기로 맞은 사람, k=2: 그 충격파 대상 (p: 맞은 사람 uid). 둘 다 같은 쓰기의 farms/{보낸 사람}/k 와 규칙이 묶는다. n=2: 장풍 (앞 4×4칸 범위, 두 칸 밀림. 규칙이 보유를 확인). r: 거북이 등껍질이 되받아친 것 (다시 되받지 않는다)
// 말랑이: 던진 사람(f)과 그 위치(fx,fy), 겨냥한 칸(tx,ty). players/{target}/toss 에 잠깐 실린다. r: 등껍질에 튕겨 되돌아온 것
export interface TossMsg { f: string; fx: number; fy: number; tx: number; ty: number; t: number; r?: boolean; b?: number; s?: 1 }
// s=1: 스키 장갑 눈덩이 (겨울 눈싸움, shared/shop.ts SKI_GLOVES). 방어 무시 스턴이라 b(빠따)·r(되받아침)과 같이 쓰지 않는다. 규칙이 보낸 사람의 장갑 보유·착용과 겨울 맵을 본다
// 끌기: 끄는 사람(f)이 나를 (x,y) 칸으로 당긴다. 보통 끌기는 f 가 한 칸 물러난 뒤 비운 자기 자리, 갈고리(k='hook', 규칙이 보유 확인)는 f 의 바로 앞 칸
export interface PullEvent { f: string; x: number; y: number; t: number; k?: 'hook'; b?: number }
// 위 세 메시지의 b=1: 빠따로 방어를 깨는 타격 (2026-11-11). 받는 쪽은 갑옷·펫 방어를 건너뛰고, 그때부터 GUARD_BREAK_MS 동안 방어가 깨진다. 규칙이 보낸 사람의 지갑 bt 가 같은 쓰기에서 줄었는지 본다
// 관리자가 나를 (x,y)로 보낸다 (광장으로 보내기). 규칙이 f 가 관리자인지 확인
export interface TpEvent { f: string; x: number; y: number; t: number }

export interface PlayerState {
  n: string;            // nick
  a: string;            // avatar preset id
  x: number;
  y: number;
  d: Dir;
  s: string;            // session id
  e?: { t: number; at: number; h?: number } | null; // emote id + 시각. h: 1 이면 뗄 때까지 이어지는 이모트 (2026-12-22, world.ts "이모트 고정")
  r?: string | null;    // 들어가 있는 방(카지노) id. 이 값이 있는 사람은 밀치기·끌기·말랑이로 건드릴 수 없다
  push?: PushEvent | null;
  toss?: TossMsg | null;
  pull?: PullEvent | null;
  tp?: TpEvent | null;
  j?: number;           // joined at
  hb?: number;          // last heartbeat (server time)
  f?: { x: number; y: number; a?: number; r?: number; s?: number; w?: number } | null; // 낚시 중이면 찌가 있는 물 타일 (a=1: 자동 회수 버프 중, r: 낚싯대 등급, s: 강화 성, w: 킹 낚싯대의 각성 단계)
  h?: string | null;    // 착용한 모자
  hp?: string | null;   // 머리핀 (2026-11-26. 모자와 따로 쓴다)
  wg?: string | null;   // 날개
  bl?: string | null;   // 손에 드는 것 (풍선)
  nc?: string | null;   // 이름표 색
  fx?: string | null;   // 이동 이펙트
  bb?: string | null;   // 말풍선 꾸미기 (2026-11-20. 일반 채팅 말풍선의 모양·글꼴. game/bubbles.ts)
  vo?: string | null;   // 목소리 팩 (2026-12-23. 채팅을 칠 때 나는 소리. shared/voice.ts)
  vt?: number | null;   // 그 팩에서 고른 목소리의 번호 (없으면 첫 목소리. 표시용이라 규칙이 보지 않는다)
  tt?: string | null;   // 칭호 (2026-11-18. 닉네임 바로 위에 뜬다)
  ttn?: string | null;  // 작명 칭호의 글자 (2026-11-27. 작명 칭호 tt-custom 을 달고 있을 때만. 8자까지)
  tl?: number | null;   // 낚시 칭호의 단계 1~7 (2026-12-23. 낚시 칭호 tt-fish 를 달고 있을 때만. 표시용이라 규칙이 보지 않는다. shared/fishtitle.ts)
  si?: boolean | null;  // 앉아 있다 (2026-11-18): 바라보는 쪽 옆 칸의 벤치·의자·소파 위에 그린다. 실제 자리(x, y)는 그대로
  pt?: string | null;   // 데리고 다니는 펫 (품목 id)
  ph?: string | null;   // 펫 모자 (2026-11-20)
  pg?: string | null;   // 펫 안경
  pn?: string | null;   // 데리고 다니는 펫의 이름 (8자까지)
  cd?: string | null;   // 프로필 카드 (2026-12-14): "배경.테두리.표정.뱃지,뱃지,뱃지.업적 달성 수". 표시용이라 규칙이 보지 않는다 (shared/card.ts decodeCard 가 모양을 거른다)
  yt?: TvShare | null;  // 마와폰으로 따로 보는 영상 (2026-12-23. 남이 같이 볼 수 있게. 나만 보기면 없다. 표시용이라 규칙이 보지 않는다: shared/youtube.ts tvShare 가 모양을 거른다)
  tw?: string | null;   // 유튜브로 보고 있는 것 (2026-12-28 건의: 같이 보는 사람 목록): 'club' 다 같이 보기(클럽 방송) · 다른 사람 영상이면 그 사람의 uid. 표시용이라 규칙이 보지 않는다 (shared/youtube.ts tvWith)
  rs?: number | null;   // 낚싯대 강화 성 (보이는 성: 킹이면 킹 성. 2026-11-20 프로필 표시용. 규칙이 지갑과 대조하지는 않는다)
  pl?: number | null;   // 그 펫의 누적 먹이(경험치). 남들이 크기·방어(Lv8 이상이면 밀치기 무효)를 보는 데 쓴다 (규칙: 지갑 px 이하)
  pa?: boolean | null;  // 철벽 갑옷 입는 중 (밀치기 무효)
  ta?: boolean | null;  // 푹신 갑옷 입는 중 (말랑이 무효)
  z?: boolean | null;   // 탭이 뒤에 있어 자리 비움 (💤 표시)
  v?: number;           // 클라이언트 버전 (CLIENT_VERSION). 규칙이 입장할 때 config/minVersion 이상인지 본다
  m?: string | null;    // 있는 맵 id (shared/maps.ts). 없으면 기본 맵 (옛 클라이언트와 같다)
  mn?: boolean | null;  // 금광에서 채광 중 (곡괭이질이 남에게 보이게. 곡괭이질마다 쓰지 않고 켜고 끌 때만)
  fd?: number | null;   // 낚시 내기 중 (2026-12-07): 내기가 끝나는 서버 시각. 그때까지 이 사람은 건드릴 수 없다 (shared/duel.ts fishDuelMarked. 보내는 쪽이 보고 미리 건너뛴다)
  nd?: boolean | null;  // 내기 신청을 받지 않는다 (2026-11-12. 신청하는 쪽이 보고 미리 막는다)
  sn?: number | null;   // 눈사람을 부순 서버 시각 (users/{uid}/snowBrokenAt 과 같은 값. SNOW_PENALTY_MS 동안은 갑옷·펫 방어가 없고, 벌칙 중에는 규칙이 이 칸을 빼지 못하게 한다)
  sd?: number | null;   // 든든함: 겨울잠으로 쌓은 빠따 막기 횟수 1~3 (shared/home.ts. 표시용: 실제 판정은 맞는 쪽이 자기 homes 값으로 한다)
  hz?: boolean | null;  // 집 침대에서 겨울잠 자는 중 (😴 표시)
  bk?: { u: string; t: number } | null; // 방금 방어에 막힌 밀치기·끌기 (2026-12-30): 막은 사람의 uid(여럿이면 쉼표로)와 서버 시각. 그 사람의 펫이 모두의 화면에서 반응하게 하는 표시다 (shared/petseen.ts)
  nb?: number | null;   // 🌱 처음 온 사람 (2026-12-30, shared/first.ts): 1 아직 인사 전 · 2 인사했음. 첫걸음을 끝내거나 이레가 지나면 없다
  gb?: number | null;   // 빠따에 맞아 방어(갑옷·펫)가 깨진 상태: 풀리는 서버 시각. 이 시각까지는 누구의 밀치기·말랑이·끌기도 통한다
}

export type Channel = 'near' | 'all' | 'w' | 'sys' | 'notice' | 'g' | 'dr' | 'mg'; // mg: 확성기 (2026-12-23. 화면에서만 쓴다). g: 마피아 유령 채팅. dr: 그림방 안의 채팅과 진행 안내 (2026-12-16 건의: 밖의 채팅과 구별되게. 화면에서만 쓰는 값이다). (파티 채팅 'p' 는 2026-11-10 파티 기능과 함께 삭제)

// del·a: 글이 아니라 "이 열쇠의 글을 지웠다"는 표시 (서버 도우미가 적는다. a 1: 관리자가 지웠다). shared/erase.ts
export interface ChatMsg { u: string; n: string; t: string; c: 'near' | 'all'; x: number; y: number; ts: number; m?: string; del?: string; a?: number } // m: 보낸 맵 (없으면 기본 맵)
export interface WhisperMsg { f: string; fn: string; t: string; ts: number; x: number; y: number; del?: string }
export interface GhostMsg { u: string; n: string; t: string; ts: number } // 마피아 유령 채팅 (mafia/chat)

export interface RoomMember { n: string; ready: boolean; losses: number; at: number } // ready·losses: 옛 커피 내기 칸. 규칙이 요구해서 남겨 둔다 (값은 안 쓴다)
export interface RoomState {
  cap: number;
  round: number;
  state: 'open' | 'result';
  members?: Record<string, RoomMember>;
}

export type BoardCat = 'patch' | 'promo' | 'meet' | 'junk'; // 패치 노트(관리자만 쓴다. 2026-11-12) · 홍보 · 벙개 · 똥글
export interface Post { title: string; body: string; u: string; n: string; ts: number; cc?: number; cat?: BoardCat } // cat 없는 글은 분류 도입 전의 옛 글
export interface Comment { u: string; n: string; t: string; ts: number }

export interface ServerConfig {
  maxPlayers: number;
  maintenance: { on: boolean; message: string };
  announcement: { text: string; ts: number } | null;
  activeMap: string;
  logRetention: { chat: number; conn: number };
  allCooldownSec: number;
  boardRetention: number;
  prices?: Record<string, number>; // 상점 가격 덮어쓰기 (품목 id → 코인). 없으면 코드 기본값
  contest?: ContestCfg;            // 낚시 대회 일정
  casinoMax?: number;              // 경마 한 번 최대 배팅 (규칙이 강제. 없으면 10000)
  minVersion?: number;             // 이 값보다 낮은 CLIENT_VERSION 의 접속자는 스스로 새로고침한다
  duelFee?: number;                // 1:1 내기(주사위·포커·낚시 내기) 수수료 %. 판돈 합계에서 떼고 없앤다 (없으면 5)
  patchNote?: { id: string; t: string } | null; // 가장 최근 패치 노트 글(board/posts 의 id, 제목). 안 본 사람에게 채팅창으로 한 줄 알린다
  hoursBlock?: boolean;            // 평일 09:00~18:00 KST 이용 차단을 켤지 (관리자 설정, 기본 꺼짐). 켜져 있으면 보안 규칙이 서버 시각으로 막는다
}

export interface ConnLog { u: string; n: string; type: 'join' | 'leave'; ts: number }
export interface ChatLog { u: string; n: string; c: Channel; to?: string; toNick?: string; t: string; ts: number; a?: number; x?: number } // x: 지운 글 (1 쓴 사람이 · 2 관리자가. shared/erase.ts)
export interface AdminLog { action: string; target?: string; detail?: string; ts: number }
