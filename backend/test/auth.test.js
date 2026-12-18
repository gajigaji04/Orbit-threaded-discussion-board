// Phase 4A 인증·인가 테스트 (세션, CSRF, 역할, 정지·탈퇴, 작성자 규칙, 관리자 CLI).
// - 테스트 DB는 orbit_test만 사용한다. 다른 DB를 쓰려 하면 중단한다.
// - 실행: npm run test:server (characterization.test.js와 순차 실행)
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5056;
const BASE = `http://localhost:${PORT}/api`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님). 서버 기동과 env 검증에 필요하다
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "auth-pass-123456";
let server;
let serverLog = "";

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
      cwd: BACKEND,
      env: { ...process.env, PORT: String(PORT), DB_NAME: "orbit_test", NODE_ENV: "production" },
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

// 기본 요청자는 owner 세션 (who 생략). who=null이면 익명, {cookie, csrf}를 넘기면 그 사용자로 요청.
// csrf가 undefined인 세션은 헤더를 보내지 않는다 (누락 테스트용).
async function call(method, urlPath, body, who) {
  // owner는 사용자 객체({id, email, session})이므로 세션은 owner.session이다
  const session = who === undefined ? owner.session : who;
  const headers = { "Content-Type": "application/json" };
  if (session) {
    headers.Cookie = session.cookie;
    if (!["GET", "HEAD"].includes(method) && session.csrf !== undefined) {
      headers["X-CSRF-Token"] = session.csrf;
    }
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
  return { status: res.status, body: json, headers: res.headers };
}

async function loginAs(email, password) {
  const r = await call("POST", "/auth/login", { email, password }, null);
  const setCookie = r.headers.getSetCookie().find((c) => c.startsWith("orbit_sid="));
  return {
    status: r.status,
    body: r.body,
    cookie: setCookie ? setCookie.split(";")[0] : null,
    csrf: r.body.csrfToken,
    setCookie,
  };
}

async function makeUser(username, role = "USER") {
  const email = `${username}@example.com`;
  const created = await call("POST", "/users", { username, email, password: PASSWORD }, null);
  if (created.status !== 201) throw new Error(`회원 생성 실패 ${created.status}`);
  // 4B-2부터 ADMIN 역할은 유효한 임기(admin_expires_at)가 있어야 유효하다
  if (role === "ADMIN") {
    await pool.query(
      "UPDATE users SET role = 'ADMIN', admin_expires_at = DATE_ADD(NOW(), INTERVAL 6 MONTH) WHERE id = ?",
      [created.body.id],
    );
  } else if (role !== "USER") {
    await pool.query("UPDATE users SET role = ? WHERE id = ?", [role, created.body.id]);
  }
  const session = await loginAs(email, PASSWORD);
  return { id: created.body.id, email, session };
}

async function dbOne(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows[0];
}

const sha256 = (v) => crypto.createHash("sha256").update(v).digest("hex");

let owner = null;

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "backend/drizzle") });
  await startServer();
  await pool.query("SET FOREIGN_KEY_CHECKS = 0");
  await pool.query("TRUNCATE TABLE sessions");
  await pool.query("TRUNCATE TABLE comments");
  await pool.query("TRUNCATE TABLE posts");
  await pool.query("TRUNCATE TABLE identifier_blocks");
  await pool.query("TRUNCATE TABLE users");
  await pool.query("SET FOREIGN_KEY_CHECKS = 1");
  owner = await makeUser("auth_owner");
});

after(async () => {
  if (server) server.kill();
  await pool.end();
});

// ---------- 로그인과 세션 ----------

// 계약 변경 (docs/10 3-10절, 2026-12-05): 비로그인 게시글 작성은 비회원 글쓰기로 받는다. password가 없으면 400 PASSWORD_REQUIRED
test("4A 비로그인 쓰기: 회원 글 수정·삭제와 댓글 작성은 401 AUTH_REQUIRED, 비회원 글 작성은 password 필요", async () => {
  // 계약 변경 (docs/10 3-10절, 2026-12-05): 비로그인 게시글 작성은 비회원 글쓰기로 받는다. password가 없으면 400
  const post = await call("POST", "/posts", { title: "t", content: "c" }, null);
  assert.equal(post.status, 400);
  assert.deepEqual(post.body, { error: "password is required", code: "PASSWORD_REQUIRED" });

  // 회원 글을 만든 뒤 비로그인 수정·삭제는 세션을 요구한다
  const member = await call("POST", "/posts", { title: "회원 글", content: "c" });
  assert.equal(member.status, 201);
  const put = await call("PUT", `/posts/${member.body.id}`, { title: "x" }, null);
  assert.equal(put.status, 401);
  const del = await call("DELETE", `/posts/${member.body.id}`, undefined, null);
  assert.equal(del.status, 401);
  // 계약 변경 (docs/10 3-11절): 비로그인 댓글은 비회원 댓글이므로 비밀번호 필수 검사를 받는다 (닉네임은 선택, 2026-12-17)
  const comment = await call("POST", "/comments", { postId: member.body.id, content: "x" }, null);
  assert.equal(comment.status, 400);
  assert.equal(comment.body.code, "PASSWORD_REQUIRED");
});

test("4A 로그인 실패: 잘못된 비밀번호와 없는 이메일은 같은 401 응답", async () => {
  const wrong = await call("POST", "/auth/login", { email: owner.email, password: "wrong-password" }, null);
  const missing = await call("POST", "/auth/login", { email: "nobody@example.com", password: "wrong-password" }, null);
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, { error: "Invalid email or password", code: "INVALID_CREDENTIALS" });
  assert.deepEqual(missing.body, wrong.body);
});

test("4A 로그인 입력: 누락 400, 타입 오류 400", async () => {
  const missing = await call("POST", "/auth/login", { email: "a@example.com" }, null);
  assert.equal(missing.status, 400);
  assert.deepEqual(missing.body, { error: "email and password are required" });
  const type = await call("POST", "/auth/login", { email: 123, password: PASSWORD }, null);
  assert.equal(type.status, 400);
  assert.deepEqual(type.body, { error: "email must be a string" });
});

