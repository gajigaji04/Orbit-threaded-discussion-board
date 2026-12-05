import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import * as User from "../models/User";
import * as userService from "../services/userService";
import { actorOf } from "../middleware/auth";
import { clearSessionCookie, isSecureCookie } from "../utils/cookie";
import { env } from "../config/env";

const SALT_ROUNDS = 10;
const secureCookie = () => isSecureCookie(env.NODE_ENV);


// 회원 가입 기능 (공개). 역할은 요청 본문을 무시하고 항상 USER로 만든다.
export async function createUser(req: Request, res: Response): Promise<void> {
  // 입력값은 라우트의 trimIdentifierFields와 validateBody에서 검증·정규화됨 (docs/10 3-9절)
  const { username, email, password, nickname } = req.body;
  await userService.assertIdentifiersAllowed({ username, email });
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  // 닉네임 미입력(없음 또는 빈 값)이면 아이디를 기본값으로 쓴다 (docs/10 3-9절)
  const newUser = await User.create({ username, email, passwordHash, nickname: nickname ? nickname : username });
  res.status(201).json(newUser);
}

// 특정 회원 정보 조회 (공개 응답: 이메일 제외)
export async function getUserById(req: Request, res: Response): Promise<void> {
  const user = await User.findPublicById(req.params.userId);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json(user);
}

// 회원 정보 수정 (본인만). 비밀번호를 바꾸면 기존 세션이 모두 끊긴다.
export async function updateUser(req: Request, res: Response): Promise<void> {
  const actor = actorOf(req);
  userService.assertSelf(actor.userId, Number(req.params.userId));
  const { username, email, password, nickname, bio } = req.body;
  let passwordHash: string | undefined;
  if (password) {
    await userService.assertPasswordPolicy(actor.userId, password);
    passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  }
  const updated = await userService.updateSelf(actor.userId, { username, email, passwordHash, nickname, bio });
  if (passwordHash) res.set("Set-Cookie", clearSessionCookie(secureCookie()));
  res.json(updated);
}

// 회원 탈퇴 (본인만). 작성한 글과 댓글은 남기되 작성자 정보를 비운다.
export async function deleteUser(req: Request, res: Response): Promise<void> {
  const actor = actorOf(req);
  userService.assertSelf(actor.userId, Number(req.params.userId));
  await userService.removeSelf(actor.userId);
  res.set("Set-Cookie", clearSessionCookie(secureCookie()));
  res.json({ message: "User deleted successfully" });
}
