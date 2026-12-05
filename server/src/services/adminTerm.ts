// 관리자 임기 업무 규칙 (docs/10 2-9절): 임기 자동 정리, 권한 부여·해제 공통 함수.
// 권한 부여와 해제는 모두 감사 로그와 같은 트랜잭션에서 한다 (docs/10 7-4절).
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { db } from "../db/client";
import { users } from "../db/schema";
import * as AdminRequest from "../models/AdminRequest";
import type { RequestRow } from "../models/AdminRequest";
import * as Log from "../models/AdminActionLog";
import type { LogActor, LogInput } from "../models/AdminActionLog";
import * as User from "../models/User";
import type { Tx } from "../models/User";
import { assertNotLastActiveAdmin } from "./adminGuard";

// 요청의 기한 경과를 기록할 때 쓰는 로그 (행위자는 SYSTEM)
export function expiryLog(r: Pick<RequestRow, "type" | "targetUserId">): LogInput {
  if (r.type === "NOMINATION") {
    return {
      actor: { type: "SYSTEM" },
      action: "ADMIN_NOMINATION_EXPIRE",
      targetType: "USER",
      targetId: r.targetUserId,
      reason: "지명 수락 기한 경과 자동 만료",
    };
  }
  return {
    actor: { type: "SYSTEM" },
    action: "ADMIN_TERM_EXPIRE",
    targetType: "USER",
    targetId: r.targetUserId,
    reason: "갱신 요청 기한 경과 자동 만료",
  };
}

// 임기 자동 정리 (docs/10 2-9-5절). 별도 트랜잭션으로 실행하며 여러 번 실행해도 결과가 같다.
// 1) 임기가 끝난 관리자를 USER로 내리고 세션을 무효화한다. 마지막 관리자 보호는 적용하지 않는다 (2-9-7절).
// 2) 기한이 지난 PENDING 요청을 EXPIRED로 바꾼다.
// 잠금 순서는 "회원 행 → 요청 행"이다 (2-9-8절).
export async function settleExpired(): Promise<void> {
  await db.transaction(async (tx) => {
    const expired = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "ADMIN"), lte(users.adminExpiresAt, sql`NOW()`)))
      .orderBy(asc(users.id))
      .for("update");
    for (const { id } of expired) {
      await User.revokeAdminRole(tx, id);
      await Log.insert(tx, {
        actor: { type: "SYSTEM" },
        action: "ADMIN_TERM_EXPIRE",
        targetType: "USER",
        targetId: id,
        reason: "임기 만료 자동 강등",
      });
    }
    const pending = await AdminRequest.lockExpiredPending(tx);
    for (const r of pending) {
      await AdminRequest.setStatusIfPending(tx, r.id, "EXPIRED", null);
      await Log.insert(tx, expiryLog(r));
    }
  });
}

// 관리자 권한 부여 (임기 6개월). 호출 측이 트랜잭션을 열고 대상 행을 잠근 뒤 불러야 한다.
export async function grantAdminRole(
  tx: Tx,
  input: { userId: number; actor: LogActor; action: string; reason: string },
): Promise<void> {
  await User.grantAdminTerm(tx, input.userId);
  await Log.insert(tx, {
    actor: input.actor,
    action: input.action,
    targetType: "USER",
    targetId: input.userId,
    reason: input.reason,
  });
}

// 관리자 권한 해제. guard가 true면 마지막 활성 관리자 보호를 적용한다 (강등·정지·탈퇴용).
// 임기 만료 정리는 guard 없이 settleExpired가 직접 처리한다.
// 잠금 순서 (docs/10 2-9-8): guard가 true면 관리자 전체 + 대상을 id 순으로 잠근 뒤 개수를 센다.
export async function revokeAdmin(
  tx: Tx,
  input: { userId: number; actor: LogActor; action: string; reason: string; guard: boolean },
): Promise<void> {
  if (input.guard) {
    // 모든 관리자 행과 대상 행을 같은 순서로 잠근 뒤 개수를 센다
    await User.lockUsersForUpdate(tx, [input.userId], true);
    await assertNotLastActiveAdmin(tx, input.userId);
  }
  await User.revokeAdminRole(tx, input.userId);
  await Log.insert(tx, {
    actor: input.actor,
    action: input.action,
    targetType: "USER",
    targetId: input.userId,
    reason: input.reason,
  });
}
