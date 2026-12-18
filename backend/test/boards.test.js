// 게시판 쓰기 권한 테스트 (2026-12-17, 마이그레이션 0013)
// - 공지(notice, id 2)는 관리자만 쓴다. 비회원 401 AUTH_REQUIRED, 일반 회원 403 BOARD_WRITE_FORBIDDEN
// - 자유 게시판(free, id 1)은 비회원 포함 누구나 쓴다. boardId를 생략하면 자유 게시판이다
// - 없는 게시판은 404 BOARD_NOT_FOUND. boardId 형식이 잘못되면 400
// - GET /api/posts?boardId= 는 해당 게시판의 글만 준다. GET /api/boards는 목록과 쓰기 권한을 준다
// - 테스트 DB는 orbit_test만 사용한다. 데이터는 지우지 않고 bd 접두어로 구분하며 끝에 정리한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5093;
const BASE = `http://localhost:${PORT}/api`;
const PREFIX = `bd${Date.now() % 1000000}_`;
const FREE = 1;
const NOTICE = 2;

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
      // 비회원 도배 제한은 이 파일 검증과 무관하므로 넉넉히 둔다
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

async function makeUser(name, role = "USER") {
  seq += 1;
  const username = `${PREFIX}${name}${seq}`;
  const email = `${username}@example.com`;
  const created = await call("POST", "/users", { username, email, password: PASSWORD });
  if (created.status !== 201) throw new Error(`회원 생성 실패 ${created.status}`);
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

let member;
let admin;

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "backend/drizzle") });
  await startServer();
  member = await makeUser("member");
  admin = await makeUser("admin", "ADMIN");
});

after(async () => {
  await pool.query("DELETE FROM posts WHERE title LIKE ?", [`${PREFIX}%`]);
  await pool.query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username LIKE ?)", [
    `${PREFIX}%`,
  ]);
  await pool.query("DELETE FROM users WHERE username LIKE ?", [`${PREFIX}%`]);
  if (server) server.kill();
  await pool.end();
});

const titled = (name) => `${PREFIX}${name}`;

test("게시판 목록: 공지가 먼저, 쓰기 권한을 함께 준다 (누구나 조회)", async () => {
  const r = await call("GET", "/boards");
  assert.equal(r.status, 200);
  const notice = r.body.find((b) => b.slug === "notice");
  const free = r.body.find((b) => b.slug === "free");
  assert.equal(notice.id, NOTICE);
  assert.equal(notice.writeRole, "ADMIN");
  assert.equal(free.id, FREE);
  assert.equal(free.writeRole, "ANY");
  assert.ok(r.body.indexOf(notice) < r.body.indexOf(free));
});

test("공지 게시판: 비회원은 401 AUTH_REQUIRED, 일반 회원은 403 BOARD_WRITE_FORBIDDEN", async () => {
  const guest = await call("POST", "/posts", {
    title: titled("guest-notice"),
    content: "본문",
    password: "guest-1234",
    boardId: NOTICE,
  });
  assert.equal(guest.status, 401);
  assert.equal(guest.body.code, "AUTH_REQUIRED");

  const mem = await call(
    "POST",
    "/posts",
    { title: titled("member-notice"), content: "본문", boardId: NOTICE },
    member.session,
  );
  assert.equal(mem.status, 403);
  assert.equal(mem.body.code, "BOARD_WRITE_FORBIDDEN");
});

test("공지 게시판: 관리자는 쓸 수 있고, 글은 공지 게시판에 저장된다", async () => {
  const r = await call(
    "POST",
    "/posts",
    { title: titled("admin-notice"), content: "공지 본문", boardId: NOTICE },
    admin.session,
  );
  assert.equal(r.status, 201);
  const row = await dbOne("SELECT board_id FROM posts WHERE id = ?", [r.body.id]);
  assert.equal(row.board_id, NOTICE);
});

test("자유 게시판: boardId를 생략하면 1번 게시판에 쓰인다 (기존 동작 유지)", async () => {
  const r = await call("POST", "/posts", { title: titled("default-member"), content: "본문" }, member.session);
  assert.equal(r.status, 201);
  const row = await dbOne("SELECT board_id FROM posts WHERE id = ?", [r.body.id]);
  assert.equal(row.board_id, FREE);
});

test("자유 게시판: 비회원도 boardId 1로 쓸 수 있다", async () => {
  const r = await call("POST", "/posts", {
    title: titled("guest-free"),
    content: "본문",
    password: "guest-1234",
    boardId: FREE,
  });
  assert.equal(r.status, 201);
  const row = await dbOne("SELECT board_id FROM posts WHERE id = ?", [r.body.id]);
  assert.equal(row.board_id, FREE);
});

test("없는 게시판은 404 BOARD_NOT_FOUND", async () => {
  const r = await call("POST", "/posts", { title: titled("ghost"), content: "본문", boardId: 999999 }, member.session);
  assert.equal(r.status, 404);
  assert.equal(r.body.code, "BOARD_NOT_FOUND");
});

test("boardId 형식 검사: 타입, 양의 정수, 정수 (검사 순서 타입 → 형식)", async () => {
  const cases = [
    [{ boardId: "2" }, "boardId must be a number"],
    [{ boardId: 0 }, "boardId must be a positive integer"],
    [{ boardId: 1.5 }, "boardId must be an integer"],
    [{ boardId: null }, "boardId must be a number"],
  ];
  for (const [extra, message] of cases) {
    const r = await call("POST", "/posts", { title: titled("bad"), content: "본문", ...extra }, member.session);
    assert.equal(r.status, 400, JSON.stringify(extra));
    assert.equal(r.body.error, message);
  }
});

test("목록: boardId로 그 게시판의 글만 보고, 전체 건수는 해당 게시판 기준이다", async () => {
  const r = await call("GET", `/posts?boardId=${NOTICE}&limit=100`);
  assert.equal(r.status, 200);
  const noticeIds = (
    await pool.query("SELECT id FROM posts WHERE board_id = ? AND deleted_at IS NULL", [NOTICE])
  )[0].map((x) => x.id);
  assert.ok(r.body.length >= 1);
  for (const item of r.body) assert.ok(noticeIds.includes(item.id), `공지가 아닌 글: ${item.id}`);
  assert.equal(Number(r.headers.get("x-total-count")), noticeIds.length);
});

test("목록: boardId 값이 잘못되면 400", async () => {
  for (const q of ["abc", "0", "-1"]) {
    const r = await call("GET", `/posts?boardId=${q}`);
    assert.equal(r.status, 400, q);
    assert.equal(r.body.error, "boardId must be a positive integer");
  }
});
