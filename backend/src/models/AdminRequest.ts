// 관리자 지명·갱신 요청 (docs/10 2-9-3절). 상태 전이의 조건부 UPDATE와 행 잠금을 담당한다.
// 상태 전이 규칙과 권한 판정은 services/adminRequest.ts에 둔다.
import { and, asc, desc, eq, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import { db } from "../db/client";
import { adminRequests, users } from "../db/schema";
import type { Exec, Tx } from "./User";

const requestColumns = {
  id: adminRequests.id,
  type: adminRequests.type,
  targetUserId: adminRequests.targetUserId,
  requestedBy: adminRequests.requestedBy,
  decidedBy: adminRequests.decidedBy,
  status: adminRequests.status,
  reason: adminRequests.reason,
  expiresAt: adminRequests.expiresAt,
  createdAt: adminRequests.createdAt,
  decidedAt: adminRequests.decidedAt,
  // 기한이 지났는지 DB 시각으로 판정한다 (MySQL은 불리언을 0/1로 준다)
  expired: sql<number>`(${adminRequests.expiresAt} <= NOW())`,
};

export type RequestRow = {
  id: number;
  type: "NOMINATION" | "RENEWAL";
  targetUserId: number;
  requestedBy: number;
  decidedBy: number | null;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "APPROVED" | "CANCELLED" | "EXPIRED";
  reason: string;
  expiresAt: string;
  createdAt: string;
  decidedAt: string | null;
  expired: boolean;
};

function toRow(r: Omit<RequestRow, "expired"> & { expired: number }): RequestRow {
  return { ...r, expired: Number(r.expired) > 0 };
}

export async function insert(
  tx: Tx,
  row: {
    type: "NOMINATION" | "RENEWAL";
    targetUserId: number;
    requestedBy: number;
    status: "PENDING";
    reason: string;
    expiresAt: string | ReturnType<typeof sql>;
  },
): Promise<number> {
  const result = await tx.insert(adminRequests).values(row);
  return result[0].insertId;
}

// 읽기 전용 조회 (잠그지 않는다)
export async function findById(exec: Exec, id: number): Promise<RequestRow | null> {
  const rows = await exec.select(requestColumns).from(adminRequests).where(eq(adminRequests.id, id)).limit(1);
  return rows[0] ? toRow(rows[0]) : null;
}

// 트랜잭션 안에서 요청 행을 잠가 읽는다 (FOR UPDATE)
export async function lockById(tx: Tx, id: number): Promise<RequestRow | null> {
  const rows = await tx
    .select(requestColumns)
    .from(adminRequests)
    .where(eq(adminRequests.id, id))
    .limit(1)
    .for("update");
  return rows[0] ? toRow(rows[0]) : null;
}

// 조건부 상태 변경: PENDING인 행만 바꾼다. 반환값은 바뀐 행 수 (0이면 이미 처리된 요청)
export async function setStatusIfPending(
  tx: Tx,
  id: number,
  status: RequestRow["status"],
  decidedBy: number | null,
): Promise<number> {
  const result = await tx
    .update(adminRequests)
    .set({ status, decidedBy, decidedAt: sql`NOW()` })
    .where(and(eq(adminRequests.id, id), eq(adminRequests.status, "PENDING")));
  return result[0].affectedRows;
}

// 기한이 지난 PENDING 요청을 잠가 읽는다 (임기 정리 작업용)
export async function lockExpiredPending(tx: Tx): Promise<RequestRow[]> {
  const rows = await tx
    .select(requestColumns)
    .from(adminRequests)
    .where(and(eq(adminRequests.status, "PENDING"), lte(adminRequests.expiresAt, sql`NOW()`)))
    .orderBy(asc(adminRequests.id))
    .for("update");
  return rows.map(toRow);
}

// 목록 응답용: 대상자와 지명자의 아이디를 함께 읽는다. 탈퇴 회원은 아이디가 NULL이다 (0004 마이그레이션).
// 이메일과 비밀번호 해시는 읽지 않는다.
export type UserRef = { id: number; username: string | null };
export type RequestListItem = RequestRow & { targetUser: UserRef; requestedByUser: UserRef };

const targetUser = alias(users, "target_user");
const requestedByUser = alias(users, "requested_by_user");

type ListFilter = { status?: RequestRow["status"]; type?: RequestRow["type"] };

function listConditions(filter: ListFilter) {
  return [
    filter.status ? eq(adminRequests.status, filter.status) : undefined,
    filter.type ? eq(adminRequests.type, filter.type) : undefined,
  ].filter((c) => c !== undefined);
}

export async function count(filter: ListFilter): Promise<number> {
  const conditions = listConditions(filter);
  const [row] = await db
    .select({ n: sql<number>`COUNT(*)` })
    .from(adminRequests)
    .where(conditions.length > 0 ? and(...conditions) : undefined);
  return Number(row.n);
}

export async function list(filter: ListFilter & { limit: number; offset: number }): Promise<RequestListItem[]> {
  const conditions = listConditions(filter);
  const rows = await db
    .select({
      ...requestColumns,
      targetUsername: targetUser.username,
      requestedByUsername: requestedByUser.username,
    })
    .from(adminRequests)
    .leftJoin(targetUser, eq(targetUser.id, adminRequests.targetUserId))
    .leftJoin(requestedByUser, eq(requestedByUser.id, adminRequests.requestedBy))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(adminRequests.id))
    .limit(filter.limit)
    .offset(filter.offset);
  return rows.map(({ targetUsername, requestedByUsername, ...r }) => ({
    ...toRow(r),
    targetUser: { id: r.targetUserId, username: targetUsername ?? null },
    requestedByUser: { id: r.requestedBy, username: requestedByUsername ?? null },
  }));
}
