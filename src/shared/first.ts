// 첫걸음 (2026-12-30, v119, 저장소 주인 요청: "새로운 사람이 들어왔을 때 지금은 기존의 고인물들이 하나하나 알려주고 있어서 진입 장벽이 높은 느낌이 있다").
//
// 설계
//  - 설명을 읽는 창이 아니라 광장에서 실제로 해 보면 저절로 넘어가는 할 일 카드다 (game/first.ts). 하던 일을 막지 않는다: 접어 두고 나중에 이어서 할 수 있다.
//  - 순서대로 보여 주지만 어느 것이든 먼저 해도 끝난 것으로 친다 (낚시 차례에 벌레를 잡아도 벌레 잡기가 끝난다). 막히면 "다른 것 먼저"로 넘긴다.
//  - 처음 온 사람(FIRST_FROM 뒤에 가입한 사람)은 한 가지마다 1,000와, 일곱 가지를 다 하면 10,000와와 "새내기" 칭호를 받는다. 한 번뿐이다. 주는 일은 서버 도우미가 하고(worker/src/first.ts)
//    받은 기록은 화면이 못 고치는 srv/u/{uid}/st 에 있다. 그 전부터 있던 사람도 도움말에서 해 볼 수 있지만 받는 것은 없다.
//  - 끝낼 때까지(가입하고 이레 동안) 이름 앞에 🌱 가 붙는다: 접속 표시 players/{uid}/nb (1 아직 인사 전 · 2 인사했음). 1 인 사람이 모두에게 보이는 채팅을 하면
//    받은 화면마다 "첫인사"라고 한 줄 띄운다 (따로 보내는 것이 없다)
//  - **2단계 "장비 갖추기"** (2026-12-30, v120, 저장소 주인 요청: "자동 낚시 사기, 갑옷 사기, 빠따 사기 이런 것도 2단계로"): 첫걸음을 다 한 처음 온 사람에게 이어서 나온다 (GEAR).
//    넷의 값(16,100와)이 첫걸음에서 받는 17,000와 안에 든다. 처음 낚싯대로 낚아서는 갑옷 값을 모으는 데 열 시간이 넘게 걸려서, 받은 와를 다른 데 쓰기 전에 바로 이어서 알려 준다.
//    **넷 가운데 하나의 값을 올리거나 살 것을 더하면 이 셈을 다시 할 것** (tests/first.test.mjs 가 본다).
//    한 가지에 1,000와, 넷을 다 하면 10,000와: 끝나면 다음 목표인 명품 낚싯대 값 가까이 남는다. 빠따는 사 보기만 한다 (사람을 치라고 시키지 않는다). 🌱 는 첫걸음까지만이다.
//  - **조작이나 화면이 바뀌면 여기 글도 고칠 것.** 버전을 올리면 tests/guide.test.mjs 가 확인하라고 멈춘다 (shared/guide.ts GUIDE_REVIEWED)
import type { Deed } from './mission';

