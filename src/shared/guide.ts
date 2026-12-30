// 자주 묻는 질문 (2026-12-30, v119, 저장소 주인 요청: "자주 묻는 질문을 키워드로 검색해서 답을 들을 수 있게 · 매 패치마다 업데이트되게"). 창은 game/guideui.ts, 채팅의 "?낱말"은 game/chat.ts.
//
// 지킬 것
//  - **버전을 올리면 여기와 shared/first.ts(첫걸음)를 훑어 이번 패치로 틀려진 글이 없는지 보고, 새 기능의 질문을 더한 뒤 GUIDE_REVIEWED 를 그 버전으로 올린다.**
//    올리지 않으면 tests/guide.test.mjs 가 배포를 막는다 (CLIENT_VERSION 과 같아야 한다).
//  - 값(가격 · 개수 · 시간)은 글자로 적지 말고 게임이 쓰는 상수와 가격표에서 읽는다 (won · n). 관리자가 가격을 바꾸면 답도 따라 바뀐다.
//  - 답은 세 문장 안쪽. 첫 문장만 읽어도 무엇을 하면 되는지 알 수 있게 쓴다: 채팅으로 알려 줄 때 앞에서부터 들어가는 만큼만 나간다 (guideSay).
//  - key 에는 사람들이 칠 만한 다른 말을 띄어서 적는다 (초성과 흔한 맞춤법 차이는 찾기가 알아서 맞춘다).
import { itemById, priceOf, enhanceChance, GUARD_BREAK_MS, KING_CRAFT_GOLD, KING_NEED_STARS, AWAKEN_MAX, PET_CALM_LEVEL, PET_GUARD_LEVEL, PET_LEVEL_XP, PET_MAX_LEVEL, ICE_ROD_ID, KING_ROD_ID, MAWAPHONE_ID } from './shop';
import { BELL_COOLDOWN_MS, CHAT_MAX_LEN } from './config';
import { ROULETTE } from './roulette';
import { CONTEST_JOIN_MIN, CONTEST_JOIN_PRIZE, CONTEST_MULT, CONTEST_PRIZES, fmtContestWhen, type ContestCfg } from './contest';
import { REACT_MS, BITE_WAIT_MIN_MS, BITE_WAIT_MAX_MS } from './fish';
import { RARITY_POINTS } from './collection';
import { HOME_TIERS, SHIELD_FISH, SHIELD_MAX, SLEEP_MS } from './home';
import { CROPS, MASTERY_HARVESTS, PET_PLOT_FEE } from './farm';
import { SELLS } from './sell';
import { GIVE_DAY_CAP } from './give';
import { MAFIA_MAX, MAFIA_MIN } from './mafia';
import { DRAW_COIN_GUESS, DRAW_COIN_TOP, DRAW_MIN } from './draw';
import { STOCK_FEE_DIV } from './stock';
import { BDAY_GIFT } from './birthday';
import { KICK_SPEND_POINTS } from './flyingkick';
import { FISH_STAGES } from './fishtitle';
import { PICK_MAX } from './mine';

/** 이 버전까지의 바뀐 점을 글에 반영했다 */
export const GUIDE_REVIEWED = 121;

export type GuideCat = 'new' | 'fish' | 'coin' | 'up' | 'pet' | 'home' | 'play' | 'etc';
export const GUIDE_CATS: readonly { id: GuideCat; name: string }[] = [
  { id: 'new', name: '처음이에요' }, { id: 'fish', name: '낚시' }, { id: 'coin', name: '와 벌기' }, { id: 'up', name: '강화' },
  { id: 'pet', name: '펫' }, { id: 'home', name: '집·밭' }, { id: 'play', name: '같이 놀기' }, { id: 'etc', name: '화면·소리' },
];
export interface GuideCtx { prices?: Record<string, number>; contest: ContestCfg; touch: boolean }
export interface GuideEntry { id: string; cat: GuideCat; q: string; key: string; a: (c: GuideCtx) => string }

const n = (v: number): string => v.toLocaleString('ko-KR');
const won = (c: GuideCtx, id: string): string => { const it = itemById(id); return it ? `${n(priceOf(it, c.prices))}와` : '?'; }; // 지금 가격표의 값
const F = (c: GuideCtx): string => (c.touch ? 'F 버튼' : 'F');
const pick = (c: GuideCtx): string => (c.touch ? '그 사람을 톡 치고' : '그 사람을 오른쪽 단추로 누르고');
const hours = (ms: number): string => `${ms / 3600000}시간`;
const crop = (key: string) => CROPS.find((x) => x.key === key)!;
const tier = (t: number) => HOME_TIERS.find((x) => x.tier === t)!;
const homePrice = (c: GuideCtx, t: number): string => { const x = tier(t); return `${x.name}은 나무 ${n(x.wood)}개와 ${won(c, x.item!)}`; };

