// Phase 4C-2 프로필·작성자 표시 테스트 (docs/10 4절, 3-9절 확정 2026-12-05)
// - 닉네임: 가입 시 아이디를 기본값으로 복사, 중복 허용, 빈 값이면 아이디로 되돌림, 50자 이하 (구현 기본값)
// - 자기소개: 300자 이하, 공개 프로필에 포함
// - 공개 프로필: 아이디, 닉네임, 자기소개만 (이메일·createdAt 제외). 탈퇴 회원은 404
// - 글·댓글 응답: author {id, username, nickname}, authorStatus ACTIVE | WITHDRAWN | NONE
// - GET /api/posts?authorId=: 그 회원의 글만, 잘못된 값은 400 INVALID_AUTHOR_ID
// - 테스트 DB는 orbit_test만 사용한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5064;
const BASE = `http://localhost:${PORT}/api`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "profile-pass-123456";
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

async function call(method, urlPath, body, session) {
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
  return { status: res.status, body: json, headers: res.headers };
}

async function loginAs(email, password) {
  const r = await fetch(BASE + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const json = await r.json();
  const setCookie = r.headers.getSetCookie().find((c) => c.startsWith("orbit_sid="));
  return { status: r.status, cookie: setCookie ? setCookie.split(";")[0] : null, csrf: json.csrfToken };
}

async function makeUser(username, nickname) {
  const email = `${username}@example.com`;
  const body = { username, email, password: PASSWORD };
  if (nickname !== undefined) body.nickname = nickname;
  const created = await call("POST", "/users", body);
  if (created.status !== 201) throw new Error(`회원 생성 실패 ${created.status} ${JSON.stringify(created.body)}`);
  const session = await loginAs(email, PASSWORD);
  return { id: created.body.id, username, email, session };
}

async function dbOne(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows[0];
}

let alice = null;
let bob = null;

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
  alice = await makeUser("pf_alice");
  bob = await makeUser("pf_bob", "같은닉네임");
});

after(async () => {
  await pool.query("DELETE FROM users WHERE username LIKE 'pf_%'");
  if (server) server.kill();
  await pool.end();
});

// ---------- 닉네임 ----------

test("4C 닉네임: 가입 시 미입력이면 아이디를 복사하고, 입력하면 그 값을 쓴다", async () => {
  assert.equal(alice.session.status, 200);
  const me = await call("GET", `/users/${alice.id}`, undefined, null);
  assert.equal(me.body.nickname, "pf_alice");
  const r = await call("GET", `/users/${bob.id}`, undefined, null);
  assert.equal(r.body.nickname, "같은닉네임");
});

test("4C 닉네임: 중복을 허용한다 (같은 닉네임으로 다른 회원이 가입 가능)", async () => {
  const dup = await call("POST", "/users", {
    username: "pf_dup",
    email: "pf_dup@example.com",
    password: PASSWORD,
    nickname: "같은닉네임",
  });
  assert.equal(dup.status, 201);
  assert.equal(dup.body.nickname, "같은닉네임");
});

test("4C 닉네임: 빈 값으로 수정하면 아이디로 되돌아간다", async () => {
  const r = await call("PUT", `/users/${alice.id}`, { nickname: "   " }, alice.session);
  assert.equal(r.status, 200);
  assert.equal(r.body.nickname, "pf_alice");
});

test("4C 닉네임: 51자는 400 (구현 기본값 50자 이하)", async () => {
  const r = await call("PUT", `/users/${alice.id}`, { nickname: "가".repeat(51) }, alice.session);
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "nickname must be 50 characters or fewer");
});

test("4C 닉네임: 문자열이 아니면 400 (문자열 자동 변환 금지)", async () => {
  const r = await call("PUT", `/users/${alice.id}`, { nickname: 123 }, alice.session);
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "nickname must be a string");
});

// ---------- 자기소개 ----------

test("4C 자기소개: 300자는 허용, 301자는 400", async () => {
  const ok = await call("PUT", `/users/${alice.id}`, { bio: "소".repeat(300) }, alice.session);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.bio, "소".repeat(300));
  const ng = await call("PUT", `/users/${alice.id}`, { bio: "소".repeat(301) }, alice.session);
  assert.equal(ng.status, 400);
  assert.equal(ng.body.error, "bio must be 300 characters or fewer");
});

// ---------- 공개 프로필 ----------

test("4C 공개 프로필: 아이디·닉네임·자기소개만 포함하고 이메일과 createdAt은 없다", async () => {
  const r = await call("GET", `/users/${alice.id}`, undefined, null);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ["bio", "id", "nickname", "username"]);
  assert.equal(JSON.stringify(r.body).includes("@example.com"), false);
});

test("4C 공개 프로필: 탈퇴 회원은 404", async () => {
  const gone = await makeUser("pf_gone");
  const del = await call("DELETE", `/users/${gone.id}`, undefined, gone.session);
  assert.equal(del.status, 200);
  const r = await call("GET", `/users/${gone.id}`, undefined, null);
  assert.equal(r.status, 404);
});

