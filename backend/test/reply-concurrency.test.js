// 4C-3 동시성 테스트: 대댓글 작성과 부모 댓글·글 삭제의 경쟁 (docs/10 2-9-8절 잠금 순서: 글 → 부모 댓글)
// - 결정적 재현: 별도 연결에서 행 잠금(UPDATE)을 쥔 채 요청을 보내고, 요청이 실제로 대기하는지 확인한 뒤 잠금을 푼다.
//   수정 전 코드는 잠금과 무관하게 읽고 쓰므로 이 테스트가 실패해야 한다.
// - 정상 동시 작성은 직렬화되어 모두 성공하고 데이터가 빠지지 않는다.
// - 기존 삭제 정책 유지: 부모가 삭제돼도 대댓글은 남고, 글 삭제는 소프트 삭제다.
// - 테스트 DB는 orbit_test만 사용한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5067;
const BASE = `http://localhost:${PORT}/api`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "conc-pass-123456";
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
  return { cookie: setCookie ? setCookie.split(";")[0] : null, csrf: json.csrfToken };
}

async function makeUser(username) {
  const email = `${username}@example.com`;
  const created = await call("POST", "/users", { username, email, password: PASSWORD });
  if (created.status !== 201) throw new Error(`회원 생성 실패 ${created.status}`);
  return { id: created.body.id, session: await loginAs(email, PASSWORD) };
}

async function dbCount(sql, params) {
  const [rows] = await pool.query(sql, params);
  return Number(rows[0].n);
}

// 별도 연결에서 트랜잭션을 열고 행 잠금을 잡는다 (커밋 또는 롤백 전까지 유지)
async function holdLock(sql, params) {
  const conn = await pool.getConnection();
  await conn.beginTransaction();
  await conn.query(sql, params);
  return conn;
}

// 요청이 잠금에 막혀 있는 동안 응답이 오지 않는지 확인하고, 잠금을 풀어 결과를 받는다
async function waitBehindLock(pending, release) {
  let settled = false;
  pending.then(
    () => (settled = true),
    () => (settled = true),
  );
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(settled, false, "요청이 잠금 대기 없이 바로 끝났다 (직렬화되지 않음)");
  await release();
  return pending;
}

let writer = null;
let other = null;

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
  writer = await makeUser("cc_writer");
  other = await makeUser("cc_other");
});

after(async () => {
  await pool.query("DELETE FROM users WHERE username LIKE 'cc_%'");
  if (server) server.kill();
  await pool.end();
});

async function newPost(title) {
  const r = await call("POST", "/posts", { title, content: "c" }, writer.session);
  assert.equal(r.status, 201);
  return r.body;
}

async function newComment(postId, content, parentId) {
  const body = { postId, content };
  if (parentId !== undefined) body.parentId = parentId;
  const r = await call("POST", "/comments", body, other.session);
  assert.equal(r.status, 201);
  return r.body;
}

test("동시성: 부모 댓글 삭제 중 대댓글 작성은 잠금이 풀릴 때까지 기다린 뒤 PARENT_DELETED로 거부된다", async () => {
  const post = await newPost("부모 삭제 경쟁");
  const parent = await newComment(post.id, "부모");
  // 삭제 트랜잭션이 부모 행을 잠그고 있는 상황을 만든다
  const holder = await holdLock("UPDATE comments SET deleted_at = NOW() WHERE id = ?", [parent.id]);
  const pending = call(
    "POST",
    "/comments",
    { postId: post.id, content: "경쟁 답글", parentId: parent.id },
    other.session,
  );
  const r = await waitBehindLock(pending, async () => {
    await holder.commit();
    holder.release();
  });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "PARENT_DELETED");
  // 삭제 정책: 부모는 삭제 상태로 남고, 거부된 대댓글은 저장되지 않는다
  assert.equal(await dbCount("SELECT COUNT(*) n FROM comments WHERE parent_id = ?", [parent.id]), 0);
  const list = await call("GET", `/comments?postId=${post.id}`, undefined, null);
  assert.equal(list.body.find((c) => c.id === parent.id).isDeleted, true);
});