test("4A 로그인 성공: httpOnly·SameSite=Lax 쿠키, 응답에 비밀번호 해시와 이메일 키 없음", async () => {
  const r = await loginAs(owner.email, PASSWORD);
  assert.equal(r.status, 200);
  assert.match(r.setCookie, /HttpOnly/);
  assert.match(r.setCookie, /SameSite=Lax/);
  assert.match(r.setCookie, /Path=\//);
  assert.ok(!JSON.stringify(r.body).includes("password"), "응답에 password 관련 키가 있으면 안 됨");
  assert.deepEqual(Object.keys(r.body.user).sort(), ["email", "id", "role", "status", "username"]);
  assert.equal(r.body.user.role, "USER");
  assert.equal(r.body.user.status, "ACTIVE");
});

test("4A 세션 토큰은 원문이 아니라 해시로 저장된다", async () => {
  const raw = owner.session.cookie.split("=")[1];
  const row = await dbOne("SELECT token_hash FROM sessions WHERE token_hash = ?", [sha256(raw)]);
  assert.ok(row, "쿠키 값의 SHA-256이 세션 행으로 저장돼 있어야 함");
  const rawRow = await dbOne("SELECT token_hash FROM sessions WHERE token_hash = ?", [raw]);
  assert.equal(rawRow, undefined);
});

test("4A 내 정보: 로그인 상태에서 /auth/me는 역할·상태와 CSRF 토큰을 준다", async () => {
  const r = await call("GET", "/auth/me");
  assert.equal(r.status, 200);
  assert.equal(r.body.user.id, owner.id);
  assert.equal(r.body.csrfToken, owner.session.csrf);
});

// 2026-12-18: 세션이 없으면 /auth/me는 401이 아니라 204 (본문 없음). 로그인 여부 확인은 오류가 아니다 (docs/04)
test("4A 위조 쿠키(존재하지 않는 세션, 형식 오류)는 204 (세션 없음)", async () => {
  const fake = { cookie: `orbit_sid=${crypto.randomBytes(32).toString("hex")}`, csrf: "x" };
  const r = await call("GET", "/auth/me", undefined, fake);
  assert.equal(r.status, 204);
  const malformed = await call("GET", "/auth/me", undefined, { cookie: "orbit_sid=not-a-token", csrf: "x" });
  assert.equal(malformed.status, 204);
});

test("4A 만료된 세션은 204 (세션 없음)", async () => {
  const u = await makeUser("auth_expired");
  await pool.query("UPDATE sessions SET expires_at = NOW() - INTERVAL 1 MINUTE WHERE token_hash = ?", [
    sha256(u.session.cookie.split("=")[1]),
  ]);
  const r = await call("GET", "/auth/me", undefined, u.session);
  assert.equal(r.status, 204);
});

test("4A 세션이 없으면 /auth/me는 204이고 본문이 없다 (다른 API는 여전히 401)", async () => {
  // null은 세션 없이 보내라는 뜻 (undefined는 기본 owner 세션)
  const r = await call("GET", "/auth/me", undefined, null);
  assert.equal(r.status, 204);
  // 로그인이 필요한 다른 API(로그아웃)는 세션이 없으면 여전히 401이다
  const other = await call("POST", "/auth/logout", undefined, null);
  assert.equal(other.status, 401);
  assert.equal(other.body.code, "AUTH_REQUIRED");
});

// ---------- CSRF ----------

test("4A CSRF: 로그인 상태의 쓰기 요청은 헤더가 없거나 틀리면 403 CSRF_INVALID", async () => {
  const none = await call(
    "POST",
    "/posts",
    { title: "csrf", content: "c" },
    { cookie: owner.session.cookie, csrf: undefined },
  );
  assert.equal(none.status, 403);
  assert.deepEqual(none.body, { error: "CSRF token missing or invalid", code: "CSRF_INVALID" });
  const wrong = await call(
    "POST",
    "/posts",
    { title: "csrf", content: "c" },
    { cookie: owner.session.cookie, csrf: "0".repeat(64) },
  );
  assert.equal(wrong.status, 403);
  // 비로그인 요청은 CSRF 대상이 아니다 (비회원 글쓰기, password 필요)
  const ok = await call("POST", "/posts", { title: "csrf ok", content: "c", password: "pw-1234" });
  assert.equal(ok.status, 201);
});

test("4A CSRF: 다른 세션의 CSRF 토큰으로는 쓰기 요청이 통과하지 않는다", async () => {
  const other = await makeUser("auth_csrf_other");
  const r = await call(
    "POST",
    "/posts",
    { title: "cross", content: "c" },
    { cookie: owner.session.cookie, csrf: other.session.csrf },
  );
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "CSRF_INVALID");
});

// ---------- 로그아웃 ----------

test("4A 로그아웃: CSRF 토큰 필요, 이후 같은 쿠키는 401", async () => {
  const u = await makeUser("auth_logout");
  const noCsrf = await call("POST", "/auth/logout", undefined, { cookie: u.session.cookie, csrf: undefined });
  assert.equal(noCsrf.status, 403);
  const out = await call("POST", "/auth/logout", undefined, u.session);
  assert.equal(out.status, 200);
  assert.match(out.headers.get("set-cookie"), /Max-Age=0/);
  const after = await call("GET", "/auth/me", undefined, u.session);
  assert.equal(after.status, 204);
});

// ---------- 작성자 규칙 ----------

test("4A 작성자 본인만 게시글을 수정·삭제한다 (타인은 403 NOT_AUTHOR)", async () => {
  const a = await makeUser("auth_author_a");
  const b = await makeUser("auth_author_b");
  const created = await call("POST", "/posts", { title: "A의 글", content: "c" }, a.session);
  assert.equal(created.status, 201);
  const row = await dbOne("SELECT user_id FROM posts WHERE id = ?", [created.body.id]);
  assert.equal(row.user_id, a.id);
  const byOther = await call("PUT", `/posts/${created.body.id}`, { title: "탈취" }, b.session);
  assert.equal(byOther.status, 403);
  assert.deepEqual(byOther.body, { error: "Only the author can modify this content", code: "NOT_AUTHOR" });
  const delOther = await call("DELETE", `/posts/${created.body.id}`, undefined, b.session);
  assert.equal(delOther.status, 403);
  const byAuthor = await call("PUT", `/posts/${created.body.id}`, { title: "A가 수정" }, a.session);
  assert.equal(byAuthor.status, 200);
  assert.equal(byAuthor.body.title, "A가 수정");
});

