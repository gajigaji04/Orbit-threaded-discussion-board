// 게시판 만들기 테스트 (2026-12-17, 마이그레이션 0015)
// - 회원과 비회원 모두 만들 수 있다. 만든 게시판은 쓰기 권한 ANY, 목록에 바로 보인다
// - 이름은 필수, 공백만 불가, 50자 이하. 소개 200자 이하, 비회원 닉네임 50자 이하
// - 비회원이 만든 게시판은 IP 값(해시·부분 IP)을 DB에 두되, 응답에는 IP 값이 없다. 회원이 만든 게시판은 IP 값이 없다
// - 정지 회원은 만들 수 없다 (403)
// - 만든 게시판에 바로 글을 쓸 수 있다
// - 테스트 DB는 orbit_test만 사용한다. 데이터는 지우지 않고 bc 접두어로 구분하며 끝에 정리한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5095;
const BASE = `http://localhost:${PORT}/api`;
const PREFIX = `bc${Date.now() % 1000000}_`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "member-pass-123456";
let server;
let serverLog = "";
let seq = 0;

function startServer() {
  serverLog = "";
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
      cwd: BACKEND,
      env: {
        ...process.env,
        PORT: String(PORT),
        DB_NAME: "orbit_test",
        NODE_ENV: "production",
        GUEST_WRITE_LIMIT_MAX: "50",
      },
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
  return { status: res.status, body: json, headers: res.headers, text };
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

async function makeUser(name) {
  seq += 1;
  const username = `${PREFIX}${name}${seq}`;
  const email = `${username}@example.com`;
  const created = await call("POST", "/users", { username, email, password: PASSWORD });
  if (created.status !== 201) throw new Error(`회원 생성 실패 ${created.status}`);
  const session = await loginAs(email, PASSWORD);
  return { id: created.body.id, username, session };
}

async function dbOne(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows[0];
}

let member;

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "backend/drizzle") });
  await startServer();
  member = await makeUser("member");
});

after(async () => {
  // 글이 게시판을 참조하므로 글을 먼저 지운다 (fk_posts_board는 RESTRICT)
  await pool.query("DELETE FROM posts WHERE title LIKE ?", [`${PREFIX}%`]);
  await pool.query("DELETE FROM boards WHERE name LIKE ?", [`${PREFIX}%`]);
  await pool.query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username LIKE ?)", [
    `${PREFIX}%`,
  ]);
  await pool.query("DELETE FROM users WHERE username LIKE ?", [`${PREFIX}%`]);
  if (server) server.kill();
  await pool.end();
});

test("회원은 게시판을 만들 수 있고, 쓰기 권한 ANY로 목록에 바로 보인다", async () => {
  const r = await call("POST", "/boards", { name: `${PREFIX}회원게시판`, description: "소개" }, member.session);
  assert.equal(r.status, 201);
  assert.equal(r.body.writeRole, "ANY");
  assert.equal(r.body.name, `${PREFIX}회원게시판`);
  assert.match(r.body.slug, /^u[0-9a-z]+$/);
  const row = await dbOne("SELECT creator_user_id, guest_ip_hmac FROM boards WHERE id = ?", [r.body.id]);
  assert.equal(row.creator_user_id, member.id);
  assert.equal(row.guest_ip_hmac, null, "회원이 만든 게시판에는 IP 값을 두지 않는다");
  const list = await call("GET", "/boards");
  assert.ok(list.body.some((b) => b.id === r.body.id));
});

test("비회원도 게시판을 만들 수 있다. 응답에는 IP 값이 없고, DB에는 해시와 부분 IP만 있다", async () => {
  const r = await call("POST", "/boards", { name: `${PREFIX}비회원게시판`, nickname: "익명이" });
  assert.equal(r.status, 201);
  assert.equal(r.body.writeRole, "ANY");
  assert.equal("guestIpHmac" in r.body, false);
  assert.equal("guestIpMasked" in r.body, false);
  assert.equal("guestNickname" in r.body, false);
  const row = await dbOne(
    "SELECT creator_user_id, guest_nickname, guest_ip_hmac, guest_ip_masked FROM boards WHERE id = ?",
    [r.body.id],
  );
  assert.equal(row.creator_user_id, null);
  assert.equal(row.guest_nickname, "익명이");
  assert.match(row.guest_ip_hmac, /^[0-9a-f]{64}$/, "원본 IP가 아니라 HMAC 값이다");
});

test("이름 검사: 필수, 공백만 불가, 50자 이하. 소개 200자 이하, 닉네임 50자 이하", async () => {
  const cases = [
    [{ description: "x" }, "name is required"],
    [{ name: "   " }, "name must not be blank"],
    [{ name: "가".repeat(51) }, "name must be 50 characters or fewer"],
    [{ name: "정상", description: "가".repeat(201) }, "description must be 200 characters or fewer"],
    [{ name: "정상", nickname: "가".repeat(51) }, "nickname must be 50 characters or fewer"],
    [{ name: 5 }, "name must be a string"],
  ];
  for (const [body, message] of cases) {
    const r = await call("POST", "/boards", body, member.session);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.body.error, message);
  }
});

test("만든 게시판에 바로 글을 쓸 수 있다", async () => {
  const board = await call("POST", "/boards", { name: `${PREFIX}글쓰기게시판` }, member.session);
  const post = await call(
    "POST",
    "/posts",
    { title: `${PREFIX}새 게시판 글`, content: "본문", boardId: board.body.id },
    member.session,
  );
  assert.equal(post.status, 201);
  const row = await dbOne("SELECT board_id FROM posts WHERE id = ?", [post.body.id]);
  assert.equal(row.board_id, board.body.id);
});

test("정지 회원은 게시판을 만들 수 없다 (403)", async () => {
  const sus = await makeUser("suspended");
  const ok = await call("POST", "/boards", { name: `${PREFIX}정지전` }, sus.session);
  assert.equal(ok.status, 201);
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspend_reason = '테스트', suspended_until = NULL WHERE id = ?",
    [sus.id],
  );
  const r = await call("POST", "/boards", { name: `${PREFIX}정지후` }, sus.session);
  assert.equal(r.status, 403);
});
