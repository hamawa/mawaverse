// 수상한 낚시터 (2026-12-24, 저장소 주인 요청: 겨울에만 어울리던 얼음 낚시터를 철마다 모습과 물고기가 바뀌는 곳으로). DOM/Firebase 의존 없음.
//  - 맵 id 는 전과 같은 'winter' 다(shared/maps.ts WINTER_MAP_ID): 보안 규칙·접속 표시·남은 기록이 이 글자를 쓴다. 이름과 모습만 바뀐다
//  - 지금 어느 철인지는 서버 시각의 한국 날짜로 화면마다 계산한다(pondThemeAt). 서버에 쓰는 것이 없고 규칙도 그대로다
//  - 물고기는 그 철의 것만 나온다. 일반 물고기 목록(shared/fish.ts · DB fish/defs)과 섞이지 않고, 관리자가 고치는 목록과도 무관하다 (늘 이 파일이다).
//    종 id 는 철마다 정해진 글자로 시작해서(PONDS 의 prefix) 도감·최고 기록에서 일반 종과 겹치지 않는다
//  - 맵의 모습은 game/map.ts buildPondMap, 꽃잎·연잎·낙엽 그림은 game/pondart.ts
import { Collection, MYTHIC, type CollDef, type FeedEntry, type PickOpt, type Rarity } from './collection';
import { kstMonthDay } from './season';

export type PondTheme = 'spring' | 'summer' | 'autumn' | 'winter';

