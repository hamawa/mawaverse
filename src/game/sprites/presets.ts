import { seededRandom } from '../../shared/hash';
import type { Preset, HumanParams, CreatureParams, CustomId } from './types';

const SKINS = ['#f8d7b8', '#f1c4a0', '#e0a982', '#c98b64', '#a06a45', '#6e4530', '#ffe3cf'];
const HAIR_COLORS = ['#2b2b2b', '#4a2c17', '#7a4a24', '#c99250', '#e3c27e', '#b23a2e', '#9a9a9a', '#f2f2f2', '#3f6fd1', '#2e9b5c', '#e86aa6', '#7d4cc9', '#e07b28', '#5c3b8a'];
const TOP_COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#1abc9c', '#e67e22', '#ecf0f1', '#34495e', '#ff7eb3', '#8e44ad', '#2c3e50', '#d35400', '#16a085', '#f39c12', '#95a5a6', '#c0392b', '#2980b9', '#27ae60', '#ffffff'];
const BOTTOM_COLORS = ['#2c3e50', '#34495e', '#5d6d7e', '#3b5998', '#7f8c8d', '#6d4c41', '#1e3a5f', '#8d6e63', '#2e4053', '#4a4a4a', '#b03a2e', '#f5cba7'];
const SHOES = ['#222222', '#5a3b1e', '#ffffff', '#8b0000', '#1b4f72', '#444444'];
const EYES = ['#2b2b2b', '#3b2a1a', '#2a4a8a', '#2e6b3a', '#5a3b6a'];
const ACC_COLORS = ['#e74c3c', '#3498db', '#f1c40f', '#ffffff', '#222222', '#ff7eb3', '#2ecc71', '#9b59b6'];

const MALE_HAIR = [0, 1, 6, 11, 8, 7, 9, 12, 13, 14, 0, 1, 4, 5];
const FEMALE_HAIR = [2, 3, 4, 5, 10, 11, 7, 12, 15, 16, 17, 2, 3, 13];
const MALE_TOPS = [0, 1, 2, 4, 5, 6, 8, 7, 0, 1];
const FEMALE_TOPS = [0, 1, 2, 3, 5, 6, 7, 8, 3, 0];
const MALE_ACC = [0, 0, 1, 2, 4, 5, 6, 0, 1, 0];
const FEMALE_ACC = [0, 3, 7, 1, 8, 9, 0, 3, 0, 1];

function pick<T>(arr: T[], r: number): T { return arr[Math.floor(r * arr.length) % arr.length]; }

function human(i: number, female: boolean): HumanParams {
  const rnd = seededRandom(`${female ? 'f' : 'm'}-${i}`);
  const hairList = female ? FEMALE_HAIR : MALE_HAIR;
  const topList = female ? FEMALE_TOPS : MALE_TOPS;
  const accList = female ? FEMALE_ACC : MALE_ACC;
  const top = topList[(i + Math.floor(i / 10)) % topList.length];
  let bottom = female ? [0, 2, 1, 3, 0, 2][i % 6] : [0, 0, 1, 0][i % 4];
  if (top === 3) bottom = 0;
  const topColor = pick(TOP_COLORS, rnd());
  let topColor2 = pick(TOP_COLORS, rnd());
  if (topColor2 === topColor) topColor2 = '#ffffff';
  return {
    kind: 'human',
    female,
    skin: SKINS[(i * 3 + (female ? 1 : 0)) % SKINS.length],
    hair: hairList[i % hairList.length],
    hairColor: HAIR_COLORS[(i * 5 + (female ? 3 : 0)) % HAIR_COLORS.length],
    eye: pick(EYES, rnd()),
    top,
    topColor,
    topColor2: top === 4 ? pick(['#e74c3c', '#3498db', '#f1c40f', '#8e44ad'], rnd()) : topColor2,
    bottom,
    bottomColor: pick(BOTTOM_COLORS, rnd()),
    shoe: pick(SHOES, rnd()),
    acc: accList[(i * 7 + Math.floor(i / 5)) % accList.length],
    accColor: pick(ACC_COLORS, rnd()),
  };
}

