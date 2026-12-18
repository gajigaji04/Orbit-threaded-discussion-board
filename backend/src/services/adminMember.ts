// 관리자 회원 관리 업무 규칙: 정지, 수동 해제, 강등 (docs/10 3-2~3-4절, 2-7·2-8절).
// 규칙:
// - 본인 대상은 403 SELF_TARGET_FORBIDDEN. 관리자끼리 정지는 허용하되 마지막 관리자는 보호한다 (Q3).
// - 대상 변경, 세션 무효화, 감사 로그는 같은 트랜잭션에서 한다.
// - 잠금 순서 (docs/10 2-9-8): 관리자 행 전체 + 대상을 id 순으로 잠근 뒤 판정한다.
import { sql } from "drizzle-orm";
import { db } from "../db/client";
import { users } from "../db/schema";
import * as Log from "../models/AdminActionLog";
import * as AdminMember from "../models/AdminMember";
import * as User from "../models/User";
import { AppError } from "../utils/AppError";
import { assertNotLastActiveAdmin } from "./adminGuard";
import { revokeAdmin, settleExpired } from "./adminTerm";

const DURATION_DAYS: Record<"1D" | "7D" | "30D", number> = { "1D": 1, "7D": 7, "30D": 30 };

export type SuspendInput =
  | { reason: string; duration: "1D" | "7D" | "30D" | "INDEFINITE"; until?: undefined }
  | { reason: string; until: string; duration?: undefined };

function assertNotSelf(actorId: number, targetId: number): void {
  if (actorId === targetId)
    throw new AppError(403, "Administrators cannot change their own account here", "SELF_TARGET_FORBIDDEN");
}

export function listMembers(
  filter: AdminMember.MemberFilter,
  page: { limit: number; offset: number },
): Promise<{ items: Awaited<ReturnType<typeof AdminMember.findPage>>; total: number }> {
  return Promise.all([AdminMember.findPage(filter, page), AdminMember.countMatching(filter)]).then(
    ([items, total]) => ({
      items,
      total,
    }),
  );
}

export async function getDetail(id: number) {
  const row = await AdminMember.findDetail(id);
  if (!row) throw new AppError(404, "User not found");
  return row;
}

export function candidates(q: string | undefined, limit: number) {
  return AdminMember.searchCandidates(q, limit);
}

// 정지: 기간제(프리셋) 또는 종료일 지정, 무기한은 NULL. 이미 정지면 409 ALREADY_SUSPENDED.
export async function suspend(actorId: number, targetId: number, input: SuspendInput): Promise<void> {
  assertNotSelf(actorId, targetId);
  await settleExpired();
  await db.transaction(async (tx) => {
    await User.lockUsersForUpdate(tx, [targetId], true);
    const state = await User.findTermState(tx, targetId);
    if (!state) throw new AppError(404, "User not found");
    if (state.status === "WITHDRAWN")
      throw new AppError(409, "Withdrawn accounts cannot be suspended", "TARGET_NOT_ELIGIBLE");
    if (state.status === "SUSPENDED") throw new AppError(409, "User is already suspended", "ALREADY_SUSPENDED");
    if (state.role === "ADMIN") await assertNotLastActiveAdmin(tx, targetId);

    let until: ReturnType<typeof sql> | null = null;
    if (input.duration) {
      if (input.duration !== "INDEFINITE") {
        const days = DURATION_DAYS[input.duration];
        until = sql`DATE_ADD(NOW(), INTERVAL ${days} DAY)`;
      }
    } else {
      // 종료일은 DB 시각 기준으로 미래여야 한다 (서버 시각대 차이를 피한다)
      const [row] = (await tx.execute(sql`SELECT (${input.until} > NOW()) AS ok`)) as unknown as [
        { ok: number }[],
        unknown,
      ];
      if (!row[0] || Number(row[0].ok) !== 1) throw new AppError(400, "until must be in the future", "INVALID_UNTIL");
      until = sql`${input.until}`;
    }

    await tx
      .update(users)
      .set({
        status: "SUSPENDED",
        suspendedAt: sql`NOW()`,
        suspendedUntil: until,
        suspendReason: input.reason,
        suspendedBy: actorId,
      })
      .where(sql`${users.id} = ${targetId}`);
    await User.invalidateSessions(tx, targetId);
    await Log.insert(tx, {
      actor: { type: "USER", adminUserId: actorId },
      action: "USER_SUSPEND",
      targetType: "USER",
      targetId,
      reason: input.reason,
    });
  });
}

// 수동 해제 (사유 필수). 정지 기간이 이미 지나 자동 해제된 회원도 해제할 대상이 아니다.
export async function unsuspend(actorId: number, targetId: number, reason: string): Promise<void> {
  assertNotSelf(actorId, targetId);
  await settleExpired();
  await db.transaction(async (tx) => {
    await User.lockUsersForUpdate(tx, [targetId], false);
    const state = await User.findTermState(tx, targetId);
    if (!state) throw new AppError(404, "User not found");
    if (state.status !== "SUSPENDED") throw new AppError(409, "User is not suspended", "NOT_SUSPENDED");
    await User.clearSuspension(tx, targetId);
    await Log.insert(tx, {
      actor: { type: "USER", adminUserId: actorId },
      action: "USER_UNSUSPEND",
      targetType: "USER",
      targetId,
      reason,
    });
  });
}

// 강등: 대상이 유효 관리자일 때만. 마지막 관리자 보호 적용 (2-7절, 4B-2 guard 재사용).
export async function demote(actorId: number, targetId: number, reason: string): Promise<void> {
  assertNotSelf(actorId, targetId);
  await settleExpired();
  await db.transaction(async (tx) => {
    await User.lockUsersForUpdate(tx, [targetId], true);
    const state = await User.findTermState(tx, targetId);
    if (!state) throw new AppError(404, "User not found");
    if (state.role !== "ADMIN") throw new AppError(409, "Target is not an active administrator", "TARGET_NOT_ADMIN");
    await revokeAdmin(tx, {
      userId: targetId,
      actor: { type: "USER", adminUserId: actorId },
      action: "ADMIN_DEMOTE",
      reason,
      guard: true,
    });
  });
}