test("4A 댓글도 작성자 본인만 수정·삭제한다", async () => {
  const a = await makeUser("auth_cmt_a");
  const b = await makeUser("auth_cmt_b");
  const post = await call("POST", "/posts", { title: "댓글 대상", content: "c" }, a.session);
  const cmt = await call("POST", "/comments", { postId: post.body.id, content: "A의 댓글" }, a.session);
  assert.equal(cmt.status, 201);
  const byOther = await call("PUT", `/comments/${cmt.body.id}`, { content: "탈취" }, b.session);
  assert.equal(byOther.status, 403);
  assert.equal(byOther.body.code, "NOT_AUTHOR");
  const delOther = await call("DELETE", `/comments/${cmt.body.id}`, undefined, b.session);
  assert.equal(delOther.status, 403);
  const byAuthor = await call("PUT", `/comments/${cmt.body.id}`, { content: "A가 수정" }, a.session);
  assert.equal(byAuthor.status, 200);
});

test("4A 작성자 정보가 없는 글: 일반 사용자는 수정·삭제 403, 관리자는 가능", async () => {
  const [legacy] = await pool.query("INSERT INTO posts (title, content) VALUES ('기존 글', 'c')");
  const id = legacy.insertId;
  const user = await makeUser("auth_legacy_user");
  const putUser = await call("PUT", `/posts/${id}`, { title: "x" }, user.session);
  assert.equal(putUser.status, 403);
  assert.deepEqual(putUser.body, {
    error: "Only an administrator can modify content without an author",
    code: "NOT_AUTHOR",
  });
  const delUser = await call("DELETE", `/posts/${id}`, undefined, user.session);
  assert.equal(delUser.status, 403);

  const admin = await makeUser("auth_legacy_admin", "ADMIN");
  const putAdmin = await call("PUT", `/posts/${id}`, { title: "관리자 수정" }, admin.session);
  assert.equal(putAdmin.status, 200);
  const delAdmin = await call("DELETE", `/posts/${id}`, undefined, admin.session);
  assert.equal(delAdmin.status, 200);
});

test("4A 작성자 정보가 없는 댓글: 일반 사용자는 수정 403, 관리자는 가능", async () => {
  const [post] = await pool.query("INSERT INTO posts (title, content) VALUES ('댓글 기존 글', 'c')");
  const [cmt] = await pool.query("INSERT INTO comments (post_id, content) VALUES (?, '기존 댓글')", [post.insertId]);
  const user = await makeUser("auth_legacy_cmt_user");
  const r1 = await call("PUT", `/comments/${cmt.insertId}`, { content: "x" }, user.session);
  assert.equal(r1.status, 403);
  const admin = await makeUser("auth_legacy_cmt_admin", "ADMIN");
  const r2 = await call("PUT", `/comments/${cmt.insertId}`, { content: "관리자 수정" }, admin.session);
  assert.equal(r2.status, 200);
});

// ---------- 정지·탈퇴·토큰 무효화 ----------

test("4A 무기한 정지: 기존 세션은 쓰기 403 ACCOUNT_SUSPENDED, 읽기는 유지, 로그인은 사유와 함께 403", async () => {
  const u = await makeUser("auth_suspend_forever");
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspend_reason = '반복 광고', suspended_until = NULL WHERE id = ?",
    [u.id],
  );
  const write = await call("POST", "/posts", { title: "정지 중", content: "c" }, u.session);
  assert.equal(write.status, 403);
  assert.equal(write.body.code, "ACCOUNT_SUSPENDED");
  assert.equal(write.body.suspendReason, "반복 광고");
  assert.equal(write.body.suspendedUntil, null);
  const read = await call("GET", "/posts", undefined, null);
  assert.equal(read.status, 200);
  const me = await call("GET", "/auth/me", undefined, u.session);
  assert.equal(me.status, 200);
  assert.equal(me.body.user.status, "SUSPENDED");
  const login = await loginAs(u.email, PASSWORD);
  assert.equal(login.status, 403);
  assert.equal(login.body.code, "ACCOUNT_SUSPENDED");
});

test("4A 기간제 정지: 기간이 남으면 차단, 기간이 지나면 요청 시점에 자동 해제", async () => {
  const u = await makeUser("auth_suspend_term");
  await pool.query("UPDATE users SET status = 'SUSPENDED', suspended_until = NOW() + INTERVAL 1 DAY WHERE id = ?", [
    u.id,
  ]);
  const blocked = await loginAs(u.email, PASSWORD);
  assert.equal(blocked.status, 403);
  assert.ok(blocked.body.suspendedUntil, "해제 예정 시각이 응답에 있어야 함");
  await pool.query("UPDATE users SET suspended_until = NOW() - INTERVAL 1 MINUTE WHERE id = ?", [u.id]);
  const again = await loginAs(u.email, PASSWORD);
  assert.equal(again.status, 200);
  assert.equal(again.body.user.status, "ACTIVE");
  const write = await call("POST", "/posts", { title: "해제 후", content: "c" }, again);
  assert.equal(write.status, 201);
});

// 4C-1 계약 변경 (docs/10 3-9절): 탈퇴는 WITHDRAWN 전환과 이메일·아이디 익명화다.
// 익명화 후에는 옛 이메일로 로그인할 수 없으므로 ACCOUNT_WITHDRAWN은 API로 도달하지 않는다 (INVALID_CREDENTIALS).
test("4C 탈퇴 계정: 옛 세션은 회원 쓰기로 통하지 않고(비회원 취급, password 필요), 옛 이메일 로그인은 401 INVALID_CREDENTIALS", async () => {
  const u = await makeUser("auth_withdrawn");
  const del = await call("DELETE", `/users/${u.id}`, undefined, u.session);
  assert.equal(del.status, 200);
  // 무효 세션은 익명 요청과 같다. 회원 글은 만들 수 없고 비회원 글 규칙(password 필요)이 적용된다 (docs/10 3-10절)
  const write = await call("POST", "/posts", { title: "탈퇴 후", content: "c" }, u.session);
  assert.equal(write.status, 400);
  assert.equal(write.body.code, "PASSWORD_REQUIRED");
  const login = await loginAs(u.email, PASSWORD);
  assert.equal(login.status, 401);
  assert.equal(login.body.code, "INVALID_CREDENTIALS");
});

