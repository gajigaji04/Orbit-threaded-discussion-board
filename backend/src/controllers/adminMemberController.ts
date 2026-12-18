// 관리자 회원 API 컨트롤러 (HTTP 입출력만). 업무 규칙은 services/adminMember.ts에 있다.
import { Request, Response } from "express";
import { actorOf } from "../middleware/auth";
import * as adminMember from "../services/adminMember";
import { candidateQuery, memberListQuery } from "../schemas/adminMember";
import type { Pagination } from "../schemas/pagination";
import { idParam, parseQuery } from "./adminParams";

// GET /api/admin/users?status=&role=&q=&page=&limit= (목록에는 이메일 없음)
export async function listMembers(req: Request, res: Response): Promise<void> {
  const q = parseQuery(memberListQuery, req.query);
  const page = res.locals.pagination as Pagination;
  res.json(await adminMember.listMembers({ status: q.status, role: q.role, q: q.q }, page));
}

// GET /api/admin/users/:id (상세: 이메일 포함, 관리자 권한 확인 후)
export async function getMember(req: Request, res: Response): Promise<void> {
  res.json(await adminMember.getDetail(idParam(req)));
}

// POST /api/admin/users/:id/suspend
export async function suspend(req: Request, res: Response): Promise<void> {
  const id = idParam(req);
  const { reason, duration, until } = req.body;
  await adminMember.suspend(actorOf(req).userId, id, {
    reason: reason.trim(),
    duration,
    until,
  } as adminMember.SuspendInput);
  res.json(await adminMember.getDetail(id));
}

// POST /api/admin/users/:id/unsuspend
export async function unsuspend(req: Request, res: Response): Promise<void> {
  const id = idParam(req);
  await adminMember.unsuspend(actorOf(req).userId, id, req.body.reason.trim());
  res.json(await adminMember.getDetail(id));
}

// POST /api/admin/users/:id/demote
export async function demote(req: Request, res: Response): Promise<void> {
  const id = idParam(req);
  await adminMember.demote(actorOf(req).userId, id, req.body.reason.trim());
  res.json(await adminMember.getDetail(id));
}

// GET /api/admin/nomination-candidates?q= (활성 일반 회원, 최대 20명)
export async function nominationCandidates(req: Request, res: Response): Promise<void> {
  const q = parseQuery(candidateQuery, req.query);
  res.json({ items: await adminMember.candidates(q.q, 20) });
}
