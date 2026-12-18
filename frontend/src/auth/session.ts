// 로그인 세션의 클라이언트 쪽 상태. 세션 쿠키는 httpOnly라 스크립트가 읽지 못하므로,
// CSRF 토큰만 메모리에 둔다 (localStorage·sessionStorage에 저장하지 않는다).
// 새로고침 뒤에는 /auth/me 응답으로 토큰을 다시 받는다.

let csrfToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

// 인증이 풀린 응답(401)을 받으면 호출된다. 관리자 화면은 이 신호로 로그인 화면으로 보낸다.
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function notifyUnauthorized(): void {
  unauthorizedHandler?.();
}
