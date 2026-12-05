import express from "express";
import * as postController from "../controllers/postController";
import asyncHandler from "../utils/asyncHandler";
import { requireActive, requireAuth } from "../middleware/auth";
import { validateAuthorFilter, validateBody, validatePagination } from "../middleware/validate";
import { createPostBody, createPostPresence, updatePostBody } from "../schemas/post";

const router = express.Router();

// POST /api/posts
router.post(
  "/posts",
  requireAuth,
  requireActive,
  validateBody(createPostPresence, createPostBody),
  asyncHandler(postController.createPost),
);

// GET /api/posts
router.get("/posts", validatePagination, validateAuthorFilter, asyncHandler(postController.getPosts));

// GET /api/posts/:postId
router.get("/posts/:postId", asyncHandler(postController.getPostById));

// PUT /api/posts/:postId
router.put(
  "/posts/:postId",
  requireAuth,
  requireActive,
  validateBody(updatePostBody),
  asyncHandler(postController.updatePost),
);

// DELETE /api/posts/:postId
router.delete(
  "/posts/:postId",
  requireAuth,
  requireActive,
  asyncHandler(postController.deletePost),
);

export default router;
