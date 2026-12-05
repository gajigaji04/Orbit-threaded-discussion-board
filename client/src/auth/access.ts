// 관리자 화면 접근 판정. 역할·상태·임기는 서버 응답을 그대로 본다 (화면에서 임기를 다시 계산하지 않는다, docs/10 2-4절).
import type { AuthSession } from "../types";

export type AdminAccess =
  | { kind: "checking" }
  | { kind: "anonymous" }
  | { kind: "nominee"; session: AuthSession }
  | { kind: "admin"; session: AuthSession };

// session: undefined는 확인 중, null은 로그인 안 됨
export function adminAccess(session: AuthSession | null | undefined): AdminAccess {
  if (session === undefined) return { kind: "checking" };
  // 정지·탈퇴 계정은 상태가 바뀔 때 세션이 무효화되므로(User.invalidateSessions) 정상 흐름에서는 여기까지 오지 않는다.
  // 그래도 세션이 남아 있다면 안내 화면 없이 로그인 화면으로 보낸다. 정지 사유 안내는 별도 설계 후에 다룬다.
  if (session === null || session.user.status !== "ACTIVE") return { kind: "anonymous" };
  if (session.user.role !== "ADMIN") return { kind: "nominee", session };
  return { kind: "admin", session };
}