export type StepId = 'walk' | 'fish' | 'buy' | 'bug' | 'chat' | 'dig' | 'trip' | 'auto' | 'rod' | 'armor' | 'bat';
// deed 가 없으면 화면이 자리나 가진 것으로 안다 (걷기 · 낚싯대 · 갑옷). name: 짧은 이름 (끝냈다는 알림) · pc · touch: 어떻게 하는지 (키보드 · 폰) · item: 사야 하는 상점 품목 (2단계)
export interface Step { id: StepId; deed: Deed | null; goal: number; name: string; title: string; pc: string; touch: string; item?: string }
export const STEPS: readonly Step[] = [
  { id: 'walk', deed: null, goal: 1, name: '물가까지 걷기', title: '물가까지 걸어가 보세요', pc: '방향키나 WASD 로 걸어요. 노란 화살표를 따라가세요.', touch: '왼쪽 아래 조이스틱을 기울이면 걸어요. 노란 화살표를 따라가세요.' },
  { id: 'fish', deed: 'fish', goal: 3, name: '물고기 3마리 낚기', title: '물고기를 낚아 보세요', pc: '물을 보고 F → 찌가 ! 하고 흔들리면 바로 다시 F', touch: '물을 보고 F 버튼 → 찌가 ! 하고 흔들리면 바로 다시 F' },
  { id: 'buy', deed: 'buy', goal: 1, name: '미끼 사기', title: '상점에서 미끼를 사 보세요', pc: '왼쪽 위 💰 를 누르고 용품 탭에서 미끼를 사요. 미끼를 달면 희귀 등급 이상만 나와요.', touch: '왼쪽 위 💰 를 누르고 용품 탭에서 미끼를 사요. 미끼를 달면 희귀 등급 이상만 나와요.' },
  { id: 'bug', deed: 'bug', goal: 1, name: '벌레 잡기', title: '벌레를 잡아 보세요', pc: '풀밭에 나타난 벌레 옆으로 걸어가서 F. 뛰어가면 도망가요.', touch: '풀밭에 나타난 벌레 옆으로 걸어가서 F 버튼. 뛰어가면 도망가요.' },
  { id: 'chat', deed: 'chat', goal: 1, name: '첫인사', title: '첫인사를 해 보세요', pc: 'Enter 를 누르고 인사를 적은 뒤 다시 Enter. 접속한 모두에게 보여요.', touch: '맨 아래 채팅칸을 누르고 인사를 적어 보내세요. 접속한 모두에게 보여요.' },
  { id: 'dig', deed: 'dig', goal: 1, name: '보물 파기', title: '보물을 하나 파 보세요', pc: '화살표가 가리키는 곳에서 "F 땅 파기"가 나오면 F. 보물 자리는 날마다 다섯 곳이에요.', touch: '화살표가 가리키는 곳에서 "F 땅 파기"가 나오면 F 버튼. 보물 자리는 날마다 다섯 곳이에요.' },
  { id: 'trip', deed: 'travel', goal: 1, name: '포탈 타기', title: '포탈을 타 보세요', pc: '포탈 옆에서 F 를 누르고 갈 곳을 고르세요.', touch: '포탈 옆에서 F 버튼을 누르고 갈 곳을 고르세요.' },
];
const gear = (id: StepId, item: string, deed: Deed | null, name: string, title: string, how: string): Step => ({ id, item, deed, goal: 1, name, title, pc: how, touch: how });
export const GEAR: readonly Step[] = [
  gear('auto', 'autoreel', 'fish', '자동 낚시 켜기', '자동 낚시를 켜 보세요', '💰 상점의 용품 탭에서 10분을 사고, 물가에서 물을 보고 서 있으면 알아서 낚아요.'), // 켜져 있는 동안 한 마리가 낚이면 끝
  gear('rod', 'rod1', null, '좋은 낚싯대 사기', '좋은 낚싯대를 사 보세요', '💰 상점의 장비 탭에 있어요. 꽝이 절반으로 줄고 희귀 등급 이상이 더 잘 물어요.'),
  gear('armor', 'pusharmor', null, '철벽 갑옷 입기', '철벽 갑옷을 입어 보세요', '💰 상점 → 장비 → 밀치기·고급 장비. 남이 밀거나 끌어도 안 움직여서 자동 낚시가 안 끊겨요.'),
  gear('bat', 'bat', 'bat', '빠따 사기', '빠따를 하나 사 보세요', '💰 상점 → 용품 → 빠따. 갑옷 입은 사람을 밀 때 저절로 하나씩 써서 방어를 깨요.'),
];
export const STAGES = [STEPS, GEAR] as const; // 0: 첫걸음 · 1: 장비 갖추기
const EVERY: readonly Step[] = [...STEPS, ...GEAR];
export const STEP_GIFT = 1000, FINISH_GIFT = 10000; // 한 가지마다 · 한 단계를 다 하면
export const FIRST_TITLE_ID = 'tt-first'; // 새내기 (shop.ts TITLES. 사고팔 수 없다: PRIZE_IDS)
export const FIRST_FROM = Date.UTC(2026, 11, 29, 15); // 2026-12-30 0시(한국 시각) 뒤에 가입한 사람부터
export const SPROUT_MS = 7 * 86400000; // 🌱 는 가입하고 이만큼까지만 (끝내지 않고 그만둔 사람에게 계속 붙어 있지 않게)
export const isNewcomer = (createdAt: unknown): boolean => typeof createdAt === 'number' && createdAt >= FIRST_FROM;

// ---- 받은 기록 (srv/u/{uid}/st. 서버 도우미만 쓴다) ----
export const firstPath = (uid: string): string => `srv/u/${uid}/st`;
/** 끝낸 것들 (모르는 이름은 버린다) */
export function stepsDone(v: unknown): StepId[] {
  const s = v && typeof v === 'object' ? (v as Record<string, unknown>).s : null, had = typeof s === 'string' ? s.split(',') : [];
  return EVERY.map((x) => x.id).filter((id) => had.includes(id));
}
/** 하나를 끝냈다: 다음 기록과 받을 것. 없는 것이거나 이미 끝냈으면 null. fin: 그 단계를 다 했다 · title: 새내기 칭호를 받는다 (첫걸음을 다 했을 때만) */
export function finishStep(v: unknown, id: unknown): { next: { s: string }; coins: number; fin: boolean; title: boolean } | null {
  const done = stepsDone(v), list = STAGES.find((l) => l.some((x) => x.id === id));
  if (!list || done.includes(id as StepId)) return null;
  const all = [...done, id as StepId], fin = list.every((x) => all.includes(x.id));
  return { next: { s: all.join(',') }, coins: STEP_GIFT + (fin ? FINISH_GIFT : 0), fin, title: fin && list === STEPS };
}
/** 끝낸 것을 도로 무른다 (보상을 못 줬을 때) */
export const undoStep = (v: unknown, id: unknown): { s: string } | null => { const s = stepsDone(v).filter((x) => x !== id).join(','); return s ? { s } : null; };
/** 카드에 보일 것: 안 끝낸 것 가운데 첫째. from 이 있으면 그다음 것부터 ("다른 것 먼저"). 다 끝냈으면 null */
export function nextStep(done: readonly StepId[], from?: StepId, list: readonly Step[] = STEPS): Step | null {
  const i = from ? list.findIndex((x) => x.id === from) + 1 : 0, order = [...list.slice(i), ...list.slice(0, i)];
  return order.find((x) => !done.includes(x.id)) ?? null;
}
