// 숫자 ID 검증 테스트 (2026-12-18 승인). 경로의 postId, commentId, userId는 양의 정수(INT 범위)여야 한다.
// - 아니면 400 { error, code: "INVALID_ID" } (기존 A4 계약 `/posts/abc` → 404는 이 승인으로 바뀐다)
// - DB를 쓰지 않는다. 검증은 컨트롤러 전에 끝나므로 라우터만 띄운다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

// 다른 서버 테스트와 같이 테스트 DB와 테스트 전용 HMAC 키를 먼저 정한다 (CI에는 .env가 없다. 실제 키가 아님)
process.env.DB_NAME = "orbit_test";
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";

const { validateIdParam } = require("../src/middleware/validate");

let server;
let base;

before(async () => {
  const app = express();
  app.use("/api", require("../src/routes/postRoutes").default);
  app.use("/api", require("../src/routes/commentRoutes").default);
  app.use("/api", require("../src/routes/userRoutes").default);
  // 서버의 공통 오류 응답과 같은 형식
  app.use((err, _req, res, _next) =>
    res.status(err.status || 500).json({ error: err.message, ...(err.code ? { code: err.code } : {}) }),
  );
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(() => new Promise((resolve) => server.close(resolve)));

// 값만 바꿔 미들웨어를 직접 호출한다
function check(value) {
  let err;
  validateIdParam({}, {}, (e) => (err = e), value, "postId");
  return err;
}

test("숫자 ID 값 검사: 양의 정수는 통과, 0·음수·소수·문자·빈 값·INT 범위 초과는 400", () => {
  for (const ok of ["1", "42", "2147483647"]) assert.equal(check(ok), undefined, ok);
  for (const bad of ["0", "-1", "1.5", "abc", "1a", "", " 1", "007", "2147483648"]) {
    const err = check(bad);
    assert.ok(err, `${bad} 는 거부해야 한다`);
    assert.equal(err.status, 400);
    assert.equal(err.code, "INVALID_ID");
    assert.equal(err.message, "postId must be a positive integer");
  }
});

test("라우트: 잘못된 postId·commentId·userId는 컨트롤러 전에 400 INVALID_ID", async () => {
  for (const url of [
    "/posts/abc",
    "/posts/0",
    "/posts/-3",
    "/posts/1.5",
    "/posts/abc/like",
    "/comments/xyz",
    "/users/0",
  ]) {
    const res = await fetch(base + url, { method: url.endsWith("/like") ? "POST" : "GET" });
    const body = await res.json();
    assert.equal(res.status, 400, url);
    assert.equal(body.code, "INVALID_ID", url);
    assert.match(body.error, /must be a positive integer/, url);
  }
});

test("라우트: PUT·DELETE 경로도 같은 검사를 받는다 (인증보다 먼저)", async () => {
  const put = await fetch(base + "/posts/abc", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(put.status, 400);
  assert.equal((await put.json()).code, "INVALID_ID");
  const del = await fetch(base + "/comments/abc", { method: "DELETE" });
  assert.equal(del.status, 400);
  assert.equal((await del.json()).code, "INVALID_ID");
});
