// 일일 미션 · 주간 미션 (2026-12-30, v119, 저장소 주인 요청: "주간 미션이랑 데일리 미션을 만드는 거지. 달성하면 빠따 몇 개, 미끼 몇 개, 소정의 와, 룰렛을 한 번 더 돌리게 해 준다거나").
//
// 설계
//  - 날짜에서 계산한다: 그날은 모두가 같은 미션을 본다("오늘 미션 뭐야?"가 이야깃거리가 되게). 서버에 목록을 두지 않는다. 한국 시각 밤 12시, 주간은 월요일 0시에 바뀐다.
//  - 하루 세 개를 갈래마다 하나씩: 낚시·채집 / 캐기·파기 / 어울리기. 집이나 비싼 장비가 있어야 하는 것 · 도박은 넣지 않는다 (처음 온 사람도 그날 다 할 수 있게).
//    세 개를 다 하면 룰렛을 한 번 더 돌린다. 주간의 셋째는 "일일 미션 12개 끝내기"다 (나흘이면 된다: 매일 안 와도 되게).
//  - 하면 저절로 받는다 ("받기"를 눌러야 하면 잊고 밤 12시를 넘긴다). 룰렛만 표로 쌓아 두었다가 미션 창에서 돌린다 (날이 바뀌어도 남는다).
//  - 센 것은 화면이 적는다 (users/{uid}/mis: 업적 수첩과 같은 믿음). 주는 일은 서버 도우미가 한다 (worker/src/mission.ts): 오늘의 미션이 맞는지 · 아직 안 받았는지 · 얼마를 주는지.
//    받은 기록은 화면이 못 고치는 srv/u/{uid}/mi 에 있다. 화면을 고친 사람이 얻는 것은 하루치 보상뿐이다 (그런 화면은 코인을 그냥 적을 수도 있다: 지갑 규칙은 획득 금액을 보지 않는다).
//  - 보상의 크기: 일일을 다 하면 하루 미끼 10개 + 빠따 1개 + 1,000와 + 룰렛 한 번(평균 912와), 주간을 다 하면 10,000와 + 빠따 5개 + 룰렛 세 번. 다 챙겨도 한 사람이 한 주에 4만 와어치쯤이다
//    (2026-12-08 에 잰 한 주 낚시 수입의 가운데 값은 74만). 올릴 때는 이 숫자와 견줄 것. 빠따는 미끼·와와 달리 다른 사람의 방어를 깨는 물건이라 더 조심할 것
import { kstParts } from './hours';

// 센 것들. 일어난 자리에서 events.emit('did', 무엇, 몇 개) 를 부른다 (튜토리얼도 같은 소식을 듣는다: shared/first.ts)
export type Deed = 'fish' | 'rare' | 'bug' | 'dig' | 'wood' | 'gold' | 'mole' | 'toss' | 'chat' | 'travel' | 'photo' | 'buy' | 'bat'; // buy: 미끼를 샀다 · bat: 빠따를 샀다 (둘은 첫걸음만 쓴다)
export const DEEDS: readonly Deed[] = ['fish', 'rare', 'bug', 'dig', 'wood', 'gold', 'mole', 'toss', 'chat', 'travel', 'photo', 'buy', 'bat'];
export interface Gift { c?: number; bait?: number; bat?: number; spin?: number } // 와 · 미끼 · 빠따 · 룰렛 한 번 더
export interface Mission { id: string; deed: Deed | 'daily'; goal: number; icon: string; text: string; tip: string; gift: Gift }

