// 회원 업무 규칙: 본인 확인, 관리자 비밀번호 정책 (docs/10 2-6절, Q17 12자)
import { db } from "../db/client";
import * as User from "../models/User";
import { assertNotLastActiveAdmin } from "./adminGuard";
import { charCount } from "../schemas/common";
import { AppError } from "../utils/AppError";

export const ADMIN_MIN_PASSWORD_LENGTH = 12;

// 회원 정보 수정과 탈퇴는 본인만 할 수 있다
export function assertSelf(actorId: number, targetId: number): void {
  if (actorId !== targetId) {
    throw new AppError(403, "Only the account owner can perform this action", "NOT_SELF");
  }
}

// 관리자 계정의 비밀번호는 12자 이상 (정책 대상은 변경 시점의 역할 기준)
export async function assertPasswordPolicy(userId: number, password: string): Promise<void> {
  const state = await User.findStateById(userId);
  if (state?.role === "ADMIN" && charCount(password) < ADMIN_MIN_PASSWORD_LENGTH) {
    throw new AppError(
      400,
      `password must be ${ADMIN_MIN_PASSWORD_LENGTH} characters or more for administrators`,
      "ADMIN_PASSWORD_TOO_SHORT",
    );
  }
}

export async function updateSelf(
  id: number,
  input: { username?: string | null; email?: string | null; passwordHash?: string | null },
): Promise<User.SelfUser> {
  const updated = await User.updateSelf(id, input);
  if (!updated) throw new AppError(404, "User not found");
  return updated;
}

// 본인 탈퇴. 마지막 활성 관리자는 탈퇴할 수 없다 (409 LAST_ADMIN). 검사와 삭제는 한 트랜잭션이다.
export async function removeSelf(id: number): Promise<void> {
  const removed = await db.transaction(async (tx) => {
    await assertNotLastActiveAdmin(tx, id);
    return User.removeWithContentTx(tx, id);
  });
  if (!removed) throw new AppError(404, "User not found");
}
