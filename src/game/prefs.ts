// 화면 설정 (2026-12-21, v101, 저장소 주인 요청: 게임 안의 "설정" 창). 화면 밝기 · 채팅창 바탕 색과 투명도 · 몰컴 모드 · 채팅 목소리와 확성기 소리(2026-12-23).
// 이 브라우저에만 저장한다 (localStorage 'mv-prefs'): 서버로 가는 것이 없고 남에게 보이지 않는다.
// 낮밤 효과·화면 꺼짐 방지·소리는 전부터 쓰던 저마다의 칸(mv-daylight-off · mv-wakelock · mv-sound)에 그대로 있다: 설정 창은 그것들을 한곳에 모아 보여 줄 뿐이다.
// 모듈을 읽을 때는 아무것도 만들지 않는다 (Node 의 테스트에서도 불러온다): 화면에 입히는 것은 applyPrefs 를 불렀을 때다.

// 화면 밝기 (%): 화면 전체 위에 검은 막을 얹어 어둡게 한다. 누르는 것은 그대로 통과한다. 너무 어두워 설정을 되돌리지 못하는 일이 없게 아래쪽을 막는다
export const BRIGHT_MIN = 30;
export const BRIGHT_MAX = 100;
// 채팅창 바탕 색: 글자가 흰색이라 어두운 빛깔만 둔다
export interface ChatColor { id: string; name: string; rgb: readonly [number, number, number] }
export const CHAT_COLORS: readonly ChatColor[] = [
  { id: 'green', name: '기본', rgb: [6, 12, 8] },
  { id: 'black', name: '검정', rgb: [0, 0, 0] },
  { id: 'navy', name: '남색', rgb: [12, 20, 46] },
  { id: 'purple', name: '보라', rgb: [34, 18, 48] },
  { id: 'brown', name: '갈색', rgb: [44, 28, 16] },
];
// 채팅창 투명도 (%): 0 = 바탕이 꽉 찬다, 100 = 바탕이 안 보인다 (글자는 그림자가 있어 그대로 읽힌다). 처음 값은 전부터 쓰던 진하기 0.38
export const CHAT_CLEAR_DEFAULT = 62;

// voice: 목소리 팩을 쓰는 사람의 채팅 목소리를 들을까 · mega: 확성기를 목소리로 들을까 (글은 언제나 보인다). 처음에는 둘 다 듣는다 (게임 소리가 켜져 있을 때만 난다)
// minimap: 광장의 미니맵 (minimap.ts). walk 걸을 때만 · on 계속 · off 끄기
// minimapAt: 끌어 옮긴 미니맵의 자리 (2026-12-30). 화면에서 남는 너비·높이에 대한 비율(0 왼쪽·위 ~ 1 오른쪽·아래)이라 창 크기나 화면 방향이 바뀌어도 화면 안에 남는다. null 이면 처음 자리
export type MinimapMode = 'walk' | 'on' | 'off';
export const MINIMAP_MODES: readonly { id: MinimapMode; name: string }[] = [{ id: 'walk', name: '걸을 때만' }, { id: 'on', name: '계속' }, { id: 'off', name: '끄기' }];
export interface MinimapAt { x: number; y: number }
// names: 이름표 (2026-12-30. 이름 · 칭호 · 벌칙 칭호 · 찌 위의 "자동 ★n" · 펫 이름). all 항상 · auto 사람이 겹친 곳에서만 줄인다(shared/overlap.ts) · tap 누를 때만(한 번 더 누르면 메뉴) · off 끄기
export type NamesMode = 'all' | 'auto' | 'tap' | 'off';
export const NAMES_MODES: readonly { id: NamesMode; name: string; note: string }[] = [
  { id: 'all', name: '항상', note: '모두 보여요.' }, { id: 'auto', name: '자동', note: '겹친 곳만 줄여요.' },
  { id: 'tap', name: '누를 때만', note: '또 누르면 메뉴예요.' }, { id: 'off', name: '끄기', note: '모두 숨겨요.' },
];
export interface Prefs { bright: number; chatColor: string; chatClear: number; stealth: boolean; voice: boolean; mega: boolean; minimap: MinimapMode; minimapAt: MinimapAt | null; names: NamesMode }
export const DEFAULT_PREFS: Readonly<Prefs> = { bright: BRIGHT_MAX, chatColor: CHAT_COLORS[0].id, chatClear: CHAT_CLEAR_DEFAULT, stealth: false, voice: true, mega: true, minimap: 'walk', minimapAt: null, names: 'all' };

