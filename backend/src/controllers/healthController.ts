// 상태 확인 API 컨트롤러. HTTP 입출력만 처리하고, 판정은 services/healthService가 한다.
import { Request, Response } from "express";
import * as healthService from "../services/healthService";

// GET /health/api
// DB가 응답하면 200, 응답하지 않으면 503 (모니터링 도구가 상태 코드만으로 판정할 수 있게)
export async function health(_req: Request, res: Response): Promise<void> {
  const result = await healthService.check();
  res.status(result.status === "ok" ? 200 : 503).json(result);
}
