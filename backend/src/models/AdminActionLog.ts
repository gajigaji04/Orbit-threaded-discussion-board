// 관리자 작업 이력 (docs/10 7절). 이 파일은 INSERT와 SELECT만 둔다 (UPDATE·DELETE 금지, 7-4절).
// 기록은 대상 변경과 같은 트랜잭션에서 한다. 행위자: USER(관리자 본인, admin_user_id 필수), CLI, SYSTEM(자동 만료).
import { and, desc, eq, gte, lt, lte } from "drizzle-orm";
import { db } from "../db/client";
import { adminActionLogs } from "../db/schema";
import type { Tx } from "./User";

export type LogActor = { type: "USER"; adminUserId: number } | { type: "CLI" } | { type: "SYSTEM" };

export type LogInput = {
  actor: LogActor;
  action: string;
  targetType: "USER" | "POST" | "COMMENT";
  targetId: number;
  reason: string;
};

export async function insert(tx: Tx, input: LogInput): Promise<void> {
  await tx.insert(adminActionLogs).values({
    actorType: input.actor.type,
    adminUserId: input.actor.type === "USER" ? input.actor.adminUserId : null,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    reason: input.reason,
  });
}

export type LogFilter = {
  adminId?: number;
  targetType?: string;
  targetId?: number;
  action?: string;
  from?: string;
  to?: string;
  cursor?: number;
  limit: number;
};

// 최신순 조회. cursor는 이전 페이지의 마지막 id (그보다 작은 id를 가져온다)
export async function list(filter: LogFilter) {
  const conditions = [
    filter.adminId !== undefined ? eq(adminActionLogs.adminUserId, filter.adminId) : undefined,
    filter.targetType ? eq(adminActionLogs.targetType, filter.targetType) : undefined,
    filter.targetId !== undefined ? eq(adminActionLogs.targetId, filter.targetId) : undefined,
    filter.action ? eq(adminActionLogs.action, filter.action) : undefined,
    filter.from ? gte(adminActionLogs.createdAt, filter.from) : undefined,
    filter.to ? lte(adminActionLogs.createdAt, filter.to) : undefined,
    filter.cursor !== undefined ? lt(adminActionLogs.id, filter.cursor) : undefined,
  ].filter((c) => c !== undefined);
  return db
    .select()
    .from(adminActionLogs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(adminActionLogs.id))
    .limit(filter.limit);
}
