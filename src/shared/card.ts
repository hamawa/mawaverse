// 프로필 카드 (2026-12-14, v90, 저장소 주인 요청: "프로필 보기를 눌렀을 때 카드를 꾸밀 수 있게 · 업적 뱃지로 자랑").
// 캐릭터를 눌러 여는 프로필 창이 글자 몇 줄에서 카드로 바뀌었다: 위에는 게임 속 모습(배경 위의 캐릭터·펫·이름표·칭호), 아래에는 고른 뱃지 셋과 정보.
//
// 저장:
//  - 내가 고른 것은 내 프로필에 적는다: users/{uid}/card = { bg 배경, fr 테두리, ps 표정, b 대표 업적(업적 id 를 쉼표로) }.
//    프로필은 주인만 읽으므로 남에게는 접속 표시(players/{uid}/cd)에 짧은 글자 한 줄로 싣는다: "배경.테두리.표정.뱃지,뱃지,뱃지.달성 수".
//  - 규칙은 고치지 않았다 (프로필과 접속 표시는 모르는 칸을 막지 않는다). 그래서 이 값들은 화면이 지킨다:
//    · 배경·테두리 가운데 상점 품목인 것은 보는 쪽 화면이 그 사람의 보관함(누구나 읽을 수 있다)으로 한 번 더 확인한다 (cardAllowed). 안 산 것은 기본으로 보인다.
//    · 뱃지와 달성 수는 업적 수첩과 같은 믿음이다 (업적은 처음부터 화면이 판정한다: shared/achieve.ts). 고친 화면은 아무 뱃지나 달 수 있다. 코인과 무관해서 감수한다.
//  - 옛 화면(v89 이하)은 cd 를 모른다: 그 사람의 카드는 기본 모습으로 보인다 (깨지지 않는다).
//
// 배경은 게임 안의 바닥 그림을 그대로 쓴다 (새 그림 없음). 표정은 이모트용으로 이미 그려져 있는 것이고 값이 없다
// (시안에서 보니 몸은 거의 그대로라 돈을 받고 팔 만하지 않았다: 저장소 주인에게 그렇게 알렸다. 새 포즈를 그려 팔려면 캐릭터 종류마다 따로 그려야 한다).
import { ACHS, ACH_TOTAL, achId, achOf } from './achieve';
import { CARD_POSE_NAMES, cardPoseItem } from './shop';

export interface CardBg { id: string; name: string; item?: string }           // item: 상점 품목 id (없으면 누구나 쓴다)
export interface CardFrame { id: string; name: string; item?: string; ach?: number } // ach: 업적을 이만큼 달성해야 쓴다
export interface CardPose { id: string; name: string; item?: string }        // item: 상점 품목 id (없으면 누구나 쓴다)

// 목록의 첫 칸이 기본이다. id 는 접속 표시에 실리므로 영문 소문자·숫자만 쓴다 (점·쉼표는 구분 글자)
export const CARD_BGS: readonly CardBg[] = [
  { id: 'grass', name: '풀밭' },
  { id: 'flower', name: '꽃밭', item: 'cbg-flower' },
  { id: 'plaza', name: '광장', item: 'cbg-plaza' },
  { id: 'wood', name: '마루', item: 'cbg-wood' },
  { id: 'beach', name: '물가', item: 'cbg-beach' },
  { id: 'snow', name: '눈밭', item: 'cbg-snow' },
];
export const CARD_FRAMES: readonly CardFrame[] = [
  { id: 'none', name: '기본' },
  { id: 'wood', name: '나무', item: 'cfr-wood' },
  { id: 'gold', name: '금테', item: 'cfr-gold' },
  // 업적으로만 얻는 테두리. 시안(업적 68단계)에서는 40·60 이었고, 같은 날 업적을 95단계로 늘리면서 같은 비율로 올렸다 (그날 라이브의 최고가 64개, 새 단계를 더하면 80개 안팎)
  { id: 'silver', name: '은빛', ach: 55 },
  { id: 'sky', name: '하늘빛', ach: 85 },
];
// 표정: 캐릭터 그림의 포즈 이름(sprites/types.ts Pose)과 같은 글자다. 그림으로 받은 캐릭터 5종은 표정 그림이 없어 서 있는 모습 그대로다
// 포즈 (2026-12-14, v92 에 전부 새로 그렸다: game/cardpose.ts). 서 있기만 무료이고 나머지는 꾸미기 창에서 산다 (품목 id 는 cps-{포즈 id}. 값은 전부 같다: 저장소 주인 결정)
export const CARD_POSES: readonly CardPose[] = [
  { id: 'none', name: '서 있기' },
  ...CARD_POSE_NAMES.map(([id, name]): CardPose => ({ id, name, item: cardPoseItem(id) })),
];
export const CARD_BADGE_MAX = 3;

export interface CardPick { bg?: string; fr?: string; ps?: string; b?: string } // users/{uid}/card (b: 대표 업적의 id 를 쉼표로. 단계는 적지 않는다: 오르면 뱃지도 따라 오른다)
export interface CardView { bg: string; fr: string; ps: string; badges: string[]; n: number } // 남에게 보이는 카드 (badges 는 표시 id: 'fish4')

export const cardBg = (id: unknown): CardBg => CARD_BGS.find((x) => x.id === id) ?? CARD_BGS[0];
export const cardFrame = (id: unknown): CardFrame => CARD_FRAMES.find((x) => x.id === id) ?? CARD_FRAMES[0];
export const cardPose = (id: unknown): CardPose => CARD_POSES.find((x) => x.id === id) ?? CARD_POSES[0];
export const CARD_DEFAULT: CardView = { bg: CARD_BGS[0].id, fr: CARD_FRAMES[0].id, ps: CARD_POSES[0].id, badges: [], n: 0 };

