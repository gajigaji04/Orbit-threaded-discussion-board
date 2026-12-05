import { Request, Response } from "express";
import * as commentService from "../services/commentService";
import type { Pagination } from "../schemas/pagination";
import { actorOf } from "../middleware/auth";

// 입력값은 라우트의 validateBody / validatePagination에서 검증됨
export async function createComment(req: Request, res: Response): Promise<void> {
  const { postId, content, parentId } = req.body;
  const newComment = await commentService.create({ postId, content, parentId }, actorOf(req));
  res.status(201).json(newComment);
}

// GET /api/comments?postId=1&page=&limit= → 해당 게시글의 댓글 (삭제된 댓글 포함, 삭제 상태로 표시)
export async function getComments(req: Request, res: Response): Promise<void> {
  const page = res.locals.pagination as Pagination;
  const { items, total } = await commentService.list({ postId: req.query.postId, ...page });
  res.set("X-Total-Count", String(total));
  res.json(items);
}

export async function getCommentById(req: Request, res: Response): Promise<void> {
  res.json(await commentService.getById(req.params.commentId));
}

export async function updateComment(req: Request, res: Response): Promise<void> {
  const { content } = req.body;
  res.json(await commentService.update(req.params.commentId, { content }, actorOf(req)));
}

export async function deleteComment(req: Request, res: Response): Promise<void> {
  await commentService.remove(req.params.commentId, actorOf(req));
  res.json({ message: "Comment deleted successfully" });
}
