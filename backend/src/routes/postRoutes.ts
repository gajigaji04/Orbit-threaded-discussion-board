import express from "express";
import * as postController from "../controllers/postController";
import asyncHandler from "../utils/asyncHandler";
import { requireActive, requireActiveIfSignedIn, requireAuth } from "../middleware/auth";
import { guestWriteRateLimit } from "../middleware/guestWriteLimit";
import {
  validateAuthorFilter,
  validateBody,
  validatePagination,
  validatePostSearch,
  validatePostSort,
} from "../middleware/validate";
import {
  createGuestPostBody,
  createGuestPostPresence,
  createPostBody,
  createPostPresence,
  deletePostBody,
  updatePostBody,
  updatePostPasswordBody,
} from "../schemas/post";
import type { NextFunction, Request, Response } from "express";

import { validateIdParam } from "../middleware/validate";

const router = express.Router();
router.param("postId", validateIdParam);

// 로그인 상태면 회원 글 검증, 아니면 비회원 글 검증 (docs/10 3-10절)
const validateMemberCreate = validateBody(createPostPresence, createPostBody);
const validateGuestCreate = validateBody(createGuestPostPresence, createGuestPostBody);
function validateCreate(req: Request, res: Response, next: NextFunction): void {
  if (req.auth) validateMemberCreate(req, res, next);
  else validateGuestCreate(req, res, next);
}
// 비회원 도배 방지는 검증을 통과한 요청에만 적용한다
function guestRateLimitIfAnonymous(req: Request, res: Response, next: NextFunction): void {
  if (req.auth) next();
  else guestWriteRateLimit(req, res, next);
}

// POST /api/posts (로그인 회원 또는 비회원)
router.post(
  "/posts",
  requireActiveIfSignedIn,
  validateCreate,
  guestRateLimitIfAnonymous,
  asyncHandler(postController.createPost),
);

// GET /api/posts
router.get(
  "/posts",
  validatePagination,
  validateAuthorFilter,
  validatePostSort,
  validatePostSearch,
  asyncHandler(postController.getPosts),
);

// GET /api/posts/:postId
router.get("/posts/:postId", asyncHandler(postController.getPostById));

// POST·DELETE /api/posts/:postId/like: 회원만. 정지·탈퇴 회원은 추가와 취소 모두 막는다 (docs/10 3-5절)
router.post("/posts/:postId/like", requireAuth, requireActive, asyncHandler(postController.likePost));
router.delete("/posts/:postId/like", requireAuth, requireActive, asyncHandler(postController.unlikePost));

// PUT /api/posts/:postId (비회원 글은 password, 회원 글은 작성자 로그인)
router.put(
  "/posts/:postId",
  requireActiveIfSignedIn,
  validateBody(updatePostBody, updatePostPasswordBody),
  asyncHandler(postController.updatePost),
);

// DELETE /api/posts/:postId (비회원 글은 본문의 password, 회원 글은 작성자 로그인)
router.delete(
  "/posts/:postId",
  requireActiveIfSignedIn,
  validateBody(deletePostBody),
  asyncHandler(postController.deletePost),
);

export default router;
