// 관리자 게시글·댓글 API 컨트롤러 (HTTP 입출력만).
import { Request, Response } from "express";
import { actorOf } from "../middleware/auth";
import * as adminContent from "../services/adminContent";
import { commentListQuery, postListQuery } from "../schemas/adminMember";
import type { Pagination } from "../schemas/pagination";
import { idParam, parseQuery } from "./adminParams";

// GET /api/admin/posts?status=ALL|ACTIVE|DELETED&q=&page=&limit=
export async function listPosts(req: Request, res: Response): Promise<void> {
  const q = parseQuery(postListQuery, req.query);
  const page = res.locals.pagination as Pagination;
  res.json(await adminContent.listPosts({ status: q.status ?? "ALL", q: q.q }, page));
}

// GET /api/admin/comments?postId=&status=&page=&limit=
export async function listComments(req: Request, res: Response): Promise<void> {
  const q = parseQuery(commentListQuery, req.query);
  const page = res.locals.pagination as Pagination;
  res.json(
    await adminContent.listComments(
      { postId: q.postId !== undefined ? Number(q.postId) : undefined, status: q.status ?? "ALL" },
      page,
    ),
  );
}

// POST /api/admin/posts/:id/delete (사유 필수)
export async function deletePost(req: Request, res: Response): Promise<void> {
  const id = idParam(req);
  await adminContent.deletePost(actorOf(req).userId, id, req.body.reason.trim());
  res.json({ id, isDeleted: true });
}

// POST /api/admin/comments/:id/delete (사유 필수)
export async function deleteComment(req: Request, res: Response): Promise<void> {
  const id = idParam(req);
  await adminContent.deleteComment(actorOf(req).userId, id, req.body.reason.trim());
  res.json({ id, isDeleted: true });
}
