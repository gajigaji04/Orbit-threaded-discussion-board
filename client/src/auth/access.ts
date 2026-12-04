// 관리자 화면 접근 판정. 역할·상태·임기는 서버 응답을 그대로 본다 (화면에서 임기를 다시 계산하지 않는다, docs/10 2-4절).
import type { AuthSession } from "../types";

export type AdminAccess =
  | { kind: "checking" }
  | { kind: "anonymous" }
  | { kind: "withdrawn" }
  | { kind: "suspended"; session: AuthSession }
  | { kind: "nominee"; session: AuthSession }
  | { kind: "admin"; session: AuthSession };

// session: undefined는 확인 중, null은 로그인 안 됨
export function adminAccess(session: AuthSession | null | undefined): AdminAccess {
  if (session === undefined) return { kind: "checking" };
  if (session === null) return { kind: "anonymous" };
  const { user } = session;
  if (user.status === "WITHDRAWN") return { kind: "withdrawn" };
  if (user.status !== "ACTIVE") return { kind: "suspended", session };
  if (user.role !== "ADMIN") return { kind: "nominee", session };
  return { kind: "admin", session };
}
