// 인증 업무 규칙: 로그인, 로그아웃, 로그인 속도 제한. 세션 행의 생성과 삭제만 다룬다.
// 로그인할 때마다 새 무작위 토큰을 발급하고 기존 세션은 회수하지 않는다 (단일 세션 정책 미도입).
// 세션 고정 방어: 로그인 요청은 기존 쿠키를 읽지 않으므로, 요청자가 고른 세션 값이 인증 상태로 바뀌지 않는다.
import bcrypt from "bcryptjs";
import * as Session from "../models/Session";
import * as User from "../models/User";
import * as AdminOverview from "../models/AdminOverview";
import type { TermInfo } from "../models/AdminOverview";
import { settleExpired } from "./adminTerm";
import { loginLimitKey } from "./identifierKey";
import { db } from "../db/client";
import { AppError } from "../utils/AppError";
import { FixedWindowLimiter } from "../utils/rateLimiter";
import { generateToken, hashToken } from "../utils/security";

// 로그인 속도 제한 기준 (15분 창)
// - IP: 시도 횟수 기준. 한도를 넘으면 해당 IP의 로그인 시도를 막는다 (정상 사용을 막지 않도록 넉넉하게 둔다)
// - 계정(이메일, 콜레이션 가중치 기준 키): 실패 횟수 기준. 5회 실패하면 맞는 비밀번호를 넣어도 창이 끝날 때까지 막는다
export const LOGIN_LIMITS = { ipMaxAttempts: 100, accountMaxFailures: 5, windowMs: 15 * 60 * 1000 };
const ipLimiter = new FixedWindowLimiter(LOGIN_LIMITS.ipMaxAttempts, LOGIN_LIMITS.windowMs);
const accountLimiter = new FixedWindowLimiter(LOGIN_LIMITS.accountMaxFailures, LOGIN_LIMITS.windowMs);

// 계정이 없을 때도 같은 비용의 비교를 한다 (계정 존재 여부를 응답 시간으로 알 수 없게)
const DUMMY_HASH = bcrypt.hashSync("orbit-dummy-password", 10);

export type LoginResult = {
  token: string;
  csrfToken: string;
  user: { id: number; username: string; email: string; role: string; status: string };
  // 임기 정보는 user 객체 밖에 둔다 (기존 user 응답 계약 유지, docs/10 2-9-11)
  adminTerm: TermInfo;
};

function rateLimited(retryAfterSec: number): AppError {
  return new AppError(429, "Too many login attempts", "LOGIN_RATE_LIMITED", { retryAfterSec });
}

export async function login(email: string, password: string, ip: string): Promise<LoginResult> {
  // 만료된 관리자 임기를 먼저 정리한다 (docs/10 2-9). 별도 트랜잭션이므로 아래 로그인 판정과 섞지 않는다
  await settleExpired();
  if (ipLimiter.isLimited(ip)) throw rateLimited(ipLimiter.retryAfterSec(ip));
  ipLimiter.hit(ip);
  // 계정 제한 키: DB 콜레이션 가중치 기준 (2026-12-18, C3). 대소문자·전각·악센트·제로폭 변형이 같은 키가 된다.
  // 회원 조회 전에 계산하고, 회원이 없어도 같은 방식이라 계정 존재 여부가 드러나지 않는다
  const accountKey = await loginLimitKey(db, email);
  if (accountLimiter.isLimited(accountKey)) throw rateLimited(accountLimiter.retryAfterSec(accountKey));

  // 입력 단계에서 앞뒤 공백을 제거한 값으로 찾는다 (docs/10 3-9절). 탈퇴 회원은 이메일이 NULL이라 일치하지 않는다
  const user = await User.findLoginByEmail(email.trim());
  const matched = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matched) {
    accountLimiter.hit(accountKey);
    throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
  }

  const state = await User.findStateById(user.id);
  if (!state) {
    accountLimiter.hit(accountKey);
    throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
  }
  // 비밀번호가 맞은 본인에게만 상태와 사유를 알려 준다
  if (state.status === "WITHDRAWN") {
    throw new AppError(403, "Account is withdrawn", "ACCOUNT_WITHDRAWN");
  }
  if (state.status === "SUSPENDED") {
    throw new AppError(403, "Account is suspended", "ACCOUNT_SUSPENDED", {
      suspendReason: state.suspendReason,
      suspendedUntil: state.suspendedUntil,
    });
  }

  accountLimiter.reset(accountKey);
  // 항상 새 토큰을 만든다. 요청에 들어온 쿠키 값은 무시한다 (세션 고정 방어)
  const token = generateToken();
  const csrfToken = generateToken();
  await Session.insert({
    tokenHash: hashToken(token),
    userId: user.id,
    tokenVersion: state.tokenVersion,
    csrfToken,
  });
  return {
    token,
    csrfToken,
    user: { id: user.id, username: user.username, email: user.email, role: state.role, status: state.status },
    adminTerm: await AdminOverview.termInfo(user.id),
  };
}

export async function logout(tokenHash: string): Promise<void> {
  await Session.removeByHash(tokenHash);
}
