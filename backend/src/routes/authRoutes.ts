import express from "express";
import * as authController from "../controllers/authController";
import asyncHandler from "../utils/asyncHandler";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { trimStringFields } from "../middleware/normalize";
import { loginBody, loginPresence } from "../schemas/auth";

const router = express.Router();

// POST /api/auth/login
router.post(
  "/auth/login",
  trimStringFields(["email"]),
  validateBody(loginPresence, loginBody),
  asyncHandler(authController.login),
);

// POST /api/auth/logout
router.post("/auth/logout", requireAuth, asyncHandler(authController.logout));

// GET /api/auth/me: 세션이 없으면 204, 있으면 본인 정보 (401 아님, docs/04)
router.get("/auth/me", asyncHandler(authController.meOrNone));

export default router;
