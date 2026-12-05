import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "../db/client";
import { sessions, users } from "../db/schema";

// 정지 기간이 지났으면 요청 시점에 ACTIVE로 본다 (docs/10 3-3절). DB 시각(NOW)으로 비교해 시간대 차이를 피한다.
export const effectiveStatus = sql<string>`CASE
  WHEN ${users.status} = 'SUSPENDED' AND ${users.suspendedUntil} IS NOT NULL AND ${users.suspendedUntil} <= NOW() THEN 'ACTIVE'
  ELSE ${users.status}
END`;

// 유효 역할 (docs/10 2-9-2절): ADMIN은 role = ADMIN이고, 임기가 남았고, 유효 상태가 ACTIVE일 때만 성립한다.
// 임기가 끝났거나 정지·탈퇴 중이면 USER로 본다. 판정은 요청마다 DB 시각으로 한다.
export const effectiveRole = sql<"USER" | "ADMIN">`CASE
  WHEN ${users.role} = 'ADMIN' AND ${users.adminExpiresAt} > NOW() AND ${effectiveStatus} = 'ACTIVE' THEN 'ADMIN'
  ELSE 'USER'
END`;

export type AuthState = {
  userId: number;
  username: string;
  email: string;
  role: "USER" | "ADMIN";
  status: "ACTIVE" | "SUSPENDED" | "WITHDRAWN";
  suspendedUntil: string | null;
  suspendReason: string | null;
  csrfToken: string;
};

export async function insert(row: {
  tokenHash: string;
  userId: number;
  tokenVersion: number;
  csrfToken: string;
}): Promise<void> {
  await db.insert(sessions).values({
    ...row,
    expiresAt: sql`DATE_ADD(NOW(), INTERVAL 7 DAY)`,
  });
}

// 유효한 세션만 찾는다: 만료되지 않았고, 사용자의 token_version이 세션 발급 시점과 같아야 한다.
// 역할과 상태는 토큰이 아니라 이 조회에서 매 요청마다 읽는다 (docs/10 2-4절).
export async function findActive(tokenHash: string): Promise<AuthState | null> {
  const rows = await db
    .select({
      userId: users.id,
      username: users.username,
      email: users.email,
      role: effectiveRole,
      status: effectiveStatus,
      suspendedUntil: users.suspendedUntil,
      suspendReason: users.suspendReason,
      csrfToken: sessions.csrfToken,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        gt(sessions.expiresAt, sql`NOW()`),
        eq(users.tokenVersion, sessions.tokenVersion),
      ),
    )
    .limit(1);
  return (rows[0] as AuthState | undefined) ?? null;
}

export async function removeByHash(tokenHash: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}
