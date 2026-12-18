// 신고 저장소 (2026-12-17 구현). 업무 규칙은 services/report.ts에 둔다.
import { and, count, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/client";
import { comments, posts, reports, REPORT_REASONS } from "../db/schema";
import type { Exec, Tx } from "./User";

export type ReportTargetType = "POST" | "COMMENT";
export type ReportStatus = "OPEN" | "RESOLVED" | "DISMISSED";
export type ReportReason = (typeof REPORT_REASONS)[number];

export type ReportRow = typeof reports.$inferSelect;

// 신고 대상의 작성자와 삭제 여부만 읽는다 (본문과 개인정보는 읽지 않는다)
export async function findTarget(exec: Exec, type: ReportTargetType, id: number) {
  if (type === "POST") {
    const [row] = await exec
      .select({ userId: posts.userId, deletedAt: posts.deletedAt })
      .from(posts)
      .where(eq(posts.id, id))
      .limit(1);
    return row ?? null;
  }
  const [row] = await exec
    .select({ userId: comments.userId, deletedAt: comments.deletedAt })
    .from(comments)
    .where(eq(comments.id, id))
    .limit(1);
  return row ?? null;
}

export async function insert(
  exec: Exec,
  input: {
    targetType: ReportTargetType;
    targetId: number;
    reporterId: number;
    reason: ReportReason;
    detail: string | null;
  },
): Promise<ReportRow> {
  const [result] = await exec.insert(reports).values(input).$returningId();
  const [row] = await exec.select().from(reports).where(eq(reports.id, result.id)).limit(1);
  return row;
}

// 처리 대상 신고를 잠가 읽는다 (트랜잭션 안에서)
export async function lockById(tx: Tx, id: number): Promise<ReportRow | null> {
  const [row] = await tx.select().from(reports).where(eq(reports.id, id)).limit(1).for("update");
  return row ?? null;
}

export async function markResolved(
  tx: Tx,
  id: number,
  status: Exclude<ReportStatus, "OPEN">,
  resolvedBy: number,
  resolutionReason: string,
): Promise<void> {
  await tx
    .update(reports)
    .set({ status, resolvedBy, resolutionReason, resolvedAt: sql`CURRENT_TIMESTAMP` })
    .where(eq(reports.id, id));
}

export async function list(status: ReportStatus | undefined, limit: number, offset: number): Promise<ReportRow[]> {
  return db
    .select()
    .from(reports)
    .where(status ? eq(reports.status, status) : undefined)
    .orderBy(desc(reports.id))
    .limit(limit)
    .offset(offset);
}

export async function countBy(status: ReportStatus | undefined): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(reports)
    .where(status ? eq(reports.status, status) : undefined);
  return Number(row.n);
}

export async function existsFor(exec: Exec, type: ReportTargetType, id: number, reporterId: number): Promise<boolean> {
  const [row] = await exec
    .select({ id: reports.id })
    .from(reports)
    .where(and(eq(reports.targetType, type), eq(reports.targetId, id), eq(reports.reporterId, reporterId)))
    .limit(1);
  return row !== undefined;
}
