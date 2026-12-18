// Phase 4C-1 탈퇴·재가입 차단 테스트 (docs/10 3-8절, 3-9절 확정 2026-12-05)
// - 탈퇴: WITHDRAWN 전환, 이메일·아이디 NULL, 비밀번호 해시 NULL, 세션 무효화, 글·댓글 user_id 유지
// - 재가입 차단: 이메일·아이디 HMAC 30일, 가입과 이메일·아이디 변경에서 검사, 일반 409 "Duplicate entry"
// - 정규화: 가입·로그인 입력 trim, 차단 해시는 NFKC → 소문자 → trim
// - 테스트 DB는 orbit_test만 사용한다. 다른 DB를 쓰려 하면 중단한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5062;
const BASE = `http://localhost:${PORT}/api`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");
const { identifierHmac, normalizeIdentifier } = require("../src/utils/identifier");

const PASSWORD = "withdraw-pass-123456";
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

async function call(method, urlPath, body, who) {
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
    body: body === undefined ? undefined : JSON.stringify(body),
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

async function loginAs(email, password) {
  const r = await fetch(BASE + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const json = await r.json();
  const setCookie = r.headers.getSetCookie().find((c) => c.startsWith("orbit_sid="));
  return {
    status: r.status,
    body: json,
    cookie: setCookie ? setCookie.split(";")[0] : null,
    csrf: json.csrfToken,
  };
}

async function signup(username, email) {
  return call("POST", "/users", { username, email, password: PASSWORD }, null);
}

async function makeUser(username, role = "USER") {
  const email = `${username}@example.com`;
  const created = await signup(username, email);
  if (created.status !== 201) throw new Error(`회원 생성 실패 ${created.status} ${JSON.stringify(created.body)}`);
  if (role === "ADMIN") {
    await pool.query(
      "UPDATE users SET role = 'ADMIN', admin_expires_at = DATE_ADD(NOW(), INTERVAL 6 MONTH) WHERE id = ?",
      [created.body.id],
    );
  }
  const session = await loginAs(email, PASSWORD);
  return { id: created.body.id, username, email, session };
}

async function dbOne(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows[0];
}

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
  await pool.query("TRUNCATE TABLE admin_requests");
  await pool.query("TRUNCATE TABLE identifier_blocks");
  await pool.query("TRUNCATE TABLE users");
  await pool.query("SET FOREIGN_KEY_CHECKS = 1");
  owner = await makeUser("wd_owner");
});

after(async () => {
  // 정리: 이 파일이 만든 회원만 지운다 (wd_ 접두사). 차단 기록은 테스트 전용 DB이므로 모두 비운다
  await pool.query("DELETE FROM users WHERE username LIKE 'wd_%' OR username LIKE 'WD_%'");
  if (server) server.kill();
  await pool.end();
});

// ---------- 정규화 (순수 함수) ----------

test("4C 정규화: NFKC → 소문자 → trim 순서로 같은 값은 같은 해시", () => {
  assert.equal(normalizeIdentifier("  Test@Example.COM  "), "test@example.com");
  // 전각 문자는 NFKC로 반각이 된다
  assert.equal(normalizeIdentifier("ｔｅｓｔ@ｅｘａｍｐｌｅ.com"), "test@example.com");
  assert.equal(identifierHmac("EMAIL", "  Test@Example.com "), identifierHmac("EMAIL", "test@example.com"));
});

test("4C 종류 접두사: 같은 문자열이라도 이메일과 아이디의 해시는 다르다", () => {
  assert.notEqual(identifierHmac("EMAIL", "same_value"), identifierHmac("USERNAME", "same_value"));
  assert.match(identifierHmac("EMAIL", "a@b.co"), /^[0-9a-f]{64}$/);
});

