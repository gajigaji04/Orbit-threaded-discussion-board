// 인증·인가 미들웨어 (docs/10 2-4절 검증 흐름).
// 순서: loadSession → csrfGuard (/api 전체) → requireAuth → requireActive → requireRole (라우트별)
// 역할과 상태는 요청마다 DB에서 읽는다. 토큰에는 세션 식별자만 있다.
import { NextFunction, Request, Response } from "express";
import * as Session from "../models/Session";
import { AppError } from "../utils/AppError";
import { SESSION_COOKIE, parseCookies } from "../utils/cookie";
import { hashToken, safeEqual } from "../utils/security";
import type { Actor } from "../services/ownership";

export type AuthContext = Session.AuthState & { tokenHash: string };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const TOKEN_RE = /^[a-f0-9]{64}$/;

// 쿠키의 세션이 유효하면 req.auth를 채운다. 없거나 무효하면 익명 요청으로 둔다.
export async function loadSession(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token && TOKEN_RE.test(token)) {
      const tokenHash = hashToken(token);
      const state = await Session.findActive(tokenHash);
      if (state) req.auth = { ...state, tokenHash };
    }
    next();
  } catch (err) {
    next(err);
  }
}

// 로그인 상태의 상태 변경 요청은 X-CSRF-Token 헤더가 세션의 CSRF 토큰과 같아야 한다.
// 익명 요청(로그인, 회원가입)은 CSRF 대상이 아니다 (세션이 없으므로). SameSite=Lax와 JSON 본문 제한으로 보완한다.
export function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  if (!UNSAFE_METHODS.has(req.method) || !req.auth) {
    next();
    return;
  }
  const header = req.get("X-CSRF-Token") ?? "";
  if (!safeEqual(header, req.auth.csrfToken)) {
    next(new AppError(403, "CSRF token missing or invalid", "CSRF_INVALID"));
    return;
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(new AppError(401, "Authentication required", "AUTH_REQUIRED"));
    return;
  }
  next();
}

// 정지와 탈퇴 계정은 쓰기 작업을 할 수 없다 (docs/10 3-5절). 정지 사유와 해제 예정 시각은 본인 요청에만 보인다.
export function requireActive(req: Request, _res: Response, next: NextFunction): void {
  const auth = req.auth;
  if (!auth) {
    next(new AppError(401, "Authentication required", "AUTH_REQUIRED"));
    return;
  }
  if (auth.status === "WITHDRAWN") {
    next(new AppError(403, "Account is withdrawn", "ACCOUNT_WITHDRAWN"));
    return;
  }
  if (auth.status === "SUSPENDED") {
    next(
      new AppError(403, "Account is suspended", "ACCOUNT_SUSPENDED", {
        suspendReason: auth.suspendReason,
        suspendedUntil: auth.suspendedUntil,
      }),
    );
    return;
  }
  next();
}

// 역할 검사. /api/admin 라우터에는 라우터 단위로 requireRole("ADMIN")을 건다 (4B에서 적용).
export function requireRole(role: "USER" | "ADMIN") {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, "Authentication required", "AUTH_REQUIRED"));
      return;
    }
    if (req.auth.role !== role) {
      next(new AppError(403, "Insufficient role", "FORBIDDEN_ROLE"));
      return;
    }
    next();
  };
}

// requireAuth 뒤에서만 쓴다. 로그인하지 않은 요청이면 401 오류를 던진다.
export function actorOf(req: Request): Actor {
  if (!req.auth) throw new AppError(401, "Authentication required", "AUTH_REQUIRED");
  return { userId: req.auth.userId, role: req.auth.role };
}

// 로그인 여부와 관계없이 쓰는 경로 (비회원 글 수정·삭제). 로그인하지 않았으면 null을 돌려준다.
export function optionalActorOf(req: Request): Actor | null {
  if (!req.auth) return null;
  return { userId: req.auth.userId, role: req.auth.role };
}

// 세션이 있을 때만 정지·탈퇴 검사를 한다. 세션이 없으면 비회원 요청으로 통과시킨다.
export function requireActiveIfSignedIn(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    next();
    return;
  }
  requireActive(req, res, next);
}
