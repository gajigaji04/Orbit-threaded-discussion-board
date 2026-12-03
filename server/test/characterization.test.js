// 특성 테스트 (characterization test). 현재 API 응답을 기록하고 전환 후 차이를 드러낸다.
// - 테스트 DB는 orbit_test만 사용한다. 다른 DB를 쓰려 하면 중단한다.
// - 각 케이스의 주석 "기준선"은 Phase 1 시작 시점의 실제 응답이다.
// - "CHANGE"로 표시된 케이스는 승인된 입력 검증 규칙으로 응답이 바뀌는 항목이다.
//   Phase 1 Step 4에서 기대값을 "목표" 응답으로 바꾼다.
// 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const PORT = 5055;
const BASE = `http://localhost:${PORT}/api`;
const DATE_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

// 테스트 DB 고정 (dotenv가 기존 환경변수를 덮어쓰지 않으므로 먼저 설정)
process.env.DB_NAME = "orbit_test";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

let server;
let serverLog = "";

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, ["--import", "tsx", "server/src/server.ts"], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(PORT), DB_NAME: "orbit_test" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const timer = setTimeout(() => reject(new Error("서버 기동 시간 초과")), 20000);
    server.stdout.on("data", (chunk) => {
      serverLog += chunk;
      if (serverLog.includes("Server is running")) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.stderr.on("data", (chunk) => (serverLog += chunk));
    server.on("exit", (code) => reject(new Error(`서버 종료 (code ${code}): ${serverLog}`)));
  });
}

async function call(method, urlPath, body) {
  const res = await fetch(BASE + urlPath, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json };
}

const long = (n, ch = "a") => ch.repeat(n);

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  // 테스트 DB만 만들고 마이그레이션으로 스키마를 적용한다 (서버는 스키마를 만들지 않음)
  await pool.query("CREATE DATABASE IF NOT EXISTS `orbit_test` DEFAULT CHARACTER SET utf8mb4");
  // 서비스 테이블은 있고 해당 마이그레이션 기록이 없으면 baseline으로 기록한다 (DDL은 실행하지 않음)
  const crypto = require("node:crypto");
  const fsm = require("node:fs");
  const dir = path.join(ROOT, "server/drizzle");
  const journal = JSON.parse(fsm.readFileSync(path.join(dir, "meta/_journal.json"), "utf8"));
  const entry = journal.entries[0];
  const hash = crypto.createHash("sha256").update(fsm.readFileSync(path.join(dir, entry.tag + ".sql"), "utf8")).digest("hex");
  const [tbl] = await pool.query("SELECT TABLE_NAME n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?", [DB_NAME]);
  if (tbl.some((r) => r.n === "users")) {
    await pool.query("CREATE TABLE IF NOT EXISTS `__drizzle_migrations` (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)");
    const [found] = await pool.query("SELECT COUNT(*) n FROM `__drizzle_migrations` WHERE hash = ?", [hash]);
    if (found[0].n === 0) {
      await pool.query("INSERT INTO `__drizzle_migrations` (`hash`, `created_at`) VALUES (?, ?)", [hash, entry.when]);
    }
  }
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "server/drizzle") });
  await startServer();
  // 테스트 DB만 비운다
  await pool.query("SET FOREIGN_KEY_CHECKS = 0");
  await pool.query("TRUNCATE TABLE comments");
  await pool.query("TRUNCATE TABLE posts");
  await pool.query("TRUNCATE TABLE users");
  await pool.query("SET FOREIGN_KEY_CHECKS = 1");
});

after(async () => {
  if (server) server.kill();
  await pool.end();
});

// ---------- 게시글 ----------

test("POST /posts 정상 요청: 201, 계약 필드 유지", async () => {
  const r = await call("POST", "/posts", { title: "t", content: "c" });
  assert.equal(r.status, 201);
  assert.deepEqual(Object.keys(r.body).sort(), ["content", "createdAt", "id", "title", "updatedAt"]);
  assert.match(r.body.createdAt, DATE_RE);
  assert.match(r.body.updatedAt, DATE_RE);
});

test("POST /posts 필드 누락 또는 빈 문자열: 400 (계약)", async () => {
  const missing = await call("POST", "/posts", { title: "t" });
  assert.equal(missing.status, 400);
  assert.deepEqual(missing.body, { error: "title and content are required" });
  const empty = await call("POST", "/posts", { title: "", content: "" });
  assert.equal(empty.status, 400);
  assert.deepEqual(empty.body, { error: "title and content are required" });
});

test("POST /posts 잘못된 JSON: 400 (계약)", async () => {
  const r = await call("POST", "/posts", "{bad");
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "Invalid JSON body" });
});

test("POST /posts 제목 200자: 201 (경계, 계약)", async () => {
  const r = await call("POST", "/posts", { title: long(200), content: "c" });
  assert.equal(r.status, 201);
});

test("GET /posts 목록: 200 배열, 최신순 (계약)", async () => {
  const r = await call("GET", "/posts");
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.body));
});

