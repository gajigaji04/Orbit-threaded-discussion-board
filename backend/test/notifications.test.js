// 알림 테스트 (2026-12-17, 마이그레이션 0014)
// - 내 글에 댓글이 달리면 글 작성자에게 COMMENT_ON_POST, 내 댓글에 답글이 달리면 REPLY_TO_COMMENT
// - 자기 자신의 댓글에는 알림을 만들지 않는다. 비회원이 회원 글에 쓰면 글 작성자에게 알림이 간다
// - 목록과 읽지 않은 수는 본인 것만 본다. 비회원은 401. 정지 회원은 본인 목록은 보되 읽음 처리는 403
// - 테스트 DB는 orbit_test만 사용한다. 데이터는 지우지 않고 nt 접두어로 구분하며 끝에 정리한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5094;
const BASE = `http://localhost:${PORT}/api`;
const PREFIX = `nt${Date.now() % 1000000}_`;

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

const unreadOf = async (member) =>
  (await call("GET", "/notifications/unread-count", undefined, member.session)).body.count;

let author;
let other;
let third;
let post;

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "backend/drizzle") });
  await startServer();
  author = await makeUser("author");
  other = await makeUser("other");
  third = await makeUser("third");
  const p = await call("POST", "/posts", { title: `${PREFIX}글`, content: "본문" }, author.session);
  if (p.status !== 201) throw new Error(`글 작성 실패 ${p.status}`);
  post = p.body;
});

after(async () => {
  await pool.query("DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE username LIKE ?)", [
    `${PREFIX}%`,
  ]);
  await pool.query("DELETE FROM comments WHERE post_id IN (SELECT id FROM posts WHERE title LIKE ?)", [`${PREFIX}%`]);
  await pool.query("DELETE FROM posts WHERE title LIKE ?", [`${PREFIX}%`]);
  await pool.query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username LIKE ?)", [
    `${PREFIX}%`,
  ]);
  await pool.query("DELETE FROM users WHERE username LIKE ?", [`${PREFIX}%`]);
  if (server) server.kill();
  await pool.end();
});

test("내 글에 다른 회원이 댓글을 달면 글 작성자에게 COMMENT_ON_POST 알림이 생긴다", async () => {
  const before = await unreadOf(author);
  const c = await call("POST", "/comments", { postId: post.id, content: `${PREFIX}댓글1` }, other.session);
  assert.equal(c.status, 201);
  assert.equal(await unreadOf(author), before + 1);

  const list = await call("GET", "/notifications", undefined, author.session);
  assert.equal(list.status, 200);
  const top = list.body[0];
  assert.equal(top.type, "COMMENT_ON_POST");
  assert.equal(top.postId, post.id);
  assert.equal(top.commentId, c.body.id);
  assert.equal(top.isRead, false);
  assert.ok(Number(list.headers.get("x-total-count")) >= 1);
});

test("자기 글에 직접 댓글을 달면 알림을 만들지 않는다", async () => {
  const before = await unreadOf(author);
  const c = await call("POST", "/comments", { postId: post.id, content: `${PREFIX}작성자댓글` }, author.session);
  assert.equal(c.status, 201);
  assert.equal(await unreadOf(author), before);
});

test("내 댓글에 답글이 달리면 REPLY_TO_COMMENT 알림이 부모 댓글 작성자에게만 간다", async () => {
  // other의 댓글(위 테스트)에 third가 답글을 달면 other에게 알림, author에게는 알림이 늘지 않는다
  const otherComment = await dbOne("SELECT id FROM comments WHERE post_id = ? AND user_id = ? AND content = ?", [
    post.id,
    other.id,
    `${PREFIX}댓글1`,
  ]);
  const beforeAuthor = await unreadOf(author);
  const beforeOther = await unreadOf(other);
  const r = await call(
    "POST",
    "/comments",
    { postId: post.id, content: `${PREFIX}답글`, parentId: otherComment.id },
    third.session,
  );
  assert.equal(r.status, 201);
  assert.equal(await unreadOf(other), beforeOther + 1);
  assert.equal(await unreadOf(author), beforeAuthor);

  const list = await call("GET", "/notifications", undefined, other.session);
  assert.equal(list.body[0].type, "REPLY_TO_COMMENT");
  assert.equal(list.body[0].commentId, r.body.id);
});

test("비회원이 회원 글에 단 댓글은 글 작성자에게 알림이 간다", async () => {
  const beforeAuthor = await unreadOf(author);
  const g = await call("POST", "/comments", {
    postId: post.id,
    content: `${PREFIX}비회원`,
    nickname: "익명",
    password: "guest-1234",
  });
  assert.equal(g.status, 201);
  assert.equal(await unreadOf(author), beforeAuthor + 1);
});

test("알림 목록과 읽지 않은 수는 본인 것만 본다", async () => {
  const ids = (await call("GET", "/notifications", undefined, third.session)).body.map((n) => n.commentId);
  assert.equal(ids.length, 0, "답글을 단 third에게는 알림이 없다");
  const otherIds = (await call("GET", "/notifications", undefined, other.session)).body;
  assert.ok(otherIds.length >= 1);
});

test("읽음 처리: 전체 읽음 후 읽지 않은 수는 0이고, 목록은 읽음 표시가 된다", async () => {
  const unread = await unreadOf(other);
  assert.ok(unread >= 1);
  const r = await call("POST", "/notifications/read-all", undefined, other.session);
  assert.equal(r.status, 200);
  assert.equal(r.body.updated, unread);
  assert.equal(await unreadOf(other), 0);
  const list = await call("GET", "/notifications", undefined, other.session);
  assert.ok(list.body.every((n) => n.isRead === true));
});

test("비회원은 알림을 볼 수 없다 (401)", async () => {
  const list = await call("GET", "/notifications");
  assert.equal(list.status, 401);
  assert.equal(list.body.code, "AUTH_REQUIRED");
  const count = await call("GET", "/notifications/unread-count");
  assert.equal(count.status, 401);
});

test("정지된 회원은 본인 알림 목록은 보되 읽음 처리는 못 한다 (403)", async () => {
  const sus = await makeUser("suspended");
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspend_reason = '테스트', suspended_until = NULL WHERE id = ?",
    [sus.id],
  );
  const list = await call("GET", "/notifications", undefined, sus.session);
  assert.equal(list.status, 200, "정지 회원도 본인 알림은 본다 (읽기 전용)");
  const read = await call("POST", "/notifications/read-all", undefined, sus.session);
  assert.equal(read.status, 403);
});

test("댓글 작성이 실패하면 알림도 남지 않는다 (같은 트랜잭션)", async () => {
  const before = await unreadOf(author);
  // 삭제된 부모 댓글에 답글을 시도하면 409로 실패하고, 알림도 없어야 한다
  const gone = await dbOne("SELECT id FROM comments WHERE post_id = ? AND user_id = ? AND content = ?", [
    post.id,
    other.id,
    `${PREFIX}댓글1`,
  ]);
  await pool.query("UPDATE comments SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", [gone.id]);
  const r = await call(
    "POST",
    "/comments",
    { postId: post.id, content: `${PREFIX}실패`, parentId: gone.id },
    third.session,
  );
  assert.equal(r.status, 409);
  assert.equal(await unreadOf(author), before);
  await pool.query("UPDATE comments SET deleted_at = NULL WHERE id = ?", [gone.id]);
});
