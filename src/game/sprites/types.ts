export type Pose = 'none' | 'wave' | 'sleep' | 'cry' | 'angry' | 'laugh' | 'yawn' | 'jump' | 'heart' | 'dance' | 'push'
  | 'morph' // 변신하는 중간 그림 (변신 로봇 · 종이 한 장. game/morph.ts)
  | 'flip' // 스프링만: 위아래가 바뀐 그림 (game/morph.ts springTurn)
  | 'boat' | 'crumple' // 종이 한 장은 물에서 종이배, 종이 한 장과 스프링은 맞으면 구겨지거나 엉킨다
  // 프로필 카드의 포즈 (2026-12-14, v92. game/cardpose.ts): 사람 캐릭터는 팔·다리를 포즈마다 새로 그린다 (human.ts). 그 밖의 캐릭터는 표정만 쓴다 (faceOf)
  | 'pwave' | 'pcheer' | 'pv' | 'pheart' | 'pdance' | 'psit' | 'pjump' | 'phips' | 'pcry' | 'pyawn' | 'plaugh' | 'pback' | 'pfish' | 'prun' | 'psleep';
// 카드 포즈의 표정 (눈·입). 이모트의 포즈는 그대로 돌려준다
const POSE_FACE: Partial<Record<Pose, Pose>> = { pwave: 'none', pcheer: 'laugh', pv: 'laugh', pheart: 'heart', pdance: 'laugh', psit: 'none', pjump: 'laugh', phips: 'angry', pcry: 'cry', pyawn: 'yawn', plaugh: 'laugh', pback: 'none', pfish: 'none', prun: 'none', psleep: 'sleep' };
export const faceOf = (pose: Pose): Pose => POSE_FACE[pose] ?? pose;

export interface HumanParams {
  kind: 'human';
  female: boolean;
  skin: string;
  hair: number;
  hairColor: string;
  eye: string;
  top: number;        // 0 티셔츠 1 셔츠 2 후드 3 원피스 4 정장 5 줄무늬 6 멜빵 7 민소매 8 재킷
  topColor: string;
  topColor2: string;
  bottom: number;     // 0 바지 1 반바지 2 치마 3 긴치마
  bottomColor: string;
  shoe: string;
  acc: number;        // 0 없음 1 안경 2 캡모자 3 리본 4 비니 5 헤드폰 6 선글라스 7 머리띠 8 꽃 9 베레모 10 동그란 안경
  accColor: string;
  brow?: string;      // 두꺼운 눈썹의 빛깔 (없으면 그리지 않는다)
  blush?: boolean;    // 늘 볼이 발그레하다
}

export interface CreatureParams {
  kind: 'creature';
  species: string;
  c1: string;
  c2: string;
  c3: string;
  eye: string;
}

// 시트로 받은 캐릭터 (sprites/sheets.ts. 그림을 글자로 옮겨 둔 것)
export type SheetId = 'raccoon' | 'shark' | 'sunfish' | 'snowman' | 'nugget';
// 사물 캐릭터 (sprites/objects)
export type ObjectId = 'tv' | 'keycap' | 'trafficlight' | 'toaster' | 'tubeman' | 'raincloud' | 'flowerpot' | 'clawmachine' | 'ufo' | 'snowglobe' | 'stickman' | 'racerbot' | 'paper' | 'spring';
export type CustomId = 'armor' | 'diver' | 'post' | 'fox' | 'keeper' | 'croc' | SheetId | ObjectId;

export interface CustomParams {
  kind: 'custom';
  id: CustomId;
}

export type SpriteParams = HumanParams | CreatureParams | CustomParams;

export interface Preset {
  id: string;
  group: 'm' | 'f' | 'x';
  name: string;
  params: SpriteParams;
}

export const FRAME_W = 24;
export const FRAME_H = 36;
export const OUTLINE = '#262626';
export const WALK_FIRST = 4; // 걷는 동안의 첫 장. 보통은 서 있는 그림(0)과 같고, 사물 캐릭터는 걷는 그림(2)이다 (getSprite)
