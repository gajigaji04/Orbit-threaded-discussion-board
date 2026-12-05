// 관리자 대시보드 API 컨트롤러.
import { Request, Response } from "express";
import { actorOf } from "../middleware/auth";
import * as adminOverview from "../services/adminOverview";

// GET /api/admin/dashboard
export async function dashboard(req: Request, res: Response): Promise<void> {
  res.json(await adminOverview.dashboard(actorOf(req).userId));
}