export const GUIDE: readonly GuideEntry[] = [
  // ── 처음이에요 ──
  { id: 'keys', cat: 'new', q: '조작키를 알고 싶어요', key: '조작법 버튼 키보드 단축키 이동 움직이기 걷기 달리기 f키', a: (c) => (c.touch ? '왼쪽 아래 조이스틱으로 걷고, 오른쪽 F 버튼으로 앞에 있는 것을 써요(낚시 · 채집 · 땅 파기). 위쪽 ❔ 를 누르면 버튼마다 설명이 나와요.' : '방향키나 WASD 로 걷고 Shift 를 같이 누르면 달려요. F 는 앞에 있는 것을 쓰는 키예요(낚시 · 채집 · 땅 파기). Space 를 누르면 키가 그림으로 나와요.') },
  { id: 'earn', cat: 'new', q: '와는 어떻게 벌어요?', key: '돈 코인 머니 벌기 버는법 수입 돈벌이', a: () => '낚시와 채집이 기본이에요. 점수 1점이 1와예요. 거기에 📋 미션, 하루 한 번 룰렛, 광장의 보물을 챙기면 금방 모여요.' },
  { id: 'shop', cat: 'new', q: '상점은 어디 있어요?', key: '가게 구매 사기 쇼핑 선물 용품 장비', a: () => '위쪽 💰 를 누르면 열려요. 미끼와 빠따는 용품 탭, 낚싯대와 갑옷은 장비 탭에 있어요. 🎁 를 누르면 다른 사람에게 선물해요.' },
  { id: 'firstbuy', cat: 'new', q: '처음에 뭐부터 사면 좋아요?', key: '추천 순서 장비 구매 준비물 초보 뉴비 사야 살것 2단계', a: (c) => `자동 낚시(10분 ${won(c, 'autoreel')}) → 좋은 낚싯대(${won(c, 'rod1')}) → 철벽 갑옷(${won(c, 'pusharmor')}) → 빠따(${won(c, 'bat')}) 순서를 추천해요. 갑옷을 입으면 남이 밀어도 안 움직여서 자동 낚시가 안 끊겨요.` },
  { id: 'mission', cat: 'new', q: '미션은 뭐예요?', key: '일일 주간 데일리 위클리 퀘스트 숙제 보상', a: () => '위쪽 📋 를 누르면 오늘의 셋과 이번 주의 셋이 보여요. 다 채우면 보상이 저절로 들어와요. 오늘 것 셋을 다 하면 룰렛을 한 번 더 돌릴 수 있고, 밤 12시에 새로 바뀌어요.' },
  { id: 'roulette', cat: 'new', q: '룰렛은 어디서 돌려요?', key: '돌림판 매일 출석 접속 보상', a: () => `내 메뉴 → 오늘의 룰렛에서 하루 한 번 돌려요. ${n(ROULETTE[0].v)}와부터 ${n(ROULETTE[ROULETTE.length - 1].v)}와까지 나오고 꽝은 없어요.` },
  { id: 'dig', cat: 'new', q: '보물은 어떻게 찾아요?', key: '보물지도 땅파기 삽질 상자 노란 원', a: (c) => `날마다 광장 다섯 곳에 묻혀요. 미니맵이나 내 메뉴 → 오늘의 보물 지도의 노란 원 안을 걷다가 "F 땅 파기"가 나오면 ${F(c)}. 다섯 곳 가운데 하나는 큰 보물 상자예요.` },
  { id: 'first', cat: 'new', q: '첫걸음을 다시 하고 싶어요', key: '튜토리얼 연습 배우기 초보 새내기 뉴비 새싹', a: () => '❔ 도움말에서 "첫걸음 해 보기"를 누르면 언제든 연습할 수 있어요. 보상은 처음 온 사람만 한 번 받아요.' },
  { id: 'name', cat: 'new', q: '닉네임이나 캐릭터를 바꾸고 싶어요', key: '이름 변경 외모 아바타 스킨 닉변', a: (c) => `내 메뉴에서 바꿔요. 닉네임은 ${won(c, 'nickfee')}, 외모는 ${won(c, 'avatarfee')}가 들어요. 교환권을 선물받았으면 한 번은 무료예요.` },
  { id: 'stuck', cat: 'new', q: '길이 막혀서 못 나가요', key: '갇힘 갇혔어요 리스폰 시작 지점 끼임 끼였어요 길막', a: () => '내 메뉴 → 리스폰을 누르면 시작 지점으로 돌아가요.' },
  { id: 'marks', cat: 'new', q: '이름 옆의 그림은 무슨 뜻이에요?', key: '표시 이모지 아이콘 뜻 새싹 트로피 물고기 폭탄 졸음', a: () => '🌱 처음 온 사람 · 💤 자리 비움 · 💥 방어 깨짐 · 🐟 든든함 · 😴 겨울잠. 🏆🥈🥉 는 낚시 대회 1~3등, 🎣🐛🧸 는 지난주 1등이에요.' },
  { id: 'board', cat: 'new', q: '건의나 버그는 어디에 적어요?', key: '게시판 신고 제보 문의 운영자 관리자 패치노트 오류', a: (c) => `광장 게시판 옆에서 ${F(c)} 를 누르고 글을 남겨 주세요. 새로 바뀐 것은 게시판의 패치 노트 탭에 있어요.` },
  // ── 낚시 ──
  { id: 'fish', cat: 'fish', q: '낚시는 어떻게 해요?', key: '물고기 낚는법 찌 던지기 입질', a: (c) => `물가에서 물을 보고 ${F(c)}. ${BITE_WAIT_MIN_MS / 1000}~${BITE_WAIT_MAX_MS / 1000}초 기다리면 찌가 흔들리며 ! 가 떠요. 그때 바로 다시 누르면 낚여요. 너무 일찍 누르면 취소돼요.` },
  { id: 'miss', cat: 'fish', q: '물고기를 자꾸 놓쳐요', key: '실패 타이밍 반응 속도 놓침', a: () => `등급이 높을수록 눌러야 하는 시간이 짧아요. 일반은 ${REACT_MS[0] / 1000}초, 전설은 ${REACT_MS[3] / 1000}초예요. 어려우면 상점의 자동 낚시를 써 보세요.` },
  { id: 'junk', cat: 'fish', q: '꽝만 나와요', key: '쓰레기 장화 깡통 확률 꽝 줄이기', a: (c) => `미끼를 달면 꽝과 일반 등급이 안 나와요(1개 ${won(c, 'bait')}). 낚싯대가 좋아져도 꽝이 줄어요: 좋은 낚싯대는 절반, 명품 낚싯대는 4분의 1이에요.` },
  { id: 'bait', cat: 'fish', q: '미끼는 어떻게 써요?', key: '지렁이 떡밥 자동 사용 끄기 아끼기', a: (c) => `가지고 있으면 던질 때마다 하나씩 저절로 써요. 희귀 등급 이상만 물어요. 아끼고 싶으면 ${c.touch ? '오른쪽 아래의 🐛(빠따가 있으면 🏏) 버튼을 꾹 눌러' : 'Tab 을 눌러'} 꺼 두세요.` },
  { id: 'rod', cat: 'fish', q: '어떤 낚싯대부터 사요?', key: '추천 순서 좋은 명품 장비 낚시대', a: (c) => `좋은 낚싯대(${won(c, 'rod1')}) → 명품 낚싯대(${won(c, 'rod2')}) → 명품을 ★${KING_NEED_STARS} 까지 강화 → 킹 낚싯대 순서예요. 상점의 장비 탭에 있어요.` },
  { id: 'auto', cat: 'fish', q: '자동 낚시는 어떻게 해요?', key: '오토 방치 잠수 자리비움 자동낚시 로봇', a: (c) => `상점의 용품 탭에서 사면 켜져요(10분 ${won(c, 'autoreel')}, 최대 1시간까지 이어 붙이기). 물가에 서 있기만 하면 알아서 낚아요. PC 는 다른 창을 봐도 계속되고, 폰은 화면을 켜 둬야 해요.` },
  { id: 'fishchat', cat: 'fish', q: '낚시하면서 채팅해도 돼요?', key: '대화 수다 끊김 끊겨요 취소', a: (c) => `네, 채팅을 치는 동안에는 찌가 그대로 있고 입질이 기다려 줘요. ${c.touch ? 'F 버튼을 누르면 채팅칸이 닫히고' : '채팅칸을 닫으면'} 곧 입질이 와요. 자동 낚시는 채팅을 치는 동안에도 계속 낚아요.` },
  { id: 'mythic', cat: 'fish', q: '신화 등급은 얼마나 나와요?', key: '용 전설 확률 희귀 영웅 점수', a: () => `몇만 번에 한 번이라 아주 드물어요. 잡으면 ${n(RARITY_POINTS[4])}와예요. 미끼나 강화로는 확률이 안 오르고, 킹 낚싯대를 각성해야 올라요.` },
  { id: 'contest', cat: 'fish', q: '낚시 대회는 언제예요?', key: '대회 시간 상금 두배 2배 트로피 점수판', a: (c) => (c.contest.on ? `매주 ${fmtContestWhen(c.contest)}에 열려요. 그동안 점수와 와가 ${CONTEST_MULT}배예요. 1~3등은 ${CONTEST_PRIZES.map(n).join(' · ')}와, ${CONTEST_JOIN_MIN}마리 이상 낚은 사람은 모두 ${n(CONTEST_JOIN_PRIZE)}와를 받아요.` : '지금은 쉬고 있어요. 다시 열리면 채팅창에 알려 드려요.') },
  { id: 'kingsize', cat: 'fish', q: '킹 사이즈가 뭐예요?', key: '왕관 거대 큰 물고기 도감', a: () => '킹 낚싯대로 낚을 때 가끔 그 물고기의 최대 크기를 훌쩍 넘는 것이 나와요. 와는 똑같고, 도감에 👑 로 남아요.' },
  { id: 'pond', cat: 'fish', q: '수상한 낚시터는 어떤 곳이에요?', key: '얼음 겨울 봄 여름 가을 눈사람 금도끼 수박 허수아비 눈싸움', a: (c) => `포탈 정원에서 갈 수 있고, 철마다 모습과 물고기가 바뀌어요. 거기서 낚으려면 수상한 낚싯대(${won(c, ICE_ROD_ID)})가 있어야 해요.` },
  { id: 'fishtitle', cat: 'fish', q: '낚시 칭호와 강태공은 어떻게 받아요?', key: '일등 1등 누적 마릿수 강태공', a: () => `낚시 칭호는 ${n(FISH_STAGES[0].n)}마리를 낚으면 상점의 칭호 탭에서 살 수 있어요. 더 낚으면 이름이 저절로 바뀌어요. 강태공은 누적 1등 한 명만 달고, 매일 밤 12시에 다시 정해요.` },
  // ── 와 벌기 ──
  { id: 'fast', cat: 'coin', q: '와를 빨리 벌고 싶어요', key: '효율 추천 부자 노가다 꿀팁', a: () => '좋은 낚싯대와 미끼를 갖추고 자동 낚시를 켜 두세요. 거기에 날마다 미션 · 룰렛 · 보물을 챙기고, 점수가 2배인 낚시 대회 시간을 노려 보세요.' },
  { id: 'gold', cat: 'coin', q: '금덩이는 어디서 캐요?', key: '금광 채광 곡괭이 골드 광산', a: (c) => `광장의 포탈에서 금광으로 가요. 가운데 금덩어리를 보고 ${F(c)}. 킹 낚싯대를 만들 때 쓰고, 상점에 1개 ${won(c, SELLS.gold.item.id)}로 하루 ${n(SELLS.gold.cap)}개까지 팔 수 있어요.` },
  { id: 'wood', cat: 'coin', q: '나무는 어떻게 캐요?', key: '벌목 도끼 나무꾼 목재 나무 베기', a: (c) => `나무를 보고 ${F(c)}. 벤 나무는 5분 뒤에 다시 자라요. 집과 가구를 만들 때 쓰고, 상점에 1개 ${won(c, SELLS.wood.item.id)}로 하루 ${n(SELLS.wood.cap)}개까지 팔 수 있어요.` },
  { id: 'sell', cat: 'coin', q: '캔 것은 어디에 팔아요?', key: '판매 팔기 매입 금덩이 나무 팔곳', a: () => '상점의 장비 탭 → 금광에서 금덩이와 나무를 팔아요. 하루에 팔 수 있는 수가 정해져 있어요.' },
  { id: 'bug', cat: 'coin', q: '벌레는 어떻게 잡아요?', key: '곤충 채집 잠자리채 나비 도망', a: (c) => `풀밭에 나타난 벌레 옆에서 ${F(c)}. 가까이에서 달리면 도망가요. 펫을 데리고 다니면 옆에 온 벌레를 대신 잡아 줘요.` },
  { id: 'santa', cat: 'coin', q: '산타 · 루돌프 · 빈 썰매는 언제 나와요?', key: '크리스마스 눈 한정 곤충 도감', a: () => '12월 1일부터 25일까지, 눈이 오는 동안에만 풀밭에 나와요. 이미 잡은 기록과 박제는 그대로 남아요.' },
  { id: 'stock', cat: 'coin', q: '거래소는 어떻게 해요?', key: '주식 투자 하락 인버스 시세 종목 수수료', a: () => `내 메뉴 → 거래소에서 5분마다 바뀌는 값을 보고 사고팔아요. 수수료는 ${100 / STOCK_FEE_DIV}%이고, 하락 상품은 값이 내릴 때 벌어요. 잃을 수도 있으니 여윳돈으로 하세요.` },
  { id: 'mole', cat: 'coin', q: '두더지 잡기는 어디 있어요?', key: '오락기 게임기 오락실', a: (c) => `광장 오른쪽 위의 오락기 옆에서 ${F(c)}. 점수를 3으로 나눈 만큼 와를 받아요(하루 3판까지).` },
  { id: 'give', cat: 'coin', q: '다른 사람에게 와를 주고 싶어요', key: '송금 용돈 보내기 와주기 돈주기 선물', a: (c) => `${pick(c)} "와 주기"를 고르세요. 하루에 ${n(GIVE_DAY_CAP)}와까지 줄 수 있어요. 물건은 상점의 🎁 로 선물해요.` },
  // ── 강화 ──
  { id: 'enhance', cat: 'up', q: '강화는 어떻게 해요?', key: '주문서 별 성 확률 명품 업그레이드', a: (c) => `상점의 장비 탭에서 명품 낚싯대를 강화해요. 한 번에 주문서(${won(c, 'scroll')}) 한 장이 들어요. ★10 까지는 실패하지 않고, 그 뒤로는 조금씩 어려워져요(★30 도전은 ${Math.round(enhanceChance(29) * 100)}%).` },
  { id: 'broke', cat: 'up', q: '강화하다 낚싯대가 부서졌어요', key: '실패 파괴 터짐 터졌어요 사라졌어요 복구', a: () => `명품 낚싯대는 실패하면 부서져 좋은 낚싯대로 돌아가요. 다시 사면 ★0 부터예요. 킹 낚싯대가 부서지면 명품 ★${KING_NEED_STARS} 은 그대로 남아 있어서 다시 만들 수 있어요.` },
  { id: 'king', cat: 'up', q: '킹 낚싯대는 어떻게 만들어요?', key: '왕 제작 조건 킹낚', a: (c) => `명품 낚싯대가 ★${KING_NEED_STARS} 이면 상점의 장비 탭에서 만들어요. 금덩이 ${KING_CRAFT_GOLD}개와 ${won(c, KING_ROD_ID)}가 들고, 명품 낚싯대는 그대로 남아요.` },
  { id: 'awaken', cat: 'up', q: '각성했더니 왜 ★0 이 됐어요?', key: '각성 초기화 0강 0성 리셋', a: () => '각성하면 별은 ★0 부터 다시 시작해요. 낚싯대는 그대로 있고, 단계마다 신화 확률과 킹 사이즈 확률이 올라요.' },
  { id: 'awakenhow', cat: 'up', q: '킹 낚싯대 각성은 어떻게 해요?', key: '각성 조건 비용 단계 방법', a: (c) => `킹 낚싯대를 ★30 까지 강화하면 상점의 장비 탭에서 각성할 수 있어요. 1단계는 ${won(c, 'kaw1')}이고 단계마다 비싸져요. ${AWAKEN_MAX}단계까지 있고 낚싯대 빛깔도 바뀌어요.` },
  { id: 'awakenbreak', cat: 'up', q: '킹 낚싯대가 부서지면 각성 단계도 사라져요?', key: '각성 유지 파괴', a: () => '아니요, 각성 단계는 남아요. 킹 낚싯대를 다시 만들면 그 단계 그대로예요.' },
  { id: 'pickaxe', cat: 'up', q: '곡괭이를 강화하면 뭐가 좋아요?', key: '채광 금광 나무 효율', a: () => `금덩이와 나무가 한 번에 더 많이 나와요. 금광에서는 F 한 번에 치는 횟수도 늘어요. 실패하지 않고 ${PICK_MAX}단계까지 올릴 수 있어요.` },
  // ── 펫 ──
  { id: 'pet', cat: 'pet', q: '펫은 어떻게 키워요?', key: '애완 동물 먹이 밥 레벨 성장 만렙', a: () => `상점의 펫 탭에서 사서 "데리고 다니기"를 누르고 먹이를 줘요. 먹이 ${PET_LEVEL_XP[PET_MAX_LEVEL - 1]}개를 먹으면 ${PET_MAX_LEVEL}레벨이에요. 먹일수록 먹이 값이 조금씩 올라요.` },
  { id: 'petlevel', cat: 'pet', q: '펫 레벨이 오르면 뭐가 좋아요?', key: '효과 능력 방어 속도 이득', a: () => `레벨마다 걷는 속도가 빨라져요. ${PET_CALM_LEVEL}레벨부터 벌레를 더 멀리서 잡고 달려도 안 도망가요. ${PET_GUARD_LEVEL}레벨부터 밀치기 · 끌기 · 말랑이를 막아 줘요.` },
  { id: 'petkind', cat: 'pet', q: '펫마다 뭐가 달라요?', key: '추천 종류 특성 문어 반딧불이 먹물', a: () => '능력은 다 똑같고 하는 짓만 달라요. 문어는 놀라면 먹물을 뿜고, 반딧불이는 밤에 빛나요. 마음에 드는 펫을 고르세요.' },
  { id: 'petfarm', cat: 'pet', q: '펫에게 밭을 맡기고 싶어요', key: '10레벨 만렙 자동 농사 텃밭 전담', a: (c) => `${PET_MAX_LEVEL}레벨 펫이면 맡길 수 있어요. 갈아 둔 빈 밭에서 ${F(c)} → "만렙 펫에게 맡기기"를 누르세요(${n(PET_PLOT_FEE)}와). 맡긴 펫은 데리고 다닐 수 없어요.` },
  // ── 집·밭 ──
  { id: 'home', cat: 'home', q: '집은 어떻게 지어요?', key: '초가집 건축 하우스 만들기 내집', a: () => `나무 ${tier(1).wood}개를 캐서 내 메뉴 → 내 집 짓기를 누르면 ${tier(1).name}이 생겨요. 집에는 창고와 침대, 앞마당 밭이 있어요.` },
  { id: 'homeup', cat: 'home', q: '집을 더 크게 짓고 싶어요', key: '통나무집 벽돌집 저택 업그레이드 비용', a: (c) => `${homePrice(c, 2)}, ${homePrice(c, 3)}예요. 저택은 나무 ${n(tier(4).wood)}개와 금덩이 1,000개, ${won(c, tier(4).item!)}예요. 내 집 창에서 올려요.` },
  { id: 'farm', cat: 'home', q: '밭은 어떻게 써요?', key: '농사 텃밭 감자 상추 수확 심기 앞마당 작물', a: (c) => `집 앞마당의 밭에서 ${F(c)}: 갈기 → 심기 → 다 자라면 수확이에요. 상추는 ${hours(crop('lettuce').growMs)}, 감자는 ${hours(crop('potato').growMs)}, 딸기는 ${hours(crop('strawberry').growMs)}이 걸려요.` },
  { id: 'berry', cat: 'home', q: '딸기는 왜 못 심어요?', key: '농사 포인트 물주기 숙련', a: () => { const s = crop('strawberry'); return `수확을 ${MASTERY_HARVESTS}번 해 봐야 열려요. 심을 때 농사 포인트 ${s.needPoints}P 가 들어요. 심은 지 ${s.care!.fromMs / 3600000}~${s.care!.toMs / 3600000}시간 사이에 물을 주면 훨씬 많이 받아요.`; } },
  { id: 'sleep', cat: 'home', q: '겨울잠과 든든함은 뭐예요?', key: '침대 잠자기 물고기 숫자 빠따 막기', a: () => `내 집 침대에서 ${SLEEP_MS / 60000}분 자면 창고의 물고기 ${SHIELD_FISH}마리를 먹고 든든함이 1 쌓여요(최대 ${SHIELD_MAX}). 든든함 하나가 빠따를 한 번 막아 줘요.` },
  { id: 'deco', cat: 'home', q: '집은 어떻게 꾸며요?', key: '가구 벽지 박제 사진 액자 인테리어 바닥', a: (c) => `내 집 창의 꾸미기 탭에서 가구를 만들고 꾸미기 모드를 켠 뒤, 빈 칸을 보고 ${F(c)}. 전시 탭에서는 전설 · 신화 박제와 내 사진을 벽에 걸어요.` },
  { id: 'visit', cat: 'home', q: '다른 사람 집에 놀러 갈 수 있어요?', key: '집들이 방문 구경 방명록 잠금', a: (c) => `${pick(c)} "집 구경 가기"를 고르세요. 문을 잠가 둔 집에는 못 들어가요. 방명록도 남길 수 있어요.` },
  // ── 같이 놀기 ──
  { id: 'push', cat: 'play', q: '누가 자꾸 밀어요', key: '밀치기 방어 갑옷 막기 막는법 괴롭힘 끌기 당기기', a: (c) => `상점의 장비 탭에서 철벽 갑옷(${won(c, 'pusharmor')})을 입으면 밀치기와 끌기를 막아요. 말랑이는 푹신 갑옷이 막아요. 펫이 ${PET_GUARD_LEVEL}레벨이면 다 막아 줘요.` },
  { id: 'bat', cat: 'play', q: '빠따가 뭐예요?', key: '방어 깨기 깨짐 어둠 배트 방망이', a: (c) => `상대의 방어를 깨는 소모품이에요(1개 ${won(c, 'bat')}). 밀치기 · 끌기 · 말랑이가 막힐 때 저절로 하나씩 써요. 맞은 사람은 ${GUARD_BREAK_MS / 1000}초 동안 방어가 깨져요(이름 옆 💥).` },
  { id: 'kick', cat: 'play', q: '날라차기는 어떻게 해요?', key: '발차기 이단옆차기 농사 포인트', a: () => `상점의 장비 탭에서 장착하면 밀치기가 날라차기로 바뀌어요. 사람을 찰 때마다 농사 포인트 ${KICK_SPEND_POINTS}P 가 들어요. 농사 포인트는 밭에서 수확하면 모여요.` },
  { id: 'whisper', cat: 'play', q: '귓속말은 어떻게 해요?', key: '귓말 비밀 채팅 디엠 1대1', a: (c) => `${pick(c)} "귓속말"을 고르면 입력칸 앞에 받는 사람이 떠요. 그동안 쓴 글은 그 사람에게만 보여요. ✕ 를 누르면 모두에게로 돌아가요.` },
  { id: 'erase', cat: 'play', q: '보낸 채팅을 지우고 싶어요', key: '삭제 채팅 지우기 취소 실수', a: () => '채팅창에서 내가 보낸 글을 누르고 "모두의 화면에서 지우기"를 고르세요. 정말 지울지 한 번 더 물어봐요. 지운 글은 되돌릴 수 없어요.' },
  { id: 'mafia', cat: 'play', q: '마피아는 어떻게 해요?', key: '어몽어스 추리 시민 투표 모집', a: () => `내 메뉴 → 마피아 모집에서 시작해요. ${MAFIA_MIN}명부터 ${MAFIA_MAX}명까지 해요. 시민은 미션을 하며 마피아를 찾아내고, 마피아는 들키지 않게 시민을 없애요.` },
  { id: 'draw', cat: 'play', q: '그림 퀴즈는 어디서 해요?', key: '그림 맞히기 그림방 그리기', a: () => `광장 위쪽 커피 거리의 그림방이에요. ${DRAW_MIN}명부터 할 수 있어요. 맞히면 ${n(DRAW_COIN_GUESS)}와, 한 판 1등은 ${n(DRAW_COIN_TOP)}와를 받아요.` },
  { id: 'poker', cat: 'play', q: '포커는 어떻게 해요?', key: '인디언 포커 카드 도박', a: () => '커피 거리의 포커 방에서 둘이 해요. 상대 카드만 보이고 내 카드는 안 보여요. 숫자가 큰 쪽이 이겨요.' },
  { id: 'slots', cat: 'play', q: '슬롯과 홀짝은 어디서 해요?', key: '도박 카지노 잭팟', a: () => '커피 거리의 슬롯 방에 있어요. 길게 하면 조금씩 잃게 되어 있으니 재미로만 하세요.' },
  { id: 'race', cat: 'play', q: '경마는 어떻게 해요?', key: '경마공원 마권 말 배당 분점', a: () => '광장의 포탈에서 경마공원으로 가거나 커피 거리의 경마분점에서 마권을 사요. 6분마다 한 경주예요. 맞히면 어디에 있든 경주가 끝난 뒤 저절로 들어와요.' },
  { id: 'duel', cat: 'play', q: '내기는 어떻게 해요?', key: '주사위 대결 낚시 내기 신청 거절', a: (c) => `${pick(c)} 주사위 대결이나 낚시 내기를 신청해요. 낚시 내기는 5분 동안 더 큰 물고기를 낚은 쪽이 이겨요. 신청을 받기 싫으면 내 메뉴 → 설정에서 끄세요.` },
  { id: 'club', cat: 'play', q: '노래는 어떻게 틀어요?', key: '유튜브 음악 클럽 디제이 dj 마와폰 영상', a: (c) => `클럽의 DJ 기계 옆에서 ${F(c)} 를 누르고 유튜브 링크를 넣어요. 클럽은 포탈 정원에서 가요. 마와폰(${won(c, MAWAPHONE_ID)})이 있으면 어디서나 보고 예약할 수 있어요.` },
  { id: 'bday', cat: 'play', q: '생일 파티는 어떻게 열려요?', key: '케이크 촛불 축하 등록', a: () => `내 메뉴에서 생일을 등록하면 그날 광장에 케이크가 놓여요. 다 같이 축하 글을 남기고, 촛불을 끄면 ${n(BDAY_GIFT)}와를 받아요. 생일은 한 번 정하면 바꿀 수 없어요.` },
  { id: 'bell', cat: 'play', q: '광장의 종은 뭐예요?', key: '종 타종 종각 제야 파동 치기', a: (c) => `분수 옆에 있는 종이에요. 옆에서 ${F(c)} 를 누르면 칠 수 있고, 한 번 치면 ${BELL_COOLDOWN_MS / 1000}초 뒤에 다시 칠 수 있어요. 광장에 있는 모두에게 공간이 출렁이는 게 보이고, 소리는 게임 소리를 켠 사람에게만 들려요.` },
  // ── 화면·소리 ──
  { id: 'names', cat: 'etc', q: '이름표가 겹쳐서 화면이 복잡해요', key: '닉네임 칭호 숨기기 가리기 끄기 지저분 이름 안보이게', a: () => '내 메뉴 → 설정 → 이름표에서 고르세요. "자동"은 사람이 겹친 곳에서만 줄여 주고, "누를 때만"은 누른 사람의 것만 보여 줘요.' },
  { id: 'sound', cat: 'etc', q: '소리가 안 나요', key: '음악 효과음 볼륨 음소거 배경음악 노래', a: (c) => `위쪽 🔇 를 누르면 켜져요. 처음에는 꺼져 있어요. 크기는 내 메뉴 → 설정에서 따로 맞춰요.${c.touch ? ' 아이폰은 무음 스위치도 확인해 주세요.' : ''}` },
  { id: 'phone', cat: 'etc', q: '폰에서 다른 앱에 가면 낚시가 멈춰요', key: '백그라운드 화면 꺼짐 절전 모바일 끊김 튕김', a: () => '폰은 안 보이는 화면을 멈춰 버려서 어쩔 수 없어요. 내 메뉴 → 설정에서 화면 꺼짐 방지를 켜고 게임 화면을 띄워 두세요.' },
  { id: 'map', cat: 'etc', q: '미니맵은 어떻게 켜요?', key: '지도 맵 위치 옮기기', a: (c) => `광장에서 걸으면 저절로 나와요. ${c.touch ? '내 메뉴 → 설정에서' : 'M 키로'} 계속 켜 둘 수 있고, 끌어서 옮길 수 있어요.` },
  { id: 'chatbox', cat: 'etc', q: '채팅창이 사라졌어요', key: '채팅 숨기기 투명도 색 안보여요', a: () => '왼쪽 아래 💬 를 누르면 다시 나와요. 색과 투명도는 내 메뉴 → 설정에서 바꿔요.' },
  { id: 'dark', cat: 'etc', q: '밤이라 너무 어두워요', key: '밝기 낮밤 어둠 비 눈 끄기', a: () => '내 메뉴 → 설정에서 낮밤 효과를 끄면 언제나 낮처럼 보여요. 비와 눈도 안 보이게 돼요.' },
  { id: 'stealth', cat: 'etc', q: '몰컴 모드가 뭐예요?', key: '몰래 회사 숨기기 가리기', a: () => '게임 화면을 가리고 채팅창과 낚시 상태만 남기는 모드예요. PC 에서 내 메뉴 → 설정으로 켜요.' },
  { id: 'password', cat: 'etc', q: '비밀번호를 잊었어요', key: '비번 로그인 초기화 변경 탈퇴', a: () => '운영자에게 말하면 새 비밀번호로 바꿔 줘요. 알고 있으면 내 메뉴 → 설정 → 비밀번호 변경에서 직접 바꿔요.' },
];
export const guideById = (id: string): GuideEntry | undefined => GUIDE.find((e) => e.id === id);