test("4A token_version 증가: 기존 세션은 즉시 401", async () => {
  const u = await makeUser("auth_tv");
  await pool.query("UPDATE users SET token_version = token_version + 1 WHERE id = ?", [u.id]);
  const r = await call("GET", "/auth/me", undefined, u.session);
  assert.equal(r.status, 204);
});

test("4A 역할은 요청마다 DB에서 읽는다: 로그인 중 승격과 강등이 바로 반영", async () => {
  const u = await makeUser("auth_role_live");
  await pool.query(
    "UPDATE users SET role = 'ADMIN', admin_expires_at = DATE_ADD(NOW(), INTERVAL 6 MONTH) WHERE id = ?",
    [u.id],
  );
  assert.equal((await call("GET", "/auth/me", undefined, u.session)).body.user.role, "ADMIN");
  await pool.query("UPDATE users SET role = 'USER' WHERE id = ?", [u.id]);
  assert.equal((await call("GET", "/auth/me", undefined, u.session)).body.user.role, "USER");
});

// ---------- 회원 권한 우회 점검 ----------

test("4A 회원가입 요청에 role을 넣어도 USER로 만들어진다", async () => {
  const r = await call(
    "POST",
    "/users",
    { username: "auth_sneaky", email: "sneaky@example.com", password: PASSWORD, role: "ADMIN" },
    null,
  );
  assert.equal(r.status, 201);
  const row = await dbOne("SELECT role, status FROM users WHERE id = ?", [r.body.id]);
  assert.equal(row.role, "USER");
  assert.equal(row.status, "ACTIVE");
});

test("4A 본인 수정에 role·status를 넣어도 바뀌지 않는다", async () => {
  const u = await makeUser("auth_mass");
  const r = await call(
    "PUT",
    `/users/${u.id}`,
    { username: "auth_mass2", role: "ADMIN", status: "WITHDRAWN", token_version: 99 },
    u.session,
  );
  assert.equal(r.status, 200);
  const row = await dbOne("SELECT role, status FROM users WHERE id = ?", [u.id]);
  assert.equal(row.role, "USER");
  assert.equal(row.status, "ACTIVE");
});

test("4A 타인 회원 수정·탈퇴는 403 NOT_SELF", async () => {
  const a = await makeUser("auth_self_a");
  const b = await makeUser("auth_self_b");
  const put = await call("PUT", `/users/${b.id}`, { username: "탈취" }, a.session);
  assert.equal(put.status, 403);
  assert.equal(put.body.code, "NOT_SELF");
  const del = await call("DELETE", `/users/${b.id}`, undefined, a.session);
  assert.equal(del.status, 403);
  assert.equal(del.body.code, "NOT_SELF");
});

test("4A 공개 회원 목록은 제공하지 않는다: GET /api/users는 404", async () => {
  const list = await call("GET", "/users", undefined, null);
  assert.equal(list.status, 404);
  assert.deepEqual(list.body, { error: "Not Found" });
});

test("4A 공개 회원 상세에는 이메일이 없다", async () => {
  const one = await call("GET", `/users/${owner.id}`, undefined, null);
  assert.equal(one.status, 200);
  assert.deepEqual(Object.keys(one.body).sort(), ["bio", "id", "nickname", "username"]);
});

test("4A 관리자 비밀번호 12자 미만은 400 ADMIN_PASSWORD_TOO_SHORT, 12자 이상이면 변경 후 기존 세션 무효", async () => {
  const admin = await makeUser("auth_admin_pw", "ADMIN");
  const short = await call("PUT", `/users/${admin.id}`, { password: "x".repeat(11) }, admin.session);
  assert.equal(short.status, 400);
  assert.deepEqual(short.body, {
    error: "password must be 12 characters or more for administrators",
    code: "ADMIN_PASSWORD_TOO_SHORT",
  });
  const ok = await call("PUT", `/users/${admin.id}`, { password: "x".repeat(12) }, admin.session);
  assert.equal(ok.status, 200);
  const after = await call("GET", "/auth/me", undefined, admin.session);
  assert.equal(after.status, 204);
});

test("4A 일반 회원 비밀번호에는 길이 정책을 두지 않는다 (기존 동작 유지)", async () => {
  const u = await makeUser("auth_user_pw");
  const r = await call("PUT", `/users/${u.id}`, { password: "abc" }, u.session);
  assert.equal(r.status, 200);
});

test("4A 비밀번호가 문자열이 아니면 400 password must be a string", async () => {
  const u = await makeUser("auth_pw_type");
  const r = await call("PUT", `/users/${u.id}`, { password: 12345678901234 }, u.session);
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "password must be a string" });
});

// [의도된 변경, 4C-1] 탈퇴는 WITHDRAWN 전환이다. 글의 user_id는 유지되고 (작성자 연결 보존), 세션만 끊긴다 (docs/10 3-8절).
test("4A 본인 탈퇴: 작성한 글은 남고 작성자 연결이 유지되며, 세션은 끊긴다", async () => {
  const u = await makeUser("auth_leaver");
  const post = await call("POST", "/posts", { title: "탈퇴 예정 글", content: "c" }, u.session);
  assert.equal(post.status, 201);
  const del = await call("DELETE", `/users/${u.id}`, undefined, u.session);
  assert.equal(del.status, 200);
  const row = await dbOne("SELECT user_id FROM posts WHERE id = ?", [post.body.id]);
  assert.equal(row.user_id, u.id);
  const left = await dbOne("SELECT COUNT(*) n FROM sessions WHERE user_id = ?", [u.id]);
  assert.equal(Number(left.n), 0);
  const after = await call("GET", "/auth/me", undefined, u.session);
  assert.equal(after.status, 204);
});

// ---------- 관리자 CLI ----------

