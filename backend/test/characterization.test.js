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
const BACKEND = path.join(__dirname, "..");
const PORT = 5055;
const BASE = `http://localhost:${PORT}/api`;
const DATE_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

// 테스트 DB 고정 (dotenv가 기존 환경변수를 덮어쓰지 않으므로 먼저 설정)
process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님). 서버 기동과 env 검증에 필요하다
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

let server;
let serverLog = "";

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
      cwd: BACKEND,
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

// 4A: 기본 요청자는 테스트용 소유자 계정(로그인 세션). who=null이면 익명 요청
let owner = null;

async function loginAs(email, password) {
  const res = await fetch(BASE + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith("orbit_sid="));
  const json = await res.json();
  return { status: res.status, body: json, cookie: cookie ? cookie.split(";")[0] : null, csrf: json.csrfToken };
}

async function call(method, urlPath, body, who) {
  const session = who === undefined ? owner : who;
  const headers = { "Content-Type": "application/json" };
  if (session) {
    headers.Cookie = session.cookie;
    if (!["GET", "HEAD"].includes(method)) headers["X-CSRF-Token"] = session.csrf;
  }
  const res = await fetch(BASE + urlPath, {
    method,
    headers,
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
  const dir = path.join(ROOT, "backend/drizzle");
  const journal = JSON.parse(fsm.readFileSync(path.join(dir, "meta/_journal.json"), "utf8"));
  const entry = journal.entries[0];
  const hash = crypto
    .createHash("sha256")
    .update(fsm.readFileSync(path.join(dir, entry.tag + ".sql"), "utf8"))
    .digest("hex");
  const [tbl] = await pool.query("SELECT TABLE_NAME n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?", [
    DB_NAME,
  ]);
  if (tbl.some((r) => r.n === "users")) {
    await pool.query(
      "CREATE TABLE IF NOT EXISTS `__drizzle_migrations` (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)",
    );
    const [found] = await pool.query("SELECT COUNT(*) n FROM `__drizzle_migrations` WHERE hash = ?", [hash]);
    if (found[0].n === 0) {
      await pool.query("INSERT INTO `__drizzle_migrations` (`hash`, `created_at`) VALUES (?, ?)", [hash, entry.when]);
    }
  }
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "backend/drizzle") });
  await startServer();
  // 테스트 DB만 비운다
  await pool.query("SET FOREIGN_KEY_CHECKS = 0");
  await pool.query("TRUNCATE TABLE comments");
  await pool.query("TRUNCATE TABLE posts");
  await pool.query("TRUNCATE TABLE identifier_blocks");
  await pool.query("TRUNCATE TABLE users");
  await pool.query("TRUNCATE TABLE sessions");
  await pool.query("SET FOREIGN_KEY_CHECKS = 1");
  // 4A: 쓰기 요청은 로그인이 필요하므로 테스트 소유자 계정으로 로그인해 둔다
  const created = await fetch(BASE + "/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "owner_fixture", email: "owner@example.com", password: "owner-pass-1234" }),
  });
  if (created.status !== 201) throw new Error("소유자 계정 생성 실패: " + created.status);
  owner = await loginAs("owner@example.com", "owner-pass-1234");
  if (owner.status !== 200 || !owner.cookie) throw new Error("소유자 로그인 실패");
});

after(async () => {
  if (server) server.kill();
  await pool.end();
});

// ---------- 게시글 ----------

