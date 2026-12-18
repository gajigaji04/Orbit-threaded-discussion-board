import { Request, Response } from "express";
import * as postService from "../services/postService";
import type { Pagination } from "../schemas/pagination";
import type { PostSort } from "../models/Post";
import { actorOf, optionalActorOf } from "../middleware/auth";
import { guestIpHmac } from "../utils/identifier";
import { maskIp } from "../utils/ipMask";
import { AppError } from "../utils/AppError";

// GET /api/posts?boardId= 의 값 검사 (양의 정수). 없으면 모든 게시판
function parseBoardIdQuery(raw: unknown): number | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) throw new AppError(400, "boardId must be a positive integer");
  return Number(raw);
}

// 입력값은 라우트의 validateBody / validatePagination에서 검증됨
// 로그인 상태면 회원 글, 아니면 비회원 글로 저장한다 (docs/10 3-10절)
export async function createPost(req: Request, res: Response): Promise<void> {
  if (req.auth) {
    const { title, content, boardId } = req.body;
    const newPost = await postService.create({ title, content, boardId }, actorOf(req));
    res.status(201).json(newPost);
    return;
  }
  const { title, content, password, nickname, boardId } = req.body;
  const newPost = await postService.createGuest(
    { title, content, password, nickname, boardId },
    { hmac: guestIpHmac(req.ip ?? ""), masked: maskIp(req.ip ?? "") },
  );
  res.status(201).json(newPost);
}

// POST·DELETE /api/posts/:postId/like: 회원만 (라우트에서 requireAuth·requireActive). 같은 요청은 같은 결과를 준다
export async function likePost(req: Request, res: Response): Promise<void> {
  res.json(await postService.like(req.params.postId, actorOf(req)));
}

export async function unlikePost(req: Request, res: Response): Promise<void> {
  res.json(await postService.unlike(req.params.postId, actorOf(req)));
}

// GET /api/posts?page=&limit=&authorId=&sort=&q= : 삭제되지 않은 글만, 전체 건수는 X-Total-Count 헤더
export async function getPosts(req: Request, res: Response): Promise<void> {
  const page = res.locals.pagination as Pagination;
  const authorId = res.locals.authorId as number | undefined;
  const sort = (res.locals.sort as PostSort | undefined) ?? "latest";
  const q = res.locals.q as string | undefined;
  const boardId = parseBoardIdQuery(req.query.boardId);
  const { items, total } = await postService.list(page, { authorId, sort, q, boardId }, optionalActorOf(req));
  res.set("X-Total-Count", String(total));
  res.json(items);
}

export async function getPostById(req: Request, res: Response): Promise<void> {
  res.json(await postService.getById(req.params.postId, optionalActorOf(req)));
}

// 비회원 글은 본문의 password로, 회원 글은 로그인 세션으로 판정한다
export async function updatePost(req: Request, res: Response): Promise<void> {
  const { title, content, password } = req.body;
  res.json(await postService.update(req.params.postId, { title, content }, optionalActorOf(req), password));
}

export async function deletePost(req: Request, res: Response): Promise<void> {
  await postService.remove(req.params.postId, optionalActorOf(req), req.body?.password);
  res.json({ message: "Post deleted successfully" });
}
