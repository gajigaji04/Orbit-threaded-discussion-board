import { and, asc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "../db/client";
import { adminRequests, identifierBlocks, sessions, users } from "../db/schema";
import type { IdentifierKind } from "../utils/identifier";
import { effectiveRole, effectiveStatus } from "./Session";

// 공개 응답 컬럼: 이메일과 비밀번호 해시는 포함하지 않는다 (docs/10 4-2절). 가입일은 공개하지 않는다 (2026-12-05 확정)
const publicColumns = {
  id: users.id,
  username: users.username,
  nickname: users.nickname,
  bio: users.bio,
};

// 본인 응답 컬럼: 가입과 본인 수정 응답에만 쓴다 (기존 응답 계약 유지). 비밀번호 해시는 포함하지 않는다.
const selfColumns = {
  id: users.id,
  username: users.username,
  email: users.email,
  nickname: users.nickname,
  bio: users.bio,
  createdAt: users.createdAt,
};

export type PublicUser = { id: number; username: string; nickname: string; bio: string | null };
export type SelfUser = {
  id: number;
  username: string;
  email: string;
  nickname: string;
  bio: string | null;
  createdAt: string;
};

// 트랜잭션 안에서 쓰는 DB 핸들 타입 (services에서 db.transaction의 tx를 넘길 때 쓴다)
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// 탈퇴 회원은 공개 프로필에서 제외한다 (docs/10 3-9절 확정: 404)
export async function findPublicById(id: number | string): Promise<PublicUser | null> {
  const rows = await db
    .select(publicColumns)
    .from(users)
    .where(and(eq(users.id, id as number), ne(users.status, "WITHDRAWN")))
    .limit(1);
  // 활성 회원은 아이디가 있다 (chk_users_state). 탈퇴 회원은 위 조건에서 제외된다
  const row = rows[0];
  if (!row || row.username === null) return null;
  // 닉네임은 가입 시 채워진다. 값이 없는 경우(이전 데이터)에도 아이디를 기본값으로 쓴다
  return { ...row, username: row.username, nickname: row.nickname ?? row.username };
}

export async function findSelfById(id: number | string): Promise<SelfUser | null> {
  const rows = await db
    .select(selfColumns)
    .from(users)
    .where(eq(users.id, id as number))
    .limit(1);
  // 로그인한 회원은 아이디와 이메일이 있다 (chk_users_state). 탈퇴 회원은 세션이 없어 여기까지 오지 않는다
  const row = rows[0];
  if (!row || row.username === null || row.email === null) return null;
  return { ...row, username: row.username, email: row.email, nickname: row.nickname ?? row.username };
}

// 로그인 전용: 비밀번호 해시와 역할·상태를 함께 읽는다. 응답에는 쓰지 않는다.
export async function findLoginByEmail(email: string) {
  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      email: users.email,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  // 이메일이 일치하는 행은 활성 회원이다. 탈퇴 회원은 이메일이 NULL이라 여기서 나오지 않는다
  const row = rows[0];
  if (!row || row.username === null || row.email === null) return null;
  return { ...row, username: row.username, email: row.email };
}

// 역할·상태·정지 정보 조회 (로그인과 권한 확인용). 상태는 정지 기간 경과를 반영한 값이다.
export async function findStateById(id: number) {
  const rows = await db
    .select({
      role: effectiveRole,
      status: effectiveStatus,
      tokenVersion: users.tokenVersion,
      suspendedUntil: users.suspendedUntil,
      suspendReason: users.suspendReason,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return rows[0] ?? null;
}

// passwordHash는 컨트롤러에서 bcrypt로 해싱한 값
// 닉네임은 가입 시 아이디를 복사해 채운다 (docs/10 3-9절 확정). 중복을 허용한다.
export async function create({
  username,
  email,
  passwordHash,
  nickname,
}: {
  username: string;
  email: string;
  passwordHash: string;
  nickname: string;
}): Promise<SelfUser | null> {
  const result = await db.insert(users).values({ username, email, passwordHash, nickname });
  return findSelfById(result[0].insertId);
}

// 프로필 수정 (본인). 비밀번호를 바꾸면 token_version을 올려 모든 기존 세션을 끊고 세션 행을 지운다.
export async function updateSelf(
  id: number,
  {
    username,
    email,
    passwordHash,
    nickname,
    bio,
  }: {
    username?: string | null;
    email?: string | null;
    passwordHash?: string | null;
    nickname?: string | null;
    bio?: string | null;
  },
): Promise<SelfUser | null> {
  return db.transaction(async (tx) => {
    const result = await tx
      .update(users)
      .set({
        username: sql`coalesce(${username ?? null}, ${users.username})`,
        email: sql`coalesce(${email ?? null}, ${users.email})`,
        passwordHash: sql`coalesce(${passwordHash ?? null}, ${users.passwordHash})`,
        nickname: sql`coalesce(${nickname ?? null}, ${users.nickname})`,
        bio: sql`coalesce(${bio ?? null}, ${users.bio})`,
        ...(passwordHash ? { tokenVersion: sql`${users.tokenVersion} + 1` } : {}),
      })
      .where(eq(users.id, id));
    if (!result[0].affectedRows) return null;
    if (passwordHash) {
      await tx.delete(sessions).where(eq(sessions.userId, id));
    }
    const rows = await tx.select(selfColumns).from(users).where(eq(users.id, id)).limit(1);
    const row = rows[0];
    if (!row || row.username === null || row.email === null) return null;
    return { ...row, username: row.username, email: row.email, nickname: row.nickname ?? row.username };
  });
}

// 현재 활성 관리자(역할 ADMIN, 정지 중이 아님, 정지 기간이 지남 포함)의 id를 잠그고 돌려준다.
// FOR UPDATE: 같은 행을 잠그는 다른 트랜잭션은 이 트랜잭션이 끝날 때까지 기다린다.
// 마지막 관리자 보호는 이 잠금 위에서 "개수 확인 → 변경"을 한 트랜잭션에 묶어 동시 요청의 경쟁을 막는다.
export async function lockActiveAdminIds(tx: Tx): Promise<number[]> {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(sql`${effectiveRole} = 'ADMIN'`)
    .orderBy(asc(users.id))
    .for("update");
  return rows.map((r) => r.id);
}

// 탈퇴 처리용: 회원 행을 잠그고 탈퇴 판정에 필요한 값을 읽는다 (docs/10 3-8절).
// 상태는 정지 기간 경과를 반영한 유효 상태다.
export async function lockForWithdrawal(tx: Tx, id: number) {
  const rows = await tx
    .select({
      id: users.id,
      status: effectiveStatus,
      username: users.username,
      email: users.email,
    })
    .from(users)
    .where(eq(users.id, id))
    .for("update")
    .limit(1);
  return rows[0] ?? null;
}

// 재가입 차단 기록 쓰기. 같은 값이 이미 있으면 만료 시각을 새 값으로 갱신한다 (재탈퇴 시 연장, docs/10 3-9절 확정).
export async function upsertIdentifierBlock(tx: Tx, kind: IdentifierKind, valueHmac: string): Promise<void> {
  await tx
    .insert(identifierBlocks)
    .values({ kind, valueHmac, expiresAt: sql`DATE_ADD(NOW(), INTERVAL 30 DAY)` })
    .onDuplicateKeyUpdate({ set: { expiresAt: sql`DATE_ADD(NOW(), INTERVAL 30 DAY)` } });
}

// DB 콜레이션 가중치 (16진수). UNIQUE 비교와 같은 기준으로 값을 맞출 때 쓴다 (docs/10 3-9절, 2026-12-18)
// 콜레이션은 utils/identifier의 IDENTIFIER_COLLATION과 같아야 한다 (COLLATE 이름은 플레이스홀더로 넘길 수 없어 SQL에 고정)
export async function collationWeightHex(exec: Exec, value: string): Promise<string> {
  const [rows] = (await exec.execute(
    sql`SELECT HEX(WEIGHT_STRING(CONVERT(${value} USING utf8mb4) COLLATE utf8mb4_0900_ai_ci)) AS w`,
  )) as unknown as [{ w: string | null }[], unknown];
  return rows[0]?.w ?? "";
}

// 유효한(만료 전) 차단 기록이 있는지 확인한다. 가입과 이메일·아이디 변경에서 쓴다.
// 전환 기간에는 현재 방식과 이전 방식 해시를 함께 넘긴다 (services/identifierKey)
export async function hasActiveIdentifierBlock(
  exec: Exec,
  kind: IdentifierKind,
  valueHmacs: string[],
): Promise<boolean> {
  const rows = await exec
    .select({ ok: sql<number>`1` })
    .from(identifierBlocks)
    .where(
      and(
        eq(identifierBlocks.kind, kind),
        inArray(identifierBlocks.valueHmac, valueHmacs),
        sql`${identifierBlocks.expiresAt} > NOW()`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

// 탈퇴 회원의 대기 중 지명·갱신 요청을 취소한다 (대상이거나 요청자인 경우).
export async function cancelPendingRequestsOf(tx: Tx, id: number): Promise<void> {
  await tx
    .update(adminRequests)
    .set({ status: "CANCELLED", decidedAt: sql`NOW()` })
    .where(
      and(
        eq(adminRequests.status, "PENDING"),
        or(eq(adminRequests.targetUserId, id), eq(adminRequests.requestedBy, id)),
      ),
    );
}

// 탈퇴 전환: 개인정보와 비밀번호 해시를 비우고, 역할·임기·정지 정보를 지운다.
// 글과 댓글은 user_id를 그대로 둔다 (작성자 연결 유지, docs/10 3-6절). 세션은 모두 무효화한다.
export async function markWithdrawn(tx: Tx, id: number): Promise<void> {
  await tx
    .update(users)
    .set({
      status: "WITHDRAWN",
      withdrawnAt: sql`NOW()`,
      username: null,
      email: null,
      passwordHash: null,
      nickname: null,
      bio: null,
      role: "USER",
      adminExpiresAt: null,
      suspendedAt: null,
      suspendedUntil: null,
      suspendReason: null,
      suspendedBy: null,
      tokenVersion: sql`${users.tokenVersion} + 1`,
    })
    .where(eq(users.id, id));
  await tx.delete(sessions).where(eq(sessions.userId, id));
}

// 트랜잭션 또는 일반 DB 핸들 (읽기 전용 조회는 db로도 할 수 있다)
export type Exec = Tx | typeof db;

// 임기·지명·승인 판정에 쓰는 회원 상태 (유효 역할·유효 상태 기준, 남은 임기는 DB 시각 기준 초 단위)
export type TermState = {
  id: number;
  role: "USER" | "ADMIN";
  status: "ACTIVE" | "SUSPENDED" | "WITHDRAWN";
  adminExpiresAt: string | null;
  remainingSec: number;
};

export async function findTermState(exec: Exec, id: number): Promise<TermState | null> {
  const rows = await exec
    .select({
      id: users.id,
      role: effectiveRole,
      status: effectiveStatus,
      adminExpiresAt: users.adminExpiresAt,
      remainingSec: sql<number>`COALESCE(TIMESTAMPDIFF(SECOND, NOW(), ${users.adminExpiresAt}), 0)`,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    role: row.role as TermState["role"],
    status: row.status as TermState["status"],
    remainingSec: Number(row.remainingSec),
  };
}

// 회원 행을 id 오름차순으로 한 번에 잠근다 (includeAdmins면 모든 ADMIN 행도 함께).
// 모든 임기·지명·승인 트랜잭션이 "회원 행 → 요청 행" 순서로 잠가 교착을 막는다 (docs/10 2-9-8절).
// 회원 행 잠금 (FOR UPDATE). 항상 id 오름차순으로 잠근다 (docs/10 2-9-8).
// 주의: includeAdmins = true이거나 활성 관리자 조회(lockActiveAdminIds)는 role·임기 조건에 인덱스가 없어
// users 전체를 PK 순서로 훑으며 모든 행을 잠근다 (REPEATABLE READ). 이 동작이 CLI와 지명 경로의 교착을 막고 있다.
// 사용자가 늘면 잠금 범위가 커지므로 재검토 대상이다 (docs/10 2-9-8, TODO 기록).
export async function lockUsersForUpdate(tx: Tx, ids: number[], includeAdmins: boolean): Promise<number[]> {
  const idCond = ids.length > 0 ? inArray(users.id, ids) : undefined;
  const cond = includeAdmins ? (idCond ? or(eq(users.role, "ADMIN"), idCond) : eq(users.role, "ADMIN")) : idCond;
  if (!cond) return [];
  const rows = await tx.select({ id: users.id }).from(users).where(cond).orderBy(asc(users.id)).for("update");
  return rows.map((r) => r.id);
}

// 관리자 임기 6개월 부여. 시작 시각은 DB의 NOW() (지명 수락, 갱신 승인, CLI 공통)
export async function grantAdminTerm(tx: Tx, id: number): Promise<void> {
  await tx
    .update(users)
    .set({ role: "ADMIN", adminExpiresAt: sql`DATE_ADD(NOW(), INTERVAL 6 MONTH)` })
    .where(eq(users.id, id));
}

// 기존 세션 무효화: token_version을 올리고 세션 행을 지운다
export async function invalidateSessions(tx: Tx, id: number): Promise<void> {
  await tx
    .update(users)
    .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
    .where(eq(users.id, id));
  await tx.delete(sessions).where(eq(sessions.userId, id));
}

// 관리자 역할 해제: USER로 내리고 임기 값을 지우고 세션을 무효화한다
export async function revokeAdminRole(tx: Tx, id: number): Promise<void> {
  await tx.update(users).set({ role: "USER", adminExpiresAt: null }).where(eq(users.id, id));
  await invalidateSessions(tx, id);
}

// 정지 해제 (CLI --unsuspend 전용). 정지 필드를 지우고 ACTIVE로 바꾼다
export async function clearSuspension(tx: Tx, id: number): Promise<void> {
  await tx
    .update(users)
    .set({ status: "ACTIVE", suspendedAt: null, suspendedUntil: null, suspendReason: null, suspendedBy: null })
    .where(eq(users.id, id));
}

// 비밀번호 해시 교체 (CLI --set-password 전용)
export async function setPasswordHash(tx: Tx, id: number, passwordHash: string): Promise<void> {
  await tx.update(users).set({ passwordHash }).where(eq(users.id, id));
}

// 글·댓글 응답의 작성자 정보용 조회. 여러 작성자를 한 번에 읽는다.
// 이메일과 비밀번호 해시는 조회하지 않는다 (docs/10 3-7절). 정지 상태는 공개하지 않는다 (상태 필드는 ACTIVE로만 구분).
export type AuthorRow = { id: number; username: string | null; nickname: string | null; status: string };

export async function findAuthorRows(ids: number[]): Promise<AuthorRow[]> {
  if (ids.length === 0) return [];
  return db
    .select({ id: users.id, username: users.username, nickname: users.nickname, status: users.status })
    .from(users)
    .where(inArray(users.id, ids));
}
