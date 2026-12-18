// 쿠키 읽기·쓰기 (cookie-parser 없이 직접 처리)
export const SESSION_COOKIE = "orbit_sid";
// Secure 쿠키 여부. 로컬 개발(development)과 테스트(test)에서만 끈다.
// NODE_ENV가 없거나 알 수 없는 값이면 Secure를 붙인다 (잘못된 설정에서 안전한 쪽으로 실패).
export function isSecureCookie(nodeEnv: string): boolean {
  return nodeEnv !== "development" && nodeEnv !== "test";
}

export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7일

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key && !(key in out)) out[key] = decodeURIComponent(value);
  }
  return out;
}

// httpOnly: 스크립트 접근 차단, SameSite=Lax: 교차 사이트 POST에 쿠키를 싣지 않음
export function sessionCookie(value: string, secure: boolean): string {
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

export function clearSessionCookie(secure: boolean): string {
  return [`${SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0", ...(secure ? ["Secure"] : [])].join(
    "; ",
  );
}