interface SpeciesDef { species: string; name: string; palettes: [string, string, string][]; eye?: string }
const SPECIES: SpeciesDef[] = [
  { species: 'cat', name: '고양이', palettes: [['#f4a259', '#fff4e0', '#8a5a2b'], ['#9e9e9e', '#f5f5f5', '#555'], ['#2b2b2b', '#ffffff', '#777'], ['#ffffff', '#f4a259', '#999']] },
  { species: 'dog', name: '강아지', palettes: [['#d9a066', '#fff1dc', '#5a3b1e'], ['#ffffff', '#c98b64', '#555'], ['#5a3b1e', '#d9a066', '#333']] },
  { species: 'rabbit', name: '토끼', palettes: [['#ffffff', '#f7b2c6', '#999'], ['#c9b8a8', '#f7d6c6', '#555'], ['#9fb4d9', '#f7b2c6', '#555']] },
  { species: 'bear', name: '곰', palettes: [['#8b5a2b', '#d9a066', '#333'], ['#f1c27d', '#fff1dc', '#333'], ['#ffffff', '#cfd8dc', '#333']] },
  { species: 'panda', name: '판다', palettes: [['#ffffff', '#222222', '#555'], ['#ffffff', '#5c3b8a', '#555']] },
  { species: 'fox', name: '여우', palettes: [['#e8722a', '#ffffff', '#4a2c17'], ['#f5f5f5', '#ffffff', '#555'], ['#8b4513', '#f1c27d', '#333']] },
  { species: 'pig', name: '돼지', palettes: [['#f7b2c6', '#f48fb1', '#c2185b'], ['#333333', '#f7b2c6', '#000']] },
  { species: 'frog', name: '개구리', palettes: [['#5fbf5f', '#c6f0a8', '#2f7a2f'], ['#2f9ad1', '#c6e9f8', '#1a5b85'], ['#f1c40f', '#fff3b0', '#8a6d00']] },
  { species: 'duck', name: '오리', palettes: [['#ffe066', '#f39c12', '#b26a00'], ['#ffffff', '#f39c12', '#999'], ['#2b2b2b', '#e67e22', '#555']] },
  { species: 'penguin', name: '펭귄', palettes: [['#2b2b2b', '#ffffff', '#f39c12'], ['#3b5998', '#ffffff', '#f39c12']] },
  { species: 'owl', name: '부엉이', palettes: [['#8b5a2b', '#f1c27d', '#f39c12'], ['#9e9e9e', '#ffffff', '#f39c12'], ['#5c3b8a', '#d7bde2', '#f1c40f']] },
  { species: 'slime', name: '슬라임', palettes: [['#5fd3a0', '#c8ffe8', '#2a8a62'], ['#6aa8ff', '#d6e8ff', '#2f5fb0'], ['#ff7eb3', '#ffd6e8', '#b03a6b'], ['#ffd84d', '#fff4c6', '#b08a00']] },
  { species: 'ghost', name: '유령', palettes: [['#f5f5ff', '#f7a1a1', '#888'], ['#d7bde2', '#ff7eb3', '#888'], ['#c6f0a8', '#2f7a2f', '#888']] },
  { species: 'robot', name: '로봇', palettes: [['#9aa5b1', '#2f9ad1', '#555'], ['#e74c3c', '#f1c40f', '#333'], ['#ffffff', '#5fd3a0', '#666'], ['#f1c40f', '#2b2b2b', '#777']] },
  { species: 'alien', name: '외계인', palettes: [['#7ed957', '#ff7eb3', '#2f7a2f'], ['#9fb4d9', '#f1c40f', '#3b5998'], ['#d7bde2', '#5fd3a0', '#5c3b8a']] },
  { species: 'mushroom', name: '버섯', palettes: [['#e74c3c', '#ffffff', '#fff1dc'], ['#8b5a2b', '#f1c27d', '#fff1dc'], ['#9b59b6', '#ffffff', '#fff1dc']] },
  { species: 'octopus', name: '문어', palettes: [['#e74c3c', '#f7a1a1', '#8b0000'], ['#9b59b6', '#d7bde2', '#5c3b8a'], ['#2f9ad1', '#c6e9f8', '#1a5b85']] },
  { species: 'dragon', name: '드래곤', palettes: [['#2ecc71', '#f1c40f', '#f5f5f5'], ['#e74c3c', '#f1c27d', '#f5f5f5'], ['#3b5998', '#9fb4d9', '#f5f5f5']] },
  { species: 'bat', name: '박쥐', palettes: [['#5c3b8a', '#e74c3c', '#333'], ['#2b2b2b', '#f1c40f', '#333']] },
  { species: 'cactus', name: '선인장', palettes: [['#5fbf5f', '#ff7eb3', '#fff'], ['#2f9ad1', '#f1c40f', '#fff']] },
];

