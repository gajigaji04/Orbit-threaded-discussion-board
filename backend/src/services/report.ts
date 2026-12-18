// 신고 업무 규칙 (2026-12-17 구현). 컨트롤러는 HTTP 입출력만 다룬다.
// - 신고자는 활성 회원만 (라우트에서 requireAuth·requireActive로 막는다). 본인 글·댓글은 신고할 수 없다 (403 SELF_REPORT).
// - 같은 회원이 같은 대상을 두 번 신고할 수 없다 (409 DUPLICATE_REPORT). 자동 숨김은 하지 않는다.
// - 관리자 처리: DELETE_CONTENT는 대상을 소프트 삭제하고 신고를 RESOLVED로, DISMISS는 신고를 DISMISSED로 바꾼다.
//   두 경우 모두 사유를 필수로 받고, 대상 변경·신고 상태·감사 로그는 같은 트랜잭션에서 한다.
import { db } from "../db/client";
import * as AdminContent from "../models/AdminContent";
import * as AdminLog from "../models/AdminActionLog";
import * as Report from "../models/Report";
import type { ReportReason, ReportStatus, ReportTargetType, ReportRow } from "../models/Report";
import type { Pagination } from "../schemas/pagination";
import { AppError } from "../utils/AppError";
import type { Actor } from "./ownership";

export type ReportView = {
  id: number;
  targetType: ReportTargetType;
  targetId: number;
  reason: string;
  detail: string | null;
  status: ReportStatus;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: number | null;
  resolutionReason: string | null;
};

const toView = (row: ReportRow): ReportView => ({
  id: row.id,
  targetType: row.targetType,
  targetId: row.targetId,
  reason: row.reason,
  detail: row.detail,
  status: row.status,
  createdAt: row.createdAt,
  resolvedAt: row.resolvedAt,
  resolvedBy: row.resolvedBy,
  resolutionReason: row.resolutionReason,
});

const TARGET_NOT_FOUND: Record<ReportTargetType, string> = {
  POST: "Post not found",
  COMMENT: "Comment not found",
};

export async function create(
  actor: Actor,
  input: { targetType: ReportTargetType; targetId: number; reason: ReportReason; detail?: string | null },
): Promise<ReportView> {
  const target = await Report.findTarget(db, input.targetType, input.targetId);
  // 삭제된 대상은 신고 대상이 아니다 (존재를 드러내지 않도록 404로 응답한다)
  if (!target || target.deletedAt !== null) throw new AppError(404, TARGET_NOT_FOUND[input.targetType]);
  if (target.userId === actor.userId) throw new AppError(403, "You cannot report your own content", "SELF_REPORT");
  if (await Report.existsFor(db, input.targetType, input.targetId, actor.userId)) {
    throw new AppError(409, "You have already reported this content", "DUPLICATE_REPORT");
  }
  try {
    const row = await Report.insert(db, {
      targetType: input.targetType,
      targetId: input.targetId,
      reporterId: actor.userId,
      reason: input.reason,
      detail: input.detail?.trim() ? input.detail.trim() : null,
    });
    return toView(row);
  } catch (e) {
    // 동시에 같은 신고가 들어온 경우 유니크 키가 막는다
    const code =
      (e as { code?: string; cause?: { code?: string } }).code ?? (e as { cause?: { code?: string } }).cause?.code;
    if (code === "ER_DUP_ENTRY") throw new AppError(409, "You have already reported this content", "DUPLICATE_REPORT");
    throw e;
  }
}

// 관리자 목록: 상태 필터, 최신순, offset 페이지네이션
export async function list(status: ReportStatus | undefined, page: Pagination) {
  const [rows, total] = await Promise.all([Report.list(status, page.limit, page.offset), Report.countBy(status)]);
  return { items: rows.map(toView), total };
}

export async function resolve(
  actorId: number,
  reportId: number,
  action: "DELETE_CONTENT" | "DISMISS",
  reason: string,
): Promise<ReportView> {
  return db.transaction(async (tx) => {
    const report = await Report.lockById(tx, reportId);
    if (!report) throw new AppError(404, "Report not found");
    if (report.status !== "OPEN") throw new AppError(409, "Report is already resolved", "ALREADY_RESOLVED");

    const actor = { type: "USER" as const, adminUserId: actorId };
    if (action === "DISMISS") {
      await Report.markResolved(tx, reportId, "DISMISSED", actorId, reason);
      await AdminLog.insert(tx, {
        actor,
        action: "REPORT_DISMISS",
        targetType: report.targetType,
        targetId: report.targetId,
        reason,
      });
    } else if (report.targetType === "POST") {
      const row = await AdminContent.lockPost(tx, report.targetId);
      if (!row) throw new AppError(404, "Post not found");
      if (row.deletedAt) throw new AppError(409, "Post is already deleted", "ALREADY_DELETED");
      await AdminContent.softDeletePost(tx, report.targetId);
      await Report.markResolved(tx, reportId, "RESOLVED", actorId, reason);
      await AdminLog.insert(tx, {
        actor,
        action: "REPORT_DELETE_POST",
        targetType: "POST",
        targetId: report.targetId,
        reason,
      });
    } else {
      const row = await AdminContent.lockComment(tx, report.targetId);
      if (!row) throw new AppError(404, "Comment not found");
      if (row.deletedAt) throw new AppError(409, "Comment is already deleted", "ALREADY_DELETED");
      await AdminContent.softDeleteComment(tx, report.targetId);
      await Report.markResolved(tx, reportId, "RESOLVED", actorId, reason);
      await AdminLog.insert(tx, {
        actor,
        action: "REPORT_DELETE_COMMENT",
        targetType: "COMMENT",
        targetId: report.targetId,
        reason,
      });
    }

    const updated = await Report.lockById(tx, reportId);
    if (!updated) throw new AppError(500, "Report update failed");
    return toView(updated);
  });
}
