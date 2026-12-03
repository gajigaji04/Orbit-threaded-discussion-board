import express from "express";
import * as userController from "../controllers/userController";
import asyncHandler from "../utils/asyncHandler";
import { validateBody } from "../middleware/validate";
import { createUserBody, createUserPresence, updateUserBody } from "../schemas/user";

const router = express.Router();

// POST /api/users
router.post(
  "/users",
  validateBody(createUserPresence, createUserBody),
  asyncHandler(userController.createUser),
);

// GET /api/users
router.get("/users", asyncHandler(userController.getUsers));

// GET /api/users/:userId
router.get("/users/:userId", asyncHandler(userController.getUserById));

// PUT /api/users/:userId
router.put(
  "/users/:userId",
  validateBody(updateUserBody),
  asyncHandler(userController.updateUser),
);

// DELETE /api/users/:userId
router.delete("/users/:userId", asyncHandler(userController.deleteUser));

export default router;
