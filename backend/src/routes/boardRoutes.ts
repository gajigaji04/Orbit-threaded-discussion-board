// 게시판 라우트 (2026-12-17). 목록은 누구나 본다.
import express from "express";
import * as boardController from "../controllers/boardController";
import asyncHandler from "../utils/asyncHandler";

const router = express.Router();

// GET /api/boards
router.get("/boards", asyncHandler(boardController.listBoards));

export default router;
