import express from "express";
import * as userController from "../controllers/userController";
import asyncHandler from "../utils/asyncHandler";
import { requireActive, requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { trimIdentifierFields, trimStringFields } from "../middleware/normalize";
import { createUserBody, createUserPresence, updateUserBody } from "../schemas/user";

import { validateIdParam } from "../middleware/validate";

const router = express.Router();
router.param("userId", validateIdParam);

// POST /api/users (공개 회원가입)
router.post(
  "/users",
  trimIdentifierFields,
  trimStringFields(["nickname"]),
  validateBody(createUserPresence, createUserBody),
  asyncHandler(userController.createUser),
);

// 공개 회원 목록은 두지 않는다 (docs/10 4절). 관리자 목록은 4B에서 /api/admin 아래에 만든다

// GET /api/users/:userId (공개 응답: 이메일 제외)
router.get("/users/:userId", asyncHandler(userController.getUserById));

// PUT /api/users/:userId (본인만)
router.put(
  "/users/:userId",
  requireAuth,
  requireActive,
  trimIdentifierFields,
  trimStringFields(["nickname"]),
  validateBody(updateUserBody),
  asyncHandler(userController.updateUser),
);

// DELETE /api/users/:userId (본인만)
router.delete(
  "/users/:userId",
  requireAuth,
  requireActive,
  asyncHandler(userController.deleteUser),
);

export default router;
