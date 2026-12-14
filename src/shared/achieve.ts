// 업적 수첩 (2026-12-07, v83, 저장소 주인 요청). 이미 있는 놀이마다 목표와 진행을 보여 주고, 달성한 것을 내 프로필에 적어 둔다.
//  - 서버 검사 규칙은 그대로다: 달성 표시는 users/{uid}/ach/{표시 id} = true 이고, 프로필은 주인이 쓸 수 있으며 모르는 칸을 막지 않는다.
//    조건은 화면이 확인한다(달성 칭호와 같다): 고친 화면은 아무 업적이나 적을 수 있다. 보상이 칭호뿐이라 감수한다. **코인을 주는 업적을 만들지 말 것**
//  - 한 번 달성한 것은 남는다 (낚싯대가 부서져 성이 0 이 되거나, 금덩이를 쓰거나, 주가 바뀌어 두더지 기록이 지워져도 그대로)
//  - 기록이 따로 남지 않는 것(마피아 승리·그림 퀴즈 1등·경마 적중·보물 지도)은 그 일이 일어난 순간에 적는다 (game/achieve.ts unlock). 이 기능이 생기기 전의 것은 세지 못한다
//  - 문턱은 2026-12-07 라이브 기록의 분포로 정했다 (합계만 봤다. 지갑 28개): 낚시 누적 1등 19.7만(10만 이상 4명) · 채집 1등 7.3만(5만 이상 3명) ·
//    누적 획득 1,000만 이상 9명 · 명품 30성 17명 · 킹 30성 11명 · 곡괭이 10단계 4명 · 벽돌집 10명 · 가구 15종 이상 3명 · 수확 100번 이상 3명 ·
//    만렙 펫 3마리 이상 4명 · 두더지 최고 74점(60점 이상 8명) · 거래소 이익 100만 이상 3명 · 상점 품목 60개 이상 4명.
//    가장 높은 단계는 "지금 몇 명이 닿아 있는 값", 첫 단계는 "새로 온 사람이 하루 이틀에 닿는 값"으로 잡았다
//  - 표시 id 는 `${업적 id}${단계}` (fish1 … fish4). 업적을 지우거나 단계의 순서를 바꾸면 이미 적힌 표시와 어긋난다: 더할 때는 끝에 붙일 것

export type AchCat = 'fish' | 'bug' | 'gear' | 'coin' | 'home' | 'farm' | 'play' | 'collect';
export const ACH_CATS: readonly { id: AchCat; name: string }[] = [
  { id: 'fish', name: '낚시' }, { id: 'bug', name: '곤충 채집' }, { id: 'gear', name: '장비 · 금광' }, { id: 'coin', name: '코인' },
  { id: 'home', name: '내 집' }, { id: 'farm', name: '텃밭 · 펫' }, { id: 'play', name: '놀이' }, { id: 'collect', name: '수집' },
];

// 지금 알 수 있는 내 기록. 아직 읽지 못한 값은 undefined (그 업적은 "기록을 읽는 중"으로 보이고 새로 달성했다고 판정하지 않는다). 있다/없다는 1/0
export interface AchStats {
  fish?: number; fishKinds?: number; king?: number; mythic?: number;
  bug?: number; bugKinds?: number;
  rodStars?: number; kingRod?: number; kingStars?: number; pick?: number; gold?: number; iceRod?: number; awaken?: number;
  earned?: number; vault?: number;
  homeTier?: number; furniture?: number; trophy?: number; photo?: number; wood?: number; shield?: number; guest?: number;
  harvests?: number; expand?: number; petPlot?: number; pets?: number; maxPets?: number; farmPoints?: number;
  mole?: number; digAll?: number; chest?: number; weekTop?: number; medal?: number; champ?: number; stockGain?: number;
  mafiaWin?: number; drawTop?: number; derbyHit?: number; duelWin?: number; photoShot?: number; campfire?: number; djBook?: number;
  items?: number; titles?: number; gift?: number;
}
// 그 일이 일어난 순간에만 알 수 있는 것 (game/achieve.ts unlock)
export type AchFlag = 'mafiaWin' | 'drawTop' | 'derbyHit' | 'duelWin' | 'photoShot' | 'campfire' | 'djBook' | 'guest' | 'gift';

export interface AchDef {
  id: string; cat: AchCat; icon: string; name: string;
  key: keyof AchStats;
  steps: readonly number[];          // 단계별 목표값 (작은 것부터). 한 단계짜리는 [1]
  unit: string;                      // 진행 숫자 뒤에 붙는 말 (한 단계짜리는 쓰지 않는다)
  goal: (n: number) => string;       // 그 단계의 목표를 풀어 쓴 글
}

