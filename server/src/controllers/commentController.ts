import { Request, Response } from "express";
import * as Comment from "../models/Comment";
import * as Post from "../models/Post";

export async function createComment(req: Request, res: Response): Promise<void> {
  // 입력값은 라우트의 validateBody에서 검증됨
  const { postId, content } = req.body;
  if (!(await Post.findById(postId))) {
    res.status(404).json({ error: "Post not found" });
    return;
  }
  const newComment = await Comment.create({ postId, content });
  res.status(201).json(newComment);
}

// GET /api/comments?postId=1 → 특정 게시글의 댓글만 조회
export async function getComments(req: Request, res: Response): Promise<void> {
  const comments = await Comment.findAll(req.query.postId);
  res.json(comments);
}

export async function getCommentById(req: Request, res: Response): Promise<void> {
  const comment = await Comment.findById(req.params.commentId);
  if (!comment) {
    res.status(404).json({ error: "Comment not found" });
    return;
  }
  res.json(comment);
}

export async function updateComment(req: Request, res: Response): Promise<void> {
  // 입력값은 라우트의 validateBody에서 검증됨
  const { content } = req.body;
  const updatedComment = await Comment.update(req.params.commentId, { content });
  if (!updatedComment) {
    res.status(404).json({ error: "Comment not found" });
    return;
  }
  res.json(updatedComment);
}

export async function deleteComment(req: Request, res: Response): Promise<void> {
  const deleted = await Comment.remove(req.params.commentId);
  if (!deleted) {
    res.status(404).json({ error: "Comment not found" });
    return;
  }
  res.json({ message: "Comment deleted successfully" });
}