test("동시성: 글 삭제 중 댓글 작성은 잠금이 풀릴 때까지 기다린 뒤 POST_DELETED로 거부된다", async () => {
  const post = await newPost("글 삭제 경쟁");
  // 글 삭제 트랜잭션이 글 행을 잠그고 있는 상황
  const holder = await holdLock("UPDATE posts SET deleted_at = NOW() WHERE id = ?", [post.id]);
  const pending = call("POST", "/comments", { postId: post.id, content: "경쟁 댓글" }, other.session);
  const r = await waitBehindLock(pending, async () => {
    await holder.commit();
    holder.release();
  });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "POST_DELETED");
  assert.equal(await dbCount("SELECT COUNT(*) n FROM comments WHERE post_id = ?", [post.id]), 0);
});

test("동시성: 같은 부모에 대한 대댓글 동시 작성은 모두 성공하고 하나도 빠지지 않는다", async () => {
  const post = await newPost("동시 대댓글");
  const parent = await newComment(post.id, "부모");
  const results = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      call("POST", "/comments", { postId: post.id, content: `동시 ${i}`, parentId: parent.id }, other.session),
    ),
  );
  assert.deepEqual(
    results.map((r) => r.status),
    [201, 201, 201, 201, 201, 201],
  );
  assert.equal(
    results.every((r) => r.body.parentId === parent.id),
    true,
  );
  assert.equal(await dbCount("SELECT COUNT(*) n FROM comments WHERE parent_id = ?", [parent.id]), 6);
});

test("동시성: 부모 삭제와 대댓글 작성이 경쟁해도 결과는 둘 중 하나이고, 201이면 대댓글이 남고 409이면 남지 않는다", async () => {
  for (let round = 0; round < 3; round++) {
    const post = await newPost(`무잠금 경쟁 ${round}`);
    const parent = await newComment(post.id, "부모");
    const [del, reply] = await Promise.all([
      call("DELETE", `/comments/${parent.id}`, undefined, other.session),
      call("POST", "/comments", { postId: post.id, content: "경쟁", parentId: parent.id }, other.session),
    ]);
    assert.equal(del.status, 200);
    assert.ok([201, 409].includes(reply.status), `예상하지 않은 상태 ${reply.status}`);
    const stored = await dbCount("SELECT COUNT(*) n FROM comments WHERE parent_id = ?", [parent.id]);
    assert.equal(stored, reply.status === 201 ? 1 : 0);
    if (reply.status === 409) assert.equal(reply.body.code, "PARENT_DELETED");
  }
});

test("동시성: 글 삭제와 댓글 작성이 경쟁해도 삭제된 글에 댓글이 남지 않거나, 살아 있던 글에 댓글이 남는다", async () => {
  for (let round = 0; round < 3; round++) {
    const post = await newPost(`글 경쟁 ${round}`);
    const [del, comment] = await Promise.all([
      call("DELETE", `/posts/${post.id}`, undefined, writer.session),
      call("POST", "/comments", { postId: post.id, content: "경쟁 댓글" }, other.session),
    ]);
    assert.equal(del.status, 200);
    assert.ok([201, 409].includes(comment.status), `예상하지 않은 상태 ${comment.status}`);
    const stored = await dbCount("SELECT COUNT(*) n FROM comments WHERE post_id = ?", [post.id]);
    assert.equal(stored, comment.status === 201 ? 1 : 0);
    // 글은 소프트 삭제로 남는다
    const one = await call("GET", `/posts/${post.id}`, undefined, null);
    assert.equal(one.body.isDeleted, true);
  }
});

test("기존 정책 유지: 정상 대댓글 작성은 201이고 parentId가 담기며, 부모가 삭제돼도 대댓글은 남는다", async () => {
  const post = await newPost("정책 확인");
  const parent = await newComment(post.id, "부모");
  const child = await newComment(post.id, "자식", parent.id);
  assert.equal(child.parentId, parent.id);
  const del = await call("DELETE", `/comments/${parent.id}`, undefined, other.session);
  assert.equal(del.status, 200);
  const list = await call("GET", `/comments?postId=${post.id}`, undefined, null);
  const kept = list.body.find((c) => c.id === child.id);
  assert.equal(kept.content, "자식");
  assert.equal(kept.parentId, parent.id);
});
