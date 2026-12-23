// 확성기 (2026-12-23, v107, 저장소 주인 요청): 상점에서 정해 둔 대사와 목소리를 골라 사면 그 자리에서 접속한 모두에게 목소리로 나간다.
//  - 대사와 목소리는 정해져 있다: 미리 만들어 둔 소리 파일(public/voice/v1/mega/{대사 두 자리}-{목소리}.mp3)을 저마다의 화면이 받아서 튼다.
//    글을 그 자리에서 읽어 주는 방식은 쓰지 않는다(저장소 주인 결정: 기기에 든 목소리는 쓰지 않는다). 대사는 저장소 주인이 골랐다. 파일을 만드는 법은 tools/gen-voice.py.
//  - 판정과 돈은 서버 도우미가 한다(worker/src/mega.ts, 액션 megaShout { l 대사 번호, v 목소리 번호 }): 값을 빼고 srv/pub/mega 를 고친다.
//    srv/pub 은 서버 도우미만 쓰고 승인된 사람이 읽는 자리다 (규칙은 읽기 한 줄). 한 사람 10분에 한 번도 서버 도우미가 지킨다.
//  - 대사는 끝에만 더할 것: 번호가 목록의 자리이고 소리 파일의 이름이다.
import { VOICE_DIR, VOICE_CUTE_ID, voiceTones } from './voice';

export const MEGA_LINES: readonly string[] = [
  '마피아 하실 분! 광장으로 모이세요!',
  '그림 퀴즈 한 판 하실 분 구합니다!',
  '클럽에서 파티합니다! 춤추러 오세요!',
  '경마장으로 모이세요! 곧 출발합니다!',
  '낚시 대회 곧 시작합니다!',
  '신화 잡았습니다! 야호오오!',
  '떡상! 가즈아아! (웃음소리)',
  '인버스! 가즈아아! (웃음소리)',
  '(한숨)',
  '(한숨) 낚싯대 또 터졌습니다.',
  '와 좀 주세요. 도와주세요.',
  '여러분, 제가 왔습니다!',
  '퇴근시켜 주세요! 제발요!',
  '저 먼저 갑니다. 모두 내일 봬요!',
  '배고파 죽겠습니다. 밥 먹으러 갑시다!',
  '모두 식사 맛있게 하세요!!',
  '그만 때리세요 흑흑 아파요..',
  '저 놈 잡아라!!',
  '마와폰 볼 사람!',
  '놀러와요! 우리 집에!',
];
/** 목소리는 귀여운 목소리 팩과 같은 네 사람이다 */
export const MEGA_VOICES: readonly { name: string; file: string }[] = voiceTones(VOICE_CUTE_ID).map((t) => ({ name: t.name, file: t.file! }));
export const megaFile = (l: number, v: number): string => `${VOICE_DIR}/mega/${String(l + 1).padStart(2, '0')}-${MEGA_VOICES[v].file}.mp3`;

export const MEGA_ID = 'megaphone';        // 가격표의 칸 (shop.ts MEGAPHONE)
export const MEGA_PRICE = 10000;           // 한 번에 (2026-12-23 에 3만으로 냈다가 같은 날 저장소 주인이 내렸다). 관리자 설정의 가격표에서 바꿀 수 있다
export const MEGA_GAP_MS = 10 * 60 * 1000; // 한 사람이 다시 쓰기까지
export const MEGA_FRESH_MS = 8000;         // 접속했을 때 이보다 오래된 방송은 다시 틀지 않는다
export const MEGA_PATH = 'srv/pub/mega';

const whole = (v: unknown, n: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n;
export const isMegaLine = (v: unknown): v is number => whole(v, MEGA_LINES.length);
export const isMegaVoice = (v: unknown): v is number => whole(v, MEGA_VOICES.length);

// 서버에 적힌 모양: 마지막 방송 하나와, 10분 안에 쓴 사람들의 시각(q)
export interface MegaShout { at: number; u: string; n: string; l: number; v: number }
export type MegaUses = Record<string, number>;
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** 마지막 방송. 모양이 이상하거나 모르는 대사(새 화면이 더한 것)면 null */
export function megaOf(raw: unknown): MegaShout | null {
  const m = rec(raw);
  return m && typeof m.at === 'number' && typeof m.u === 'string' && typeof m.n === 'string' && isMegaLine(m.l) && isMegaVoice(m.v) ? { at: m.at, u: m.u, n: m.n, l: m.l, v: m.v } : null;
}
/** 아직 10분이 안 지난 사용 기록만 남긴다 (쓸 때마다 이렇게 줄여 적어서 쌓이지 않는다) */
export function megaUses(raw: unknown, now: number): MegaUses {
  const out: MegaUses = {};
  for (const [u, at] of Object.entries(rec(rec(raw)?.q) ?? {})) if (typeof at === 'number' && at > now - MEGA_GAP_MS) out[u] = at;
  return out;
}
/** 그 사람이 다시 쓰기까지 남은 시간 (ms. 지금 쓸 수 있으면 0) */
export function megaLeft(raw: unknown, uid: string, now: number): number { const at = megaUses(raw, now)[uid]; return at ? Math.max(0, at + MEGA_GAP_MS - now) : 0; }