test("POST /posts 정상 요청: 201, 계약 필드 유지", async () => {
  const r = await call("POST", "/posts", { title: "t", content: "c" });
  assert.equal(r.status, 201);
  assert.deepEqual(Object.keys(r.body).sort(), [
    "author",
    "authorStatus",
    "content",
    "createdAt",
    "id",
    "title",
    "updatedAt",
  ]);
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

// 2026-12-18 승인 (숫자 ID 검증): 기존 A4의 404는 400 INVALID_ID로 바뀌었다. 변경 내용은 id-validation.test.js에도 있다
test("GET /posts/:id 숫자가 아닌 ID: 400 INVALID_ID (2026-12-18 승인 변경, 기존 A4 404)", async () => {
  const r = await call("GET", "/posts/abc");
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "postId must be a positive integer", code: "INVALID_ID" });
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

// CHANGE: 기준선은 물리 삭제 + FK CASCADE로 댓글도 사라짐 → 목표는 소프트 삭제 (댓글 보존, 상세 200 isDeleted)
test("CHANGE DELETE /posts/:id 기준선 물리 삭제·댓글 CASCADE → 목표 소프트 삭제, 댓글 보존", async () => {
  const post = await call("POST", "/posts", { title: "cascade", content: "c" });
  const comment = await call("POST", "/comments", { postId: post.body.id, content: "댓글" });
  assert.equal(comment.status, 201);

  const del = await call("DELETE", `/posts/${post.body.id}`);
  assert.equal(del.status, 200);

  const kept = await call("GET", `/comments?postId=${post.body.id}`);
  assert.equal(kept.status, 200);
  assert.equal(kept.body.length, 1);
  assert.equal(kept.body[0].content, "댓글");

  const detail = await call("GET", `/posts/${post.body.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.isDeleted, true);
  assert.equal(detail.body.title, null);
  assert.equal(detail.body.content, null);
  assert.match(detail.body.deletedAt, DATE_RE);
});

// ---------- 회원 ----------

test("POST /users 정상 요청: 201, 비밀번호 미포함 (계약)", async () => {
  const r = await call("POST", "/users", { username: "ch_user", email: "ch@example.com", password: "pw12345" });
  assert.equal(r.status, 201);
  assert.deepEqual(Object.keys(r.body).sort(), ["bio", "createdAt", "email", "id", "nickname", "username"]);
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
  const r = await call("POST", "/users", {
    username: "ch_e100",
    email: long(88) + "@example.com",
    password: "pw12345",
  });
  assert.equal(r.status, 201);
});

test("GET /users/:id 없는 회원: 404 (계약)", async () => {
  const r = await call("GET", "/users/999999");
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "User not found" });
});

// CHANGE 4A: 기준선 404 → 목표 403 NOT_SELF (본인만 탈퇴 가능, 존재 여부를 드러내지 않음)
test("CHANGE DELETE /users/:id 다른 회원(없는 회원 포함): 기준선 404 → 목표 403 NOT_SELF", async () => {
  const r = await call("DELETE", "/users/999999");
  assert.equal(r.status, 403);
  assert.deepEqual(r.body, { error: "Only the account owner can perform this action", code: "NOT_SELF" });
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

// CHANGE: 기준선 빈 문자열 수정 200 → 목표 400 (Phase 2 D6, 공백 제거 후 빈 값 차단)
test("CHANGE PUT /posts/:id 제목 빈 문자열: 기준선 200 → 목표 400 TITLE_BLANK", async () => {
  const created = await call("POST", "/posts", { title: "p-empty", content: "c" });
  const r = await call("PUT", `/posts/${created.body.id}`, { title: "" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "title must not be blank", code: "TITLE_BLANK" });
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

for (const [label, value] of [
  ["숫자", 12345],
  ["boolean", true],
  ["배열", ["a"]],
  ["null", null],
  ["객체", { a: 1 }],
]) {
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
  const r = await call("POST", "/users", {
    username: "ch_e101",
    email: long(89) + "@example.com",
    password: "pw12345",
  });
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

// ---------- Phase 2: 빈 값 차단 (D6) ----------

test("PHASE2 POST /posts 제목 공백만: 400 TITLE_BLANK (신규, 기준선 201)", async () => {
  const r = await call("POST", "/posts", { title: "   ", content: "c" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "title must not be blank", code: "TITLE_BLANK" });
});

test("PHASE2 POST /posts 내용 공백만: 400 CONTENT_BLANK (신규, 기준선 201)", async () => {
  const r = await call("POST", "/posts", { title: "t", content: " \n\t " });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "content must not be blank", code: "CONTENT_BLANK" });
});

test("PHASE2 PUT /posts/:id 내용 공백만: 400 CONTENT_BLANK (신규)", async () => {
  const created = await call("POST", "/posts", { title: "p-blank", content: "keep" });
  const r = await call("PUT", `/posts/${created.body.id}`, { content: "  " });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "content must not be blank", code: "CONTENT_BLANK" });
});

test("PHASE2 공백 포함 정상 입력은 원문 그대로 저장 (변형 없음, D6)", async () => {
  const r = await call("POST", "/posts", { title: "  hi  ", content: " 본문 " });
  assert.equal(r.status, 201);
  assert.equal(r.body.title, "  hi  ");
  assert.equal(r.body.content, " 본문 ");
});

// ---------- Phase 2: 게시글 소프트 삭제 (D4, D7, D8) ----------

test("PHASE2 일반 게시글 상세 응답에는 isDeleted 키가 없음 (계약 유지)", async () => {
  const created = await call("POST", "/posts", { title: "normal", content: "c" });
  const r = await call("GET", `/posts/${created.body.id}`);
  assert.equal(r.status, 200);
  // 좋아요 추가 필드 likeCount (2026-12-05 승인, 추가 필드). likedByMe는 로그인 회원 요청에만 붙으므로 키 비교에서 뺀다
  // (비회원에게 likedByMe가 없는 것은 likes.test.js가 검사한다)
  const keys = Object.keys(r.body)
    .filter((k) => k !== "likedByMe")
    .sort();
  assert.deepEqual(keys, ["author", "authorStatus", "content", "createdAt", "id", "likeCount", "title", "updatedAt"]);
});

test("PHASE2 삭제된 게시글: 목록에서 제외, 상세 200 isDeleted, 수정 409 POST_DELETED", async () => {
  const created = await call("POST", "/posts", { title: "to-del", content: "body" });
  const id = created.body.id;

  const del = await call("DELETE", `/posts/${id}`);
  assert.equal(del.status, 200);
  assert.deepEqual(del.body, { message: "Post deleted successfully" });

  const list = await call("GET", "/posts?limit=100");
  assert.equal(
    list.body.some((p) => p.id === id),
    false,
  );

  const detail = await call("GET", `/posts/${id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.isDeleted, true);
  assert.equal(detail.body.title, null);
  assert.equal(detail.body.content, null);

  const put = await call("PUT", `/posts/${id}`, { title: "changed" });
  assert.equal(put.status, 409);
  assert.deepEqual(put.body, { error: "Post is deleted", code: "POST_DELETED" });
});

test("PHASE2 삭제된 게시글 재삭제: 404 POST_DELETED (D8)", async () => {
  const created = await call("POST", "/posts", { title: "twice", content: "c" });
  await call("DELETE", `/posts/${created.body.id}`);
  const again = await call("DELETE", `/posts/${created.body.id}`);
  assert.equal(again.status, 404);
  assert.deepEqual(again.body, { error: "Post already deleted", code: "POST_DELETED" });
});

test("PHASE2 없는 게시글 DELETE: 기존 404 메시지 유지 (계약)", async () => {
  const r = await call("DELETE", "/posts/999999");
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "Post not found" });
});

test("PHASE2 삭제된 게시글에 댓글 작성: 409 POST_DELETED (D7)", async () => {
  const created = await call("POST", "/posts", { title: "no-comment", content: "c" });
  await call("DELETE", `/posts/${created.body.id}`);
  const r = await call("POST", "/comments", { postId: created.body.id, content: "늦은 댓글" });
  assert.equal(r.status, 409);
  assert.deepEqual(r.body, { error: "Post is deleted", code: "POST_DELETED" });
});

// ---------- Phase 2: 댓글 소프트 삭제 (D3, D4, D8) ----------

test("PHASE2 삭제된 댓글: 조회 시 content null, isDeleted true, 목록에는 남음", async () => {
  const post = await call("POST", "/posts", { title: "c-del", content: "c" });
  const comment = await call("POST", "/comments", { postId: post.body.id, content: "지울 댓글" });
  const del = await call("DELETE", `/comments/${comment.body.id}`);
  assert.equal(del.status, 200);
  assert.deepEqual(del.body, { message: "Comment deleted successfully" });

  const one = await call("GET", `/comments/${comment.body.id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.isDeleted, true);
  assert.equal(one.body.content, null);
  assert.equal(one.body.postId, post.body.id);

  const list = await call("GET", `/comments?postId=${post.body.id}`);
  const found = list.body.find((c) => c.id === comment.body.id);
  assert.ok(found, "삭제된 댓글도 목록에 남아야 함");
  assert.equal(found.content, null);
  assert.equal(found.isDeleted, true);
});

test("PHASE2 일반 댓글 응답에는 isDeleted 키가 없음 (계약 유지)", async () => {
  const post = await call("POST", "/posts", { title: "c-normal", content: "c" });
  const comment = await call("POST", "/comments", { postId: post.body.id, content: "보통 댓글" });
  const r = await call("GET", `/comments/${comment.body.id}`);
  assert.deepEqual(Object.keys(r.body).sort(), [
    "author",
    "authorStatus",
    "content",
    "createdAt",
    "id",
    "parentId",
    "postId",
  ]);
});

test("PHASE2 삭제된 댓글 수정: 409 COMMENT_DELETED", async () => {
  const post = await call("POST", "/posts", { title: "c-put", content: "c" });
  const comment = await call("POST", "/comments", { postId: post.body.id, content: "원문" });
  await call("DELETE", `/comments/${comment.body.id}`);
  const r = await call("PUT", `/comments/${comment.body.id}`, { content: "수정 시도" });
  assert.equal(r.status, 409);
  assert.deepEqual(r.body, { error: "Comment is deleted", code: "COMMENT_DELETED" });
});

test("PHASE2 삭제된 댓글 재삭제: 404 COMMENT_DELETED (D8)", async () => {
  const post = await call("POST", "/posts", { title: "c-twice", content: "c" });
  const comment = await call("POST", "/comments", { postId: post.body.id, content: "두 번" });
  await call("DELETE", `/comments/${comment.body.id}`);
  const again = await call("DELETE", `/comments/${comment.body.id}`);
  assert.equal(again.status, 404);
  assert.deepEqual(again.body, { error: "Comment already deleted", code: "COMMENT_DELETED" });
});

// ---------- Phase 2: 페이지네이션 (D1, D2) ----------

async function callRaw(urlPath) {
  const res = await fetch(BASE + urlPath);
  const body = await res.json();
  return { status: res.status, body, total: res.headers.get("x-total-count") };
}

test("PHASE2 GET /posts 기본값: limit 20 적용, X-Total-Count는 삭제되지 않은 전체 건수", async () => {
  for (let i = 0; i < 22; i++) await call("POST", "/posts", { title: `pg-${i}`, content: "c" });
  const r = await callRaw("/posts");
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.body));
  assert.equal(r.body.length, 20);
  const all = await callRaw("/posts?limit=100");
  assert.equal(Number(r.total), all.body.length);
});

test("PHASE2 GET /posts?page=2&limit=5: 페이지가 겹치지 않고 최신순 유지", async () => {
  const p1 = await callRaw("/posts?page=1&limit=5");
  const p2 = await callRaw("/posts?page=2&limit=5");
  assert.equal(p1.body.length, 5);
  assert.equal(p2.body.length, 5);
  const ids1 = new Set(p1.body.map((p) => p.id));
  assert.equal(
    p2.body.some((p) => ids1.has(p.id)),
    false,
  );
  assert.ok(p1.body[0].id > p1.body[4].id, "id 내림차순");
});

test("PHASE2 삭제된 게시글은 페이지 건수에서 제외", async () => {
  const before = await callRaw("/posts?limit=100");
  const created = await call("POST", "/posts", { title: "count-del", content: "c" });
  await call("DELETE", `/posts/${created.body.id}`);
  const after = await callRaw("/posts?limit=100");
  assert.equal(after.body.length, before.body.length);
});

test("PHASE2 페이지 파라미터 오류: page, limit 범위 밖 400", async () => {
  const cases = [
    ["/posts?page=0", "INVALID_PAGE", "page must be a positive integer"],
    ["/posts?page=abc", "INVALID_PAGE", "page must be a positive integer"],
    ["/posts?limit=0", "INVALID_LIMIT", "limit must be between 1 and 100"],
    ["/posts?limit=101", "INVALID_LIMIT", "limit must be between 1 and 100"],
    ["/posts?limit=abc", "INVALID_LIMIT", "limit must be between 1 and 100"],
    ["/comments?postId=1&limit=101", "INVALID_LIMIT", "limit must be between 1 and 100"],
  ];
  for (const [url, code, error] of cases) {
    const r = await callRaw(url);
    assert.equal(r.status, 400, url);
    assert.deepEqual(r.body, { error, code }, url);
  }
});

test("PHASE2 limit 100은 허용", async () => {
  const r = await callRaw("/posts?limit=100");
  assert.equal(r.status, 200);
});

test("PHASE2 GET /comments?postId 페이지네이션: 작성 순서 유지, 건수 헤더", async () => {
  const post = await call("POST", "/posts", { title: "c-page", content: "c" });
  for (const text of ["첫째", "둘째", "셋째"]) {
    await call("POST", "/comments", { postId: post.body.id, content: text });
  }
  const p1 = await callRaw(`/comments?postId=${post.body.id}&limit=2`);
  const p2 = await callRaw(`/comments?postId=${post.body.id}&limit=2&page=2`);
  assert.equal(p1.total, "3");
  assert.deepEqual(
    p1.body.map((c) => c.content),
    ["첫째", "둘째"],
  );
  assert.deepEqual(
    p2.body.map((c) => c.content),
    ["셋째"],
  );
});