type Saved = Readonly<Record<string, unknown>> | null | undefined;
type Own = Readonly<Record<string, unknown>> | null | undefined;
const owned = (own: Own, item: string): boolean => !!own && own[item] === true;

// 그 업적에서 지금까지 달성한 가장 높은 단계의 표시 id (하나도 없으면 null)
export function topMark(defId: string, saved: Saved): string | null {
  const def = ACHS.find((a) => a.id === defId);
  if (!def || !saved) return null;
  for (let i = def.steps.length - 1; i >= 0; i--) if (saved[achId(def, i)] === true) return achId(def, i);
  return null;
}
// 달성한 수 (지금 목록에 있는 것만)
function countOf(saved: Saved): number {
  if (!saved) return 0;
  let n = 0;
  for (const def of ACHS) for (let i = 0; i < def.steps.length; i++) if (saved[achId(def, i)] === true) n++;
  return n;
}
// 고른 대표 업적들 (겹치는 것·모르는 것은 뺀다. 최대 CARD_BADGE_MAX)
export function pickedBadges(b: unknown): string[] {
  if (typeof b !== 'string') return [];
  const out: string[] = [];
  for (const id of b.split(',')) if (id && !out.includes(id) && ACHS.some((a) => a.id === id) && out.length < CARD_BADGE_MAX) out.push(id);
  return out;
}
// 그 배경·테두리를 쓸 수 있는가 (own: 그 사람의 보관함, n: 그 사람의 업적 달성 수)
export const bgUsable = (bg: CardBg, own: Own): boolean => !bg.item || owned(own, bg.item);
export const frameUsable = (fr: CardFrame, own: Own, n: number): boolean => (!fr.item || owned(own, fr.item)) && (!fr.ach || n >= fr.ach);
export const poseUsable = (ps: CardPose, own: Own): boolean => !ps.item || owned(own, ps.item);

// 내가 고른 것 → 남에게 보일 카드. 쓸 수 없는 배경·테두리는 기본으로, 달성하지 못한 업적은 뱃지에서 뺀다
export function cardOf(pick: CardPick | null | undefined, saved: Saved, own: Own): CardView {
  const n = countOf(saved);
  const bg = cardBg(pick?.bg), fr = cardFrame(pick?.fr), ps = cardPose(pick?.ps);
  const badges = pickedBadges(pick?.b).map((id) => topMark(id, saved)).filter((m): m is string => !!m);
  return { bg: bgUsable(bg, own) ? bg.id : CARD_BGS[0].id, fr: frameUsable(fr, own, n) ? fr.id : CARD_FRAMES[0].id, ps: poseUsable(ps, own) ? ps.id : CARD_POSES[0].id, badges, n };
}
// 접속 표시에 싣는 글자. 전부 기본이고 달성한 업적도 없으면 빈 글자 (싣지 않는다)
export function encodeCard(v: CardView): string {
  if (v.bg === CARD_DEFAULT.bg && v.fr === CARD_DEFAULT.fr && v.ps === CARD_DEFAULT.ps && !v.badges.length && !v.n) return '';
  return [v.bg, v.fr, v.ps, v.badges.join(','), String(v.n)].join('.');
}
// 받은 글자 → 카드. 모양이 틀린 것은 기본으로 읽는다 (남이 쓴 값이다)
export function decodeCard(s: unknown): CardView {
  if (typeof s !== 'string' || !s || s.length > 120) return { ...CARD_DEFAULT, badges: [] };
  const p = s.split('.');
  const badges: string[] = [];
  for (const id of (p[3] || '').split(',')) {
    const a = achOf(id);
    if (a && badges.length < CARD_BADGE_MAX && !badges.some((x) => achOf(x)?.def.id === a.def.id)) badges.push(id);
  }
  const n = Number(p[4]);
  return { bg: cardBg(p[0]).id, fr: cardFrame(p[1]).id, ps: cardPose(p[2]).id, badges, n: Number.isInteger(n) && n > 0 ? Math.min(n, ACH_TOTAL) : 0 };
}
// 보는 쪽이 한 번 더 거른다: 그 사람의 보관함에 없는 배경·테두리, 달성 수가 모자란 테두리는 기본으로 보인다
export function cardAllowed(v: CardView, own: Own): CardView {
  const bg = cardBg(v.bg), fr = cardFrame(v.fr), ps = cardPose(v.ps);
  return { ...v, bg: bgUsable(bg, own) ? bg.id : CARD_BGS[0].id, fr: frameUsable(fr, own, v.n) ? fr.id : CARD_FRAMES[0].id, ps: poseUsable(ps, own) ? ps.id : CARD_POSES[0].id };
}

// 뱃지의 테두리 빛깔: 1 동 · 2 은 · 3 금 · 4 다이아. 단계가 오를수록 오르고, 그 업적의 마지막 단계는 적어도 금이다 (한 단계짜리도 금)
export const BADGE_TIER_NAMES = ['', '동', '은', '금', '다이아'] as const;
export function badgeTier(step: number, total: number): 1 | 2 | 3 | 4 {
  const t = Math.min(4, step + 1);
  return (step >= total - 1 ? Math.max(3, t) : t) as 1 | 2 | 3 | 4;
}
