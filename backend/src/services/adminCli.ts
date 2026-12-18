// 운영자 CLI 복구·최초 생성 업무 규칙 (docs/10 2-2절, 2-9-7-1절, E2~E4 확정).
// 실행 조건:
// - 활성 관리자(유효 기준)가 0명일 때만 허용한다 (E3). 1명 이상이면 지명 절차를 쓴다.
// - 대상이 존재해야 한다. ACTIVE는 일반 복구, SUSPENDED는 --unsuspend가 있을 때만, WITHDRAWN은 복구 불가 (E4).
// - 비밀번호는 passwordHash가 있을 때만 바꾼다 (--set-password, E2).
// - 상태 변경과 감사 로그는 같은 트랜잭션에서 한다.
import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { users } from "../db/schema";
import * as Log from "../models/AdminActionLog";
import * as User from "../models/User";
import { AppError } from "../utils/AppError";

export type CliGrantInput = {
  email: string;
  reason: string;
  unsuspend: boolean;
  passwordHash: string | null;
};

// 잠금 순서 (docs/10 2-9-8): 관리자 행 → 활성 관리자 스캔(users 전체, PK 순) → 대상 행.
// 스캔이 모든 회원 행을 PK 순서로 잠그므로, 지명 경로(지명자·대상 id 순)와 교착하지 않는다.
export async function cliGrant(input: CliGrantInput): Promise<number> {
  return db.transaction(async (tx) => {
    // 모든 관리자 행을 잠근 뒤 활성 관리자 수를 센다 (동시에 다른 CLI나 지명이 끼어들 수 없다)
    await User.lockUsersForUpdate(tx, [], true);
    const active = await User.lockActiveAdminIds(tx);
    if (active.length > 0) {
      throw new AppError(
        409,
        "An active administrator exists. Use nomination instead of CLI recovery",
        "CLI_NOT_ALLOWED",
      );
    }

    const [found] = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
    if (!found) throw new AppError(404, "User not found");
    await User.lockUsersForUpdate(tx, [found.id], false);

    const state = await User.findTermState(tx, found.id);
    if (!state) throw new AppError(404, "User not found");
    if (state.status === "WITHDRAWN") {
      throw new AppError(409, "Withdrawn accounts cannot be restored by CLI", "CLI_NOT_ALLOWED");
    }
    if (state.status === "SUSPENDED" && !input.unsuspend) {
      throw new AppError(409, "Account is suspended. Use --unsuspend to release it", "CLI_NOT_ALLOWED");
    }
    if (state.status === "ACTIVE" && input.unsuspend) {
      throw new AppError(409, "Account is not suspended. Remove --unsuspend", "CLI_NOT_ALLOWED");
    }

    if (input.unsuspend) {
      await User.clearSuspension(tx, found.id);
      await Log.insert(tx, {
        actor: { type: "CLI" },
        action: "USER_UNSUSPEND",
        targetType: "USER",
        targetId: found.id,
        reason: input.reason,
      });
    }
    await User.grantAdminTerm(tx, found.id);
    await User.invalidateSessions(tx, found.id);
    if (input.passwordHash) {
      await User.setPasswordHash(tx, found.id, input.passwordHash);
    }
    await Log.insert(tx, {
      actor: { type: "CLI" },
      action: "ADMIN_CLI_GRANT",
      targetType: "USER",
      targetId: found.id,
      reason: input.reason,
    });
    return found.id;
  });
}
