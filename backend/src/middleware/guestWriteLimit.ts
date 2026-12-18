// 비회원 글·댓글 도배 방지 (docs/10 3-10절, 3-11절). IP의 HMAC 값을 키로 쓰며, 원본 IP는 메모리에도 두지 않는다.
// 검증을 통과한 비회원 작성 요청만 센다 (잘못된 입력은 세지 않는다). 한도 값은 GUEST_WRITE_LIMIT_MAX (기본 3, 1분).
// 글과 댓글은 별도 카운터를 쓴다 (docs/10 3-11절 D-2): 글 작성이 댓글 한도를 소진하지 않게 한다.
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/AppError";
import { FixedWindowLimiter } from "../utils/rateLimiter";
import { guestIpHmac } from "../utils/identifier";
import { env } from "../config/env";

export const GUEST_WRITE_LIMITS = { maxPosts: env.GUEST_WRITE_LIMIT_MAX, windowMs: 60 * 1000 };

export function createGuestWriteRateLimit(maxPerWindow: number, windowMs: number) {
  const limiter = new FixedWindowLimiter(maxPerWindow, windowMs);
  return function guestWriteRateLimit(req: Request, _res: Response, next: NextFunction): void {
    const key = guestIpHmac(req.ip ?? "");
    if (limiter.isLimited(key)) {
      const retryAfterSec = limiter.retryAfterSec(key);
      next(new AppError(429, "Too many guest posts. Try again later", "GUEST_WRITE_RATE_LIMITED", { retryAfterSec }));
      return;
    }
    limiter.hit(key);
    next();
  };
}

// 글 작성용 (기존 이름 유지)
export const guestWriteRateLimit = createGuestWriteRateLimit(GUEST_WRITE_LIMITS.maxPosts, GUEST_WRITE_LIMITS.windowMs);
// 댓글 작성용 (별도 카운터)
export const guestCommentRateLimit = createGuestWriteRateLimit(
  GUEST_WRITE_LIMITS.maxPosts,
  GUEST_WRITE_LIMITS.windowMs,
);
