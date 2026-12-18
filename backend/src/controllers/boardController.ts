// 게시판 API 컨트롤러 (2026-12-17). HTTP 입출력만 다룬다.
import { Request, Response } from "express";
import { actorOf, optionalActorOf } from "../middleware/auth";
import * as boardService from "../services/board";
import * as boardCreate from "../services/boardCreate";
import { guestIpHmac } from "../utils/identifier";
import { maskIp } from "../utils/ipMask";

// GET /api/boards: 게시판 목록 (정렬 순서대로). 쓰기 권한(writeRole)을 함께 준다
export async function listBoards(_req: Request, res: Response): Promise<void> {
  res.json(await boardService.list());
}

// POST /api/boards: 회원은 세션으로, 비회원은 IP 값으로 만든다 (2026-12-17)
export async function createBoard(req: Request, res: Response): Promise<void> {
  const { name, description, nickname } = req.body;
  const actor = optionalActorOf(req);
  const created = actor
    ? await boardCreate.createByMember(actorOf(req), { name, description })
    : await boardCreate.createByGuest(
        { name, description, nickname },
        { hmac: guestIpHmac(req.ip ?? ""), masked: maskIp(req.ip ?? "") },
      );
  res.status(201).json(created);
}
