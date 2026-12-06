import { Request, Response } from "express";
import * as authService from "../services/authService";
import * as AdminOverview from "../models/AdminOverview";
import { clearSessionCookie, isSecureCookie, sessionCookie } from "../utils/cookie";
import { env } from "../config/env";

// Secure 플래그: development·test가 아니면 항상 붙인다 (utils/cookie.ts isSecureCookie)
const secureCookie = () => isSecureCookie(env.NODE_ENV);

// POST /api/auth/login
export async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = req.body;
  const result = await authService.login(email, password, req.ip ?? "unknown");
  res.set("Set-Cookie", sessionCookie(result.token, secureCookie()));
  res.json({ user: result.user, csrfToken: result.csrfToken, adminTerm: result.adminTerm });
}

// POST /api/auth/logout (로그인 필요, CSRF 토큰 필요)
export async function logout(req: Request, res: Response): Promise<void> {
  await authService.logout(req.auth!.tokenHash);
  res.set("Set-Cookie", clearSessionCookie(secureCookie()));
  res.json({ message: "Logged out" });
}

// GET /api/auth/me (로그인 필요). CSRF 토큰을 다시 받을 때 쓴다
export async function me(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  res.json({
    user: {
      id: auth.userId,
      username: auth.username,
      email: auth.email,
      role: auth.role,
      status: auth.status,
    },
    csrfToken: auth.csrfToken,
    adminTerm: await AdminOverview.termInfo(auth.userId),
  });
}
