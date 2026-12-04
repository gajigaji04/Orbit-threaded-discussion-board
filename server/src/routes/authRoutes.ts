import express from "express";
import * as authController from "../controllers/authController";
import asyncHandler from "../utils/asyncHandler";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { loginBody, loginPresence } from "../schemas/auth";

const router = express.Router();

// POST /api/auth/login
router.post("/auth/login", validateBody(loginPresence, loginBody), asyncHandler(authController.login));

// POST /api/auth/logout
router.post("/auth/logout", requireAuth, asyncHandler(authController.logout));

// GET /api/auth/me
router.get("/auth/me", requireAuth, asyncHandler(authController.me));

export default router;
