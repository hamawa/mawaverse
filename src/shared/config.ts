import { DEFAULT_CONTEST } from './contest';
import type { ServerConfig } from './types';
import type { RaceHours } from './derby/time';

export const APP_NAME = 'MawaVerse';
export const TILE = 32;             // 타일 한 변 (아트 픽셀)
export const STEP_MS = 160;         // 한 칸 이동 시간
export const CHAT_MAX_LEN = 100;
export const PUSH_COOLDOWN_MS = 10000;
export const PUSH_STUN_MS = 500;    // 밀치기·끌기를 당한 사람은 도착한 뒤 이만큼 못 움직인다 (😵)
export const WATER_TURN_HOLD_MS = 400; // 물가에서 물 쪽으로 돌아선 뒤 이만큼 계속 누르고 있어야 물로 들어간다 (짧게 누르면 바라보기만, 2026-11-09)
export const HOOK_SLIDE_MS = 90;    // 갈고리에 끌려올 때 한 칸당 시간
export const BELL_COOLDOWN_MS = 5000; // 광장의 종: 한 사람이 다시 칠 수 있을 때까지 (2026-12-30 저장소 주인 결정)
export const ALL_COOLDOWN_MS = 10000;
export const MSG_MIN_INTERVAL_MS = 400;
export const HEARTBEAT_MS = 45000;  // presence 하트비트 주기
export const STALE_MS = 120000;     // 하트비트가 이만큼 없으면 접속 끊김으로 간주 (database.rules.json 의 players 규칙과 같은 값)
export const AFK_AFTER_MS = 60000;  // 탭이 이만큼 뒤에 있으면 자리 비움(💤) 표시
export const LEAVE_NOTICE_MS = 180000; // 퇴장 알림을 이만큼 늦춘다: 그 안에 돌아오면 퇴장·입장 둘 다 알리지 않는다 (폰의 앱 전환·PC 절전으로 잠깐 끊긴 사람. 2026-11-20)
// 규칙·지갑 형식처럼 옛 클라이언트가 못 쓰게 되는 변경을 배포할 때마다 1씩 올린다. config/minVersion 이 이 값보다 크면 그 클라이언트는 스스로 새로고침한다
export const CLIENT_VERSION = 121; // 121: 광장의 종 (옛 화면에는 종이 안 보이고 그 자리를 걸어서 지나간다. 깨지는 것은 없다). 120: 첫걸음 2단계(장비 갖추기) · 직접 낚시하다 채팅을 켜도 낚시가 끊기지 않는다 · 보낸 글을 지우기 전에 묻는다 · 채팅창 숨기기는 묻지 않는다 (규칙은 그대로라 옛 화면과 섞여도 깨지는 것이 없다). 119: 첫걸음 · 자주 묻는 질문 · 미션 · 이름표 설정 · 남의 펫도 반응 · 반딧불이 펫 · 빈 썰매·루돌프·산타는 크리스마스 철에만 (옛 화면에서는 1월 말까지 눈이 올 때 계속 나오고, 남의 반딧불이가 안 보인다). 버전을 올리면 shared/guide.ts 의 GUIDE_REVIEWED 도 같이 (시험이 본다). 118: 광장의 미니맵 (옛 화면에는 없을 뿐 깨지는 것이 없다). 117: 현규의 이름과 탭 (옛 화면에는 다른 이름으로 다른 탭에 있다). 116: 새 캐릭터 둘(현규 · 꿀벌) · 나중에 나온 펫 열여섯 마리의 특성 (옛 화면에는 새 캐릭터를 고른 남이 첫 캐릭터로 보인다). 115: 새 펫 열 마리 (옛 화면에는 남이 데리고 다니는 새 펫이 안 보인다). 114: 생일 공개 (옛 화면에는 남이 공개한 생일이 안 보인다). 113: 생일 파티 · 자동 낚시 1시간까지 채우기 · 유튜브 창을 가리지 않기 · 같이 보는 사람 · 몰컴 모드의 입장·퇴장 글 (옛 화면에는 생일 케이크가 안 보이고, 클럽 방송을 보고 있어도 남의 '같이 보는 사람'에 안 나온다). 112: 얼음 낚시터가 수상한 낚시터로 바뀌어 맵의 크기와 막힌 칸이 다르고, 집에 곤충도 박제한다. 111: 다른 기기에서 하다가 새로고침 없이 돌아온 화면이 도감의 마릿수를 다시 읽는다 ("기록 저장에 실패했습니다"). 110: 마피아끼리는 처치할 수 없고, 마피아 게임 중에도 참가자가 날라차기를 쓰고 맞는다. 새 캐릭터 x102~x104 (옛 화면의 마피아는 동료를 처치할 수 있고, 옛 화면의 참가자는 날라차기에 안 맞고, 새 캐릭터는 첫 캐릭터로 보인다). 109: 자리를 비운 채 다시 붙은 사람의 입장 알림을 뺐다 (옛 화면에는 전처럼 뜬다. 깨지는 것은 없다). 108: 마와폰 따로 보기의 예약 (옛 화면과 섞여도 깨지는 것이 없다). 107: 낚은 마릿수로 이름이 바뀌는 낚시 칭호 · 강태공은 누적 1등 한 명 · 마와폰의 따로 보기와 다른 사람 영상 같이 보기 (옛 화면은 남의 낚시 칭호를 그리지 못하고, 따로 보는 영상을 같이 볼 수 없다). 106: 채팅 지우기 (옛 화면에서는 지운 글이 그대로 남고, 지웠다는 표시가 새 글처럼 뜬다). 105: 날라차기로 날아가다 의자에 앉기 · PC 숫자 키를 꾹 눌러 이모트 고정 · 길게 누르기와 끌기 표시 · 빠따 버튼 자리 (옛 화면은 차여도 의자 앞에서 멈춘다). 104: 앉은 채로 다시 들어오기 · 밀거나 당겨서 의자에 앉히기 · 이모트 고정 · 폰의 빠따 버튼 (옛 화면은 남의 고정한 이모트를 잠깐만 보고, 의자 쪽으로 밀어도 안 앉는다). 103: 화폐 이름 "코인" → "와" · 상점 하위 탭 · 도움말 숫자 키의 이모트 그림 · TAB 사용 설정 판. 102: 0 키의 밀치기 삭제 · PC 채팅창 숨기기 · 내 메뉴 순서 · 로그아웃을 설정 창으로 · 집 창의 탭 모양 · 관리자 화면의 비밀번호 초기화. 101: 신화 보상 1만 · 크리스마스 이틀 · 설정 창 · 몰컴 모드 · 새 도움말
// 코인 획득 속도 상한(10분 창 wt/we, config/earnCap)은 2026-11-10 에 없앴다: 자동 낚시 + 미끼 + 상위 낚싯대 조합에서 정상 플레이인데 지급이 막히는 일이 있어서. 옛 지갑의 wt/we/md 칸은 남아 있어도 무시한다
export const BUBBLE_MS = 6000;
export const EMOTE_MS = 1800;