const G_CATCH: Gift = { bait: 10 }, G_WORK: Gift = { bat: 1 }, G_PLAY: Gift = { c: 1000 };
export const DAILY_POOL: readonly (readonly Mission[])[] = [
  [ // 낚시 · 채집
    { id: 'dfish', deed: 'fish', goal: 50, icon: '🎣', text: '물고기 50마리 낚기', tip: '자동 낚시로 낚은 것도 세요.', gift: G_CATCH },
    { id: 'dbug', deed: 'bug', goal: 20, icon: '🐛', text: '벌레 20마리 잡기', tip: '풀밭과 꽃밭의 벌레 옆에서 F 를 누르세요.', gift: G_CATCH },
    { id: 'drare', deed: 'rare', goal: 10, icon: '🐠', text: '희귀 등급 이상 물고기 10마리 낚기', tip: '미끼를 달면 희귀 등급 이상만 나와요.', gift: G_CATCH },
  ],
  [ // 캐기 · 파기
    { id: 'ddig', deed: 'dig', goal: 2, icon: '⛏', text: '보물 자리 2곳 파기', tip: '광장 미니맵의 노란 원 안을 걸어 다니면 파는 자리가 나와요.', gift: G_WORK },
    { id: 'dwood', deed: 'wood', goal: 30, icon: '🌳', text: '나무 30개 캐기', tip: '나무를 보고 F 를 누르세요.', gift: G_WORK },
    { id: 'dmole', deed: 'mole', goal: 2, icon: '🔨', text: '두더지 잡기 2판 하기', tip: '광장의 오락기 앞에서 F 를 누르세요.', gift: G_WORK },
    { id: 'dgold', deed: 'gold', goal: 20, icon: '💎', text: '금광에서 금덩이 20개 캐기', tip: '광장 남쪽 포탈에서 금광으로 갈 수 있어요.', gift: G_WORK },
  ],
  [ // 어울리기
    { id: 'dchat', deed: 'chat', goal: 5, icon: '💬', text: '채팅 5번 하기', tip: '모두에게 보이는 채팅만 세요.', gift: G_PLAY },
    { id: 'dtravel', deed: 'travel', goal: 2, icon: '🌀', text: '포탈로 다른 곳에 2번 가기', tip: '포탈 옆에서 F 를 누르고 갈 곳을 고르세요.', gift: G_PLAY },
    { id: 'dtoss', deed: 'toss', goal: 3, icon: '🧸', text: '다른 사람에게 말랑이 3번 던지기', tip: '사람을 바라보고 T 를 누르세요. 막히거나 피해도 세요.', gift: G_PLAY },
    { id: 'dphoto', deed: 'photo', goal: 1, icon: '📷', text: '사진 1장 찍기', tip: '내 메뉴의 📷 사진 찍기를 누르세요.', gift: G_PLAY },
  ],
];
export const WEEKLY_POOL: readonly (readonly Mission[])[] = [
  [
    { id: 'wfish', deed: 'fish', goal: 500, icon: '🎣', text: '물고기 500마리 낚기', tip: '자동 낚시로 낚은 것도 세요.', gift: { c: 10000 } },
    { id: 'wbug', deed: 'bug', goal: 100, icon: '🐛', text: '벌레 100마리 잡기', tip: '자동 채집으로 잡은 것도 세요.', gift: { c: 10000 } },
  ],
  [
    { id: 'wdig', deed: 'dig', goal: 10, icon: '⛏', text: '보물 자리 10곳 파기', tip: '보물 자리는 하루에 다섯 곳이고 밤 12시에 새로 나와요.', gift: { bat: 5 } },
    { id: 'wwood', deed: 'wood', goal: 300, icon: '🌳', text: '나무 300개 캐기', tip: '곡괭이를 강화하면 한 번에 더 많이 나와요.', gift: { bat: 5 } },
    { id: 'wgold', deed: 'gold', goal: 200, icon: '💎', text: '금덩이 200개 캐기', tip: '곡괭이를 강화하면 한 번에 더 많이 나와요.', gift: { bat: 5 } },
  ],
  [{ id: 'wdaily', deed: 'daily', goal: 12, icon: '📋', text: '일일 미션 12개 끝내기', tip: '하루 세 개씩 나흘이면 돼요.', gift: { spin: 3 } }],
];
export const DAILY_ALL: Gift = { spin: 1 }; // 일일 세 개를 다 했을 때

export const missionDay = (ts: number): number => kstParts(ts).day;
export const missionWeek = (day: number): number => Math.floor((day + 3) / 7); // 월요일마다 하나씩 는다 (0번 날 1970-01-01 은 목요일)
// 그날의 셋. 갈래마다 하루에 하나씩 차례로 돌고, 셋째 갈래는 나흘마다 한 칸 더 밀어서 늘 같은 짝으로 나오지 않게 한다 (48일 동안 같은 조합이 없다)
export function dailyOf(day: number): Mission[] {
  const [a, b, c] = DAILY_POOL, at = <T>(l: readonly T[], i: number): T => l[((i % l.length) + l.length) % l.length];
  return [at(a, day), at(b, day), at(c, day + Math.floor(day / 4))];
}
export function weeklyOf(week: number): Mission[] { return WEEKLY_POOL.map((l) => l[((week % l.length) + l.length) % l.length]); }

// ---- 받은 기록 (srv/u/{uid}/mi. 서버 도우미만 쓴다) ----
export const missionPath = (uid: string): string => `srv/u/${uid}/mi`;
export interface MissionState { day: number; daily: string[]; week: number; weekly: string[]; n: number; spins: number } // n: 이번 주에 끝낸 일일 미션 · spins: 남은 룰렛
const ids = (v: unknown): string[] => (typeof v === 'string' ? v.split(',').filter(Boolean) : []);
const count = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0);
/** 저장된 것을 그날의 것으로 읽는다: 지난 날 · 지난 주의 것은 비어 있고, 남은 룰렛은 그대로다 */
export function missionState(v: unknown, day: number): MissionState {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, week = missionWeek(day), sameWeek = o.w === week;
  return { day, daily: o.d === day ? ids(o.dd) : [], week, weekly: sameWeek ? ids(o.wd) : [], n: sameWeek ? count(o.n) : 0, spins: count(o.sp) };
}
export const packMissions = (s: MissionState): Record<string, unknown> => ({ d: s.day, dd: s.daily.join(',') || null, w: s.week, wd: s.weekly.join(',') || null, n: s.n || null, sp: s.spins || null });

