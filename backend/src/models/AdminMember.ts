// 관리자용 회원 조회 (docs/10 2-10절 2·3번, 3절). 상태·역할은 판정식(effectiveStatus·effectiveRole)으로 계산한다.
// 목록 응답에는 이메일과 비밀번호 해시를 넣지 않는다. 상세에만 이메일을 넣는다 (관리자 권한 확인 후).
import { and, asc, count, desc, eq, like, sql, SQL } from "drizzle-orm";
import { db } from "../db/client";
import { users } from "../db/schema";
import { effectiveRole, effectiveStatus } from "./Session";

export type MemberFilter = { status?: "ACTIVE" | "SUSPENDED" | "WITHDRAWN"; role?: "USER" | "ADMIN"; q?: string };

// LIKE 와일드카드를 문자 그대로 검색한다
const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => "\\" + c);

function where(f: MemberFilter): SQL | undefined {
  const conds: SQL[] = [];
  if (f.status) conds.push(sql`${effectiveStatus} = ${f.status}`);
  if (f.role) conds.push(sql`${effectiveRole} = ${f.role}`);
  if (f.q) conds.push(like(users.username, `%${escapeLike(f.q)}%`));
  return conds.length > 0 ? and(...conds) : undefined;
}

export async function findPage(f: MemberFilter, { limit, offset }: { limit: number; offset: number }) {
  return db
    .select({
      id: users.id,
      username: users.username,
      createdAt: users.createdAt,
      role: effectiveRole,
      status: effectiveStatus,
      adminExpiresAt: users.adminExpiresAt,
      suspendedUntil: users.suspendedUntil,
    })
    .from(users)
    .where(where(f))
    .orderBy(desc(users.id))
    .limit(limit)
    .offset(offset);
}

export async function countMatching(f: MemberFilter): Promise<number> {
  const [row] = await db.select({ n: count() }).from(users).where(where(f));
  return Number(row.n);
}

// 상세: 이메일 포함. 비밀번호 해시와 token_version은 포함하지 않는다.
export async function findDetail(id: number) {
  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      email: users.email,
      createdAt: users.createdAt,
      role: effectiveRole,
      status: effectiveStatus,
      adminExpiresAt: users.adminExpiresAt,
      suspendedAt: users.suspendedAt,
      suspendedUntil: users.suspendedUntil,
      suspendReason: users.suspendReason,
      suspendedBy: users.suspendedBy,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return rows[0] ?? null;
}

// 지명 후보: 활성 일반 회원만 (정지 제외 E5, 관리자 제외). 이메일 없음
export async function searchCandidates(q: string | undefined, limit: number) {
  return db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(
      and(
        sql`${effectiveRole} = 'USER'`,
        sql`${effectiveStatus} = 'ACTIVE'`,
        q ? like(users.username, `%${escapeLike(q)}%`) : undefined,
      ),
    )
    .orderBy(asc(users.username))
    .limit(limit);
}

export async function stats() {
  const [row] = await db
    .select({
      total: count(),
      active: sql<number>`SUM(CASE WHEN ${effectiveStatus} = 'ACTIVE' THEN 1 ELSE 0 END)`,
      suspended: sql<number>`SUM(CASE WHEN ${effectiveStatus} = 'SUSPENDED' THEN 1 ELSE 0 END)`,
      withdrawn: sql<number>`SUM(CASE WHEN ${effectiveStatus} = 'WITHDRAWN' THEN 1 ELSE 0 END)`,
      admins: sql<number>`SUM(CASE WHEN ${effectiveRole} = 'ADMIN' THEN 1 ELSE 0 END)`,
    })
    .from(users);
  return {
    total: Number(row.total),
    active: Number(row.active ?? 0),
    suspended: Number(row.suspended ?? 0),
    withdrawn: Number(row.withdrawn ?? 0),
    admins: Number(row.admins ?? 0),
  };
}
