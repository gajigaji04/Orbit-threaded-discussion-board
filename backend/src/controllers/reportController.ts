// 신고 API 컨트롤러 (HTTP 입출력만). 검증은 라우트의 validateBody에서 끝나 있다.
import { Request, Response } from "express";
import { actorOf } from "../middleware/auth";
import * as reportService from "../services/report";
import { reportListQuery } from "../schemas/report";
import type { Pagination } from "../schemas/pagination";
import type { ReportReason, ReportStatus, ReportTargetType } from "../models/Report";
import { idParam, parseQuery } from "./adminParams";

// POST /api/reports (활성 회원만)
export async function createReport(req: Request, res: Response): Promise<void> {
  const { targetType, targetId, reason, detail } = req.body;
  const created = await reportService.create(actorOf(req), {
    targetType: targetType as ReportTargetType,
    targetId,
    reason: reason as ReportReason,
    detail: detail ?? null,
  });
  res.status(201).json(created);
}

// GET /api/admin/reports?status=OPEN|RESOLVED|DISMISSED|ALL&page=&limit=
export async function listReports(req: Request, res: Response): Promise<void> {
  const q = parseQuery(reportListQuery, req.query);
  const page = res.locals.pagination as Pagination;
  const status = q.status && q.status !== "ALL" ? (q.status as ReportStatus) : undefined;
  res.json(await reportService.list(status, page));
}

// POST /api/admin/reports/:id/resolve (action, reason 필수)
export async function resolveReport(req: Request, res: Response): Promise<void> {
  const id = idParam(req);
  const updated = await reportService.resolve(
    actorOf(req).userId,
    id,
    req.body.action,
    req.body.reason.trim(),
  );
  res.json(updated);
}