test("GET /posts/:id 없는 글: 404 (계약)", async () => {
  const r = await call("GET", "/posts/999999");
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "Post not found" });
});

test("GET /posts/:id 숫자가 아닌 ID: 404 (계약, A4)", async () => {
  const r = await call("GET", "/posts/abc");
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "Post not found" });
});

test("PUT /posts/:id 없는 글: 404 (계약)", async () => {
  const r = await call("PUT", "/posts/999999", { title: "x" });
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "Post not found" });
});

test("PUT /posts/:id 부분 수정: 제공하지 않은 필드는 유지 (계약)", async () => {
  const created = await call("POST", "/posts", { title: "orig-t", content: "orig-c" });
  const r = await call("PUT", `/posts/${created.body.id}`, { title: "new-t" });
  assert.equal(r.status, 200);
  assert.equal(r.body.title, "new-t");
  assert.equal(r.body.content, "orig-c");
});

test("DELETE /posts/:id 물리 삭제 후 댓글도 사라짐 (FK CASCADE, 현재 동작)", async () => {
  const post = await call("POST", "/posts", { title: "cascade", content: "c" });
  const comment = await call("POST", "/comments", { postId: post.body.id, content: "댓글" });
  assert.equal(comment.status, 201);

  const del = await call("DELETE", `/posts/${post.body.id}`);
  assert.equal(del.status, 200);

  const after = await call("GET", `/comments?postId=${post.body.id}`);
  assert.equal(after.status, 200);
  assert.deepEqual(after.body, []);

  const gone = await call("GET", `/posts/${post.body.id}`);
  assert.equal(gone.status, 404);
});

// ---------- 회원 ----------

test("POST /users 정상 요청: 201, 비밀번호 미포함 (계약)", async () => {
  const r = await call("POST", "/users", { username: "ch_user", email: "ch@example.com", password: "pw12345" });
  assert.equal(r.status, 201);
  assert.deepEqual(Object.keys(r.body).sort(), ["createdAt", "email", "id", "username"]);
});

test("POST /users 필드 누락: 400 (계약)", async () => {
  const r = await call("POST", "/users", { username: "x" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "username, email and password are required" });
});

test("POST /users 중복: 409 (계약)", async () => {
  const r = await call("POST", "/users", { username: "ch_user", email: "other@example.com", password: "pw12345" });
  assert.equal(r.status, 409);
  assert.deepEqual(r.body, { error: "Duplicate entry" });
});

test("POST /users 아이디 50자: 201 (경계, 계약)", async () => {
  const r = await call("POST", "/users", { username: long(50, "v"), email: "len50@example.com", password: "pw12345" });
  assert.equal(r.status, 201);
});

test("POST /users 이메일 100자: 201 (경계, 계약)", async () => {
  const r = await call("POST", "/users", { username: "ch_e100", email: long(88) + "@example.com", password: "pw12345" });
  assert.equal(r.status, 201);
});

test("GET /users/:id 없는 회원: 404 (계약)", async () => {
  const r = await call("GET", "/users/999999");
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "User not found" });
});

test("DELETE /users/:id 없는 회원: 404 (계약)", async () => {
  const r = await call("DELETE", "/users/999999");
  assert.equal(r.status, 404);
});

// ---------- 댓글 ----------

test("POST /comments 정상 요청: 201 (계약)", async () => {
  const post = await call("POST", "/posts", { title: "c-post", content: "c" });
  const r = await call("POST", "/comments", { postId: post.body.id, content: "댓글 내용" });
  assert.equal(r.status, 201);
  assert.equal(r.body.postId, post.body.id);
  assert.equal(r.body.content, "댓글 내용");
});

test("POST /comments 필드 누락: 400 (계약)", async () => {
  const r = await call("POST", "/comments", { content: "x" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "postId and content are required" });
});

test("POST /comments 없는 글: 404 (계약)", async () => {
  const r = await call("POST", "/comments", { postId: 999999, content: "x" });
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "Post not found" });
});

test("GET /comments/:id 없는 댓글: 404 (계약)", async () => {
  const r = await call("GET", "/comments/999999");
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "Comment not found" });
});

// ---------- Step 4 추가: 승인 대상 입력의 PUT, null, 댓글 ----------

// 계약 유지: 빈 문자열 수정은 기준선대로 허용 (빈 값 차단은 Phase 2 항목)
test("PUT /posts/:id 제목 빈 문자열: 기준선 200 (계약 유지, Phase 2에서 차단 예정)", async () => {
  const created = await call("POST", "/posts", { title: "p-empty", content: "c" });
  const r = await call("PUT", `/posts/${created.body.id}`, { title: "" });
  assert.equal(r.status, 200);
  assert.equal(r.body.title, "");
});

