import express from "express";
import * as healthController from "../controllers/healthController";
import asyncHandler from "../utils/asyncHandler";

const router = express.Router();

// GET /health/api (인증 없음, /api 미들웨어 밖에 둔다)
router.get("/health/api", asyncHandler(healthController.health));

export default router;
