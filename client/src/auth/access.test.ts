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

// 정지·탈퇴 계정의 세션은 상태 변경 때 무효화되므로 정상 흐름에서는 나오지 않는다.
// 남아 있는 경우에도 안내 화면 없이 로그인 화면(anonymous)으로 보낸다 (세션 무효화 정책은 그대로 둔다).
test("정지·탈퇴 상태의 세션은 로그인 안 됨으로 본다 (방어 경로)", () => {
  expect(adminAccess(session({ role: "ADMIN", status: "WITHDRAWN" })).kind).toBe("anonymous");
  expect(adminAccess(session({ role: "ADMIN", status: "SUSPENDED" })).kind).toBe("anonymous");
  expect(adminAccess(session({ role: "USER", status: "SUSPENDED" })).kind).toBe("anonymous");
});