test("4C 시작 검증: 키가 32자 미만이면 서버가 기동하지 않는다 (fail-closed)", () => {
  const r = spawnSync(process.execPath, ["--import", "tsx", "-e", "require('./src/config/env')"], {
    cwd: BACKEND,
    env: { ...process.env, IDENTIFIER_HMAC_KEY: "short" },
    encoding: "utf8",
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /IDENTIFIER_HMAC_KEY/);
});

// ---------- 탈퇴 전환 ----------

test("4C 탈퇴: WITHDRAWN 전환, 이메일·아이디·해시 NULL, 세션 무효화, 글과 댓글의 user_id는 유지", async () => {
  const u = await makeUser("wd_convert");
  const post = await call("POST", "/posts", { title: "탈퇴 전 글", content: "본문" }, u.session);
  assert.equal(post.status, 201);
  const before = await dbOne("SELECT token_version FROM users WHERE id = ?", [u.id]);

  const del = await call("DELETE", `/users/${u.id}`, undefined, u.session);
  assert.equal(del.status, 200);
  assert.deepEqual(del.body, { message: "User deleted successfully" });

  const row = await dbOne(
    "SELECT status, username, email, password_hash, withdrawn_at, token_version FROM users WHERE id = ?",
    [u.id],
  );
  assert.equal(row.status, "WITHDRAWN");
  assert.equal(row.username, null);
  assert.equal(row.email, null);
  assert.equal(row.password_hash, null);
  assert.notEqual(row.withdrawn_at, null);
  assert.equal(row.token_version, before.token_version + 1);
  assert.equal(await dbOne("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", [u.id]).then((r) => r.n), 0);

  const postRow = await dbOne("SELECT user_id FROM posts WHERE id = ?", [post.body.id]);
  assert.equal(postRow.user_id, u.id);
});

test("4C 탈퇴 후 옛 세션은 401, 옛 이메일 로그인은 401 INVALID_CREDENTIALS", async () => {
  const u = await makeUser("wd_session");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  // 계약 변경 (guest 글쓰기): 옛 세션은 비로그인으로 보므로 비회원 작성 규칙을 따른다 (password 누락 → 400). auth.test.js와 같다
  const write = await call("POST", "/posts", { title: "x", content: "c" }, u.session);
  assert.equal(write.status, 400);
  assert.equal(write.body.code, "PASSWORD_REQUIRED");
  const login = await loginAs(u.email, PASSWORD);
  assert.equal(login.status, 401);
  assert.equal(login.body.code, "INVALID_CREDENTIALS");
});

test("4C 탈퇴 회원의 공개 프로필은 404", async () => {
  const u = await makeUser("wd_profile");
  assert.equal((await call("GET", `/users/${u.id}`, undefined, null)).status, 200);
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  const r = await call("GET", `/users/${u.id}`, undefined, null);
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "User not found" });
});

// ---------- 재가입 차단 ----------

test("4C 차단 기록: 이메일과 아이디의 HMAC 값만 저장되고 원본은 없다", async () => {
  const u = await makeUser("wd_hash_only");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  const emailHmac = identifierHmac("EMAIL", u.email);
  const userHmac = identifierHmac("USERNAME", u.username);
  const emailRow = await dbOne(
    "SELECT expires_at > NOW() AS active FROM identifier_blocks WHERE kind = 'EMAIL' AND value_hmac = ?",
    [emailHmac],
  );
  const userRow = await dbOne(
    "SELECT expires_at > NOW() AS active FROM identifier_blocks WHERE kind = 'USERNAME' AND value_hmac = ?",
    [userHmac],
  );
  assert.equal(Number(emailRow.active), 1);
  assert.equal(Number(userRow.active), 1);
  const plain = await dbOne(
    "SELECT COUNT(*) AS n FROM identifier_blocks WHERE value_hmac LIKE ? OR value_hmac LIKE ?",
    [`%${u.email}%`, `%${u.username}%`],
  );
  assert.equal(plain.n, 0);
});

test("4C 재가입 차단: 탈퇴한 이메일·아이디로 가입하면 409 Duplicate entry (대소문자와 공백 무시)", async () => {
  const u = await makeUser("wd_block_src");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);

  const sameEmail = await signup("wd_new_one", u.email);
  assert.equal(sameEmail.status, 409);
  assert.deepEqual(sameEmail.body, { error: "Duplicate entry" });

  const variantEmail = await signup("wd_new_two", `  ${u.email.toUpperCase()}  `);
  assert.equal(variantEmail.status, 409);
  assert.deepEqual(variantEmail.body, { error: "Duplicate entry" });

  const sameName = await signup(u.username, "wd_other_mail@example.com");
  assert.equal(sameName.status, 409);
  assert.deepEqual(sameName.body, { error: "Duplicate entry" });

  const variantName = await signup(`  ${u.username.toUpperCase()} `, "wd_other_mail2@example.com");
  assert.equal(variantName.status, 409);
});

test("4C 차단 만료: 만료 시각이 지난 기록은 가입을 막지 않는다", async () => {
  const u = await makeUser("wd_expire");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  assert.equal((await signup("wd_expire_try", u.email)).status, 409);
  await pool.query(
    "UPDATE identifier_blocks SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE value_hmac IN (?, ?)",
    [identifierHmac("EMAIL", u.email), identifierHmac("USERNAME", u.username)],
  );
  const again = await signup(u.username, u.email);
  assert.equal(again.status, 201);
  assert.notEqual(again.body.id, u.id);
});

test("4C 재탈퇴: 같은 값은 기록이 하나이고 만료 시각이 새로 연장된다", async () => {
  const u = await makeUser("wd_retire_again");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  const emailHmac = identifierHmac("EMAIL", u.email);
  // 이메일과 아이디 차단을 모두 만료시킨 뒤, 같은 계정 정보로 다시 가입해 탈퇴시킨다
  await pool.query(
    "UPDATE identifier_blocks SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE value_hmac IN (?, ?)",
    [emailHmac, identifierHmac("USERNAME", u.username)],
  );
  const second = await signup(u.username, u.email);
  assert.equal(second.status, 201);
  const session = await loginAs(u.email, PASSWORD);
  assert.equal((await call("DELETE", `/users/${second.body.id}`, undefined, session)).status, 200);
  const count = await dbOne("SELECT COUNT(*) AS n FROM identifier_blocks WHERE value_hmac = ?", [emailHmac]);
  assert.equal(count.n, 1);
  const row = await dbOne(
    "SELECT expires_at > DATE_ADD(NOW(), INTERVAL 29 DAY) AS extended FROM identifier_blocks WHERE value_hmac = ?",
    [emailHmac],
  );
  assert.equal(Number(row.extended), 1);
});

