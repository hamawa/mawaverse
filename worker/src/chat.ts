// 채팅 지우기 (2026-12-22, v106). 설계와 화면 쪽 이야기는 src/shared/erase.ts 머리말.
//
// 받는 것은 지울 글의 열쇠 하나다: { k }. 서버 도우미가 확인하고 쓰기 한 번으로 지운다.
//   · 모두에게 보이는 글: 쓴 사람 본인이거나 관리자일 때. 글이 이미 정리됐어도(2시간이 지나면 화면이 치운다) 남의 채팅창에는 떠 있을 수 있어 기록을 보고 지운다.
//   · 귓속말: 보낸 사람만. 글은 상대가 받는 순간 서버에서 없어지므로 기록(logs/chat)으로 누가 누구에게 쓴 것인지 안다.
// 화면에 뜬 줄은 "지웠다는 표시"를 받은 화면이 스스로 바꾼다. 표시에는 늘 "그 글을 쓴 사람"을 적는다 (지운 사람이 아니다): 화면이 그것으로 제 줄과 맞춰 본다.
import { ERASED_BY_ADMIN, ERASED_BY_AUTHOR, erasedText } from '../../src/shared/erase';
import { ActionError } from './ctx';
import type { Action } from './ctx';
import { makeId } from './duel';
import { SERVER_TIME } from './rtdb';

const KEY = /^[A-Za-z0-9_-]{1,64}$/;   // 글의 열쇠 (Firebase 가 만든 스무 글자)
const UID = /^[A-Za-z0-9_-]{1,128}$/;
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : null);
const nick = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 24) : '');

/** 거절: bad 열쇠의 모양이 틀림 · notmine 남의 글 · gone 그런 글이 없다 */
export const chatDelete: Action = {
  async run(c) {
    const k = c.body.k;
    if (typeof k !== 'string' || !KEY.test(k)) throw new ActionError('bad');
    const [post, log] = (await Promise.all([c.db.get(`chat/public/${k}`), c.db.get(`logs/chat/${k}`)])).map(rec);
    const id = makeId(c, 'x');

    // 쓴 사람은 공개 채팅의 글을 먼저 믿는다: 기록은 아무 열쇠로나 제 이름으로 남길 수 있어서, 그것만 보면 남의 글을 제 것이라고 우길 수 있다
    const near = post && post.del === undefined ? post : log && log.c === 'near' ? log : null; // del: 글이 아니라 지웠다는 표시
    if (near) {
      const author = near.u;
      if (typeof author !== 'string' || !UID.test(author)) throw new ActionError('gone', 404);
      const mine = author === c.uid;
      if (!mine && !(await c.who.isAdmin())) throw new ActionError('notmine', 403);
      if (near === log && log.x) return {}; // 이미 지웠다 (응답을 못 받아 또 누른 것)
      await c.db.update({
        [`chat/public/${k}`]: null,
        [`chat/public/${id}`]: { u: author, n: nick(near.n), t: erasedText(!mine), c: 'near', ts: SERVER_TIME, del: k, ...(mine ? {} : { a: 1 }) },
        ...(log && log.u === author ? { [`logs/chat/${k}/x`]: mine ? ERASED_BY_AUTHOR : ERASED_BY_ADMIN } : {}),
      });
      return {};
    }

    const to = log?.to;
    if (!log || log.c !== 'w' || log.u !== c.uid || typeof to !== 'string' || !UID.test(to)) throw new ActionError('gone', 404);
    if (log.x) return {};
    await c.db.update({
      [`chat/whisper/${to}/${k}`]: null, // 상대가 아직 못 받았으면 여기 남아 있다
      [`chat/whisper/${to}/${id}`]: { f: c.uid, fn: nick(log.n), t: erasedText(false), ts: SERVER_TIME, del: k },
      [`logs/chat/${k}/x`]: ERASED_BY_AUTHOR,
    });
    return {};
  },
};
