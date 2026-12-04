// 댓글 업무 규칙. 삭제된 게시글에는 새 댓글을 달 수 없고, 삭제된 댓글은 수정·재삭제할 수 없다.
import * as Comment from "../models/Comment";
import * as Post from "../models/Post";
import type { Pagination } from "../schemas/pagination";
import { AppError } from "../utils/AppError";
import { Actor, assertCanModify } from "./ownership";

export async function list(
  { postId, ...page }: Pagination & { postId?: unknown },
): Promise<{ items: Comment.Comment[]; total: number }> {
  const [rows, total] = await Promise.all([
    Comment.findPage({ postId, ...page }),
    Comment.countAll(postId),
  ]);
  return { items: rows.map(Comment.toResponse), total };
}

export async function getById(id: number | string): Promise<Comment.Comment> {
  const row = await Comment.findRow(id);
  if (!row) throw new AppError(404, "Comment not found");
  return Comment.toResponse(row);
}

// 대상 글이 없으면 404, 삭제된 글이면 409 POST_DELETED
export async function create(
  input: { postId: number | string; content: string },
  actor: Actor,
): Promise<Comment.Comment> {
  const post = await Post.findRow(input.postId);
  if (!post) throw new AppError(404, "Post not found");
  if (post.deletedAt !== null) throw new AppError(409, "Post is deleted", "POST_DELETED");
  const row = await Comment.create({ ...input, userId: actor.userId });
  if (!row) throw new AppError(500, "Comment creation failed");
  return Comment.toResponse(row);
}

// 순서: 없음 404 → 작성자 아님 403 → 삭제된 댓글 409 COMMENT_DELETED
export async function update(id: number | string, input: { content: string }, actor: Actor): Promise<Comment.Comment> {
  const row = await Comment.findRow(id);
  if (!row) throw new AppError(404, "Comment not found");
  assertCanModify(row.userId, actor);
  if (row.deletedAt !== null) throw new AppError(409, "Comment is deleted", "COMMENT_DELETED");
  await Comment.update(id, input);
  const updated = await Comment.findRow(id);
  if (!updated) throw new AppError(404, "Comment not found");
  return Comment.toResponse(updated);
}

// 소프트 삭제. 이미 삭제된 댓글은 404 COMMENT_DELETED (docs/13 D8)
export async function remove(id: number | string, actor: Actor): Promise<void> {
  const row = await Comment.findRow(id);
  if (!row) throw new AppError(404, "Comment not found");
  assertCanModify(row.userId, actor);
  if (row.deletedAt !== null) throw new AppError(404, "Comment already deleted", "COMMENT_DELETED");
  await Comment.softRemove(id);
}