function creature(i: number): { params: CreatureParams; label: string } {
  // 종을 돌아가며 배정하고, 색상 조합은 종별 팔레트를 순환
  let idx = 0;
  const flat: { def: SpeciesDef; pi: number }[] = [];
  let round = 0;
  while (flat.length < 60) {
    for (const def of SPECIES) if (round < def.palettes.length) flat.push({ def, pi: round });
    round++;
    if (round > 5) break;
  }
  idx = i % flat.length;
  const { def, pi } = flat[idx];
  const [c1, c2, c3] = def.palettes[pi];
  return { params: { kind: 'creature', species: def.species, c1, c2, c3, eye: def.eye || '#2b2b2b' }, label: `${def.name} ${pi + 1}` };
}

export const PRESETS: Preset[] = [];
for (let i = 0; i < 50; i++) PRESETS.push({ id: `m${String(i + 1).padStart(2, '0')}`, group: 'm', name: `남 ${i + 1}`, params: human(i, false) });
for (let i = 0; i < 50; i++) PRESETS.push({ id: `f${String(i + 1).padStart(2, '0')}`, group: 'f', name: `여 ${i + 1}`, params: human(i, true) });
for (let i = 0; i < 50; i++) { const c = creature(i); PRESETS.push({ id: `x${String(i + 1).padStart(2, '0')}`, group: 'x', name: c.label, params: c.params }); }

