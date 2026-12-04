import { adminAccess } from "./access";
import type { AuthSession } from "../types";

function session(overrides: Partial<AuthSession["user"]> = {}): AuthSession {
  return {
    user: { id: 1, username: "kim", email: "kim@example.com", role: "USER", status: "ACTIVE", ...overrides },
    csrfToken: "csrf",
    adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
  };
}

test("확인 중·로그인 안 됨을 구분한다", () => {
  expect(adminAccess(undefined).kind).toBe("checking");
  expect(adminAccess(null).kind).toBe("anonymous");
});

test("역할이 ADMIN이고 정상 상태면 관리자다", () => {
  expect(adminAccess(session({ role: "ADMIN" })).kind).toBe("admin");
});

test("역할이 USER면 지명 대상 화면을 보여 준다", () => {
  expect(adminAccess(session({ role: "USER" })).kind).toBe("nominee");
});

test("탈퇴와 정지 상태는 관리자 여부와 상관없이 접근을 막는다", () => {
  expect(adminAccess(session({ role: "ADMIN", status: "WITHDRAWN" })).kind).toBe("withdrawn");
  expect(adminAccess(session({ role: "ADMIN", status: "SUSPENDED" })).kind).toBe("suspended");
});
