// 작성자 권한 규칙 (docs/10 2-3절, 4A 결정)
// - 작성자가 있는 글·댓글: 작성자 본인만 수정·삭제
// - 작성자 정보가 없는 기존 데이터(user_id NULL): 관리자만 수정·삭제
import { AppError } from "../utils/AppError";

export type Actor = { userId: number; role: "USER" | "ADMIN" };

export function assertCanModify(ownerId: number | null, actor: Actor): void {
  if (ownerId === null) {
    if (actor.role !== "ADMIN") {
      throw new AppError(403, "Only an administrator can modify content without an author", "NOT_AUTHOR");
    }
    return;
  }
  if (ownerId !== actor.userId) {
    throw new AppError(403, "Only the author can modify this content", "NOT_AUTHOR");
  }
}