const clamp = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
const spot = (v: unknown): MinimapAt | null => {
  const p = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, ok = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1;
  return ok(p.x) && ok(p.y) ? { x: p.x, y: p.y } : null;
};
// 저장된 글자에서 설정을 읽는다: 모양이 이상한 값은 처음 값으로 돌린다 (손으로 고친 값·옛 값)
export function parsePrefs(raw: string | null | undefined): Prefs {
  let v: Record<string, unknown> = {};
  try { const j: unknown = raw ? JSON.parse(raw) : null; if (j && typeof j === 'object') v = j as Record<string, unknown>; } catch { /* 처음 값 */ }
  return {
    bright: clamp(v.bright, BRIGHT_MIN, BRIGHT_MAX, DEFAULT_PREFS.bright),
    chatColor: CHAT_COLORS.some((c) => c.id === v.chatColor) ? (v.chatColor as string) : DEFAULT_PREFS.chatColor,
    chatClear: clamp(v.chatClear, 0, 100, DEFAULT_PREFS.chatClear),
    stealth: v.stealth === true,
    voice: v.voice !== false,
    mega: v.mega !== false,
    minimap: MINIMAP_MODES.some((m) => m.id === v.minimap) ? (v.minimap as MinimapMode) : DEFAULT_PREFS.minimap,
    minimapAt: spot(v.minimapAt),
    names: NAMES_MODES.some((m) => m.id === v.names) ? (v.names as NamesMode) : DEFAULT_PREFS.names,
  };
}
// 화면에 입힐 값 (CSS): 밝기 막의 진하기 · 채팅창 바탕의 빛깔과 진하기
export function prefStyle(p: Prefs): { dim: number; chatRgb: string; chatAlpha: number } {
  const c = CHAT_COLORS.find((x) => x.id === p.chatColor) ?? CHAT_COLORS[0];
  return { dim: Math.round(100 - p.bright) / 100, chatRgb: c.rgb.join(', '), chatAlpha: Math.round(100 - p.chatClear) / 100 };
}

const KEY = 'mv-prefs';
let cur: Prefs | null = null;
export function prefs(): Prefs {
  if (!cur) { let raw: string | null = null; try { raw = localStorage.getItem(KEY); } catch { /* 저장소를 못 쓰는 브라우저 */ } cur = parsePrefs(raw); }
  return cur;
}
export function setPrefs(patch: Partial<Prefs>): Prefs {
  cur = parsePrefs(JSON.stringify({ ...prefs(), ...patch }));
  try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* 이번 접속 동안만 */ }
  applyPrefs();
  return cur;
}

// 지금 설정을 화면에 입힌다. 몰컴 모드는 PC 에서만 켠다 (폰은 화면이 작아 조작 버튼을 숨길 수 없다)
export function stealthOn(): boolean { return prefs().stealth && !document.body.classList.contains('mobile'); }
export function applyPrefs(): void {
  if (typeof document === 'undefined') return;
  const s = prefStyle(prefs());
  let dim = document.getElementById('dim');
  if (!dim) { dim = document.createElement('div'); dim.id = 'dim'; document.body.append(dim); }
  dim.style.opacity = String(s.dim);
  dim.style.display = s.dim > 0 ? '' : 'none';
  const root = document.documentElement.style;
  root.setProperty('--chat-rgb', s.chatRgb);
  root.setProperty('--chat-alpha', String(s.chatAlpha));
  document.body.classList.toggle('stealth', stealthOn());
}
