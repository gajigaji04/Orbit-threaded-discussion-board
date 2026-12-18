// 회원 업무 규칙: 본인 확인, 관리자 비밀번호 정책 (docs/10 2-6절, Q17 12자)
import { db } from "../db/client";
import * as User from "../models/User";
import { assertNotLastActiveAdmin } from "./adminGuard";
import { charCount } from "../schemas/common";
import { AppError } from "../utils/AppError";
import { blockLookupHmacs, currentBlockHmac } from "./identifierKey";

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

// 재가입 차단 검사 (docs/10 3-8절, 3-9절). 차단된 이메일 또는 아이디면 가입·변경을 거부한다.
// 응답은 일반 중복 오류와 같은 409로 통일해 차단 여부를 드러내지 않는다 (3-9절 확정).
export async function assertIdentifiersAllowed(input: {
  username?: string | null;
  email?: string | null;
}): Promise<void> {
  if (input.email) {
    if (await User.hasActiveIdentifierBlock(db, "EMAIL", await blockLookupHmacs(db, "EMAIL", input.email))) {
      throw new AppError(409, "Duplicate entry");
    }
  }
  if (input.username) {
    if (await User.hasActiveIdentifierBlock(db, "USERNAME", await blockLookupHmacs(db, "USERNAME", input.username))) {
      throw new AppError(409, "Duplicate entry");
    }
  }
}

export async function updateSelf(
  id: number,
  input: {
    username?: string | null;
    email?: string | null;
    passwordHash?: string | null;
    nickname?: string | null;
    bio?: string | null;
  },
): Promise<User.SelfUser> {
  await assertIdentifiersAllowed(input);
  // 빈 닉네임은 기본값(아이디)으로 되돌린다. 같은 요청에서 아이디를 바꾸면 새 아이디를 쓴다
  let nickname = input.nickname;
  if (nickname === "") {
    nickname = input.username ?? (await User.findSelfById(id))?.username ?? null;
  }
  const updated = await User.updateSelf(id, { ...input, nickname });
  if (!updated) throw new AppError(404, "User not found");
  return updated;
}

// 본인 탈퇴 (docs/10 3-8절, 확정 2026-12-05). 물리 삭제 대신 WITHDRAWN으로 바꾼다.
// - 정지 중인 계정은 탈퇴할 수 없다 (403 ACCOUNT_SUSPENDED)
// - 마지막 활성 관리자는 탈퇴할 수 없다 (409 LAST_ADMIN)
// - 이메일과 아이디를 30일 차단 기록으로 남기고, 대기 중 지명·갱신 요청을 취소한다
// 검사와 변경은 한 트랜잭션이다.
export async function removeSelf(id: number): Promise<void> {
  await db.transaction(async (tx) => {
    await assertNotLastActiveAdmin(tx, id);
    const row = await User.lockForWithdrawal(tx, id);
    if (!row) throw new AppError(404, "User not found");
    if (row.status === "SUSPENDED") {
      throw new AppError(403, "Account is suspended", "ACCOUNT_SUSPENDED");
    }
    if (row.status === "WITHDRAWN") {
      throw new AppError(403, "Account is withdrawn", "ACCOUNT_WITHDRAWN");
    }
    // 새 기록은 현재 방식(콜레이션 가중치) 해시만 쓴다
    if (row.email) await User.upsertIdentifierBlock(tx, "EMAIL", await currentBlockHmac(tx, "EMAIL", row.email));
    if (row.username)
      await User.upsertIdentifierBlock(tx, "USERNAME", await currentBlockHmac(tx, "USERNAME", row.username));
    await User.cancelPendingRequestsOf(tx, id);
    await User.markWithdrawn(tx, id);
  });
}
