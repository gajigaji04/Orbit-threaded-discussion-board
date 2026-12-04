// 세션 토큰과 CSRF 토큰 생성·비교 (Node 내장 crypto만 사용, 신규 라이브러리 없음)
import crypto from "node:crypto";

// 난수 토큰 (hex 64자 = 32바이트)
export function generateToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

// 세션 토큰은 원문을 저장하지 않고 SHA-256 해시만 저장한다
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// 타이밍 공격을 피하는 문자열 비교
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}
