// 게시판 쓰기 권한 규칙 (2026-12-17). 서버 규칙(backend/src/services/board.ts)과 같다. 화면에서 숨기는 용도이며, 최종 판정은 서버가 한다.
import type { AccountStatus, Board, Role } from "../types";

export function canWriteBoard(
  board: Pick<Board, "writeRole">,
  user: { role: Role; status: AccountStatus } | null,
): boolean {
  if (board.writeRole === "ANY") return true;
  if (!user || user.status !== "ACTIVE") return false;
  if (board.writeRole === "MEMBER") return true;
  return user.role === "ADMIN";
}
