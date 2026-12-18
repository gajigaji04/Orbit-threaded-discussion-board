// Phase 4C-3 대댓글 테스트 (docs/10 3-9절, docs/04 댓글 섹션)
// - parentId(선택): 없음 또는 null이면 최상위 댓글, 양의 정수만 허용 (400 INVALID_PARENT_ID)
// - 같은 글의 최상위 댓글만 부모가 될 수 있다 (400 PARENT_POST_MISMATCH, 404 없는 부모)
// - 깊이 2 제한: 대댓글에는 답글을 달 수 없다 (400 REPLY_DEPTH_EXCEEDED)
// - 삭제된 부모에는 새 대댓글을 달 수 없다 (409 PARENT_DELETED). 이미 달린 대댓글은 유지한다.
// - 오류 코드명은 docs/10 14번 미결의 구현 기본값이다.
// - 테스트 DB는 orbit_test만 사용한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5066;
const BASE = `http://localhost:${PORT}/api`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "reply-pass-123456";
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

async function makeUser(username) {
  const email = `${username}@example.com`;
  const created = await call("POST", "/users", { username, email, password: PASSWORD });
  if (created.status !== 201) throw new Error(`회원 생성 실패 ${created.status} ${JSON.stringify(created.body)}`);
  const session = await loginAs(email, PASSWORD);
  return { id: created.body.id, username, session };
}

let writer = null;
let other = null;
let post = null;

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
  writer = await makeUser("rp_writer");
  other = await makeUser("rp_other");
  const created = await call("POST", "/posts", { title: "대댓글 글", content: "c" }, writer.session);
  post = created.body;
});

after(async () => {
  await pool.query("DELETE FROM users WHERE username LIKE 'rp_%'");
  if (server) server.kill();
  await pool.end();
});

async function comment(postId, content, parentId, session = other.session) {
  const body = { postId, content };
  if (parentId !== undefined) body.parentId = parentId;
  return call("POST", "/comments", body, session);
}

test("4C 대댓글: parentId를 생략하거나 null이면 최상위 댓글 (parentId null)", async () => {
  const a = await comment(post.id, "최상위 a");
  assert.equal(a.status, 201);
  assert.equal(a.body.parentId, null);
  const b = await comment(post.id, "최상위 b", null);
  assert.equal(b.status, 201);
  assert.equal(b.body.parentId, null);
});

test("4C 대댓글: 최상위 댓글에 답글을 달 수 있고 parentId가 응답에 담긴다", async () => {
  const top = await comment(post.id, "부모");
  const reply = await comment(post.id, "답글", top.body.id);
  assert.equal(reply.status, 201);
  assert.equal(reply.body.parentId, top.body.id);
  assert.equal(reply.body.author.id, other.id);
  assert.equal(reply.body.authorStatus, "ACTIVE");
  const list = await call("GET", `/comments?postId=${post.id}`, undefined, null);
  const found = list.body.find((c) => c.id === reply.body.id);
  assert.equal(found.parentId, top.body.id);
});

test("4C 대댓글 깊이: 대댓글에는 다시 답글을 달 수 없다 (400 REPLY_DEPTH_EXCEEDED)", async () => {
  const top = await comment(post.id, "깊이 부모");
  const reply = await comment(post.id, "깊이 답글", top.body.id);
  const deeper = await comment(post.id, "깊이 3", reply.body.id);
  assert.equal(deeper.status, 400);
  assert.equal(deeper.body.code, "REPLY_DEPTH_EXCEEDED");
});

test("4C 대댓글: 다른 글의 댓글을 부모로 지정하면 400 PARENT_POST_MISMATCH", async () => {
  const otherPost = await call("POST", "/posts", { title: "다른 글", content: "c" }, writer.session);
  const foreign = await comment(otherPost.body.id, "다른 글 댓글");
  const r = await comment(post.id, "잘못된 부모", foreign.body.id);
  assert.equal(r.status, 400);
  assert.equal(r.body.code, "PARENT_POST_MISMATCH");
});

test("4C 대댓글: 없는 부모는 404, 글이 없으면 404 Post not found", async () => {
  const missing = await comment(post.id, "없는 부모", 999999);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, "Parent comment not found");
  const noPost = await comment(999999, "없는 글", 1);
  assert.equal(noPost.status, 404);
  assert.equal(noPost.body.error, "Post not found");
});

test("4C 대댓글: parentId 형식이 잘못되면 400 INVALID_PARENT_ID", async () => {
  for (const bad of ["abc", 0, -1, 1.5, "0", true, {}]) {
    const r = await comment(post.id, "형식", bad);
    assert.equal(r.status, 400, `parentId=${JSON.stringify(bad)}`);
    assert.equal(r.body.code, "INVALID_PARENT_ID", `parentId=${JSON.stringify(bad)}`);
  }
});

test("4C 대댓글: 삭제된 부모에는 새 대댓글을 달 수 없고 (409 PARENT_DELETED), 기존 대댓글은 유지된다", async () => {
  const top = await comment(post.id, "지워질 부모");
  const kept = await comment(post.id, "남는 답글", top.body.id);
  const del = await call("DELETE", `/comments/${top.body.id}`, undefined, other.session);
  assert.equal(del.status, 200);

  const blocked = await comment(post.id, "새 답글", top.body.id);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, "PARENT_DELETED");

  const list = await call("GET", `/comments?postId=${post.id}`, undefined, null);
  const parent = list.body.find((c) => c.id === top.body.id);
  assert.equal(parent.isDeleted, true);
  const child = list.body.find((c) => c.id === kept.body.id);
  assert.equal(child.content, "남는 답글");
  assert.equal(child.parentId, top.body.id);
});

test("4C 대댓글: 작성 응답의 키 집합에 parentId가 추가되어 있다", async () => {
  const r = await comment(post.id, "키 확인");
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
