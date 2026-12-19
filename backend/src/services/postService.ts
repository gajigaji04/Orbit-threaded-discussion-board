// 게시글 업무 규칙. 컨트롤러는 HTTP 입출력만 다루고, 상태 검사와 오류 판단은 여기서 한다.
import bcrypt from "bcryptjs";
import * as Post from "../models/Post";
import type { Pagination } from "../schemas/pagination";
import { AppError } from "../utils/AppError";
import { Actor, assertCanModify } from "./ownership";
import {
  GUEST_DEFAULT_NICKNAME,
  guestInfoOf,
  withAuthor,
  withAuthors,
  type AuthorFields,
  type GuestOf,
} from "./authorView";
import * as User from "../models/User";
import * as PostLike from "../models/PostLike";
import { db } from "../db/client";
import * as Board from "./board";

// 목록·상세 응답에 붙는 좋아요 필드 (docs/10 좋아요 정책). likedByMe는 로그인 회원에게만 있다
type LikeFields = { likeCount: number; likedByMe?: boolean };

type PostWithAuthor = Post.Post & AuthorFields;

// 비회원 글에만 닉네임을 붙인다 (회원 글은 작성자 정보에서 표시한다)
const guestOf: GuestOf<Post.PostRow> = guestInfoOf;

// authorId가 있으면 그 회원의 글만 본다. 탈퇴 회원은 공개 프로필이 없으므로 빈 목록 (프로필 404와 맞춘다)
export async function list(
  page: Pagination,
  filter: { authorId?: number; sort?: Post.PostSort; q?: string; boardId?: number } = {},
  viewer: Actor | null = null,
): Promise<{ items: (PostWithAuthor & LikeFields)[]; total: number }> {
  if (filter.authorId !== undefined) {
    const author = await User.findPublicById(filter.authorId);
    if (!author) return { items: [], total: 0 };
  }
  const [rows, total] = await Promise.all([
    Post.findPage(page, { authorId: filter.authorId, sort: filter.sort, q: filter.q, boardId: filter.boardId }),
    Post.countActive({ authorId: filter.authorId, q: filter.q, boardId: filter.boardId }),
  ]);
  return { items: await withLikes(await withAuthors(rows, Post.toResponse, guestOf), viewer), total };
}

export async function getById(id: number | string, viewer: Actor | null = null): Promise<PostWithAuthor & LikeFields> {
  const row = await Post.findRow(id);
  if (!row) throw new AppError(404, "Post not found");
  const [item] = await withLikes([await withAuthor(row, Post.toResponse, guestOf)], viewer);
  return item;
}

// 목록·상세 응답에 좋아요 수를 붙인다. 로그인 회원에게만 likedByMe를 붙인다 (비회원은 수만 본다)
async function withLikes<T extends { id: number }>(items: T[], viewer: Actor | null): Promise<(T & LikeFields)[]> {
  const ids = items.map((item) => item.id);
  const counts = await PostLike.countsByPostIds(ids);
  const liked = viewer ? await PostLike.likedPostIds(ids, viewer.userId) : null;
  return items.map((item) => ({
    ...item,
    likeCount: counts.get(item.id) ?? 0,
    ...(liked ? { likedByMe: liked.has(item.id) } : {}),
  }));
}

// 좋아요 추가·취소 (회원만. 정지·탈퇴 회원은 라우트의 requireActive가 막는다). 글 행을 잠가 글 삭제와 순서를 맞춘다.
// 같은 요청을 여러 번 보내도 결과가 같다 (기본키 중복 무시, 없는 좋아요 삭제는 무시).
async function changeLike(
  postId: number | string,
  actor: Actor,
  liked: boolean,
): Promise<{ liked: boolean; likeCount: number }> {
  return db.transaction(async (tx) => {
    const post = await Post.lockRow(tx, postId);
    if (!post) throw new AppError(404, "Post not found");
    if (post.deletedAt !== null) throw new AppError(409, "Post is deleted", "POST_DELETED");
    if (liked) await PostLike.add(post.id, actor.userId, tx);
    else await PostLike.remove(post.id, actor.userId, tx);
    return { liked, likeCount: await PostLike.countOf(post.id, tx) };
  });
}

export function like(postId: number | string, actor: Actor): Promise<{ liked: boolean; likeCount: number }> {
  return changeLike(postId, actor, true);
}

export function unlike(postId: number | string, actor: Actor): Promise<{ liked: boolean; likeCount: number }> {
  return changeLike(postId, actor, false);
}

