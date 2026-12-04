// 요청 헤더(CSRF)와 401 처리 규칙 검증. 실제 네트워크 대신 어댑터를 가로챈다.
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { api } from "./api";
import { setCsrfToken, setUnauthorizedHandler } from "./auth/session";

const original = api.defaults.adapter;

function stubAdapter(respond: (config: InternalAxiosRequestConfig) => unknown) {
  const seen: InternalAxiosRequestConfig[] = [];
  const adapter: AxiosAdapter = async (config) => {
    seen.push(config);
    const result = respond(config);
    if (result instanceof Error) throw result;
    return { data: result ?? {}, status: 200, statusText: "OK", headers: {}, config };
  };
  api.defaults.adapter = adapter;
  return seen;
}

afterEach(() => {
  api.defaults.adapter = original;
  setCsrfToken(null);
  setUnauthorizedHandler(null);
});

test("상태 변경 요청에는 X-CSRF-Token 헤더를 붙이고, 조회 요청에는 붙이지 않는다", async () => {
  setCsrfToken("token-123");
  const seen = stubAdapter(() => ({}));

  await api.post("/admin/users/1/demote", { reason: "테스트" });
  await api.get("/admin/users");

  expect(seen[0].headers.get("X-CSRF-Token")).toBe("token-123");
  expect(seen[1].headers.get("X-CSRF-Token")).toBeFalsy();
});

test("로그인 전에는 상태 변경 요청에도 CSRF 헤더를 붙이지 않는다", async () => {
  const seen = stubAdapter(() => ({}));
  await api.post("/auth/login", { email: "a@b.c", password: "x" });
  expect(seen[0].headers.get("X-CSRF-Token")).toBeFalsy();
});

test("관리자 API의 401은 인증 해제 알림을 보내고, 로그인 확인 요청의 401은 알리지 않는다", async () => {
  const handler = vi.fn();
  setUnauthorizedHandler(handler);

  stubAdapter((config) => {
    const err = new Error("Request failed") as Error & { response?: unknown; config?: unknown };
    err.response = { status: 401, data: { error: "Authentication required" }, headers: {}, config, statusText: "", request: {} };
    err.config = config;
    return err;
  });

  await expect(api.get("/admin/dashboard")).rejects.toBeTruthy();
  expect(handler).toHaveBeenCalledTimes(1);

  await expect(api.get("/auth/me")).rejects.toBeTruthy();
  expect(handler).toHaveBeenCalledTimes(1);
});
