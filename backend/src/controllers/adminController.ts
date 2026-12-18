// 관리자 API 컨트롤러: HTTP 입출력만 다룬다. 업무 규칙은 services/에 있다.
import { Request, Response } from "express";
import { actorOf } from "../middleware/auth";
import * as adminRequest from "../services/adminRequest";
import * as adminLog from "../services/adminLog";
import { logsQuery, requestsQuery } from "../schemas/admin";
import { idParam, parseQuery } from "./adminParams";
import type { Pagination } from "../schemas/pagination";

// POST /api/admin/admin-nominations (ADMIN)
export async function nominate(req: Request, res: Response): Promise<void> {
  const actor = actorOf(req);
  const row = await adminRequest.nominate(actor.userId, {
    userId: req.body.userId,
    reason: req.body.reason.trim(),
  });
  res.status(201).json(row);
}

// GET /api/admin/admin-requests?status=&type=&page=&limit= (ADMIN)
// limit을 주지 않으면 기존 계약대로 한 번에 100건까지 준다. total은 조건에 맞는 전체 건수 (2026-12-18 추가)
export async function listRequests(req: Request, res: Response): Promise<void> {
  const q = parseQuery(requestsQuery, req.query);
  const { page } = res.locals.pagination as Pagination;
  const limit = req.query.limit === undefined ? REQUESTS_DEFAULT_LIMIT : (res.locals.pagination as Pagination).limit;
  res.json(await adminRequest.listRequests({ status: q.status, type: q.type, limit, offset: (page - 1) * limit }));
}

const REQUESTS_DEFAULT_LIMIT = 100;

// POST /api/admin/admin-requests/:id/cancel (요청자 본인)
export async function cancelRequest(req: Request, res: Response): Promise<void> {
  const actor = actorOf(req);
  res.json(await adminRequest.cancelRequest(actor.userId, idParam(req), req.body.reason.trim()));
}

// POST /api/admin/admin-requests/:id/approve (다른 활성 관리자, 갱신 요청만)
export async function approveRenewal(req: Request, res: Response): Promise<void> {
  const actor = actorOf(req);
  res.json(await adminRequest.approveRenewal(actor.userId, idParam(req), req.body.reason.trim()));
}

// POST /api/admin/admin-requests/:id/reject (다른 활성 관리자, 갱신 요청만)
export async function rejectRenewal(req: Request, res: Response): Promise<void> {
  const actor = actorOf(req);
  res.json(await adminRequest.rejectRenewal(actor.userId, idParam(req), req.body.reason.trim()));
}

// POST /api/admin/admin-renewals (본인 갱신 요청)
export async function requestRenewal(req: Request, res: Response): Promise<void> {
  const actor = actorOf(req);
  const row = await adminRequest.requestRenewal(actor.userId, req.body.reason.trim());
  res.status(201).json(row);
}

// POST /api/admin-nominations/:id/accept (지명 대상 본인)
export async function acceptNomination(req: Request, res: Response): Promise<void> {
  const actor = actorOf(req);
  res.json(await adminRequest.acceptNomination(actor.userId, idParam(req)));
}

// POST /api/admin-nominations/:id/reject (지명 대상 본인, 사유 선택)
export async function rejectNomination(req: Request, res: Response): Promise<void> {
  const actor = actorOf(req);
  const reason = typeof req.body.reason === "string" ? req.body.reason : undefined;
  res.json(await adminRequest.rejectNomination(actor.userId, idParam(req), reason));
}

// GET /api/admin/action-logs (ADMIN, 조회 전용)
export async function listLogs(req: Request, res: Response): Promise<void> {
  const q = parseQuery(logsQuery, req.query);
  const result = await adminLog.listLogs({
    adminId: q.adminId !== undefined ? Number(q.adminId) : undefined,
    targetType: q.targetType,
    targetId: q.targetId !== undefined ? Number(q.targetId) : undefined,
    action: q.action,
    from: q.from,
    to: q.to,
    cursor: q.cursor !== undefined ? Number(q.cursor) : undefined,
    limit: q.limit !== undefined ? Number(q.limit) : undefined,
  });
  res.json(result);
}
