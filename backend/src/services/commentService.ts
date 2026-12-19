// 댓글 업무 규칙. 삭제된 게시글에는 새 댓글을 달 수 없고, 삭제된 댓글은 수정·재삭제할 수 없다.
// 비회원 댓글 (docs/10 3-11절): 닉네임과 비밀번호로 작성하고, 수정·삭제는 작성 때의 비밀번호로 판정한다.
import bcrypt from "bcryptjs";
import * as Comment from "../models/Comment";
import * as Notification from "../models/Notification";
import { db } from "../db/client";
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

type CommentWithAuthor = Comment.Comment & AuthorFields;

// 비회원 댓글에만 닉네임을 붙인다 (회원 댓글은 작성자 정보에서 표시한다)
const guestOf: GuestOf<Comment.CommentRow> = guestInfoOf;

export async function list({
  postId,
  ...page
}: Pagination & { postId?: unknown }): Promise<{ items: CommentWithAuthor[]; total: number }> {
  const [rows, total] = await Promise.all([Comment.findPage({ postId, ...page }), Comment.countAll(postId)]);
  return { items: await withAuthors(rows, Comment.toResponse, guestOf), total };
}

export async function getById(id: number | string): Promise<CommentWithAuthor> {
  const row = await Comment.findRow(id);
  if (!row) throw new AppError(404, "Comment not found");
  return withAuthor(row, Comment.toResponse, guestOf);
}

// 대댓글 규칙 (docs/10 3-9절, docs/04 댓글 섹션). 순서:
// 글 없음 404 → 글 삭제 409 POST_DELETED → 부모 없음 404 → 다른 글의 댓글 400 PARENT_POST_MISMATCH
// → 부모가 대댓글(깊이 2) 400 REPLY_DEPTH_EXCEEDED → 삭제된 부모 409 PARENT_DELETED
// 오류 코드명은 docs/10 14번 미결 항목의 구현 기본값이다.
// 동시성 (docs/10 2-9-8절): 글 행을 먼저 잠그고, 대댓글이면 부모 댓글 행을 잠근 뒤 검증과 INSERT를 한 트랜잭션에서 한다.
// 잠금 순서는 항상 글 → 댓글이므로 역순 교착이 생기지 않는다.
type NewComment = { postId: number | string; content: string; parentId?: number | string | null };

async function writeComment(
  input: NewComment,
  author: { userId: number | null; guest: Comment.GuestCommentValues | null },
): Promise<CommentWithAuthor> {
  const row = await db.transaction(async (tx) => {
    const post = await Comment.lockPostRow(tx, input.postId);
    if (!post) throw new AppError(404, "Post not found");
    if (post.deletedAt !== null) throw new AppError(409, "Post is deleted", "POST_DELETED");
    const parentId = input.parentId === undefined || input.parentId === null ? null : Number(input.parentId);
    if (parentId !== null) {
      const parent = await Comment.lockRow(tx, parentId);
      if (!parent) throw new AppError(404, "Parent comment not found");
      if (parent.postId !== post.id) {
        throw new AppError(400, "Parent comment belongs to another post", "PARENT_POST_MISMATCH");
      }
      if (parent.parentId !== null) {
        throw new AppError(400, "Replies can only be added to top-level comments", "REPLY_DEPTH_EXCEEDED");
      }
      if (parent.deletedAt !== null) throw new AppError(409, "Parent comment is deleted", "PARENT_DELETED");
    }
    const created = await Comment.create({ postId: post.id, content: input.content, parentId, ...author }, tx);
    // 알림 (2026-12-17): 답글은 부모 댓글 작성자에게, 일반 댓글은 글 작성자에게 보낸다. 자기 자신에게는 보내지 않는다
    if (created) {
      const actorId = author.userId;
      if (parentId !== null) {
        const parent = await Comment.lockRow(tx, parentId);
        if (parent?.userId && parent.userId !== actorId) {
          await Notification.insert(tx, {
            userId: parent.userId,
            type: "REPLY_TO_COMMENT",
            postId: post.id,
            commentId: created.id,
          });
        }
      } else if (post.userId && post.userId !== actorId) {
        await Notification.insert(tx, {
          userId: post.userId,
          type: "COMMENT_ON_POST",
          postId: post.id,
          commentId: created.id,
        });
      }
    }
    return created;
  });
  if (!row) throw new AppError(500, "Comment creation failed");
  return withAuthor(row, Comment.toResponse, guestOf);
}

