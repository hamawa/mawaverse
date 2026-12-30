// 채팅 입력칸에 친 글의 뜻 풀기: 일반 채팅인가, 귓속말인가, 빗금을 빼먹은 귓속말 같은가 (2026-12-30, v119).
// 귓속말이 모두에게 새는 것이 가장 나쁘다. 전에는 두 길로 샜다: 상대가 나간 뒤에 이어 친 글(미리 넣어 주던 "/w 닉 " 이 빠졌다) · 빗금을 빼먹은 "w 닉네임 안녕".
// 지금은 받는 사람을 글에서 떼어 입력칸 앞에 따로 보여 주고(game/chat.ts partner · ui.ts 의 칩), 헷갈리는 글은 보내지 않고 묻는다. 보내지 않은 글은 입력칸에 그대로 남긴다.
// 여기는 글만 본다 (순수 함수). 그 사람이 접속해 있는지는 chat.ts 가 본다
import { normKey } from './util';

export type Parsed =
  | { kind: 'say'; text: string }                    // 보통 글 (받는 사람이 정해져 있으면 그 사람에게)
  | { kind: 'all'; text: string }                    // /all 글: 모두에게
  | { kind: 'to'; nick: string; text: string }       // /w 닉 글
  | { kind: 'reply'; text: string }                  // /r 글
  | { kind: 'maybe'; nick: string; text: string }    // 빗금을 빼먹은 귓속말 같은 글 (nick 은 그 자리에 적힌 말)
  | { kind: 'bad' };                                 // 모르는 명령

// 한글 자판인 채로 치면 w 는 ㅈ(Shift 를 누르면 ㅉ), r 은 ㄱ(ㄲ) 이다
const COMMAND = /^\/\s*(all|w|ㅈ|ㅉ|r|ㄱ|ㄲ)(?![a-z])\s*([\s\S]*)$/i;
// 빗금 자리에 다른 글쇠를 쳤거나 아무것도 안 쳤다: "w 닉네임 안녕" ".w 하마와 안녕"
const NO_SLASH = /^[^\sA-Za-z0-9\u3131-\uD7A3/]{0,2}\s*(w|ㅈ|ㅉ)\s+(\S+)(?:\s+([\s\S]*))?$/i;

export function parseChat(raw: string, known: (word: string) => boolean = () => false): Parsed {
  const text = raw.trim();
  const m = COMMAND.exec(text);
  if (m) {
    const cmd = m[1].toLowerCase(), rest = m[2].trim();
    if (cmd === 'all') return { kind: 'all', text: rest };
    if (cmd === 'r' || cmd === 'ㄱ' || cmd === 'ㄲ') return { kind: 'reply', text: rest };
    const [nick, body] = firstWord(rest);
    return { kind: 'to', nick, text: body };
  }
  if (text.startsWith('/')) return { kind: 'bad' };
  const n = NO_SLASH.exec(text);
  // 영어 w 로 시작하는 한국어 글은 거의 없다: 이름을 틀렸어도 묻는다. ㅈ 은 그냥 하는 말일 수 있어서 아는 이름일 때만
  if (n && (n[1].toLowerCase() === 'w' || known(n[2]))) return { kind: 'maybe', nick: n[2], text: (n[3] ?? '').trim() };
  return { kind: 'say', text };
}
const firstWord = (s: string): [string, string] => { const i = s.search(/\s/); return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1).trim()]; };

// 치는 도중: "/w 닉 " 이나 "/r " 까지 쳤으면 그 뒤의 글을 돌려준다 (받는 사람을 칩으로 옮길 때). 아직이면 null
export function typedCommand(value: string): { to: string; rest: string } | { reply: true; rest: string } | null {
  const m = /^\/\s*(?:(w|ㅈ|ㅉ)\s*(\S+)|(?:r|ㄱ|ㄲ))\s([\s\S]*)$/i.exec(value);
  if (!m) return null;
  return m[1] ? { to: m[2], rest: m[3] } : { reply: true, rest: m[3] };
}

// 이름을 조금 틀렸나: 접속한 사람 가운데 한 글자만 다르거나 한 글자가 더 있거나 빠진 이름. 하나로 정해질 때만 (여럿이면 고르지 않는다)
export function closeNick(word: string, nicks: readonly string[]): string | null {
  const w = normKey(word);
  if (w.length < 2) return null;
  const near = nicks.filter((n) => oneOff(w, normKey(n)));
  return near.length === 1 ? near[0] : null;
}
function oneOff(a: string, b: string): boolean {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (l.length - s.length > 1 || s === l) return false;
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  return s.slice(s.length === l.length ? i + 1 : i) === l.slice(i + 1);
}
export const sameNick = (a: string, b: string): boolean => normKey(a) === normKey(b);

export const WHISPER_KEEP_MS = 10 * 60 * 1000; // 귓속말을 하다가 새로고침해도 이 안이면 받는 사람이 그대로다 (안 그러면 이어 친 글이 모두에게 간다)
