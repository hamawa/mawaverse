// 채팅 지우기 (2026-12-22, v106, 저장소 주인 요청: 카톡의 "모두에게서 삭제" · 관리자가 남의 글 지우기 · 귓속말 지우기).
//
// 지울 수 있는 것: 내가 보낸 일반 채팅과 귓속말. 관리자는 모두에게 보이는 글이면 남의 것도. 그림방의 정답 채팅과 마피아 유령 채팅은 아니다.
// 누가 지울 수 있는지 확인하고 지우는 일은 서버 도우미가 한다 (worker/src/chat.ts 의 chatDelete). 보안 규칙은 고치지 않았다.
//
// 이미 화면에 뜬 글을 지우는 길: 화면은 "새 글이 왔다"만 받는다 (공개 채팅의 마지막 30개 · 내 귓속말 칸). 서버에서 글을 없애도 뜬 줄은 그대로라서,
// 서버 도우미가 같은 목록에 "지웠다는 표시"를 새 글처럼 하나 적는다: { del: 지운 글의 열쇠, u(귓속말은 f): 그 글을 쓴 사람, a: 관리자가 지웠으면 1 }.
// 받은 화면은 그 열쇠의 줄을 "삭제된 메시지입니다."로 바꾼다. 구독이 늘지 않고, 지울 때 채팅 한 줄만큼만 오간다.
//
// 지킬 것
//   · 화면은 표시에 적힌 사람과 그 줄을 쓴 사람이 같을 때만 지운다. 규칙은 공개 채팅·귓속말의 쓴 사람(u · f)이 로그인한 본인인지를 보므로,
//     고친 화면이 표시를 흉내 내 적어도 제 글만 지울 수 있다. 이 확인을 빼면 아무나 남의 글을 지울 수 있게 된다.
//   · 글과 기록(logs/chat)은 같은 열쇠로 적는다 (game/chat.ts send). 귓속말은 상대가 받는 순간 서버에서 없어지므로, 누가 누구에게 쓴 글인지는 기록으로 안다.
//   · 지운 글도 관리자 페이지의 채팅 로그에는 남는다 (칸 x: 누가 지웠는지).
import type { Channel } from './types';

export const ERASED_TEXT = '삭제된 메시지입니다.';
export const ERASED_ADMIN_TEXT = '관리자가 삭제한 메시지입니다.';
export const erasedText = (byAdmin: boolean): string => (byAdmin ? ERASED_ADMIN_TEXT : ERASED_TEXT);

/** 기록에 남기는 표시 (logs/chat/{열쇠}/x): 쓴 사람이 지웠다 · 관리자가 지웠다 */
export const ERASED_BY_AUTHOR = 1;
export const ERASED_BY_ADMIN = 2;

/** 채팅창의 이 줄을 지울 수 있는가. id(서버의 열쇠)가 없는 줄은 안내·소식이거나 지우기를 지원하지 않는 채팅이다 */
export function canErase(e: { id?: string; channel: Channel; self?: boolean }, admin: boolean): boolean {
  if (!e.id) return false;
  if (e.channel === 'near') return e.self === true || admin;
  return e.channel === 'w' && e.self === true;
}

/** 줄을 눌렀을 때 뜨는 메뉴의 글 */
export const eraseLabel = (e: { channel: Channel; self?: boolean }): string =>
  e.channel === 'w' ? '상대 화면에서도 지우기' : e.self ? '모두의 화면에서 지우기' : '모두의 화면에서 지우기 (관리자)';

/** 정말 지울지 묻는 글 (2026-12-30, v120. 관리자 페이지의 물음과 같은 모양) */
export function eraseAsk(e: { channel: Channel; self?: boolean; from: string; text: string }): string {
  const t = [...e.text], quote = `“${t.length > 40 ? `${t.slice(0, 40).join('')}…` : e.text}”`;
  return `${quote} ${e.channel === 'w' ? '귓속말을 상대 화면에서도' : `${e.self ? '' : `(${e.from}) `}글을 모두의 화면에서`} 지울까요? 되돌릴 수 없어요.`;
}

const FAIL_TEXT: Record<string, string> = {
  offline: '지워졌는지 확인하지 못했어요. 잠시 뒤에 다시 눌러 주세요.', // 요청이 닿은 뒤에 응답만 못 받았을 수 있다 (또 눌러도 두 번 지워지지 않는다)
  gone: '오래된 글이라 지울 수 없어요.',
  notmine: '내가 보낸 글만 지울 수 있어요.',
};
export const eraseFailText = (code: string): string => FAIL_TEXT[code] || '지금은 지울 수 없어요. 잠시 뒤에 다시 해 주세요.';