// [의도된 변경, 4B-2] CLI는 활성 관리자가 0명일 때만 실행된다 (docs/10 2-9-7-1, E3).
// 기존 4A 테스트는 활성 관리자가 있는 상태에서 승격했으므로 새 계약에 맞춰 다시 쓴다.
// 사유(--reason)는 필수이고, 비밀번호는 --set-password가 있을 때만 바꾼다 (E2).
const CLI_SCRIPT = "src/scripts/admin-create.ts";
function runCli(args, password) {
  return spawnSync(process.execPath, ["--import", "tsx", CLI_SCRIPT, ...args], {
    cwd: BACKEND,
    env: { ...process.env, DB_NAME: "orbit_test", ORBIT_ADMIN_PASSWORD: password ?? "" },
    encoding: "utf8",
  });
}

test("4A 관리자 CLI: 활성 관리자가 있으면 409 CLI_NOT_ALLOWED 상응 거부 (지명 절차 사용)", async () => {
  await demoteAllAdmins();
  await makeUser("auth_cli_blocker", "ADMIN");
  const target = await makeUser("auth_cli_blocked");
  const r = runCli(["--email", target.email, "--reason", "테스트"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /active administrator/);
  const row = await dbOne("SELECT role FROM users WHERE email = ?", [target.email]);
  assert.equal(row.role, "USER");
  await demoteAllAdmins();
});

test("4A 관리자 CLI: 사유 누락·짧은 비밀번호는 거부, 0명 상태에서 올바른 값이면 ADMIN 승격과 기존 세션 무효화", async () => {
  await demoteAllAdmins();
  const target = await makeUser("auth_cli_target");
  const noReason = runCli(["--email", target.email]);
  assert.notEqual(noReason.status, 0);
  assert.match(noReason.stderr + noReason.stdout, /--reason/);

  const short = runCli(["--email", target.email, "--reason", "테스트", "--set-password"], "short");
  assert.notEqual(short.status, 0);
  assert.match(short.stderr + short.stdout, /12자 이상/);
  const before = await dbOne("SELECT role FROM users WHERE email = ?", [target.email]);
  assert.equal(before.role, "USER");

  // 로그는 지우지 않으므로 이번 실행 전 마지막 id를 기준으로 새 행만 센다 (TRUNCATE로 회원 id가 재사용될 수 있음)
  const logBase = await dbOne("SELECT COALESCE(MAX(id), 0) AS m FROM admin_action_logs");
  const ok = runCli(["--email", target.email, "--reason", "테스트 복구", "--set-password"], "cli-admin-password-12");
  assert.equal(ok.status, 0, ok.stderr + ok.stdout);
  const promoted = await dbOne("SELECT role, admin_expires_at FROM users WHERE email = ?", [target.email]);
  assert.equal(promoted.role, "ADMIN");
  assert.notEqual(promoted.admin_expires_at, null);
  const old = await call("GET", "/auth/me", undefined, target.session);
  assert.equal(old.status, 204, "무효화된 세션은 /auth/me에서 세션 없음(204)");
  const relogin = await loginAs(target.email, "cli-admin-password-12");
  assert.equal(relogin.status, 200);
  assert.equal(relogin.body.user.role, "ADMIN");
  const logs = await dbOne(
    "SELECT COUNT(*) n FROM admin_action_logs WHERE action = 'ADMIN_CLI_GRANT' AND target_id = ? AND actor_type = 'CLI' AND id > ?",
    [target.id, logBase.m],
  );
  assert.equal(Number(logs.n), 1);
  await demoteAllAdmins();
});

// ---------- 역할 미들웨어 (라우트 연결 전 단위 검증) ----------

test("4A requireRole: USER는 403 FORBIDDEN_ROLE, 비로그인은 401, ADMIN은 통과", async () => {
  const express = require("express");
  const { requireRole } = require("../src/middleware/auth");
  const app = express();
  app.use((req, _res, next) => {
    const role = req.get("x-test-role");
    if (role) {
      req.auth = {
        userId: 1,
        role,
        tokenHash: "x",
        username: "u",
        email: "e",
        status: "ACTIVE",
        suspendedUntil: null,
        suspendReason: null,
        csrfToken: "c",
      };
    }
    next();
  });
  const admin = express.Router();
  admin.use(requireRole("ADMIN"));
  admin.get("/ping", (_req, res) => res.json({ ok: true }));
  app.use("/admin", admin);
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: err.message, code: err.code }));
  const srv = app.listen(0);
  await new Promise((r) => srv.once("listening", r));
  const port = srv.address().port;
  try {
    const user = await fetch(`http://localhost:${port}/admin/ping`, { headers: { "x-test-role": "USER" } });
    assert.equal(user.status, 403);
    assert.deepEqual(await user.json(), { error: "Insufficient role", code: "FORBIDDEN_ROLE" });
    const anon = await fetch(`http://localhost:${port}/admin/ping`);
    assert.equal(anon.status, 401);
    const adminRes = await fetch(`http://localhost:${port}/admin/ping`, { headers: { "x-test-role": "ADMIN" } });
    assert.equal(adminRes.status, 200);
  } finally {
    srv.close();
  }
});

// ---------- Phase 4A 보완 ----------

const { db } = require("../src/db/client");
const schema = require("../src/db/schema");
const { eq } = require("drizzle-orm");
const { FixedWindowLimiter } = require("../src/utils/rateLimiter");
const { assertNotLastActiveAdmin } = require("../src/services/adminGuard");
const { isSecureCookie } = require("../src/utils/cookie");

// 테스트 설정: 다른 관리자를 모두 일반 회원으로 내려서 활성 관리자 수를 통제한다
async function demoteAllAdmins() {
  await pool.query("UPDATE users SET role = 'USER' WHERE role = 'ADMIN'");
}

async function activeAdminCount() {
  const row = await dbOne(
    "SELECT COUNT(*) n FROM users WHERE role = 'ADMIN' AND (status = 'ACTIVE' OR (status = 'SUSPENDED' AND suspended_until IS NOT NULL AND suspended_until <= NOW()))",
  );
  return Number(row.n);
}

// ----- 1. 마지막 관리자 보호 -----

