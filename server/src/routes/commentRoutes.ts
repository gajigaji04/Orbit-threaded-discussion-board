import express from "express";
import * as commentController from "../controllers/commentController";
import asyncHandler from "../utils/asyncHandler";
import { requireActive, requireAuth } from "../middleware/auth";
import { validateBody, validatePagination } from "../middleware/validate";
import {
  createCommentBody,
  createCommentPresence,
  updateCommentBody,
  updateCommentPresence,
} from "../schemas/comment";

const router = express.Router();

// POST /api/comments
router.post(
  "/comments",
  requireAuth,
  requireActive,
  validateBody(createCommentPresence, createCommentBody),
  asyncHandler(commentController.createComment),
);

// GET /api/comments (?postId=1)
router.get("/comments", validatePagination, asyncHandler(commentController.getComments));

// GET /api/comments/:commentId
router.get(
  "/comments/:commentId",
  asyncHandler(commentController.getCommentById),
);

// PUT /api/comments/:commentId
router.put(
  "/comments/:commentId",
  requireAuth,
  requireActive,
  validateBody(updateCommentPresence, updateCommentBody),
  asyncHandler(commentController.updateComment),
);

// DELETE /api/comments/:commentId
router.delete(
  "/comments/:commentId",
  requireAuth,
  requireActive,
  asyncHandler(commentController.deleteComment),
);

export default router;