const num = (n: number): string => n.toLocaleString('ko-KR');
// 큰 금액은 "10만 · 100만 · 1,000만"으로 적는다
export const achBig = (n: number): string => (n >= 100000000 && n % 100000000 === 0 ? `${num(n / 100000000)}억` : n >= 10000 && n % 10000 === 0 ? `${num(n / 10000)}만` : num(n));
const HOUSES = ['초가집', '통나무집', '벽돌집', '저택'];

export const ACHS: readonly AchDef[] = [
  // 낚시
  { id: 'fish', cat: 'fish', icon: '🎣', name: '낚시꾼', key: 'fish', steps: [100, 1000, 10000, 100000, 300000], unit: '마리', goal: (n) => `물고기 ${achBig(n)}마리 낚기` },
  { id: 'fishkinds', cat: 'fish', icon: '📖', name: '물고기 도감', key: 'fishKinds', steps: [10, 30, 45], unit: '종', goal: (n) => `물고기 ${n}종 낚기` },
  { id: 'king', cat: 'fish', icon: '👑', name: '킹 사이즈', key: 'king', steps: [1, 100, 1000, 10000], unit: '마리', goal: (n) => `킹 사이즈 물고기 ${num(n)}마리 낚기` },
  { id: 'mythic', cat: 'fish', icon: '🐉', name: '신화를 낚다', key: 'mythic', steps: [1], unit: '', goal: () => '신화 등급 물고기 낚기' },
  // 곤충 채집
  { id: 'bug', cat: 'bug', icon: '🥅', name: '채집가', key: 'bug', steps: [100, 1000, 10000, 50000, 100000], unit: '마리', goal: (n) => `곤충 ${achBig(n)}마리 채집하기` },
  { id: 'bugkinds', cat: 'bug', icon: '🐞', name: '곤충 도감', key: 'bugKinds', steps: [5, 15, 22], unit: '종', goal: (n) => `곤충 ${n}종 채집하기` },
  // 장비 · 금광
  { id: 'rod', cat: 'gear', icon: '⭐', name: '명품 낚싯대 강화', key: 'rodStars', steps: [10, 20, 30], unit: '성', goal: (n) => `명품 낚싯대를 ${n}성까지 강화하기` },
  { id: 'kingrod', cat: 'gear', icon: '🔱', name: '킹 낚싯대', key: 'kingRod', steps: [1], unit: '', goal: () => '킹 낚싯대 만들기' },
  { id: 'kingstars', cat: 'gear', icon: '🌟', name: '킹 낚싯대 강화', key: 'kingStars', steps: [10, 20, 30], unit: '성', goal: (n) => `킹 낚싯대를 ${n}성까지 강화하기` },
  { id: 'pick', cat: 'gear', icon: '⛏', name: '곡괭이 강화', key: 'pick', steps: [1, 5, 10], unit: '단계', goal: (n) => `곡괭이를 ${n}단계까지 강화하기` },
  { id: 'gold', cat: 'gear', icon: '🟡', name: '금덩이 모으기', key: 'gold', steps: [100, 1000], unit: '개', goal: (n) => `금덩이 ${num(n)}개를 한꺼번에 갖기` },
  { id: 'icerod', cat: 'gear', icon: '🧊', name: '얼음 낚시꾼', key: 'iceRod', steps: [1], unit: '', goal: () => '얼음 낚싯대 마련하기' },
  { id: 'awaken', cat: 'gear', icon: '🌠', name: '킹 낚싯대 각성', key: 'awaken', steps: [1, 3, 5], unit: '단계', goal: (n) => `킹 낚싯대를 ${n}단계까지 각성하기` }, // 2026-12-14 (shop.ts 의 "킹 낚싯대 각성")
  // 코인
  { id: 'earned', cat: 'coin', icon: '💰', name: '코인 벌기', key: 'earned', steps: [100000, 1000000, 10000000, 100000000], unit: '코인', goal: (n) => `지금까지 번 코인을 합쳐 ${achBig(n)} 채우기` },
  { id: 'vault', cat: 'coin', icon: '🏦', name: '저축왕', key: 'vault', steps: [100000, 1000000], unit: '코인', goal: (n) => `집 금고에 ${achBig(n)} 넣어 두기` },
  // 내 집
  { id: 'house', cat: 'home', icon: '🏠', name: '내 집 마련', key: 'homeTier', steps: [1, 2, 3, 4], unit: '단계', goal: (n) => `${HOUSES[n - 1] ?? '집'} 짓기` },
  { id: 'furniture', cat: 'home', icon: '🛋', name: '가구 만들기', key: 'furniture', steps: [1, 5, 15], unit: '종', goal: (n) => `가구 ${n}종 만들기` },
  { id: 'trophy', cat: 'home', icon: '🖼', name: '박제', key: 'trophy', steps: [1], unit: '', goal: () => '집 벽에 물고기 박제 걸기' },
  { id: 'photo', cat: 'home', icon: '📷', name: '사진 액자', key: 'photo', steps: [1], unit: '', goal: () => '집 벽에 사진 걸기' },
  { id: 'wood', cat: 'home', icon: '🌲', name: '나무꾼', key: 'wood', steps: [500, 2000], unit: '개', goal: (n) => `나무 ${num(n)}개를 한꺼번에 갖기` },
  { id: 'shield', cat: 'home', icon: '🛌', name: '든든한 겨울잠', key: 'shield', steps: [1, 3], unit: '개', goal: (n) => `겨울잠으로 든든함 ${n}개 쌓기` },
  { id: 'guest', cat: 'home', icon: '✍', name: '방명록 손님', key: 'guest', steps: [1], unit: '', goal: () => '남의 집 방명록에 글 남기기' },
  // 텃밭 · 펫
  { id: 'harvest', cat: 'farm', icon: '🌱', name: '농부', key: 'harvests', steps: [10, 100, 500], unit: '번', goal: (n) => `텃밭에서 직접 ${num(n)}번 수확하기` },
  { id: 'expand', cat: 'farm', icon: '🚜', name: '밭 넓히기', key: 'expand', steps: [1, 3, 5], unit: '번', goal: (n) => (n === 1 ? '앞마당 밭을 한 번 넓히기' : `앞마당 밭을 ${n}번 넓히기${n >= 5 ? ' (끝까지)' : ''}`) },
  { id: 'petplot', cat: 'farm', icon: '🐾', name: '펫 농부', key: 'petPlot', steps: [1, 4, 8], unit: '칸', goal: (n) => (n === 1 ? '만렙 펫에게 밭 맡기기' : `만렙 펫에게 밭 ${n}칸 맡기기`) },
  { id: 'pets', cat: 'farm', icon: '🐶', name: '펫 입양', key: 'pets', steps: [1, 5, 10], unit: '마리', goal: (n) => `펫 ${n}마리 입양하기` },
  { id: 'maxpets', cat: 'farm', icon: '💪', name: '펫 키우기', key: 'maxPets', steps: [1, 3, 5, 10], unit: '마리', goal: (n) => `펫 ${n}마리를 Lv10 까지 키우기` },
  { id: 'farmpoints', cat: 'farm', icon: '🌾', name: '농사 포인트', key: 'farmPoints', steps: [100, 1000], unit: 'P', goal: (n) => `농사 포인트 ${num(n)}P 를 한꺼번에 갖기` },
  // 놀이
  { id: 'mole', cat: 'play', icon: '🔨', name: '두더지 잡기', key: 'mole', steps: [30, 50, 70], unit: '점', goal: (n) => `두더지 잡기 한 판에 ${n}점 내기` },
  { id: 'digall', cat: 'play', icon: '🗺', name: '보물 지도', key: 'digAll', steps: [1], unit: '', goal: () => '오늘의 보물 지도 자리를 전부 파기' },
  { id: 'chest', cat: 'play', icon: '💎', name: '보물 상자', key: 'chest', steps: [1], unit: '', goal: () => '보물 지도에서 보물 상자 찾기' },
  { id: 'weektop', cat: 'play', icon: '🥇', name: '주간 1위', key: 'weekTop', steps: [1], unit: '', goal: () => '낚시·채집·말랑이 주간 랭킹에서 1위 하기' },
  { id: 'medal', cat: 'play', icon: '🥉', name: '대회 입상', key: 'medal', steps: [1], unit: '', goal: () => '낚시 대회에서 3등 안에 들기' },
  { id: 'champ', cat: 'play', icon: '🏆', name: '대회 우승', key: 'champ', steps: [1], unit: '', goal: () => '낚시 대회에서 우승하기' },
  { id: 'stock', cat: 'play', icon: '📈', name: '거래소 수익', key: 'stockGain', steps: [100000, 1000000, 3000000], unit: '코인', goal: (n) => `거래소에서 팔아 남긴 이익을 합쳐 ${achBig(n)} 채우기` },
  { id: 'mafia', cat: 'play', icon: '🕵', name: '마피아 승리', key: 'mafiaWin', steps: [1], unit: '', goal: () => '마피아 게임에서 이기기' },
  { id: 'draw', cat: 'play', icon: '🎨', name: '그림 퀴즈 1등', key: 'drawTop', steps: [1], unit: '', goal: () => '그림 퀴즈 한 판에서 1등 하기' },
  { id: 'derby', cat: 'play', icon: '🏇', name: '경마 적중', key: 'derbyHit', steps: [1], unit: '', goal: () => '경마공원에서 마권 맞히기' },
  { id: 'duel', cat: 'play', icon: '🎲', name: '내기 승리', key: 'duelWin', steps: [1], unit: '', goal: () => '1:1 내기(주사위 대결·낚시 내기)에서 이기기' },
  { id: 'photoshot', cat: 'play', icon: '📸', name: '찰칵', key: 'photoShot', steps: [1], unit: '', goal: () => '내 메뉴의 사진 찍기로 사진 한 장 찍기' },
  { id: 'campfire', cat: 'play', icon: '🔥', name: '모닥불', key: 'campfire', steps: [1], unit: '', goal: () => '모닥불 피우기' },
  { id: 'dj', cat: 'play', icon: '🎵', name: '클럽 DJ', key: 'djBook', steps: [1], unit: '', goal: () => '클럽에서 노래 예약하기' },
  // 수집
  { id: 'items', cat: 'collect', icon: '🛍', name: '쇼핑', key: 'items', steps: [10, 30, 60], unit: '개', goal: (n) => `상점 품목 ${n}개 갖기` },
  { id: 'titles', cat: 'collect', icon: '🏷', name: '칭호 수집', key: 'titles', steps: [1, 5, 10], unit: '개', goal: (n) => `칭호 ${n}개 갖기` },
  { id: 'gift', cat: 'collect', icon: '🎁', name: '선물하기', key: 'gift', steps: [1], unit: '', goal: () => '다른 사람에게 상점 품목 선물하기' },
];
export const ACH_TOTAL = ACHS.reduce((s, d) => s + d.steps.length, 0);
export const achId = (def: AchDef, step: number): string => `${def.id}${step + 1}`;
const ALL_IDS: ReadonlyMap<string, { def: AchDef; step: number }> = new Map(ACHS.flatMap((def) => def.steps.map((_, step) => [achId(def, step), { def, step }] as const)));
export const achOf = (id: string): { def: AchDef; step: number } | undefined => ALL_IDS.get(id);