test("4A보완 마지막 관리자 본인 탈퇴: 409 LAST_ADMIN, 계정과 세션 유지", async () => {
  await demoteAllAdmins();
  const admin = await makeUser("guard_sole", "ADMIN");
  const r = await call("DELETE", `/users/${admin.id}`, undefined, admin.session);
  assert.equal(r.status, 409);
  assert.deepEqual(r.body, { error: "At least one active administrator must remain", code: "LAST_ADMIN" });
  const row = await dbOne("SELECT role, status FROM users WHERE id = ?", [admin.id]);
  assert.equal(row.role, "ADMIN");
  assert.equal(row.status, "ACTIVE");
  assert.equal((await call("GET", "/auth/me", undefined, admin.session)).status, 200);
});

test("4A보완 마지막 관리자가 있어도 일반 회원 탈퇴는 영향을 받지 않는다", async () => {
  await demoteAllAdmins();
  await makeUser("guard_sole_for_user", "ADMIN");
  const user = await makeUser("guard_plain_leaver");
  const r = await call("DELETE", `/users/${user.id}`, undefined, user.session);
  assert.equal(r.status, 200);
});

test("4A보완 관리자가 둘이면 한 명은 탈퇴할 수 있고, 남은 마지막 관리자는 409", async () => {
  await demoteAllAdmins();
  const a = await makeUser("guard_a", "ADMIN");
  const b = await makeUser("guard_b", "ADMIN");
  assert.equal((await call("DELETE", `/users/${a.id}`, undefined, a.session)).status, 200);
  const r = await call("DELETE", `/users/${b.id}`, undefined, b.session);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "LAST_ADMIN");
  assert.equal(await activeAdminCount(), 1);
});

test("4A보완 정지된 관리자는 활성 관리자 수에서 빠진다", async () => {
  await demoteAllAdmins();
  const a = await makeUser("guard_active", "ADMIN");
  const b = await makeUser("guard_suspended_admin", "ADMIN");
  await pool.query("UPDATE users SET status = 'SUSPENDED', suspended_until = NULL WHERE id = ?", [b.id]);
  const r = await call("DELETE", `/users/${a.id}`, undefined, a.session);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "LAST_ADMIN");
});

test("4A보완 정지 기간이 지난 관리자는 활성으로 계산되어 다른 관리자의 탈퇴를 허용한다", async () => {
  await demoteAllAdmins();
  const a = await makeUser("guard_term_a", "ADMIN");
  const b = await makeUser("guard_term_b", "ADMIN");
  await pool.query("UPDATE users SET status = 'SUSPENDED', suspended_until = NOW() - INTERVAL 1 MINUTE WHERE id = ?", [
    b.id,
  ]);
  const r = await call("DELETE", `/users/${a.id}`, undefined, a.session);
  assert.equal(r.status, 200);
});

test("4A보완 동시 탈퇴 요청: 관리자 둘이 동시에 자기 계정을 지워도 마지막 한 명은 남는다 (3회 반복)", async () => {
  for (let round = 0; round < 3; round += 1) {
    await demoteAllAdmins();
    const a = await makeUser(`guard_race_a${round}`, "ADMIN");
    const b = await makeUser(`guard_race_b${round}`, "ADMIN");
    const [ra, rb] = await Promise.all([
      call("DELETE", `/users/${a.id}`, undefined, a.session),
      call("DELETE", `/users/${b.id}`, undefined, b.session),
    ]);
    assert.deepEqual([ra.status, rb.status].sort(), [200, 409], `round ${round}`);
    assert.equal(await activeAdminCount(), 1, `round ${round}: 활성 관리자는 1명이어야 함`);
  }
});

test("4A보완 서비스 계층 가드: 강등과 정지를 같은 트랜잭션 규칙으로 막는다 (4B 재사용 경로)", async () => {
  await demoteAllAdmins();
  const sole = await makeUser("guard_svc_sole", "ADMIN");
  await assert.rejects(
    db.transaction(async (tx) => {
      await assertNotLastActiveAdmin(tx, sole.id);
      await tx.update(schema.users).set({ role: "USER" }).where(eq(schema.users.id, sole.id));
    }),
    (err) => err.code === "LAST_ADMIN" && err.status === 409,
  );
  await assert.rejects(
    db.transaction(async (tx) => {
      await assertNotLastActiveAdmin(tx, sole.id);
      await tx.update(schema.users).set({ status: "SUSPENDED" }).where(eq(schema.users.id, sole.id));
    }),
    (err) => err.code === "LAST_ADMIN",
  );
  const row = await dbOne("SELECT role, status FROM users WHERE id = ?", [sole.id]);
  assert.equal(row.role, "ADMIN", "막힌 강등은 DB에 반영되지 않아야 함");
  assert.equal(row.status, "ACTIVE", "막힌 정지는 DB에 반영되지 않아야 함");

  const second = await makeUser("guard_svc_second", "ADMIN");
  await db.transaction(async (tx) => {
    await assertNotLastActiveAdmin(tx, second.id);
    await tx.update(schema.users).set({ role: "USER" }).where(eq(schema.users.id, second.id));
  });
  assert.equal((await dbOne("SELECT role FROM users WHERE id = ?", [second.id])).role, "USER");
});

test("4A보완 동시 강등·정지: 관리자 둘에 대한 두 변경 중 하나만 성공한다", async () => {
  await demoteAllAdmins();
  const a = await makeUser("guard_mix_a", "ADMIN");
  const b = await makeUser("guard_mix_b", "ADMIN");
  const demote = (id) =>
    db.transaction(async (tx) => {
      await assertNotLastActiveAdmin(tx, id);
      await tx.update(schema.users).set({ role: "USER" }).where(eq(schema.users.id, id));
    });
  const suspend = (id) =>
    db.transaction(async (tx) => {
      await assertNotLastActiveAdmin(tx, id);
      await tx
        .update(schema.users)
        .set({ status: "SUSPENDED", suspendReason: "동시성 테스트" })
        .where(eq(schema.users.id, id));
    });
  const results = await Promise.allSettled([demote(a.id), suspend(b.id)]);
  const ok = results.filter((r) => r.status === "fulfilled").length;
  const failed = results.filter((r) => r.status === "rejected");
  assert.equal(ok, 1, "정확히 하나만 성공해야 함");
  assert.equal(failed[0].reason.code, "LAST_ADMIN");
  assert.equal(await activeAdminCount(), 1);
});

// ----- 2. 정지 계정, CSRF, 쓰기 라우트 -----