// 회원 글 작성 (로그인 상태)
export async function create(
  input: { title: string; content: string; boardId?: number },
  actor: Actor,
): Promise<PostWithAuthor> {
  const boardId = input.boardId ?? Board.DEFAULT_BOARD_ID;
  await Board.assertCanWrite(boardId, actor);
  const row = await Post.create({ title: input.title, content: input.content, userId: actor.userId, boardId });
  if (!row) throw new AppError(500, "Post creation failed");
  return withAuthor(row, Post.toResponse, guestOf);
}

// 비회원 글 작성 (docs/10 3-10절). 비밀번호는 bcrypt 해시로만 저장한다.
// IP는 호출자가 계산한 값만 받는다: HMAC(판정·도배 방지용)과 부분 IP(관리자 표시용). 원본 IP는 여기로 오지 않는다.
export async function createGuest(
  input: { title: string; content: string; password: string; nickname?: string | null; boardId?: number },
  ip: { hmac: string; masked: string | null },
): Promise<PostWithAuthor> {
  const boardId = input.boardId ?? Board.DEFAULT_BOARD_ID;
  await Board.assertCanWrite(boardId, null);
  // 닉네임을 비우면 기본값 "ㅇㅇ"으로 저장한다 (2026-12-17 확정)
  const nickname = input.nickname?.trim() ? input.nickname.trim() : GUEST_DEFAULT_NICKNAME;
  const guestPasswordHash = await bcrypt.hash(input.password, 10);
  const row = await Post.createGuest({
    title: input.title,
    content: input.content,
    guestNickname: nickname,
    guestPasswordHash,
    guestIpHmac: ip.hmac,
    guestIpMasked: ip.masked,
    boardId,
  });
  if (!row) throw new AppError(500, "Post creation failed");
  return withAuthor(row, Post.toResponse, guestOf);
}

// 수정·삭제 권한 (docs/10 3-10절)
// - 비회원 글: 작성 때의 비밀번호가 맞아야 한다. 로그인 여부와 관계없이 비밀번호로 판정한다.
// - 회원 글과 작성자 없는 기존 글: 기존 규칙 (로그인 필요, 작성자 본인, 기존 글은 관리자)
async function assertChangeAllowed(
  row: Post.PostRow,
  actor: Actor | null,
  password: string | undefined,
): Promise<void> {
  if (row.isGuest) {
    if (password === undefined || password === "") {
      throw new AppError(400, "password is required", "PASSWORD_REQUIRED");
    }
    const hash = await Post.findGuestPasswordHash(row.id);
    if (!hash || !(await bcrypt.compare(password, hash))) {
      throw new AppError(403, "Invalid password", "INVALID_PASSWORD");
    }
    return;
  }
  // 비밀번호 해시가 지워진 비회원 글 (삭제 후 관리자가 복구한 경우 등): 작성자 비밀번호도, 관리자 권한도 일반 API로는 쓸 수 없다.
  // 관리자는 관리자 콘텐츠 화면(/api/admin/*)에서만 다룬다 (2026-12-19 결정, docs/10 3-10·6-2절)
  if (row.userId === null && row.guestNickname !== null) {
    throw new AppError(
      403,
      "Guest content without a password can only be managed by administrators",
      "GUEST_CONTENT_LOCKED",
    );
  }
  if (!actor) throw new AppError(401, "Authentication required", "AUTH_REQUIRED");
  assertCanModify(row.userId, actor);
}

// 순서: 없음 404 → 권한 (비밀번호 또는 작성자) → 삭제된 글 409 POST_DELETED
export async function update(
  id: number | string,
  input: { title?: string | null; content?: string | null },
  actor: Actor | null,
  password?: string,
): Promise<PostWithAuthor> {
  const row = await Post.findRow(id);
  if (!row) throw new AppError(404, "Post not found");
  await assertChangeAllowed(row, actor, password);
  if (row.deletedAt !== null) throw new AppError(409, "Post is deleted", "POST_DELETED");
  await Post.update(id, input);
  const updated = await Post.findRow(id);
  if (!updated) throw new AppError(404, "Post not found");
  return withAuthor(updated, Post.toResponse, guestOf);
}

// 소프트 삭제. 이미 삭제된 글은 404 POST_DELETED (docs/13 D8). 비회원 글은 해시도 함께 지운다 (Post.softRemove)
export async function remove(id: number | string, actor: Actor | null, password?: string): Promise<void> {
  const row = await Post.findRow(id);
  if (!row) throw new AppError(404, "Post not found");
  await assertChangeAllowed(row, actor, password);
  if (row.deletedAt !== null) throw new AppError(404, "Post already deleted", "POST_DELETED");
  await Post.softRemove(id);
}
