// 관리자 게시글·댓글 관리 업무 규칙 (docs/10 2-8절, 8절). 삭제는 소프트 삭제만 한다 (복구 기능은 운영 승인 전까지 없음).
// - 삭제 사유는 필수이며 감사 로그에 남긴다 (POST_DELETE, COMMENT_DELETE). 삭제 행과 로그는 같은 트랜잭션.
// - 다른 회원 콘텐츠도 삭제 가능 (Q18). 이미 삭제된 항목은 409 ALREADY_DELETED.
// - 잠금: 게시글·댓글 행만 잠그며 회원 행은 잠그지 않는다.
import { db } from "../db/client";
import * as Log from "../models/AdminActionLog";
import * as AdminContent from "../models/AdminContent";
import { AppError } from "../utils/AppError";

export function listPosts(
  f: { status: AdminContent.DeleteFilter; q?: string },
  page: { limit: number; offset: number },
) {
  return Promise.all([AdminContent.findPosts(f, page), AdminContent.countPosts(f)]).then(([items, total]) => ({ items, total }));
}

export function listComments(
  f: { postId?: number; status: AdminContent.DeleteFilter },
  page: { limit: number; offset: number },
) {
  return Promise.all([AdminContent.findComments(f, page), AdminContent.countComments(f)]).then(([items, total]) => ({
    items,
    total,
  }));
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
