// 게시판 API 컨트롤러 (2026-12-17). HTTP 입출력만 다룬다.
import { Request, Response } from "express";
import * as boardService from "../services/board";

// GET /api/boards: 게시판 목록 (정렬 순서대로). 쓰기 권한(writeRole)을 함께 준다
export async function listBoards(_req: Request, res: Response): Promise<void> {
  res.json(await boardService.list());
}
