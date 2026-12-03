import express from "express";
import * as postController from "../controllers/postController";
import asyncHandler from "../utils/asyncHandler";
import { validateBody, validatePagination } from "../middleware/validate";
import { createPostBody, createPostPresence, updatePostBody } from "../schemas/post";

const router = express.Router();

// POST /api/posts
router.post(
  "/posts",
  validateBody(createPostPresence, createPostBody),
  asyncHandler(postController.createPost),
);

// GET /api/posts
router.get("/posts", validatePagination, asyncHandler(postController.getPosts));

// GET /api/posts/:postId
router.get("/posts/:postId", asyncHandler(postController.getPostById));

// PUT /api/posts/:postId
router.put(
  "/posts/:postId",
  validateBody(updatePostBody),
  asyncHandler(postController.updatePost),
);

// DELETE /api/posts/:postId
router.delete("/posts/:postId", asyncHandler(postController.deletePost));

export default router;