// ---- 언제 어떤 모습인가 ----
// 정해 둔 기간에만 철 대신 다른 모습으로 덮는다 (할로윈·설·추석 같은 때. 2026-12-24 저장소 주인: 구체적인 계획은 아직 없다). 기간이 끝나면 저절로 철로 돌아온다.
//  새 모습을 넣으려면 PondTheme 에 이름을 더하고 PONDS 와 buildPondMap 을 채운 뒤 여기에 한국 날짜를 적는다 (from · to 둘 다 그날을 포함한다. 음력 명절은 해마다 날짜가 달라 해마다 한 줄씩)
export interface PondEvent { theme: PondTheme; from: string; to: string }
export const POND_EVENTS: readonly PondEvent[] = [];
export function pondThemeAt(serverMs: number, events: readonly PondEvent[] = POND_EVENTS): PondTheme {
  const day = new Date(serverMs + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const e = events.find((x) => day >= x.from && day <= x.to);
  if (e) return e.theme;
  const { m } = kstMonthDay(serverMs);
  return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter';
}

// ---- 물고기 ----
// 자리마다의 등급과 뽑힐 가중치. 네 철이 똑같다: 철이 바뀌어도 버는 와가 같다.
//  2026-12-24 에 올렸다 (저장소 주인 요청: 버는 와가 너무 적어서 새 도감을 채우는 사람과 새로 온 사람 말고는 아무도 안 간다).
//  그날 라이브 물고기 목록으로 계산한 한 번의 평균(맨손 · 미끼): 광장은 킹 낚싯대 36.8 · 45.0와, 대회 중 37.8 · 44.5와. 전의 낚시터는 누구나 15.0 · 19.9와였다(내 낚싯대를 무시했다).
//  지금은 내 낚싯대 성능이 그대로 나오고(shop.ts pondRodFamily) 이 표로 킹 38.7 · 46.8와다: 어느 낚싯대로나 광장보다 5% 안팎 많다. 수상한 낚싯대만 가진 사람은 17.1 · 27.5와.
//  더 올리면 모두가 여기로만 온다. 고치면 tests/pond.test.mjs 가 보는 범위와 광장의 값을 다시 볼 것
const SLOTS: readonly { r: Rarity; w: number; junk?: boolean }[] = [
  { r: 0, w: 20 }, { r: 0, w: 17 }, { r: 0, w: 13 },     // 일반
  { r: 1, w: 5.6 }, { r: 1, w: 4.7 }, { r: 1, w: 4.7 },  // 희귀
  { r: 2, w: 2.5 }, { r: 2, w: 2.1 },                    // 영웅
  { r: 3, w: 1.7 }, { r: 3, w: 1.3 },                    // 전설
  { r: 4, w: 0.00125 },                                  // 신화: 장비·미끼와 무관하게 w ÷ 전체 (약 7만 8천 분의 1. collection.ts pick)
  { r: 0, w: 7.5, junk: true }, { r: 0, w: 6.5, junk: true }, { r: 0, w: 6.5, junk: true }, { r: 0, w: 4.5, junk: true }, // 꽝
];
type Row = readonly [id: string, name: string, icon: string, min: number, max: number, desc: string]; // SLOTS 와 같은 차례. 크기는 cm (꽝은 0)
const pool = (rows: readonly Row[]): CollDef[] => rows.map(([id, name, icon, min, max, desc], i) => ({ id, name, icon, rarity: SLOTS[i].r, ...(SLOTS[i].junk ? { junk: true } : {}), min, max, w: SLOTS[i].w, desc }));

const SPRING: readonly Row[] = [
  ['spr-octopus', '주꾸미', '🐙', 5, 15, '봄에는 알이 꽉 찬다. 볶음밥까지가 한 마리다.'],
  ['spr-crucian', '각시붕어', '🐟', 4, 9, '알록달록 곱게 차려입은 작은 붕어.'],
  ['spr-minnow', '버들치', '🐟', 8, 18, '버드나무 그늘에서 논다. 물이 맑다는 뜻이다.'],
  ['spr-flounder', '도다리', '🐟', 20, 45, '봄 도다리. 쑥국 얘기만 나오면 모래에 숨는다.'],
  ['spr-dace', '황어', '🐠', 25, 55, '벚꽃 필 무렵 강을 거슬러 올라온다.'],
  ['spr-mullet', '숭어', '🐟', 30, 75, '숭어가 뛰니 망둥이도 뛴다.'],
  ['spr-cherry', '벚꽃 송어', '🌸', 60, 120, '비늘마다 벚꽃 잎이 한 장씩 붙어 있다.'],
  ['spr-butterfly', '나비 붕어', '🦋', 45, 95, '지느러미가 나비 날개다. 틈만 나면 날아오르려 한다.'],
  ['spr-whale', '봄바람 고래', '🐳', 20, 40, '팔뚝만 한 고래. 물 대신 봄바람을 뿜는다.'],
  ['spr-hwajeon', '진달래 화전', '🌺', 10, 15, '꽃잎 얹은 부침개가 올라왔다. 아직 따뜻하다. 연못에서 누가 부쳤을까.'],
  ['spr-dragon', '꽃룡', '🐉', 300, 800, '온몸에 꽃이 핀 용. 지나간 자리마다 봄이 온다.'],
  ['spr-branch', '벚꽃 가지', '🌿', 0, 0, '누가 꺾어서 버렸을까.'],
  ['spr-lunchbox', '빈 도시락통', '🍱', 0, 0, '꽃놀이를 다녀갔다는 증거.'],
  ['spr-kite', '끊어진 연', '🪁', 0, 0, '하늘을 날다가 물에 빠졌다.'],
  ['spr-pollen', '꽃가루 뭉치', '🌼', 0, 0, '에취!'],
];
const SUMMER: readonly Row[] = [
  ['sum-damsel', '자리돔', '🐟', 8, 18, '물회 소리만 들으면 사라진다.'],
  ['sum-squid', '한치', '🦑', 10, 25, '다리가 한 치밖에 안 돼서 한치.'],
  ['sum-crayfish', '민물가재', '🦞', 5, 12, '집게를 들고 덤빈다. 손가락 조심.'],
  ['sum-seabass', '농어', '🐟', 40, 85, '여름 농어는 보기만 해도 기운이 난다고 한다.'],
  ['sum-croaker', '민어', '🐟', 40, 80, '복날에 가장 바쁜 물고기.'],
  ['sum-abalone', '전복', '🐚', 8, 18, '바위인 줄 알고 들어 올렸다가 횡재했다.'],
  ['sum-lotus', '연꽃 가물치', '🌺', 60, 125, '연잎 아래에서 낮잠 자다 걸렸다.'],
  ['sum-firefly', '반딧불 오징어', '✨', 45, 95, '밤이 되면 스스로 빛난다.'],
  ['sum-turtle', '수박 거북', '🍉', 20, 40, '등딱지를 두드리면 통통 소리가 난다. 잘 익었다.'],
  ['sum-bingsu', '팥빙수', '🍧', 10, 15, '연못에서 팥빙수가 올라왔다. 하나도 안 녹았다. 어떻게 된 걸까.'],
  ['sum-dragon', '폭풍룡', '🐉', 300, 800, '태풍의 눈에서 낮잠 자던 용. 낚은 사람 머리 위만 맑다.'],
  ['sum-sandal', '떠내려온 샌들', '👡', 0, 0, '한 짝만 떠내려왔다.'],
  ['sum-ball', '바람 빠진 비치볼', '🏐', 0, 0, '여름휴가의 흔적.'],
  ['sum-coil', '다 쓴 모기향', '🌀', 0, 0, '모기는 그대로 있다.'],
  ['sum-icecream', '녹은 아이스크림', '🍦', 0, 0, '한 입도 못 먹었는데.'],
];
const AUTUMN: readonly Row[] = [
  ['aut-gizzard', '전어', '🐟', 12, 25, '굽기도 전에 사람부터 모인다.'],
  ['aut-mackerel', '고등어', '🐟', 15, 35, '가을 고등어는 기름이 오른다.'],
  ['aut-prawn', '대하', '🦐', 8, 20, '소금 냄새를 맡고 펄쩍 뛴다.'],
  ['aut-hairtail', '갈치', '🐟', 45, 90, '물속에서 서서 잔다. 은빛 칼 같다.'],
  ['aut-crab', '꽃게', '🦀', 12, 25, '가을에는 살이 꽉 찬다. 옆으로 도망간다.'],
  ['aut-spanish', '삼치', '🐟', 40, 80, '눈 깜짝할 사이에 연못 끝까지 간다.'],
  ['aut-maple', '단풍 쏘가리', '🍁', 55, 115, '산에 단풍이 들면 몸빛도 같이 붉어진다.'],
  ['aut-moon', '달빛 해파리', '🌕', 45, 95, '보름달이 뜨면 물 위로 올라온다.'],
  ['aut-chestnut', '밤송이 복어', '🌰', 20, 40, '화나면 밤송이가 된다. 맨손 금지.'],
  ['aut-sweetpotato', '군고구마', '🍠', 10, 15, '껍질이 살짝 탄 군고구마가 올라왔다. 호호 불어 먹자.'],
  ['aut-dragon', '단풍룡', '🐉', 300, 800, '산 하나를 하룻밤에 물들이는 용.'],
  ['aut-leaf', '젖은 단풍잎', '🍁', 0, 0, '책갈피로 쓰기엔 늦었다.'],
  ['aut-acorn', '벌레 먹은 도토리', '🌰', 0, 0, '다람쥐도 버렸다.'],
  ['aut-hat', '허수아비 모자', '👒', 0, 0, '옷도둑이 흘리고 간 모양이다.'],
  ['aut-umbrella', '구멍 난 우산', '☂️', 0, 0, '가을비도 이걸로는 못 막는다.'],
];
const WINTER: readonly Row[] = [
  ['ice-smelt', '빙어', '🐟', 5, 15, '얼음 구멍으로 올라오는 맑은 은빛 물고기.'],
  ['ice-char', '산천어', '🐟', 20, 35, '찬 물에서만 산다. 손이 시려도 놓칠 수 없다.'],
  ['ice-shrimp', '얼음 새우', '🦐', 2, 6, '얼음 아래에서 꼼지락거린다.'],
  ['ice-trout', '서리 송어', '🐟', 30, 70, '비늘에 서리가 내려앉았다.'],
  ['ice-lenok', '열목어', '🐟', 40, 80, '물이 차가워야 산다. 눈빛이 매섭다.'],
  ['ice-dolly', '곤들매기', '🐠', 25, 55, '점박이 무늬가 눈송이 같다.'],
  ['ice-pike', '서리 강꼬치', '🦈', 60, 130, '얼음 밑의 사냥꾼. 이빨에도 서리가 맺혔다.'],
  ['ice-aurora', '오로라 연어', '🌌', 50, 100, '몸에서 오로라 빛이 일렁인다.'],
  ['ice-crystal', '수정 빙어', '💎', 20, 40, '투명한 몸이 수정처럼 빛난다.'],
  ['ice-bungeoppang', '붕어빵', '🥮', 10, 15, '얼음 구멍에서 붕어빵이 올라왔다. 아직 따끈따끈하다. 팥인지 슈크림인지는 먹어 봐야 안다.'], // 2026-11-16 건의 반영
  ['ice-dragon', '빙룡', '🐲', 300, 800, '얼어붙은 호수 아래 잠든 용. 낚은 사람은 겨울의 전설이 된다.'],
  ['ice-icicle', '고드름', '🧊', 0, 0, '낚싯줄에 매달린 차가운 고드름.'],
  ['ice-glove', '얼어붙은 장갑', '🧤', 0, 0, '한 짝만 딱딱하게 얼어 있다.'],
  ['ice-snowball', '눈덩이', '⚪', 0, 0, '누가 던져 넣었을까.'],
  ['ice-shard', '깨진 얼음 조각', '❄️', 0, 0, '구멍을 낼 때 떨어진 조각.'],
];

// ---- 건드리면 벌칙인 것 (2026-12-24, 저장소 주인 요청: 눈사람 부수기를 철마다 다른 것으로) ----
// 어느 철에나 맵의 정해진 자리에 셋이 놓여 있고(map.ts POND_PRANKS), 한 번 당한 것은 한 시간 뒤에 돌아온다(game/snowmen.ts). 겨울에는 사람들이 굴려서 만든 눈사람도 부술 수 있다.
// 살아 있는 동물을 다치게 하는 것은 넣지 않는다 (봄은 처음에 제비였는데 저장소 주인이 너무 가학적이라고 해서 배포 전에 바꿨다).
// 하는 법(F 두 번)과 벌칙(30분 동안 붉은 칭호 · 방어 없음 · 모두에게 알림)은 네 철이 같다(shared/snowpenalty.ts). 칭호는 저지른 시각의 철로 정한다: 철이 바뀌어도 그 칭호 그대로다
export interface PondPrank {
  title: string;                  // 닉네임 위의 붉은 칭호
  notice: string;                 // 모든 맵의 접속자에게 뜨는 한 줄
  ask: string; sure: string;      // 첫 F 앞 · 두 번째 F 앞의 안내
  doing: string; fail: string;
  wait: (sec: number) => string;  // 방금 저지른 사람이 또 하려고 할 때
  after: string;                  // 도감에 적는 조건 ("… 뒤 30분 동안만 나와요")
}

// ---- 따지러 온 신화 (2026-12-24, 저장소 주인 요청: 손해인 줄 알면서도 저지를 이유가 있어야 한다. 벌칙만 있던 때에는 최근 일주일 동안 40명 가운데 4명만 눈사람을 부쉈다) ----
// 벌칙을 받는 30분 동안, 저지른 그 사람에게만, 이 낚시터에서만 나온다: 당한 쪽이 화가 나서 낚싯줄을 타고 올라온다. 신화 등급이라 한 번에 10,000와이고 도감에 철마다 한 칸씩 있다.
//  - 던질 때마다 GRUDGE_ONE_IN 번에 한 번. 장비·미끼·각성과 무관하다(누구나 같다). 30분 내내 자동 낚시를 하면 205번쯤 던지므로 18.6%: 다섯 번 저질러 한 번꼴이다.
//  - 풀리는 와: 한 번 저지를 때 평균 2,050와(같은 30분에 킹 낚싯대로 버는 것은 7,900와). 놓인 것이 셋이고 한 시간 뒤에 돌아와서, 봄·여름·가을에는 하루 종일 쉬지 않고 해도 15만 와다. 과하면 이 숫자를 올릴 것(보상은 신화 전체의 값이다).
//  - 물고기가 아니라 크기가 없다(0): 낚시 내기 · 최고 기록 · 창고 · 박제에 들어가지 않는다. 대회 점수에도 넣지 않는다(한 번이 대회 30분 내내 낚은 점수보다 커서 순위가 이것으로 정해진다).
export const GRUDGE_ONE_IN = 1000;
const grudge = (id: string, name: string, icon: string, desc: string): CollDef => ({ id, name, icon, rarity: MYTHIC, min: 0, max: 0, w: 0, desc }); // w 0: 보통 뽑기에는 없다 (pickPondFish 가 따로 굴린다)

export interface PondInfo { name: string; when: string; prefix: string; fish: CollDef[]; prank: PondPrank; grudge: CollDef }
export const PONDS: Record<PondTheme, PondInfo> = {
  spring: { name: '봄', when: '3월 ~ 5월', prefix: 'spr-', fish: pool(SPRING), prank: {
    title: '금도끼 도둑', notice: '누군가 산신령의 금도끼를 훔쳤다!!', ask: 'F · 금도끼 훔치기..?', sure: 'F · 이 금도끼가 네 도끼냐..?', // 두 번째 F = "네!" (산신령에게 거짓말한 나무꾼)
    doing: '금도끼 훔치는 중…', fail: '금도끼가 안 뽑혀요. 잠시 후 다시 시도하세요.', wait: (s) => `금도끼는 ${s}초 뒤에 다시 훔칠 수 있어요.`, after: '금도끼를 훔친 뒤' },
    grudge: grudge('spr-spirit', '화난 산신령', '👴', '"네 이놈! 그 금도끼가 정말 네 도끼냐!"') },
  summer: { name: '여름', when: '6월 ~ 8월', prefix: 'sum-', fish: pool(SUMMER), prank: {
    title: '수박 서리꾼', notice: '누군가 수박을 서리했다!!', ask: 'F · 수박 서리하기..?', sure: 'F · 진짜 훔칠거야..?',
    doing: '수박 서리하는 중…', fail: '수박을 못 땄어요. 잠시 후 다시 시도하세요.', wait: (s) => `수박 서리는 ${s}초 뒤에 다시 할 수 있어요.`, after: '수박을 서리한 뒤' },
    grudge: grudge('sum-granny', '화난 수박밭 할머니', '👵', '"요 녀석! 수박값은 내고 가야지!"') },
  autumn: { name: '가을', when: '9월 ~ 11월', prefix: 'aut-', fish: pool(AUTUMN), prank: {
    title: '허수아비 옷도둑', notice: '누군가 허수아비 옷을 훔쳤다!!', ask: 'F · 허수아비 옷 훔치기..?', sure: 'F · 진짜 훔칠거야..?',
    doing: '허수아비 옷 훔치는 중…', fail: '옷을 못 훔쳤어요. 잠시 후 다시 시도하세요.', wait: (s) => `허수아비 옷은 ${s}초 뒤에 다시 훔칠 수 있어요.`, after: '허수아비 옷을 훔친 뒤' },
    grudge: grudge('aut-scarecrow', '감기 걸린 허수아비', '🤧', '"에취! 내 옷… 언제 돌려줄 거야?"') },
  winter: { name: '겨울', when: '12월 ~ 2월', prefix: 'ice-', fish: pool(WINTER), prank: {
    title: '눈사람 부순사람', notice: '누군가 눈사람을 부쉈다!!', ask: 'F · 눈사람 부수기..?', sure: 'F · 진짜 부술거야..?',
    doing: '눈사람 부수는 중…', fail: '눈사람을 부수지 못했어요. 잠시 후 다시 시도하세요.', wait: (s) => `눈사람은 ${s}초 뒤에 다시 부술 수 있어요.`, after: '눈사람을 부순 뒤' },
    grudge: grudge('ice-snowman', '돌아온 눈사람', '⛄', '"부순 줄 알았지? 다시 뭉쳐서 왔다!"') },
};
export const POND_THEMES = Object.keys(PONDS) as PondTheme[]; // 봄 → 여름 → 가을 → 겨울
export const prankAt = (serverMs: number): PondPrank => PONDS[pondThemeAt(serverMs)].prank;

const COLLS = Object.fromEntries(POND_THEMES.map((t) => [t, new Collection(PONDS[t].fish)])) as Record<PondTheme, Collection>;
// 그 물고기가 어느 철의 것인가 (일반 물고기면 null)
export const pondOfFish = (id: string): PondTheme | null => POND_THEMES.find((t) => id.startsWith(PONDS[t].prefix)) ?? null;
export function pondFishById(id: string): CollDef | undefined { const t = pondOfFish(id); return t ? (PONDS[t].grudge.id === id ? PONDS[t].grudge : COLLS[t].byId(id)) : undefined; }
export const isGrudge = (id: string): boolean => POND_THEMES.some((t) => PONDS[t].grudge.id === id);
export const grudgeAt = (brokenAt: number): CollDef => PONDS[pondThemeAt(brokenAt)].grudge; // 칭호처럼 저지른 시각의 철로 정한다: 철이 바뀐 뒤에도 당한 쪽이 온다
// 도감에 놓는 차례: 물고기 → 따지러 온 신화 → 꽝
export const pondBook = (t: PondTheme): CollDef[] => [...PONDS[t].fish.filter((f) => !f.junk), PONDS[t].grudge, ...PONDS[t].fish.filter((f) => f.junk)];
const comes = (f: CollDef): string => `${f.name}${(f.name.charCodeAt(f.name.length - 1) - 0xac00) % 28 ? '이' : '가'} 따지러`; // 이름 끝의 받침에 맞는 조사
export const grudgeCaught = (f: CollDef): string => `${f.icon} 신화 등급 ${comes(f)} 올라왔다!`;
// 저지른 사람에게 하는 말: 무엇을 잃었고 무엇을 노릴 수 있는지
export const grudgeHint = (f: CollDef): string => `30분 동안 방어가 없어요. 대신 그동안 여기서 낚시하면 ${f.icon} ${comes(f)} 올라올지도 몰라요!`;
// 모두에게 뜨는 소식 (보통 신화는 collection.ts mythicNews): 무슨 말을 하며 왔는지까지
export function grudgeNews(e: Pick<FeedEntry, 'n'>, f: CollDef): { title: string; sub: string; line: string } {
  // 배너 제목에서 등급을 뺀 것은 폰 때문이다: 배너가 화면 너비의 절반이라 제목이 길면 네 줄로 접힌다
  return { title: `${e.n} 님에게 ${comes(f)} 왔습니다!`, sub: `${f.icon} 신화 등급 · ${f.desc}`, line: `${f.icon} ${e.n} 님에게 신화 등급 ${comes(f)} 왔습니다! ${f.desc}` };
}
// 킹 도감에 들어가는 물고기: 낚시터의 물고기와 꽝은 뺀다 (여기서는 킹 사이즈가 나오지 않는다)
export const kingEligibleFish = (defs: readonly CollDef[]): CollDef[] => defs.filter((f) => !f.junk && !pondOfFish(f.id));
// 낚시 한 번의 결과. 대회·시간대·날씨 한정 종이 없어 시각과 대회 인자는 쓰지 않는다
// who: 벌칙을 받는 중이면 따지러 올 쪽 (grudgeAt). 다른 것보다 먼저 따로 굴린다
export const pickPondFish = (theme: PondTheme, rand = Math.random, opt?: PickOpt, who?: CollDef | null): CollDef => (who && rand() * GRUDGE_ONE_IN < 1 ? who : COLLS[theme].pick(rand, new Date(), { ...opt, contest: false }));