export interface EmoteDef { id: number; key: string; name: string; icon: string; desc: string }
export const EMOTES: EmoteDef[] = [
  { id: 1, key: '1', name: '인사', icon: '👋', desc: '손 흔들기' },
  { id: 2, key: '2', name: '점프', icon: '⤴', desc: '폴짝' },
  { id: 3, key: '3', name: '웃기', icon: '😄', desc: '하하' },
  { id: 4, key: '4', name: '울기', icon: '😢', desc: '흑흑' },
  { id: 5, key: '5', name: '잠자기', icon: '💤', desc: 'zzz' },
  { id: 6, key: '6', name: '하품', icon: '🥱', desc: '하암' },
  { id: 7, key: '7', name: '화내기', icon: '💢', desc: '부들부들' },
  { id: 8, key: '8', name: '하트', icon: '❤', desc: '사랑해요' },
  { id: 9, key: '9', name: '춤', icon: '🎵', desc: '신난다' },
  { id: 10, key: 'E', name: '밀치기', icon: '👊', desc: '앞사람 한 칸 밀기 (쿨타임 10초, 상점에서 단축)' },
  { id: 14, key: 'R', name: '끌기', icon: '🧲', desc: '앞사람을 내 자리로 끌어오고 나는 한 칸 물러남 (밀치기와 쿨타임 공유). 갈고리가 있으면 앞 4칸 안의 한 명을 무작위로' },
];

export const DEFAULT_CONFIG: ServerConfig = {
  maxPlayers: 60,
  maintenance: { on: false, message: '서버 점검 중입니다. 잠시 후 다시 접속해 주세요.' },
  announcement: null,
  activeMap: 'default',
  logRetention: { chat: 2000, conn: 2000 },
  allCooldownSec: 10,
  boardRetention: 300,
  contest: { ...DEFAULT_CONTEST },
  hoursBlock: false,
};

// 경마공원 운영 시간 config/raceHours. 읽은 값(타입 없음)을 time.ts 가 받는 모양으로: 객체가 아니면 null(= 휴장). 칸의 s·e 검사는 raceSlot 이 한다
export function normalizeRaceHours(raw: unknown): RaceHours | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { on?: unknown; d?: unknown };
  return { on: r.on, d: r.d && typeof r.d === 'object' ? (r.d as RaceHours['d']) : null };
}
// 이미 읽어 둔 config(타입에 없는 raceHours 칸 포함)에서 꺼낸다
export function raceHoursOf(cfg: object | null | undefined): RaceHours | null {
  return normalizeRaceHours((cfg as { raceHours?: unknown } | null | undefined)?.raceHours);
}
