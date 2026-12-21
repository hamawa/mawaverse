// 코인 주기 (2026-12-17, v99, 저장소 주인 요청: "돈 주기 기능도 있으면 좋을듯"). 사람을 누르면 나오는 메뉴에서 금액을 적어 준다.
// 정한 것(저장소 주인): 한 사람이 하루에 모두 합쳐 50만 코인까지(한국 날짜), 한 번에 100코인부터, 수수료 없음, 접속해 있는 사람에게만, 되돌릴 수 없음, 알림은 두 사람에게만.
//  한도를 둔 까닭(그날 라이브, 지갑 + 금고): 37명 가운데 값 5만 · 가장 많은 사람 99만 · 10만 미만 23명. 한도가 없으면 한 번에 다 줄 수 있어 모으는 재미가 없어진다. 과하면 GIVE_DAY_CAP 을 내릴 것.
//
// 저장과 규칙 (서버 코드가 없고 남의 지갑은 쓸 수 없다: 주는 쪽과 받는 쪽이 한 번씩 쓴다):
//  - 주기: 쓰기 한 번에 내 지갑 c -금액 · give/{받는 사람}/{열쇠} = { f 준 사람, n 닉네임, a 금액, at } · 내 프로필 gv = { d 오늘, s 오늘 준 합계, k 열쇠 } · 관리자가 보는 기록 logs/chat/{열쇠}.
//    규칙이 넷을 서로 대조한다 (내 지갑이 정확히 그만큼 줄고, 합계가 그만큼 늘어 한도 안이고, 기록이 남아야 한다).
//  - 받기: 받는 사람의 화면이 스스로 한다 (접속해 있지 않았으면 다음에 들어왔을 때). 쓰기 한 번에 내 지갑 c·e +금액 · give 의 그 줄 지우기.
//    이미 지워진 줄은 다시 지울 수 없어서(규칙) 두 번 받지 않는다.
//  - 받은 코인은 누적 획득(e)에도 들어간다: 지갑 규칙이 코인이 느는 쓰기에 그것을 요구한다 (금고에서 꺼내기·주식 팔기와 같다).
import { kstDayStart } from './util';

export const GIVE_MIN = 100;
export const GIVE_DAY_CAP = 500_000; // 규칙(database.rules.json 의 users/$uid/gv)에도 같은 값

export interface GiveMsg { f: string; n: string; a: number; at: number }
export interface GiveMark { d?: number; s?: number; k?: string }

export const giveDay = (serverNow: number): number => kstDayStart(serverNow); // 한도가 다시 차는 기준: 한국 날짜 (서버 시각)
const num = (n: number): string => Math.floor(n).toLocaleString('ko-KR');

// 오늘 준 합계 (기록이 지난 날의 것이면 0)
export const givenToday = (mark: GiveMark | null | undefined, day: number): number => (mark && mark.d === day && typeof mark.s === 'number' && mark.s > 0 ? mark.s : 0);
export const giveLeft = (mark: GiveMark | null | undefined, day: number): number => Math.max(0, GIVE_DAY_CAP - givenToday(mark, day));

// 적은 글자 → 금액. 쉼표·빈칸·끝의 "와"(옛 이름 "코인"도)는 봐준다. 숫자가 아니면 null
export function parseGive(text: string): number | null {
  const s = text.replace(/[,\s]/g, '').replace(/(와|코인)$/, '');
  return /^\d{1,9}$/.test(s) ? Number(s) : null;
}
// 줄 수 없는 까닭. 줄 수 있으면 null
export function giveProblem(n: number | null, balance: number, left: number): string | null {
  if (n === null) return '숫자로 적어 주세요. (예: 10000)';
  if (n < GIVE_MIN) return `${num(GIVE_MIN)}와부터 줄 수 있어요.`;
  if (n > balance) return `와가 모자랍니다. (지금 ${num(balance)}와)`;
  if (n > left) return left >= GIVE_MIN ? `오늘은 ${num(left)}와까지 더 줄 수 있어요. (하루에 모두 합쳐 ${num(GIVE_DAY_CAP)}와)` : giveFullText();
  return null;
}
export const giveFullText = (): string => `오늘 줄 수 있는 ${num(GIVE_DAY_CAP)}와를 다 줬어요. 밤 12시가 지나면 다시 줄 수 있어요.`;
export const giveAskText = (nick: string, n: number): string => `${nick} 님에게 ${num(n)}와를 줄까요? 한번 주면 되돌릴 수 없어요.`;
export const gaveText = (nick: string, n: number, left: number): string => `💰 ${nick} 님에게 ${num(n)}와를 줬어요. (오늘 ${num(left)}와 더 줄 수 있어요)`;
export const gotText = (nick: string, n: number): string => `💰 ${nick || '누군가'} 님이 ${num(n)}와를 줬어요!`;
export const giveLogText = (n: number): string => `💰 ${num(n)}와를 줌`;
