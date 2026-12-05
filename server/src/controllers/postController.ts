import { Request, Response } from "express";
import * as postService from "../services/postService";
import type { Pagination } from "../schemas/pagination";
import { actorOf } from "../middleware/auth";

// 입력값은 라우트의 validateBody / validatePagination에서 검증됨
export async function createPost(req: Request, res: Response): Promise<void> {
  const { title, content } = req.body;
  const newPost = await postService.create({ title, content }, actorOf(req));
  res.status(201).json(newPost);
}

// GET /api/posts?page=&limit=&authorId= : 삭제되지 않은 글만, 전체 건수는 X-Total-Count 헤더
export async function getPosts(_req: Request, res: Response): Promise<void> {
  const page = res.locals.pagination as Pagination;
  const authorId = res.locals.authorId as number | undefined;
  const { items, total } = await postService.list(page, { authorId });
  res.set("X-Total-Count", String(total));
  res.json(items);
}

export async function getPostById(req: Request, res: Response): Promise<void> {
  res.json(await postService.getById(req.params.postId));
}

export async function updatePost(req: Request, res: Response): Promise<void> {
  const { title, content } = req.body;
  res.json(await postService.update(req.params.postId, { title, content }, actorOf(req)));
}

export async function deletePost(req: Request, res: Response): Promise<void> {
  await postService.remove(req.params.postId, actorOf(req));
  res.json({ message: "Post deleted successfully" });
}
