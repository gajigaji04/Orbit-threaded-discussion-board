import express from "express";
import * as healthController from "../controllers/healthController";
import asyncHandler from "../utils/asyncHandler";

const router = express.Router();

// 인증 없음, /api 미들웨어 밖에 둔다. 프론트엔드 포트와 무관하게 백엔드 포트에서 직접 확인한다
// GET /health — 프로세스 생존
router.get("/health", asyncHandler(healthController.health));
// GET /ready — DB 연결과 필수 스키마
router.get("/ready", asyncHandler(healthController.ready));
// GET /health/api — 호환용 (제거 예정). /health와 같은 결과
router.get("/health/api", asyncHandler(healthController.legacyHealth));

export default router;
