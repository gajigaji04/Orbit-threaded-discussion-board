import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import * as User from "../models/User";

const SALT_ROUNDS = 10;

// 회원 가입 기능
export async function createUser(req: Request, res: Response): Promise<void> {
  // 입력값은 라우트의 validateBody에서 검증됨
  const { username, email, password } = req.body;
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const newUser = await User.create({ username, email, passwordHash });
  res.status(201).json(newUser);
}

// 회원 목록 조회 기능
export async function getUsers(_req: Request, res: Response): Promise<void> {
  const users = await User.findAll();
  res.json(users);
}

// 특정 회원 정보 조회 기능
export async function getUserById(req: Request, res: Response): Promise<void> {
  const user = await User.findById(req.params.userId);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json(user);
}

// 회원 정보 수정 기능
export async function updateUser(req: Request, res: Response): Promise<void> {
  const { username, email, password } = req.body;
  const passwordHash = password ? await bcrypt.hash(password, SALT_ROUNDS) : undefined;
  const updatedUser = await User.update(req.params.userId, {
    username,
    email,
    passwordHash,
  });
  if (!updatedUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json(updatedUser);
}

// 회원 탈퇴 기능
export async function deleteUser(req: Request, res: Response): Promise<void> {
  const deleted = await User.remove(req.params.userId);
  if (!deleted) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json({ message: "User deleted successfully" });
}