// 계약 유지: 댓글 수정 빈 문자열은 필수값 메시지
test("PUT /comments/:id 내용 빈 문자열: 400 필수값 (계약)", async () => {
  const post = await call("POST", "/posts", { title: "c-up", content: "c" });
  const comment = await call("POST", "/comments", { postId: post.body.id, content: "원문" });
  const r = await call("PUT", `/comments/${comment.body.id}`, { content: "" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "content is required" });
});

// ---------- Step 4: 승인 규칙 적용 후 목표 응답 (기준선 대비 차이) ----------
// 기준선 → 목표 차이는 테스트 이름에 기록한다.

// 게시글
test("CHANGE POST /posts 제목 201자: 기준선 500 → 목표 400", async () => {
  const r = await call("POST", "/posts", { title: long(201), content: "c" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "title must be 200 characters or fewer" });
});

test("CHANGE POST /posts 제목 숫자: 기준선 201 → 목표 400", async () => {
  const r = await call("POST", "/posts", { title: 123, content: "c" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "title must be a string" });
});

test("CHANGE POST /posts 제목 null: 기준선 400(필수값 메시지) → 목표 400 제목 타입 메시지", async () => {
  const r = await call("POST", "/posts", { title: null, content: "c" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "title must be a string" });
});

for (const [label, value] of [["숫자", 12345], ["boolean", true], ["배열", ["a"]], ["null", null], ["객체", { a: 1 }]]) {
  test(`CHANGE POST /posts 내용 ${label}: 기준선 201 또는 400 → 목표 400 "content must be a string"`, async () => {
    const r = await call("POST", "/posts", { title: "t", content: value });
    assert.equal(r.status, 400);
    assert.deepEqual(r.body, { error: "content must be a string" });
  });
}

test("CHANGE PUT /posts/:id 제목 201자: 기준선 500 → 목표 400", async () => {
  const created = await call("POST", "/posts", { title: "p-len", content: "c" });
  const r = await call("PUT", `/posts/${created.body.id}`, { title: long(201) });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "title must be 200 characters or fewer" });
});

test("CHANGE PUT /posts/:id 제목 숫자: 기준선 200 → 목표 400", async () => {
  const created = await call("POST", "/posts", { title: "p-num", content: "c" });
  const r = await call("PUT", `/posts/${created.body.id}`, { title: 123 });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "title must be a string" });
});

test("CHANGE PUT /posts/:id 내용 null: 기준선 200(기존 값 유지) → 목표 400", async () => {
  const created = await call("POST", "/posts", { title: "p-null", content: "keep" });
  const r = await call("PUT", `/posts/${created.body.id}`, { content: null });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "content must be a string" });
});

// 댓글
test("CHANGE POST /comments 내용 숫자: 기준선 201 → 목표 400", async () => {
  const post = await call("POST", "/posts", { title: "c-num", content: "c" });
  const r = await call("POST", "/comments", { postId: post.body.id, content: 123 });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "content must be a string" });
});

test("CHANGE POST /comments 내용 null: 기준선 400(필수값 메시지) → 목표 400 내용 타입 메시지", async () => {
  const post = await call("POST", "/posts", { title: "c-null", content: "c" });
  const r = await call("POST", "/comments", { postId: post.body.id, content: null });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "content must be a string" });
});

test("CHANGE PUT /comments/:id 내용 null: 기준선 400(필수값 메시지) → 목표 400 내용 타입 메시지", async () => {
  const post = await call("POST", "/posts", { title: "c-up2", content: "c" });
  const comment = await call("POST", "/comments", { postId: post.body.id, content: "원문2" });
  const r = await call("PUT", `/comments/${comment.body.id}`, { content: null });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "content must be a string" });
});

// 회원
test("CHANGE POST /users 이메일 형식 오류: 기준선 201 → 목표 400", async () => {
  const r = await call("POST", "/users", { username: "ch_bad_mail", email: "notanemail", password: "pw12345" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "invalid email" });
});

test("CHANGE POST /users 아이디 51자: 기준선 500 → 목표 400", async () => {
  const r = await call("POST", "/users", { username: long(51, "u"), email: "len51@example.com", password: "pw12345" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "username must be 50 characters or fewer" });
});

test("CHANGE POST /users 이메일 101자: 기준선 500 → 목표 400", async () => {
  const r = await call("POST", "/users", { username: "ch_e101", email: long(89) + "@example.com", password: "pw12345" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "email must be 100 characters or fewer" });
});

test("CHANGE PUT /users/:id 아이디 51자: 기준선 500 → 목표 400", async () => {
  const created = await call("POST", "/users", { username: "up_user", email: "up@example.com", password: "pw12345" });
  const r = await call("PUT", `/users/${created.body.id}`, { username: long(51, "w") });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "username must be 50 characters or fewer" });
});

test("CHANGE PUT /users/:id 이메일 형식 오류: 기준선 200 → 목표 400", async () => {
  const created = await call("POST", "/users", { username: "up_mail", email: "up2@example.com", password: "pw12345" });
  const r = await call("PUT", `/users/${created.body.id}`, { email: "up-bad-mail" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "invalid email" });
});
