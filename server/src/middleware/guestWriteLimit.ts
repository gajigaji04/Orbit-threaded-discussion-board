// 비회원 글쓰기 도배 방지 (docs/10 3-10절). IP의 HMAC 값을 키로 쓰며, 원본 IP는 메모리에도 두지 않는다.
// 검증을 통과한 비회원 작성 요청만 센다 (잘못된 입력은 세지 않는다). 한도 1분 3회는 제안값이다.
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/AppError";
import { FixedWindowLimiter } from "../utils/rateLimiter";
import { guestIpHmac } from "../utils/identifier";
import { env } from "../config/env";

// 한도 값은 환경변수 GUEST_WRITE_LIMIT_MAX (기본 3). 창은 1분 고정.
export const GUEST_WRITE_LIMITS = { maxPosts: env.GUEST_WRITE_LIMIT_MAX, windowMs: 60 * 1000 };
const limiter = new FixedWindowLimiter(GUEST_WRITE_LIMITS.maxPosts, GUEST_WRITE_LIMITS.windowMs);

export function guestWriteRateLimit(req: Request, _res: Response, next: NextFunction): void {
  const key = guestIpHmac(req.ip ?? "");
  if (limiter.isLimited(key)) {
    const retryAfterSec = limiter.retryAfterSec(key);
    next(new AppError(429, "Too many guest posts. Try again later", "GUEST_WRITE_RATE_LIMITED", { retryAfterSec }));
    return;
  }
  limiter.hit(key);
  next();
}