export interface Reward { mission: Mission | null; gift: Gift } // mission 이 null 이면 "일일을 다 했다"의 보상
/** 하나를 끝냈다: 다음 상태와 줄 것들. 그날·그 주의 것이 아니거나 이미 끝냈으면 null. 일일 셋을 다 했으면 룰렛 표가, 열두 개를 채웠으면 주간의 셋째가 같이 끝난다 */
export function finishMission(s: MissionState, id: string): { next: MissionState; rewards: Reward[] } | null {
  const d = dailyOf(s.day).find((m) => m.id === id), w = weeklyOf(s.week), wk = w.find((m) => m.id === id && m.deed !== 'daily');
  if (!(d && !s.daily.includes(id)) && !(wk && !s.weekly.includes(id))) return null;
  const next: MissionState = { ...s, daily: [...s.daily], weekly: [...s.weekly] }, rewards: Reward[] = [];
  if (d) {
    next.daily.push(id); next.n++;
    rewards.push({ mission: d, gift: d.gift });
    if (next.daily.length === DAILY_POOL.length) rewards.push({ mission: null, gift: DAILY_ALL });
    const all = w.find((m) => m.deed === 'daily');
    if (all && next.n >= all.goal && !next.weekly.includes(all.id)) { next.weekly.push(all.id); rewards.push({ mission: all, gift: all.gift }); }
  } else { next.weekly.push(id); rewards.push({ mission: wk!, gift: wk!.gift }); }
  for (const r of rewards) next.spins += r.gift.spin ?? 0;
  return { next, rewards };
}
/** 끝낸 것을 도로 무른다 (보상을 못 줬을 때. 그 사이에 다른 미션이 끝났어도 그것은 그대로 둔다) */
export function undoMission(s: MissionState, rewards: readonly Reward[]): MissionState {
  const back = (l: string[]): string[] => l.filter((id) => !rewards.some((r) => r.mission?.id === id)), daily = back(s.daily);
  return { ...s, daily, weekly: back(s.weekly), n: Math.max(0, s.n - (s.daily.length - daily.length)), spins: Math.max(0, s.spins - rewards.reduce((t, r) => t + (r.gift.spin ?? 0), 0)) };
}

// ---- 센 것 (users/{uid}/mis. 화면이 적는다) ----
export interface Progress { d: number; dp: Partial<Record<Deed, number>>; w: number; wp: Partial<Record<Deed, number>> }
const tally = (v: unknown): Partial<Record<Deed, number>> => { const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; return Object.fromEntries(DEEDS.filter((k) => count(o[k])).map((k) => [k, o[k] as number])); };
/** 저장된 것을 오늘의 것으로 읽는다 (지난 날 · 지난 주에 센 것은 버린다) */
export function progressOf(v: unknown, day: number): Progress {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, w = missionWeek(day);
  return { d: day, dp: o.d === day ? tally(o.dp) : {}, w, wp: o.w === w ? tally(o.wp) : {} };
}
/** 두 곳(이 기기 · 서버)에 적힌 것 가운데 더 많이 센 쪽 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const max = (x: Progress['dp'], y: Progress['dp']): Progress['dp'] => { const o = { ...x }; for (const k of DEEDS) if ((y[k] ?? 0) > (o[k] ?? 0)) o[k] = y[k]; return o; };
  return { d: a.d, dp: max(a.dp, b.dp), w: a.w, wp: max(a.wp, b.wp) };
}
export function addDeed(p: Progress, deed: Deed, n: number): Progress { return { ...p, dp: { ...p.dp, [deed]: (p.dp[deed] ?? 0) + n }, wp: { ...p.wp, [deed]: (p.wp[deed] ?? 0) + n } }; }

export interface MissionRow { m: Mission; have: number; done: boolean }
export function missionRows(p: Progress, s: MissionState): { daily: MissionRow[]; weekly: MissionRow[] } {
  const row = (m: Mission, have: number, done: boolean): MissionRow => ({ m, have: done ? m.goal : Math.min(m.goal, have), done });
  return {
    daily: dailyOf(s.day).map((m) => row(m, p.dp[m.deed as Deed] ?? 0, s.daily.includes(m.id))),
    weekly: weeklyOf(s.week).map((m) => row(m, m.deed === 'daily' ? s.n : p.wp[m.deed] ?? 0, s.weekly.includes(m.id))),
  };
}
/** 보상의 글: "미끼 +10" "빠따 +1" "+1,000와" "룰렛 한 번 더" */
export function giftText(g: Gift): string {
  const out: string[] = [];
  if (g.c) out.push(`+${g.c.toLocaleString('ko-KR')}와`);
  if (g.bait) out.push(`미끼 +${g.bait}`);
  if (g.bat) out.push(`빠따 +${g.bat}`);
  if (g.spin) out.push(g.spin === 1 ? '룰렛 한 번 더' : `룰렛 ${g.spin}번 더`);
  return out.join(' · ');
}
/** 다음에 바뀔 때까지 남은 시간의 글: "3시간 12분" */
export function untilText(ms: number): string {
  const m = Math.max(1, Math.ceil(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `${d}일 ${h}시간` : h ? `${h}시간 ${m % 60}분` : `${m}분`;
}
