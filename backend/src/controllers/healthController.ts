// 상태 확인 API 컨트롤러. HTTP 입출력만 처리하고, 판정은 services/healthService가 한다.
import { Request, Response } from "express";
import * as healthService from "../services/healthService";

// GET /health — 프로세스 생존 여부. DB와 무관하게 응답하면 200
export function health(_req: Request, res: Response): void {
  res.set("Cache-Control", "no-store");
  res.status(200).json(healthService.checkHealth());
}

// GET /ready — DB 연결과 필수 스키마. 정상이면 200, 아니면 503
export async function ready(_req: Request, res: Response): Promise<void> {
  const { result, notes } = await healthService.checkReady();
  res.set("Cache-Control", "no-store");
  if (result.status !== "ok") {
    // 원인은 서버 로그에만 남긴다 (응답에는 넣지 않는다)
    console.warn(`[ready] 503: ${notes.join("; ")}`);
  }
  res.status(result.status === "ok" ? 200 : 503).json(result);
}

// GET /health/api — 호환용 (사용 중단 예정). /health와 같은 생존 확인 결과를 준다
export function legacyHealth(_req: Request, res: Response): void {
  res.set("Cache-Control", "no-store");
  res.set("Deprecation", "true");
  res.set("Link", '</health>; rel="successor-version"');
  res.status(200).json(healthService.checkHealth());
}
