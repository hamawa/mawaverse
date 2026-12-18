import { ref, push, update, get, set, query, orderByKey, orderByChild, equalTo, startAt, limitToLast, endBefore, serverTimestamp, increment } from 'firebase/database';
import { db } from '../firebase/app';
import type { Post, Comment, BoardCat } from '../shared/types';

export const POST_PAGE = 20;
export const TITLE_MAX = 60;
export const BODY_MAX = 2000;
export const COMMENT_MAX = 300;

export interface PostRow { id: string; post: Post }

// 글 분류. 글쓰기 때 고르고 이후 바꿀 수 없다. 분류가 없는 옛 글은 '전체' 탭에서만 보인다.
// 패치 노트는 관리자만 쓴다(규칙도 막는다). 쓰면 config/patchNote 에 그 글을 적어, 접속자에게 "새 패치 노트" 한 줄이 뜬다 (world.ts checkPatchNote)
export const BOARD_CATS: { id: BoardCat; label: string; adminOnly?: boolean }[] = [
  { id: 'patch', label: '패치 노트', adminOnly: true },
  { id: 'promo', label: '홍보' },
  { id: 'meet', label: '벙개' },
  { id: 'junk', label: '똥글' },
];
export const isBoardCat = (v: unknown): v is BoardCat => BOARD_CATS.some((c) => c.id === v);
export const catLabel = (c?: BoardCat): string => BOARD_CATS.find((x) => x.id === c)?.label ?? '';
// 글쓰기에서 고를 수 있는 분류
export const writableCats = (isAdmin: boolean) => BOARD_CATS.filter((c) => isAdmin || !c.adminOnly);

// cat 이 null 이면 전체(키 순), 아니면 그 분류만 (cat 인덱스 + 키 순). beforeKey 보다 오래된 글부터 POST_PAGE 개
export async function loadPosts(cat: BoardCat | null, beforeKey?: string): Promise<PostRow[]> {
  const base = ref(db, 'board/posts');
  const q = cat
    ? (beforeKey
      ? query(base, orderByChild('cat'), startAt(cat), endBefore(cat, beforeKey), limitToLast(POST_PAGE))
      : query(base, orderByChild('cat'), equalTo(cat), limitToLast(POST_PAGE)))
    : (beforeKey
      ? query(base, orderByKey(), endBefore(beforeKey), limitToLast(POST_PAGE))
      : query(base, orderByKey(), limitToLast(POST_PAGE)));
  const s = await get(q);
  const rows: PostRow[] = [];
  s.forEach((c) => { rows.push({ id: c.key!, post: c.val() as Post }); });
  return rows.reverse();
}

export async function createPost(uid: string, nick: string, title: string, body: string, cat: BoardCat, isAdmin = false): Promise<void> {
  const t = title.trim().slice(0, TITLE_MAX);
  const b = body.trim().slice(0, BODY_MAX);
  if (!isBoardCat(cat) || !writableCats(isAdmin).some((c) => c.id === cat)) throw new Error('분류를 고르세요.');
  if (!t) throw new Error('제목을 입력하세요.');
  if (!b) throw new Error('내용을 입력하세요.');
  const key = push(ref(db, 'board/posts')).key!;
  const upd: Record<string, unknown> = { [`board/posts/${key}`]: { title: t, body: b, u: uid, n: nick, ts: serverTimestamp(), cc: 0, cat } };
  if (cat === 'patch') upd['config/patchNote'] = { id: key, t }; // 알림의 열쇠는 글 id: 시각(serverTimestamp)은 쓴 사람 화면에 두 번 오므로 쓰지 않는다
  await update(ref(db), upd);
}

export async function deletePost(id: string): Promise<void> {
  await update(ref(db), { [`board/posts/${id}`]: null, [`board/comments/${id}`]: null });
}

export async function loadComments(postId: string): Promise<{ id: string; c: Comment }[]> {
  const s = await get(query(ref(db, `board/comments/${postId}`), orderByKey()));
  const rows: { id: string; c: Comment }[] = [];
  s.forEach((c) => { rows.push({ id: c.key!, c: c.val() as Comment }); });
  return rows;
}

export async function addComment(postId: string, uid: string, nick: string, text: string): Promise<void> {
  const t = text.trim().slice(0, COMMENT_MAX);
  if (!t) throw new Error('댓글 내용을 입력하세요.');
  const key = push(ref(db, `board/comments/${postId}`)).key!;
  await update(ref(db), { [`board/comments/${postId}/${key}`]: { u: uid, n: nick, t, ts: serverTimestamp() }, [`board/posts/${postId}/cc`]: increment(1) });
}

// 이미 지워진 댓글이면 수를 또 줄이지 않는다 (2026-12-18 제보: 건의 글의 댓글 수가 -1).
// 관리자와 글쓴이는 없는 댓글을 지우는 쓰기도 규칙이 받아서, 삭제를 연달아 두 번 누르거나 남이 먼저 지운 댓글을 또 지우면 수만 한 번 더 줄었다
export async function deleteComment(postId: string, cid: string): Promise<void> {
  const s = await get(ref(db, `board/comments/${postId}/${cid}`));
  if (!s.exists()) return;
  await update(ref(db), { [`board/comments/${postId}/${cid}`]: null, [`board/posts/${postId}/cc`]: increment(-1) });
}

// 적힌 댓글 수(cc)가 실제 댓글 수와 다르면 바로잡는다. 글을 열어 댓글을 다 읽은 화면이 부른다 (boardui.ts).
// 목록에서 받은 수는 옛 값일 수 있어 지금 값을 한 번 읽고 견준다. 글이 그사이 지워졌으면 아무것도 하지 않는다
export async function syncCommentCount(postId: string, real: number): Promise<void> {
  const r = ref(db, `board/posts/${postId}/cc`);
  const s = await get(r);
  if (s.val() === real || (!s.exists() && real === 0)) return;
  await set(r, real);
}
