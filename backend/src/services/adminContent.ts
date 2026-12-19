// 관리자 게시글·댓글 관리 업무 규칙 (docs/10 2-8절, 6절, 8절). 삭제는 소프트 삭제만 한다.
// - 삭제 사유는 필수이며 감사 로그에 남긴다 (POST_DELETE, COMMENT_DELETE). 삭제 행과 로그는 같은 트랜잭션.
// - 다른 회원 콘텐츠도 삭제 가능 (Q18). 이미 삭제된 항목은 409 ALREADY_DELETED.
// - 복구는 관리자만, 삭제 후 30일 이내 (Q2·Q4 확정 2026-12-19). 사유 필수, POST_RESTORE·COMMENT_RESTORE 로그.
//   순서: 없음 404 → 삭제 안 됨 409 NOT_DELETED → 기간 경과 409 RESTORE_EXPIRED → (댓글) 글 삭제됨 409 POST_DELETED
// - 잠금: 게시글·댓글 행만 잠그며 회원 행은 잠그지 않는다.
import { db } from "../db/client";
import * as Log from "../models/AdminActionLog";
import * as AdminContent from "../models/AdminContent";
import { AppError } from "../utils/AppError";

// 삭제된 항목에 삭제 기록(deleteLog)을 붙인다 (docs/10 3-15절). 로그가 없으면 null이며 삭제자를 추정하지 않는다.
// 삭제되지 않은 항목은 deleteLog가 null이다.
async function withDeleteLogs<T extends { id: number; deletedAt: string | null }>(
  targetType: "POST" | "COMMENT",
  items: T[],
): Promise<(T & { deleteLog: AdminContent.DeleteLog | null })[]> {
  const logs = await AdminContent.findDeleteLogs(
    targetType,
    items.filter((i) => i.deletedAt !== null).map((i) => i.id),
  );
  return items.map((i) => ({ ...i, deleteLog: i.deletedAt !== null ? (logs.get(i.id) ?? null) : null }));
}

export async function listPosts(
  f: { status: AdminContent.DeleteFilter; q?: string },
  page: { limit: number; offset: number },
) {
  const [rows, total] = await Promise.all([AdminContent.findPosts(f, page), AdminContent.countPosts(f)]);
  return { items: await withDeleteLogs("POST", rows), total };
}

export async function listComments(
  f: { postId?: number; status: AdminContent.DeleteFilter },
  page: { limit: number; offset: number },
) {
  const [rows, total] = await Promise.all([AdminContent.findComments(f, page), AdminContent.countComments(f)]);
  return { items: await withDeleteLogs("COMMENT", rows), total };
}

export async function deletePost(actorId: number, postId: number, reason: string): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await AdminContent.lockPost(tx, postId);
    if (!row) throw new AppError(404, "Post not found");
    if (row.deletedAt) throw new AppError(409, "Post is already deleted", "ALREADY_DELETED");
    await AdminContent.softDeletePost(tx, postId);
    await Log.insert(tx, {
      actor: { type: "USER", adminUserId: actorId },
      action: "POST_DELETE",
      targetType: "POST",
      targetId: postId,
      reason,
    });
  });
}

export async function deleteComment(actorId: number, commentId: number, reason: string): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await AdminContent.lockComment(tx, commentId);
    if (!row) throw new AppError(404, "Comment not found");
    if (row.deletedAt) throw new AppError(409, "Comment is already deleted", "ALREADY_DELETED");
    await AdminContent.softDeleteComment(tx, commentId);
    await Log.insert(tx, {
      actor: { type: "USER", adminUserId: actorId },
      action: "COMMENT_DELETE",
      targetType: "COMMENT",
      targetId: commentId,
      reason,
    });
  });
}

export async function restorePost(actorId: number, postId: number, reason: string): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await AdminContent.lockPost(tx, postId);
    if (!row) throw new AppError(404, "Post not found");
    if (!row.deletedAt) throw new AppError(409, "Post is not deleted", "NOT_DELETED");
    if (!row.restorable) throw new AppError(409, "Restore period has passed", "RESTORE_EXPIRED");
    await AdminContent.restorePost(tx, postId);
    await Log.insert(tx, {
      actor: { type: "USER", adminUserId: actorId },
      action: "POST_RESTORE",
      targetType: "POST",
      targetId: postId,
      reason,
    });
  });
}

export async function restoreComment(actorId: number, commentId: number, reason: string): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await AdminContent.lockComment(tx, commentId);
    if (!row) throw new AppError(404, "Comment not found");
    if (!row.deletedAt) throw new AppError(409, "Comment is not deleted", "NOT_DELETED");
    if (!row.restorable) throw new AppError(409, "Restore period has passed", "RESTORE_EXPIRED");
    const post = await AdminContent.lockPostShared(tx, row.postId);
    if (!post || post.deletedAt) throw new AppError(409, "Post is deleted. Restore the post first", "POST_DELETED");
    await AdminContent.restoreComment(tx, commentId);
    await Log.insert(tx, {
      actor: { type: "USER", adminUserId: actorId },
      action: "COMMENT_RESTORE",
      targetType: "COMMENT",
      targetId: commentId,
      reason,
    });
  });
}