// ---------- 글·댓글 작성자 표시 ----------

test("4C 작성자 표시: 글 응답에 author와 authorStatus ACTIVE가 붙는다", async () => {
  const created = await call("POST", "/posts", { title: "알리스의 글", content: "본문" }, alice.session);
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.author, { id: alice.id, username: "pf_alice", nickname: "pf_alice" });
  assert.equal(created.body.authorStatus, "ACTIVE");
  const one = await call("GET", `/posts/${created.body.id}`, undefined, null);
  assert.equal(one.body.authorStatus, "ACTIVE");
});

test("4C 작성자 표시: 댓글 응답에도 author와 authorStatus가 붙는다", async () => {
  const post = await call("POST", "/posts", { title: "댓글용", content: "c" }, bob.session);
  const c = await call("POST", "/comments", { postId: post.body.id, content: "댓글" }, alice.session);
  assert.equal(c.status, 201);
  assert.equal(c.body.author.id, alice.id);
  assert.equal(c.body.authorStatus, "ACTIVE");
  const list = await call("GET", `/comments?postId=${post.body.id}`, undefined, null);
  assert.equal(list.body[0].authorStatus, "ACTIVE");
});

test("4C 작성자 표시: 프로필을 수정하면 글의 작성자 닉네임도 바뀐다", async () => {
  const r = await call("PUT", `/users/${bob.id}`, { nickname: "새닉네임" }, bob.session);
  assert.equal(r.status, 200);
  const posts = await call("GET", `/posts?authorId=${bob.id}`, undefined, null);
  assert.equal(
    posts.body.every((p) => p.author.nickname === "새닉네임"),
    true,
  );
});

test("4C 작성자 표시: 탈퇴한 회원의 글은 author null, authorStatus WITHDRAWN으로 남는다", async () => {
  const gone = await makeUser("pf_leaving");
  const post = await call("POST", "/posts", { title: "남는 글", content: "c" }, gone.session);
  const del = await call("DELETE", `/users/${gone.id}`, undefined, gone.session);
  assert.equal(del.status, 200);
  const one = await call("GET", `/posts/${post.body.id}`, undefined, null);
  assert.equal(one.status, 200);
  assert.equal(one.body.author, null);
  assert.equal(one.body.authorStatus, "WITHDRAWN");
  // 글의 user_id는 그대로 남는다 (docs/10 3-6절)
  const row = await dbOne("SELECT user_id FROM posts WHERE id = ?", [post.body.id]);
  assert.equal(row.user_id, gone.id);
});

test("4C 작성자 표시: 작성자 연결이 없는 이전 글은 authorStatus NONE", async () => {
  const [ins] = await pool.query("INSERT INTO posts (title, content, user_id) VALUES ('이전 글', 'c', NULL)");
  const one = await call("GET", `/posts/${ins.insertId}`, undefined, null);
  assert.equal(one.body.author, null);
  assert.equal(one.body.authorStatus, "NONE");
});

// ---------- authorId 필터 ----------

test("4C 작성자 필터: GET /api/posts?authorId= 는 그 회원의 글만, 건수 헤더도 맞춘다", async () => {
  const carol = await makeUser("pf_carol");
  await call("POST", "/posts", { title: "c1", content: "c" }, carol.session);
  await call("POST", "/posts", { title: "c2", content: "c" }, carol.session);
  await call("POST", "/posts", { title: "other", content: "c" }, alice.session);
  const r = await call("GET", `/posts?authorId=${carol.id}`, undefined, null);
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 2);
  assert.equal(
    r.body.every((p) => p.author.id === carol.id),
    true,
  );
  assert.equal(r.headers.get("X-Total-Count"), "2");
});

test("4C 작성자 필터: 잘못된 authorId는 400 INVALID_AUTHOR_ID", async () => {
  for (const bad of ["abc", "0", "-1", "1.5", ""]) {
    const r = await call("GET", `/posts?authorId=${bad}`, undefined, null);
    assert.equal(r.status, 400, `authorId=${bad}`);
    assert.equal(r.body.code, "INVALID_AUTHOR_ID", `authorId=${bad}`);
  }
});

test("4C 작성자 필터: 없는 회원 또는 탈퇴 회원이면 빈 목록 (404가 아니다)", async () => {
  const none = await call("GET", "/posts?authorId=999999", undefined, null);
  assert.equal(none.status, 200);
  assert.deepEqual(none.body, []);
  assert.equal(none.headers.get("X-Total-Count"), "0");
  const leaving = await makeUser("pf_bye");
  await call("POST", "/posts", { title: "bye", content: "c" }, leaving.session);
  await call("DELETE", `/users/${leaving.id}`, undefined, leaving.session);
  const gone = await call("GET", `/posts?authorId=${leaving.id}`, undefined, null);
  assert.equal(gone.status, 200);
  assert.deepEqual(gone.body, []);
});
