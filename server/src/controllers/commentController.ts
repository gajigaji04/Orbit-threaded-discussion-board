import { Request, Response } from "express";
import * as commentService from "../services/commentService";
import type { Pagination } from "../schemas/pagination";
import { actorOf, optionalActorOf } from "../middleware/auth";
import { guestIpHmac } from "../utils/identifier";
import { maskIp } from "../utils/ipMask";

// 입력값은 라우트의 validateBody / validatePagination에서 검증됨
// 로그인 상태면 회원 댓글, 아니면 비회원 댓글 (docs/10 3-11절)
export async function createComment(req: Request, res: Response): Promise<void> {
  if (req.auth) {
    const { postId, content, parentId } = req.body;
    res.status(201).json(await commentService.create({ postId, content, parentId }, actorOf(req)));
    return;
  }
  const { postId, content, parentId, nickname, password } = req.body;
  const ip = req.ip ?? "";
  const created = await commentService.createGuest(
    { postId, content, parentId, nickname, password },
    { hmac: guestIpHmac(ip), masked: maskIp(ip) },
  );
  res.status(201).json(created);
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

// 비회원 댓글은 본문의 password로, 회원 댓글은 로그인 세션으로 판정한다
export async function updateComment(req: Request, res: Response): Promise<void> {
  const { content, password } = req.body;
  res.json(await commentService.update(req.params.commentId, { content }, optionalActorOf(req), password));
}

export async function deleteComment(req: Request, res: Response): Promise<void> {
  await commentService.remove(req.params.commentId, optionalActorOf(req), req.body?.password);
  res.json({ message: "Comment deleted successfully" });
}
