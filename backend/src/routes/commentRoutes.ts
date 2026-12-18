import express from "express";
import * as commentController from "../controllers/commentController";
import asyncHandler from "../utils/asyncHandler";
import { requireActiveIfSignedIn } from "../middleware/auth";
import { guestCommentRateLimit } from "../middleware/guestWriteLimit";
import { validateBody, validatePagination } from "../middleware/validate";
import type { NextFunction, Request, Response } from "express";
import {
  createCommentBody,
  createCommentPresence,
  createGuestCommentBody,
  createGuestCommentPresence,
  deleteCommentBody,
  updateCommentPasswordBody,
  updateCommentPresence,
} from "../schemas/comment";

import { validateIdParam } from "../middleware/validate";

const router = express.Router();
router.param("commentId", validateIdParam);

// 로그인 상태면 회원 댓글 검증, 아니면 비회원 댓글 검증 (docs/10 3-11절)
const validateMemberCreate = validateBody(createCommentPresence, createCommentBody);
const validateGuestCreate = validateBody(createGuestCommentPresence, createGuestCommentBody);
function validateCreate(req: Request, res: Response, next: NextFunction): void {
  if (req.auth) validateMemberCreate(req, res, next);
  else validateGuestCreate(req, res, next);
}
// 비회원 도배 방지는 검증을 통과한 요청에만 적용한다 (댓글용 별도 카운터)
function guestRateLimitIfAnonymous(req: Request, res: Response, next: NextFunction): void {
  if (req.auth) next();
  else guestCommentRateLimit(req, res, next);
}

// POST /api/comments (로그인 회원 또는 비회원)
router.post(
  "/comments",
  requireActiveIfSignedIn,
  validateCreate,
  guestRateLimitIfAnonymous,
  asyncHandler(commentController.createComment),
);

// GET /api/comments (?postId=1)
router.get("/comments", validatePagination, asyncHandler(commentController.getComments));

// GET /api/comments/:commentId
router.get(
  "/comments/:commentId",
  asyncHandler(commentController.getCommentById),
);

// PUT /api/comments/:commentId (비회원 댓글은 password, 회원 댓글은 작성자 로그인)
router.put(
  "/comments/:commentId",
  requireActiveIfSignedIn,
  validateBody(updateCommentPresence, updateCommentPasswordBody),
  asyncHandler(commentController.updateComment),
);

// DELETE /api/comments/:commentId (비회원 댓글은 본문의 password, 회원 댓글은 작성자 로그인)
router.delete(
  "/comments/:commentId",
  requireActiveIfSignedIn,
  validateBody(deleteCommentBody),
  asyncHandler(commentController.deleteComment),
);

export default router;
