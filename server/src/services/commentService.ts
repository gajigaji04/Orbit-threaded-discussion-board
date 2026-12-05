// 댓글 업무 규칙. 삭제된 게시글에는 새 댓글을 달 수 없고, 삭제된 댓글은 수정·재삭제할 수 없다.
import * as Comment from "../models/Comment";
import { db } from "../db/client";
import type { Pagination } from "../schemas/pagination";
import { AppError } from "../utils/AppError";
import { Actor, assertCanModify } from "./ownership";
import { withAuthor, withAuthors, type AuthorFields } from "./authorView";

type CommentWithAuthor = Comment.Comment & AuthorFields;

export async function list(
  { postId, ...page }: Pagination & { postId?: unknown },
): Promise<{ items: CommentWithAuthor[]; total: number }> {
  const [rows, total] = await Promise.all([
    Comment.findPage({ postId, ...page }),
    Comment.countAll(postId),
  ]);
  return { items: await withAuthors(rows, Comment.toResponse), total };
}

export async function getById(id: number | string): Promise<CommentWithAuthor> {
  const row = await Comment.findRow(id);
  if (!row) throw new AppError(404, "Comment not found");
  return withAuthor(row, Comment.toResponse);
}

// 대댓글 규칙 (docs/10 3-9절, docs/04 댓글 섹션). 순서:
// 글 없음 404 → 글 삭제 409 POST_DELETED → 부모 없음 404 → 다른 글의 댓글 400 PARENT_POST_MISMATCH
// → 부모가 대댓글(깊이 2) 400 REPLY_DEPTH_EXCEEDED → 삭제된 부모 409 PARENT_DELETED
// 오류 코드명은 docs/10 14번 미결 항목의 구현 기본값이다.
// 동시성 (docs/10 2-9-8절): 글 행을 먼저 잠그고, 대댓글이면 부모 댓글 행을 잠근 뒤 검증과 INSERT를 한 트랜잭션에서 한다.
// 삭제 요청(글·댓글 소프트 삭제)은 같은 행을 UPDATE로 잠그므로, 검증 시점과 INSERT 사이에 삭제가 끼어들 수 없다.
// 잠금 순서는 항상 글 → 댓글이므로 역순 교착이 생기지 않는다.
export async function create(
  input: { postId: number | string; content: string; parentId?: number | string | null },
  actor: Actor,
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
    return Comment.create({ postId: post.id, content: input.content, userId: actor.userId, parentId }, tx);
  });
  if (!row) throw new AppError(500, "Comment creation failed");
  return withAuthor(row, Comment.toResponse);
}

// 순서: 없음 404 → 작성자 아님 403 → 삭제된 댓글 409 COMMENT_DELETED
export async function update(id: number | string, input: { content: string }, actor: Actor): Promise<CommentWithAuthor> {
  const row = await Comment.findRow(id);
  if (!row) throw new AppError(404, "Comment not found");
  assertCanModify(row.userId, actor);
  if (row.deletedAt !== null) throw new AppError(409, "Comment is deleted", "COMMENT_DELETED");
  await Comment.update(id, input);
  const updated = await Comment.findRow(id);
  if (!updated) throw new AppError(404, "Comment not found");
  return withAuthor(updated, Comment.toResponse);
}

// 소프트 삭제. 이미 삭제된 댓글은 404 COMMENT_DELETED (docs/13 D8)
export async function remove(id: number | string, actor: Actor): Promise<void> {
  const row = await Comment.findRow(id);
  if (!row) throw new AppError(404, "Comment not found");
  assertCanModify(row.userId, actor);
  if (row.deletedAt !== null) throw new AppError(404, "Comment already deleted", "COMMENT_DELETED");
  await Comment.softRemove(id);
}
