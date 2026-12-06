// 관리자 대시보드와 본인 임기 정보 조회 (docs/10 2-9-7-2절, 2-9-11절 로그인·me 응답).
// 임기 값은 DB 시각 기준으로 계산한다 (남은 일수는 DATEDIFF).
import { and, count, eq, gt, min, sql } from "drizzle-orm";
import { db } from "../db/client";
import { adminRequests, users } from "../db/schema";
import { effectiveRole } from "./Session";

export type TermInfo = {
  adminExpiresAt: string | null;
  remainingDays: number | null;
  pendingNomination: { id: number; expiresAt: string } | null;
};

// 본인에게 보이는 임기 정보. 관리자가 아니면 adminExpiresAt은 null
export async function termInfo(userId: number): Promise<TermInfo> {
  const [me] = await db
    .select({
      role: effectiveRole,
      adminExpiresAt: users.adminExpiresAt,
      remainingDays: sql<number>`DATEDIFF(${users.adminExpiresAt}, NOW())`,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const isAdmin = me?.role === "ADMIN";
  const [pending] = await db
    .select({ id: adminRequests.id, expiresAt: adminRequests.expiresAt })
    .from(adminRequests)
    .where(
      and(
        eq(adminRequests.type, "NOMINATION"),
        eq(adminRequests.targetUserId, userId),
        eq(adminRequests.status, "PENDING"),
        sql`${adminRequests.expiresAt} > NOW()`,
      ),
    )
    .limit(1);
  return {
    adminExpiresAt: isAdmin ? me.adminExpiresAt : null,
    remainingDays: isAdmin ? Number(me.remainingDays) : null,
    pendingNomination: pending ? { id: pending.id, expiresAt: pending.expiresAt } : null,
  };
}

// 대기 중 요청 수 (기한 내 PENDING)
export async function pendingCounts() {
  const rows = await db
    .select({
      type: adminRequests.type,
      n: count(),
      earliest: min(adminRequests.expiresAt),
    })
    .from(adminRequests)
    .where(and(eq(adminRequests.status, "PENDING"), gt(adminRequests.expiresAt, sql`NOW()`)))
    .groupBy(adminRequests.type);
  const by = (t: "NOMINATION" | "RENEWAL") => {
    const r = rows.find((x) => x.type === t);
    return { count: Number(r?.n ?? 0), earliestExpiresAt: r?.earliest ?? null };
  };
  return { nomination: by("NOMINATION"), renewal: by("RENEWAL") };
}

// 서버(DB) 현재 시각 (YYYY-MM-DD HH:MM:SS). until 입력과 화면 표시의 기준 시계 (docs/10 2-10-1절)
export async function serverNow(): Promise<string> {
  const [row] = await db
    .select({ now: sql<string>`DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s')` })
    .from(users)
    .limit(1);
  return row?.now ?? "";
}

// 활성 관리자 수 (유효 기준)
export async function activeAdminCount(): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(users)
    .where(sql`${effectiveRole} = 'ADMIN'`);
  return Number(row.n);
}
