// 로그인 후 원래 화면으로 돌아가기 (2026-12-18).
// 로그인 링크와 관리자 가드는 위치 상태(state.from)에 돌아올 경로를 담는다. 여기서 안전한 값만 고른다.
const NO_RETURN = ["/login", "/signup", "/admin/login"];

// 같은 사이트 안의 경로만 허용한다. 로그인 화면으로 되돌아가는 순환과 외부 주소("//host", "https://...")는 막는다.
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  for (const p of NO_RETURN) {
    if (value === p || value.startsWith(`${p}?`) || value.startsWith(`${p}/`)) return null;
  }
  return value;
}

// 위치 상태에서 돌아갈 경로를 꺼낸다 (없거나 안전하지 않으면 null)
export function fromState(state: unknown): string | null {
  return safeReturnPath((state as { from?: unknown } | null)?.from);
}

// 관리자 로그인 후에는 /admin 아래 화면으로만 돌아간다. 그 밖이면 관리자 첫 화면
export function adminReturnPath(state: unknown): string {
  const from = fromState(state);
  return from && (from === "/admin" || from.startsWith("/admin/")) ? from : "/admin";
}

// 로그인 링크에 붙일 위치 상태 (현재 경로와 검색어)
export function loginState(): { from: string } {
  return { from: window.location.pathname + window.location.search };
}