// ---- 찾기 ----
// 글자를 자모로 풀어 견준다. 소리가 비슷해 자주 틀리는 것(ㅐ/ㅔ · 된소리 · 겹받침)은 같은 것으로 본다: "낙시" "팻" "꽝괭이"
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const SOFT: Record<string, string> = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ', ㅐ: 'ㅔ', ㅒ: 'ㅖ', ㅙ: 'ㅞ', ㅚ: 'ㅞ' };
const flat = (s: string): string => s.normalize('NFC').toLowerCase().replace(/[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, '');
const soft = (s: string): string => [...s].map((c) => SOFT[c] ?? c).join('');
export function jamo(s: string): string {
  let out = '';
  for (const c of flat(s)) {
    const i = c.charCodeAt(0) - 0xac00;
    out += i >= 0 && i < 11172 ? CHO[Math.floor(i / 588)] + JUNG[Math.floor((i % 588) / 28)] + JONG[i % 28] : c;
  }
  return soft(out);
}
export const chosung = (s: string): string => [...flat(s)].map((c) => { const i = c.charCodeAt(0) - 0xac00; return i >= 0 && i < 11172 ? CHO[Math.floor(i / 588)] : c; }).join('');
// part 가 text 안의 어딘가와 한 글자(자모) 차이인가
function almost(part: string, text: string): boolean {
  const m = part.length;
  let row = new Array<number>(text.length + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    const next = [i];
    for (let j = 1; j <= text.length; j++) next[j] = Math.min(row[j - 1] + (part[i - 1] === text[j - 1] ? 0 : 1), row[j] + 1, next[j - 1] + 1);
    row = next;
  }
  return Math.min(...row) <= 1;
}
const NOISE = new Set(['어떻게', '어떡해', '어케', '방법', '뭐', '뭐예요', '뭐에요', '뭔가요', '무엇', '어디', '어디서', '어디에', '언제', '왜', '해요', '하나요', '하는', '하는법', '하는방법', '있나요', '있어요', '돼요', '되나요', '알려줘', '알려주세요', '좀', '하면', '하고', '싶어요', '질문', '도와줘', '법', '거', '것', '더', '잘', '안', '못', '수', '어딨어', '어딨어요', '어딨나요', '어딘가요', '어떤', '무슨', '있어', '해', '돼', '줘', '알려']);
const TAIL = /(으로|에서|에게|하는|하는법|이랑|까지|부터|은|는|이|가|을|를|도|에|로|의|와|과|랑|요)$/; // 낱말 끝의 조사
const wordsOf = (q: string): string[] => {
  const all = q.split(/\s+/).map(flat).filter(Boolean), some = all.filter((w) => !NOISE.has(w));
  return some.length ? some : all;
};
// 낱말 하나가 이 글과 얼마나 맞나: 3 질문이나 낱말 목록에 그대로 · 2 소리가 비슷하거나 초성 · 1 답에 나온다 · 0 없다
function hit(e: GuideEntry, w: string, c: GuideCtx): number {
  const cut = w.length > 2 ? w.replace(TAIL, '') : w, forms = cut && cut !== w ? [w, cut] : [w];
  const head = [e.q, ...e.key.split(' ')].map(flat);
  if (forms.some((f) => head.some((h) => h.includes(f)))) return 3;
  if (/^[ㄱ-ㅎ]+$/.test(w)) return w.length > 1 && [...e.q.split(/\s+/), ...e.key.split(' ')].some((x) => chosung(x).startsWith(w)) ? 2 : 0;
  const js = head.map(jamo);
  if (forms.some((f) => { const j = jamo(f); return j.length > 2 && js.some((h) => h.includes(j)); })) return 2;
  if (forms.some((f) => { const j = jamo(f); return j.length > 4 && js.some((h) => almost(j, h)); })) return 2;
  return forms.some((f) => f.length > 1 && flat(e.a(c)).includes(f)) ? 1 : 0;
}
/** 맞는 순서대로. 모든 낱말이 맞는 글이 앞이고, 하나도 없으면 일부만 맞는 글 */
export function searchGuide(q: string, c: GuideCtx): GuideEntry[] {
  const ws = wordsOf(q);
  if (!ws.length) return [];
  const list = GUIDE.map((e, i) => {
    const s = ws.map((w) => hit(e, w, c)), exact = flat(e.q).includes(flat(q)) ? 2 : 0, own = e.key.split(' ').includes(ws[0]) || e.q.startsWith(ws[0]) ? 1 : 0;
    return { e, i, all: s.every((v) => v > 0), sum: s.reduce((a, v) => a + v, 0) + exact + own, top: Math.max(...s) };
  }).filter((x) => x.sum > 0);
  const full = list.filter((x) => x.all), use = full.length ? full : list.filter((x) => x.top > 1);
  return use.sort((a, b) => b.sum - a.sum || a.i - b.i).map((x) => x.e);
}
/** 채팅에 친 "?각성": 찾은 답. 질문이나 낱말 목록에 그대로 있는 말일 때만 (그 밖에는 보통 채팅이다: "?뭐야") */
export function askInChat(text: string, c: GuideCtx): GuideEntry[] | null {
  const m = /^[?？]\s*([^?？!！]+)$/.exec(text.trim());
  if (!m) return null;
  const ws = wordsOf(m[1]);
  if (!ws.length || ws.length > 3 || ws.some((w) => w.length < 2 && w !== '펫' && w !== '집' && w !== '밭' && w !== '와')) return null;
  const found = searchGuide(m[1], c).filter((e) => ws.every((w) => hit(e, w, c) >= 2));
  return found.length && ws.some((w) => hit(found[0], w, c) === 3) ? found : null;
}
/** 채팅으로 알려 줄 글 (채팅 한 줄은 CHAT_MAX_LEN 자): 답을 앞에서부터 문장 단위로 들어가는 만큼. 첫 문장도 안 들어가면 질문을 뺀다 */
export function guideSay(e: GuideEntry, c: GuideCtx): string {
  const parts = e.a(c).match(/.+?[.!?)](?=\s|$)\s*|.+$/g) ?? [e.a(c)];
  const fit = (head: string): string => { let out = head; for (const s of parts) { if ((out + s).trimEnd().length > CHAT_MAX_LEN) break; out += s; } return out === head ? '' : out.trimEnd(); };
  return fit(`❔ ${e.q.replace(/\?$/, '')} → `) || fit('❔ ') || `❔ ${parts[0]}`.slice(0, CHAT_MAX_LEN);
}