test("4A보완 정지 계정: 회원 PUT·DELETE와 댓글 작성·수정·삭제는 403 ACCOUNT_SUSPENDED", async () => {
  const u = await makeUser("guard_susp_user");
  const post = await call("POST", "/posts", { title: "정지 전 글", content: "c" }, u.session);
  const cmt = await call("POST", "/comments", { postId: post.body.id, content: "정지 전 댓글" }, u.session);
  assert.equal(cmt.status, 201);
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspend_reason = '테스트', suspended_until = NULL WHERE id = ?",
    [u.id],
  );

  const put = await call("PUT", `/users/${u.id}`, { username: "정지중변경" }, u.session);
  assert.equal(put.status, 403);
  assert.equal(put.body.code, "ACCOUNT_SUSPENDED");
  const del = await call("DELETE", `/users/${u.id}`, undefined, u.session);
  assert.equal(del.status, 403);
  assert.equal(del.body.code, "ACCOUNT_SUSPENDED");
  assert.ok(await dbOne("SELECT id FROM users WHERE id = ?", [u.id]), "정지 중 탈퇴가 실행되면 안 됨");

  const newCmt = await call("POST", "/comments", { postId: post.body.id, content: "정지 중 댓글" }, u.session);
  assert.equal(newCmt.status, 403);
  assert.equal(newCmt.body.code, "ACCOUNT_SUSPENDED");
  const editCmt = await call("PUT", `/comments/${cmt.body.id}`, { content: "정지 중 수정" }, u.session);
  assert.equal(editCmt.status, 403);
  const delCmt = await call("DELETE", `/comments/${cmt.body.id}`, undefined, u.session);
  assert.equal(delCmt.status, 403);
  const row = await dbOne("SELECT deleted_at, content FROM comments WHERE id = ?", [cmt.body.id]);
  assert.equal(row.deleted_at, null);
  assert.equal(row.content, "정지 전 댓글");
});

test("4A보완 회원 PUT·DELETE: CSRF 헤더가 없거나 틀리면 403 CSRF_INVALID이고 아무것도 바뀌지 않는다", async () => {
  const u = await makeUser("guard_csrf_user");
  const noPut = await call("PUT", `/users/${u.id}`, { username: "x" }, { cookie: u.session.cookie, csrf: undefined });
  assert.equal(noPut.status, 403);
  assert.equal(noPut.body.code, "CSRF_INVALID");
  const wrongPut = await call(
    "PUT",
    `/users/${u.id}`,
    { username: "x" },
    { cookie: u.session.cookie, csrf: "0".repeat(64) },
  );
  assert.equal(wrongPut.status, 403);
  assert.equal(wrongPut.body.code, "CSRF_INVALID");
  const noDel = await call("DELETE", `/users/${u.id}`, undefined, { cookie: u.session.cookie, csrf: undefined });
  assert.equal(noDel.status, 403);
  const wrongDel = await call("DELETE", `/users/${u.id}`, undefined, {
    cookie: u.session.cookie,
    csrf: "f".repeat(64),
  });
  assert.equal(wrongDel.status, 403);
  const row = await dbOne("SELECT username FROM users WHERE id = ?", [u.id]);
  assert.equal(row.username, "guard_csrf_user");
});

test("4A보완 모든 쓰기 라우트는 비로그인 요청을 401 AUTH_REQUIRED로 막는다 (비회원 글·댓글 작성 POST는 제외)", async () => {
  const member = await call("POST", "/posts", { title: "보호할 회원 글", content: "c" });
  assert.equal(member.status, 201);
  const author = await makeUser("guard_comment_author");
  const memberComment = await call(
    "POST",
    "/comments",
    { postId: member.body.id, content: "회원 댓글" },
    author.session,
  );
  assert.equal(memberComment.status, 201);
  const writes = [
    ["PUT", `/posts/${member.body.id}`, { title: "x" }],
    ["DELETE", `/posts/${member.body.id}`, undefined],
    ["PUT", `/comments/${memberComment.body.id}`, { content: "x" }],
    ["DELETE", `/comments/${memberComment.body.id}`, undefined],
    ["PUT", "/users/1", { username: "x" }],
    ["DELETE", "/users/1", undefined],
    ["POST", "/auth/logout", undefined],
  ];
  for (const [method, path, body] of writes) {
    const r = await call(method, path, body, null);
    assert.equal(r.status, 401, `${method} ${path}`);
    assert.equal(r.body.code, "AUTH_REQUIRED", `${method} ${path}`);
  }
});

test("4A보완 회귀: 정상 사용자의 로그인→글→댓글→수정→삭제 흐름은 그대로 동작한다", async () => {
  const u = await makeUser("guard_regression");
  const post = await call("POST", "/posts", { title: "회귀 글", content: "c" }, u.session);
  assert.equal(post.status, 201);
  const cmt = await call("POST", "/comments", { postId: post.body.id, content: "회귀 댓글" }, u.session);
  assert.equal(cmt.status, 201);
  assert.equal((await call("PUT", `/posts/${post.body.id}`, { title: "회귀 글 수정" }, u.session)).status, 200);
  assert.equal((await call("PUT", `/comments/${cmt.body.id}`, { content: "수정" }, u.session)).status, 200);
  assert.equal((await call("DELETE", `/comments/${cmt.body.id}`, undefined, u.session)).status, 200);
  assert.equal((await call("DELETE", `/posts/${post.body.id}`, undefined, u.session)).status, 200);
  const put = await call("PUT", `/users/${u.id}`, { username: "guard_regression2" }, u.session);
  assert.equal(put.status, 200);
});

// ----- 3. Secure 쿠키와 CORS -----

test("4A보완 Secure 판정: development와 test에서만 끄고, 나머지는 켠다", () => {
  assert.equal(isSecureCookie("development"), false);
  assert.equal(isSecureCookie("test"), false);
  assert.equal(isSecureCookie("production"), true);
  assert.equal(isSecureCookie("staging"), true);
  assert.equal(isSecureCookie(""), true);
});

test("4A보완 운영 설정(NODE_ENV=production)의 로그인 응답에는 Secure 쿠키가 붙는다", async () => {
  const r = await loginAs(owner.session.body.user.email, PASSWORD);
  assert.equal(r.status, 200);
  assert.match(r.setCookie, /Secure/);
  assert.match(r.setCookie, /HttpOnly/);
  assert.match(r.setCookie, /SameSite=Lax/);
});