type Saved = Readonly<Record<string, unknown>> | null | undefined;
const has = (saved: Saved, id: string): boolean => !!saved && saved[id] === true;

export interface AchRow {
  def: AchDef;
  done: number;                // 달성한 단계 수 (0 ~ steps.length)
  value: number | undefined;   // 지금 값 (아직 못 읽었으면 undefined)
  next: number | null;         // 다음 단계의 목표값 (다 했으면 null)
}
// 수첩에 보여 줄 줄들: 적혀 있는 표시와 지금 기록 가운데 어느 쪽이든 채웠으면 달성이다
export function achRows(stats: AchStats, saved: Saved): AchRow[] {
  return ACHS.map((def) => {
    const value = stats[def.key];
    let done = 0;
    def.steps.forEach((n, i) => { if (has(saved, achId(def, i)) || (value !== undefined && value >= n)) done = Math.max(done, i + 1); });
    return { def, done, value, next: done < def.steps.length ? def.steps[done] : null };
  });
}
// 지금 기록으로 채웠는데 아직 적히지 않은 표시들 (이것을 프로필에 적는다)
export function achNew(stats: AchStats, saved: Saved): string[] {
  const out: string[] = [];
  for (const def of ACHS) {
    const value = stats[def.key];
    if (value === undefined) continue;
    def.steps.forEach((n, i) => { if (value >= n && !has(saved, achId(def, i))) out.push(achId(def, i)); });
  }
  return out;
}
// 달성한 수: 적혀 있는 표시 가운데 지금 목록에 있는 것만 센다
export function achCount(saved: Saved): number {
  if (!saved) return 0;
  let n = 0;
  for (const id of ALL_IDS.keys()) if (saved[id] === true) n++;
  return n;
}
// 달성했다는 한 줄 알림의 글: "🎣 낚시꾼 ★★ · 물고기 1,000마리 낚기"
export function achLine(id: string): string {
  const a = achOf(id);
  if (!a) return '';
  const stars = a.def.steps.length > 1 ? ` ${'★'.repeat(a.step + 1)}` : '';
  return `${a.def.icon} ${a.def.name}${stars} · ${a.def.goal(a.def.steps[a.step])}`;
}
// 달성 수에 따라 살 수 있는 칭호 (shop.ts TITLES · TITLE_NEEDS 와 같은 id·개수여야 한다: tests/achieve.test.mjs 가 대조)
export const ACH_TITLES: readonly { id: string; n: number }[] = [{ id: 'tt-ach1', n: 20 }, { id: 'tt-ach2', n: 40 }, { id: 'tt-ach3', n: 60 }];