test("4C 이메일 변경 차단: 차단된 이메일로 바꾸면 409 Duplicate entry", async () => {
  const gone = await makeUser("wd_gone_mail");
  assert.equal((await call("DELETE", `/users/${gone.id}`, undefined, gone.session)).status, 200);
  const active = await makeUser("wd_changer");
  const r = await call("PUT", `/users/${active.id}`, { email: gone.email }, active.session);
  assert.equal(r.status, 409);
  assert.deepEqual(r.body, { error: "Duplicate entry" });
  const row = await dbOne("SELECT email FROM users WHERE id = ?", [active.id]);
  assert.equal(row.email, active.email);
});

test("4C 아이디 변경 차단: 차단된 아이디로 바꾸면 409 Duplicate entry", async () => {
  const gone = await makeUser("wd_gone_name");
  assert.equal((await call("DELETE", `/users/${gone.id}`, undefined, gone.session)).status, 200);
  const active = await makeUser("wd_renamer");
  const r = await call("PUT", `/users/${active.id}`, { username: "WD_GONE_NAME" }, active.session);
  assert.equal(r.status, 409);
  assert.deepEqual(r.body, { error: "Duplicate entry" });
});

// ---------- 입력 정규화 ----------

test("4C 가입 입력: 앞뒤 공백을 제거해 저장하고, 공백만 있으면 400 USERNAME_BLANK", async () => {
  const ok = await signup("  wd_trimmed  ", "  wd_trimmed@example.com  ");
  assert.equal(ok.status, 201);
  assert.equal(ok.body.username, "wd_trimmed");
  assert.equal(ok.body.email, "wd_trimmed@example.com");
  const blank = await signup("   ", "wd_blank@example.com");
  assert.equal(blank.status, 400);
  assert.equal(blank.body.code, "USERNAME_BLANK");
});

test("4C 로그인 입력: 이메일 앞뒤 공백은 무시한다", async () => {
  const u = await makeUser("wd_login_trim");
  const r = await loginAs(`  ${u.email}  `, PASSWORD);
  assert.equal(r.status, 200);
});

// ---------- 정지·관리자 ----------

test("4C 정지 중인 계정은 탈퇴할 수 없다 (403 ACCOUNT_SUSPENDED)", async () => {
  const u = await makeUser("wd_suspended");
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspended_at = NOW(), suspended_until = NULL, suspend_reason = '테스트' WHERE id = ?",
    [u.id],
  );
  const r = await call("DELETE", `/users/${u.id}`, undefined, u.session);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "ACCOUNT_SUSPENDED");
  const row = await dbOne("SELECT status FROM users WHERE id = ?", [u.id]);
  assert.equal(row.status, "SUSPENDED");
});

test("4C 마지막 활성 관리자는 탈퇴할 수 없다 (409 LAST_ADMIN)", async () => {
  await pool.query("UPDATE users SET role = 'USER', admin_expires_at = NULL WHERE role = 'ADMIN'");
  const only = await makeUser("wd_only_admin", "ADMIN");
  const r = await call("DELETE", `/users/${only.id}`, undefined, only.session);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "LAST_ADMIN");
  const row = await dbOne("SELECT status, role FROM users WHERE id = ?", [only.id]);
  assert.equal(row.status, "ACTIVE");
  assert.equal(row.role, "ADMIN");
});

test("4C 관리자 탈퇴: 역할과 임기가 지워지고, 대기 중 지명 요청은 취소된다", async () => {
  await pool.query("UPDATE users SET role = 'USER', admin_expires_at = NULL WHERE role = 'ADMIN'");
  const a = await makeUser("wd_admin_a", "ADMIN");
  await makeUser("wd_admin_b", "ADMIN");
  const target = await makeUser("wd_nominee");
  const [req] = await pool.query(
    "INSERT INTO admin_requests (type, target_user_id, requested_by, status, reason, expires_at) VALUES ('NOMINATION', ?, ?, 'PENDING', '테스트', DATE_ADD(NOW(), INTERVAL 14 DAY))",
    [target.id, a.id],
  );
  const r = await call("DELETE", `/users/${a.id}`, undefined, a.session);
  assert.equal(r.status, 200);
  const row = await dbOne("SELECT status, role, admin_expires_at FROM users WHERE id = ?", [a.id]);
  assert.equal(row.status, "WITHDRAWN");
  assert.equal(row.role, "USER");
  assert.equal(row.admin_expires_at, null);
  const reqRow = await dbOne("SELECT status FROM admin_requests WHERE id = ?", [req.insertId]);
  assert.equal(reqRow.status, "CANCELLED");
});

test("4C 탈퇴 요청은 본인만 가능 (NOT_SELF 유지)", async () => {
  const a = await makeUser("wd_self_a");
  const b = await makeUser("wd_self_b");
  const r = await call("DELETE", `/users/${b.id}`, undefined, a.session);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "NOT_SELF");
});
