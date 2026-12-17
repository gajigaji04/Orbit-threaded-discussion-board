// 게시판 라우트 (2026-12-17). 목록은 누구나 본다. 만들기는 회원과 비회원 모두 가능하며, 비회원은 글쓰기와 같은 도배 제한을 받는다.
import express from "express";
import type { NextFunction, Request, Response } from "express";
import * as boardController from "../controllers/boardController";
import asyncHandler from "../utils/asyncHandler";
import { requireActiveIfSignedIn } from "../middleware/auth";
import { guestWriteRateLimit } from "../middleware/guestWriteLimit";
import { validateBody } from "../middleware/validate";
import { createBoardBody, createBoardPresence } from "../schemas/board";

const router = express.Router();

// 비회원 도배 방지는 검증을 통과한 요청에만 적용한다 (글쓰기와 같은 규칙)
function guestRateLimitIfAnonymous(req: Request, res: Response, next: NextFunction): void {
  if (req.auth) next();
  else guestWriteRateLimit(req, res, next);
}

// GET /api/boards
router.get("/boards", asyncHandler(boardController.listBoards));

// POST /api/boards
router.post(
  "/boards",
  requireActiveIfSignedIn,
  validateBody(createBoardPresence, createBoardBody),
  guestRateLimitIfAnonymous,
  asyncHandler(boardController.createBoard),
);

export default router;