test("4A보완 CORS: 다른 출처의 사전 요청에 credentials 허용 헤더가 없다", async () => {
  const r = await fetch(BASE + "/posts", {
    method: "OPTIONS",
    headers: {
      Origin: "https://evil.example",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type,x-csrf-token",
    },
  });
  assert.equal(r.headers.get("access-control-allow-credentials"), null);
});

// ----- 4. 로그인 속도 제한 -----

test("4A보완 속도 제한 단위: 창 안에서 한도에 닿으면 막히고, 창이 끝나면 풀린다", () => {
  let t = 0;
  const l = new FixedWindowLimiter(2, 1000, () => t);
  l.hit("k");
  assert.equal(l.isLimited("k"), false);
  l.hit("k");
  assert.equal(l.isLimited("k"), true);
  assert.equal(l.retryAfterSec("k"), 1);
  assert.equal(l.isLimited("other"), false, "키는 서로 독립");
  t = 999;
  assert.equal(l.isLimited("k"), true);
  t = 1000;
  assert.equal(l.isLimited("k"), false);
  assert.equal(l.retryAfterSec("k"), 0);
  l.hit("k");
  assert.equal(l.isLimited("k"), false, "새 창은 0에서 다시 센다");
});

test("4A보완 로그인 계정 제한: 5회 실패 후에는 맞는 비밀번호도 429, 다른 계정은 영향 없음", async () => {
  const u = await makeUser("rl_account");
  for (let i = 0; i < 5; i += 1) {
    const r = await call("POST", "/auth/login", { email: u.email, password: "wrong-password" }, null);
    assert.equal(r.status, 401);
    assert.equal(r.body.code, "INVALID_CREDENTIALS");
  }
  const locked = await call("POST", "/auth/login", { email: u.email, password: PASSWORD }, null);
  assert.equal(locked.status, 429);
  assert.equal(locked.body.code, "LOGIN_RATE_LIMITED");
  assert.ok(locked.body.retryAfterSec > 0);
  assert.ok(Number(locked.headers.get("retry-after")) > 0, "Retry-After 헤더가 있어야 함");

  const other = await makeUser("rl_other_account");
  assert.equal(other.session.status, 200);
});

test("4A보완 로그인 계정 제한: 이메일 대소문자가 달라도 같은 계정으로 센다", async () => {
  const u = await makeUser("rl_case");
  for (const email of [u.email, u.email.toUpperCase(), u.email, u.email.toUpperCase(), u.email]) {
    const r = await call("POST", "/auth/login", { email, password: "wrong-password" }, null);
    assert.equal(r.status, 401);
  }
  const locked = await call("POST", "/auth/login", { email: u.email.toUpperCase(), password: PASSWORD }, null);
  assert.equal(locked.status, 429);
});

test("4A보완 로그인 계정 제한: 성공하면 실패 횟수가 초기화된다", async () => {
  const u = await makeUser("rl_reset");
  const fail = () => call("POST", "/auth/login", { email: u.email, password: "wrong-password" }, null);
  for (let i = 0; i < 4; i += 1) assert.equal((await fail()).status, 401);
  assert.equal((await loginAs(u.email, PASSWORD)).status, 200);
  for (let i = 0; i < 4; i += 1) assert.equal((await fail()).status, 401);
  assert.equal((await loginAs(u.email, PASSWORD)).status, 200, "성공 뒤 4회 실패는 아직 제한이 아님");
});

// ----- 5. 세션 고정과 기존 세션 유지 -----

test("4A보완 세션 고정 방어: 요청자가 고른 쿠키 값으로 로그인해도 그 값은 인증 세션이 되지 않는다", async () => {
  const u = await makeUser("fix_victim");
  const chosen = crypto.randomBytes(32).toString("hex");
  const r = await call(
    "POST",
    "/auth/login",
    { email: u.email, password: PASSWORD },
    { cookie: `orbit_sid=${chosen}`, csrf: undefined },
  );
  assert.equal(r.status, 200);
  const issued = r.headers.getSetCookie().find((c) => c.startsWith("orbit_sid="));
  const issuedValue = issued.split(";")[0].split("=")[1];
  assert.notEqual(issuedValue, chosen, "새 토큰을 발급해야 함");
  assert.equal(await dbOne("SELECT token_hash FROM sessions WHERE token_hash = ?", [sha256(chosen)]), undefined);
  const withChosen = await call("GET", "/auth/me", undefined, { cookie: `orbit_sid=${chosen}`, csrf: "x" });
  assert.equal(withChosen.status, 204, "요청자가 고른 쿠키는 세션이 아니므로 /auth/me는 세션 없음(204)");
});

test("4A보완 기존 세션 유지: 같은 계정으로 다시 로그인해도 이전 세션은 살아 있다 (단일 세션 정책 미도입)", async () => {
  const u = await makeUser("fix_multi");
  const second = await loginAs(u.email, PASSWORD);
  assert.notEqual(second.cookie, u.session.cookie, "매 로그인마다 새 토큰");
  assert.equal((await call("GET", "/auth/me", undefined, u.session)).status, 200);
  assert.equal((await call("GET", "/auth/me", undefined, second)).status, 200);
});

test("4A보완 다른 사용자의 쿠키를 들고 로그인해도 기존 세션은 회수되지 않고, 새 세션은 본인 것이다", async () => {
  const attacker = await makeUser("fix_attacker");
  const victim = await makeUser("fix_user_b");
  // 이미 로그인된 상태의 로그인 요청이므로 해당 세션의 CSRF 토큰이 필요하다
  const r = await call("POST", "/auth/login", { email: victim.email, password: PASSWORD }, attacker.session);
  assert.equal(r.status, 200);
  const cookie = r.headers
    .getSetCookie()
    .find((c) => c.startsWith("orbit_sid="))
    .split(";")[0];
  const me = await call("GET", "/auth/me", undefined, { cookie, csrf: r.body.csrfToken });
  assert.equal(me.body.user.id, victim.id);
  assert.equal((await call("GET", "/auth/me", undefined, attacker.session)).status, 200);
});