// 햄스터 (2026-11-16 건의 반영). 위 50종의 id(x01~x50)는 종 목록 순서로 정해지므로, 종을 SPECIES 에 끼워 넣으면 이미 고른 사람들의 캐릭터가 바뀐다.
// 그래서 새 종은 SPECIES 가 아니라 여기처럼 뒤에 새 id 로 붙인다
const HAMSTERS: [string, [string, string, string]][] = [['골든', ['#e9a55a', '#fff4e0', '#f7a8b8']], ['흰색', ['#f1e9dc', '#ffffff', '#f7b2c6']], ['회색', ['#9a9a9a', '#f5f5f5', '#f2a6b4']]];
HAMSTERS.forEach(([label, [c1, c2, c3]], i) => PRESETS.push({ id: `x${51 + i}`, group: 'x', name: `햄스터 ${label}`, params: { kind: 'creature', species: 'hamster', c1, c2, c3, eye: '#2b2b2b' } }));
// 음식 캐릭터 (2026-11-17 건의 반영: 새우튀김·새우, 그리고 같이 넣은 붕어빵·삼각김밥·만두·계란프라이). 햄스터와 같은 이유로 맨 뒤에 새 id(x54~x59)로 붙인다
const FOODS: [string, string, [string, string, string]][] = [
  ['shrimpfry', '새우튀김', ['#e2a548', '#e8552e', '#fff2c9']],
  ['shrimp', '새우', ['#f58f76', '#ffd9cc', '#c9482b']],
  ['bungeoppang', '붕어빵', ['#d99a45', '#6b3a2a', '#f3c98a']],
  ['onigiri', '삼각김밥', ['#fbfaf5', '#2b332b', '#55504a']],
  ['mandu', '만두', ['#f4e7c8', '#eadbb4', '#c9b07a']],
  ['eggfry', '계란프라이', ['#fffdf5', '#f6b422', '#c98a3a']],
  // 2026-11-17 저녁 건의: 삶은 계란·훈제 계란 (x60·x61)
  ['boiledegg', '삶은 계란', ['#fffaf0', '#f6b422', '#e6dcc8']],
  ['smokedegg', '훈제 계란', ['#a8703c', '#cf9a62', '#7a4c24']],
];
FOODS.forEach(([species, name, [c1, c2, c3]], i) => PRESETS.push({ id: `x${54 + i}`, group: 'x', name, params: { kind: 'creature', species, c1, c2, c3, eye: '#2b2b2b' } }));
// 승인된 픽셀 시안 캐릭터 6종 (x62~x67): 풀메탈 아머, 황동 잠수부, 숲의 우편배달부, 종이접기 여우, 밤길 등불지기, 악어
const CUSTOMS: [string, CustomId, string][] = [
  ['x62', 'armor', '풀메탈 아머'],
  ['x63', 'diver', '황동 잠수부'],
  ['x64', 'post', '숲의 우편배달부'],
  ['x65', 'fox', '종이접기 여우'],
  ['x66', 'keeper', '밤길 등불지기'],
  ['x67', 'croc', '악어'],
  // 2026-12-03 시트로 받은 캐릭터 5종 (sprites/sheets.ts). 시트 파일 이름은 x62~x66 이었지만 그 번호는 위의 캐릭터가 쓰고 있어 x68~x72 로 붙였다
  ['x68', 'raccoon', '너구리'],
  ['x69', 'shark', '상어'],
  ['x70', 'sunfish', '개복치'],
  ['x71', 'snowman', '눈사람'],
  ['x72', 'nugget', '금덩이'],
];
CUSTOMS.forEach(([id, customId, name]) => PRESETS.push({ id, group: 'x', name, params: { kind: 'custom', id: customId } }));
// 음식·술 캐릭터 둘째 묶음 (2026-12-04 저장소 주인 요청, 시안 두 번으로 정했다. 그림은 creature.ts). 위와 같은 이유로 맨 뒤에 새 id(x73~x97)로 붙인다
const FOODS2: [string, string, [string, string, string]][] = [
  ['pizza', '피자', ['#f6c94a', '#c9392b', '#d48a3c']],
  ['burger', '햄버거', ['#e3a24f', '#6cc04a', '#6b3b22']],
  ['fries', '감자튀김', ['#f6c443', '#d9392f', '#b02a22']],
  ['hotdog', '핫도그', ['#e6aa5c', '#c0432a', '#f6cc2c']],
  ['avocado', '아보카도', ['#e4efa4', '#a6c95a', '#3d6b2c']],
  ['chestnut', '밤', ['#9a5428', '#e6cc9a', '#c49a5e']],
  ['bread', '식빵', ['#fdeccb', '#f0d59c', '#c87d36']],
  ['croissant', '크루아상', ['#e2a24c', '#f6cf80', '#8f5022']],
  ['baguette', '바게트', ['#cf8a3c', '#f3d7a0', '#e2c79a']],
  ['onion', '양파', ['#e9b45f', '#efe3c4', '#8f5e2a']],
  ['onion', '자색 양파', ['#a3528e', '#efe3c4', '#6b4a2a']],
  ['garlic', '마늘', ['#f7f2e8', '#dcbfe0', '#cdbfa4']],
  ['peanut', '땅콩', ['#d8aa6b', '#c99556', '#b5864a']],
  ['broccoli', '브로콜리', ['#3f8f3a', '#b6d77a', '#2e6b2a']],
  ['eggplant', '가지', ['#6a3f96', '#4f8a3a', '#4a2a6e']],
  ['tomato', '토마토', ['#e8402f', '#3e8c36', '#b02a1e']],
  ['apple', '사과', ['#e23b3b', '#4d9a3a', '#6b4423']],
  ['apple', '풋사과', ['#9fd356', '#3d8a2e', '#6b4423']],
  ['beer', '맥주', ['#f2b233', '#fffaf0', '#dce9ec']],
  ['pear', '배', ['#d9b25e', '#5fa04a', '#f0dba4']],
  ['peach', '복숭아', ['#ffc2ad', '#ff8a80', '#5fa04a']],
  ['pineapple', '파인애플', ['#f5bf35', '#3f9a3e', '#c9831e']],
  ['banana', '바나나', ['#f7d23e', '#fff6d2', '#6b4a1c']],
  ['cheese', '치즈', ['#f9a90c', '#ffd84a', '#e57a06']],
  ['soju', '소주', ['#4bb06a', '#eef5ee', '#2c7a3f']],
];
FOODS2.forEach(([species, name, [c1, c2, c3]], i) => PRESETS.push({ id: `x${73 + i}`, group: 'x', name, params: { kind: 'creature', species, c1, c2, c3, eye: '#2b2b2b' } }));
// 두더지 (2026-12-10 게시판 건의 "두더지 스킨 / 펫?"). 위와 같은 이유로 맨 뒤에 새 id(x98·x99)로 붙인다. 갈색은 두더지 잡기 오락기의 두더지 빛깔이다
const MOLES: [string, [string, string, string]][] = [['갈색', ['#8b5a2b', '#ecd2a8', '#f2a0a8']], ['회색', ['#6f6873', '#ded6da', '#f2a0a8']]];
MOLES.forEach(([label, [c1, c2, c3]], i) => PRESETS.push({ id: `x${98 + i}`, group: 'x', name: `두더지 ${label}`, params: { kind: 'creature', species: 'mole', c1, c2, c3, eye: '#2b2b2b' } }));
// 귤·오렌지 (2026-12-16 게시판 건의 "노랑과 주황 사이의 과일 캐릭터"). 위와 같은 이유로 맨 뒤에 새 id(x100~)로 붙인다
const CITRUS: [string, string, [string, string, string]][] = [['tangerine', '귤', ['#ffa726', '#4f9a3a', '#3a6f2a']], ['orange', '오렌지', ['#ff8c1a', '#4d9a3a', '#6b4423']]];
CITRUS.forEach(([species, name, [c1, c2, c3]], i) => PRESETS.push({ id: `x${100 + i}`, group: 'x', name, params: { kind: 'creature', species, c1, c2, c3, eye: '#2b2b2b' } }));
// 가오리 · 두루미 · 고래 (2026-12-24 저장소 주인 요청. 같이 요청한 상어는 x69 에 이미 있어서 넣지 않았다). 위와 같은 이유로 맨 뒤에 새 id(x102~)로 붙인다
const SEA: [string, string, [string, string, string]][] = [
  ['stingray', '가오리', ['#8b83b8', '#f8f3f1', '#e6b3b3']],
  ['crane', '두루미', ['#f6f7fa', '#33343c', '#d93a30']],
  ['whale', '고래', ['#4a7fc8', '#eef5fb', '#bfe8fb']],
];
SEA.forEach(([species, name, [c1, c2, c3]], i) => PRESETS.push({ id: `x${102 + i}`, group: 'x', name, params: { kind: 'creature', species, c1, c2, c3, eye: '#2b2b2b' } }));
// 현규 · 꿀벌 (2026-12-29 저장소 주인 요청). 위와 같은 이유로 맨 뒤에 새 id(x105~)로 붙인다.
// 현규는 남자 탭에 나온다: 탭은 id 의 앞 글자가 아니라 group 이 정한다 (id 를 바꾸면 이미 고른 사람의 캐릭터가 바뀐다).
// 사람 그림(human.ts)이라 카드 포즈의 팔·다리도 그대로 쓴다: 납작 머리(18) · 동그란 안경(10) · 두꺼운 눈썹 · 후드티
PRESETS.push({ id: 'x105', group: 'm', name: '현규', params: { kind: 'human', female: false, skin: '#f0c59a', hair: 18, hairColor: '#2f2c30', eye: '#1c1a1e', top: 2, topColor: '#3b9a72', topColor2: '#ffffff', bottom: 0, bottomColor: '#37476b', shoe: '#f3f3f3', acc: 10, accColor: '#d62a45', brow: '#2a262a', blush: true } });
PRESETS.push({ id: 'x106', group: 'x', name: '꿀벌', params: { kind: 'creature', species: 'bee', c1: '#ffcf3a', c2: '#dcf0fb', c3: '#4a3020', eye: '#2b2b2b' } });
// 사물 캐릭터 10종과 막대 인간·변신 로봇·종이 한 장·무지개 스프링 (2026-12-31. 그림은 sprites/objects). 위와 같은 이유로 맨 뒤에 새 id(x107~x120)로 붙인다
const OBJECTS: [CustomId, string][] = [
  ['tv', '브라운관 TV'],
  ['keycap', '키보드 키'],
  ['trafficlight', '신호등'],
  ['toaster', '토스터'],
  ['tubeman', '바람인형'],
  ['raincloud', '먹구름'],
  ['flowerpot', '화분'],
  ['clawmachine', '인형뽑기 기계'],
  ['ufo', 'UFO'],
  ['snowglobe', '스노볼'],
  ['stickman', '막대 인간'],
  ['racerbot', '변신 로봇'],
  ['paper', '종이 한 장'],
  ['spring', '무지개 스프링'],
];
OBJECTS.forEach(([id, name], i) => PRESETS.push({ id: `x${107 + i}`, group: 'x', name, params: { kind: 'custom', id } }));

const byId = new Map(PRESETS.map((p) => [p.id, p]));
export function presetById(id: string): Preset { return byId.get(id) || PRESETS[0]; }
export const DEFAULT_AVATAR = 'm01';
export const GROUP_NAMES: Record<Preset['group'], string> = { m: '남자', f: '여자', x: '동물/캐릭터' };
