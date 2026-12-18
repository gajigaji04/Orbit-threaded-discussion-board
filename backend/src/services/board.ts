// 게시판 업무 규칙 (2026-12-17). 쓰기 권한 (ANY 비회원 포함, MEMBER 활성 회원, ADMIN 관리자).
import * as Board from "../models/Board";
import { AppError } from "../utils/AppError";
import type { Actor } from "./ownership";

export type BoardView = { id: number; slug: string; name: string; description: string | null; writeRole: string };

export const DEFAULT_BOARD_ID = 1;

export async function list(): Promise<BoardView[]> {
  const rows = await Board.listAll();
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    writeRole: r.writeRole,
  }));
}

// 글을 쓸 게시판을 확인한다. actor가 null이면 비회원이다.
// 없는 게시판은 404, 권한이 없으면 403 BOARD_WRITE_FORBIDDEN (비회원이 회원 전용 게시판에 쓰면 401 AUTH_REQUIRED)
export async function assertCanWrite(boardId: number, actor: Actor | null): Promise<void> {
  const board = await Board.findById(boardId);
  if (!board) throw new AppError(404, "Board not found", "BOARD_NOT_FOUND");
  if (board.writeRole === "ANY") return;
  if (!actor) {
    throw new AppError(401, "Authentication required", "AUTH_REQUIRED");
  }
  if (board.writeRole === "ADMIN" && actor.role !== "ADMIN") {
    throw new AppError(403, "Only administrators can write to this board", "BOARD_WRITE_FORBIDDEN");
  }
}
