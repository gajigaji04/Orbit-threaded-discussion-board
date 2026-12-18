// 알림 라우트 (2026-12-17). 본인 알림만 본다. 읽음 처리는 활성 회원만 한다 (쓰기 제한과 맞춤).
import express from "express";
import * as notificationController from "../controllers/notificationController";
import asyncHandler from "../utils/asyncHandler";
import { requireActive, requireAuth } from "../middleware/auth";
import { validatePagination } from "../middleware/validate";

const router = express.Router();

router.get("/notifications", requireAuth, validatePagination, asyncHandler(notificationController.listNotifications));
router.get("/notifications/unread-count", requireAuth, asyncHandler(notificationController.unreadCount));
router.post("/notifications/read-all", requireAuth, requireActive, asyncHandler(notificationController.markAllRead));

export default router;
