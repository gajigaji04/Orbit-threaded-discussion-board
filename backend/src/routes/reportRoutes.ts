// 신고 라우트 (2026-12-17 구현). 신고는 활성 회원만 한다 (비회원 401, 정지·탈퇴 회원 403).
import express from "express";
import * as reportController from "../controllers/reportController";
import asyncHandler from "../utils/asyncHandler";
import { requireActive, requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { createReportBody, createReportPresence } from "../schemas/report";

const router = express.Router();

// POST /api/reports
router.post(
  "/reports",
  requireAuth,
  requireActive,
  validateBody(createReportPresence, createReportBody),
  asyncHandler(reportController.createReport),
);

export default router;