// 회원 댓글 작성 (로그인 상태)
export function create(input: NewComment, actor: Actor): Promise<CommentWithAuthor> {
  return writeComment(input, { userId: actor.userId, guest: null });
}

// 비회원 댓글 작성. 비밀번호는 bcrypt 해시로만 저장하고, IP는 호출자가 계산한 HMAC과 부분 IP만 받는다.
export async function createGuest(
  input: NewComment & { nickname?: string | null; password: string },
  ip: { hmac: string; masked: string | null },
): Promise<CommentWithAuthor> {
  const passwordHash = await bcrypt.hash(input.password, 10);
  return writeComment(input, {
    userId: null,
    // 닉네임을 비우면 기본값 "ㅇㅇ"으로 저장한다 (2026-12-17 확정)
    guest: {
      nickname: input.nickname?.trim() ? input.nickname.trim() : GUEST_DEFAULT_NICKNAME,
      passwordHash,
      ipHmac: ip.hmac,
      ipMasked: ip.masked,
    },
  });
}

// 수정·삭제 권한 (docs/10 3-11절)
// - 비회원 댓글: 작성 때의 비밀번호가 맞아야 한다. 로그인 여부와 관계없이 비밀번호로 판정한다.
// - 회원 댓글: 기존 규칙 (로그인 필요, 작성자 본인)
async function assertChangeAllowed(
  row: Comment.CommentRow,
  actor: Actor | null,
  password: string | undefined,
): Promise<void> {
  if (row.isGuest) {
    if (password === undefined || password === "") {
      throw new AppError(400, "password is required", "PASSWORD_REQUIRED");
    }
    const hash = await Comment.findGuestPasswordHash(row.id);
    if (!hash || !(await bcrypt.compare(password, hash))) {
      throw new AppError(403, "Invalid password", "INVALID_PASSWORD");
    }
    return;
  }
  // 비밀번호 해시가 지워진 비회원 댓글 (삭제 후 관리자가 복구한 경우 등): 작성자 비밀번호도, 관리자 권한도 일반 API로는 쓸 수 없다.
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

// 순서: 없음 404 → 권한 (비밀번호 또는 작성자) → 삭제된 댓글 409 COMMENT_DELETED
export async function update(
  id: number | string,
  input: { content: string },
  actor: Actor | null,
  password?: string,
): Promise<CommentWithAuthor> {
  const row = await Comment.findRow(id);
  if (!row) throw new AppError(404, "Comment not found");
  await assertChangeAllowed(row, actor, password);
  if (row.deletedAt !== null) throw new AppError(409, "Comment is deleted", "COMMENT_DELETED");
  await Comment.update(id, input);
  const updated = await Comment.findRow(id);
  if (!updated) throw new AppError(404, "Comment not found");
  return withAuthor(updated, Comment.toResponse, guestOf);
}

// 소프트 삭제. 이미 삭제된 댓글은 404 COMMENT_DELETED (docs/13 D8). 비회원 댓글은 해시와 IP 값도 지운다 (Comment.softRemove)
export async function remove(id: number | string, actor: Actor | null, password?: string): Promise<void> {
  const row = await Comment.findRow(id);
  if (!row) throw new AppError(404, "Comment not found");
  await assertChangeAllowed(row, actor, password);
  if (row.deletedAt !== null) throw new AppError(404, "Comment already deleted", "COMMENT_DELETED");
  await Comment.softRemove(id);
}
