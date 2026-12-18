// 좋아요 테스트 (docs/10 좋아요 정책, 2026-12-05 승인)
// - 회원만 추가·취소. 비회원은 401. 정지 회원은 추가·취소 모두 403 (기존 좋아요는 그대로 남는다)
// - 중복 좋아요는 한 행만 남기고, 취소는 없어도 같은 결과. 본인 글에도 누를 수 있다
// - 목록·상세: likeCount는 모두에게, likedByMe는 로그인 회원에게만 있다
// - 정렬 sort=popular: 좋아요 수 내림차순, 같으면 최신순. 잘못된 값은 400 INVALID_SORT
// - 테스트 DB는 orbit_test만 사용한다. 데이터는 지우지 않고 lk 접두어로 구분하며 끝에 정리한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5080;
const BASE = `http://localhost:${PORT}/api`;
const PREFIX = `lk${Date.now() % 1000000}_`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "member-pass-123456";
let server;
let serverLog = "";

function startServer() {
  serverLog = "";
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

async function makeMember(name) {
  const username = `${PREFIX}${name}`;
  const email = `${username}@example.com`;
  const created = await call("POST", "/users", { username, email, password: PASSWORD });
  if (created.status !== 201) throw new Error(`회원 생성 실패 ${created.status}`);
  const session = await loginAs(email, PASSWORD);
  return { id: created.body.id, username, email, session };
}

async function dbOne(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows[0];
}

async function makePost(member, title) {
  const r = await call("POST", "/posts", { title: `${PREFIX}${title}`, content: "본문" }, member.session);
  if (r.status !== 201) throw new Error(`글 작성 실패 ${r.status}`);
  return r.body;
}

const likeCountInDb = async (postId) =>
  Number((await dbOne("SELECT COUNT(*) n FROM post_likes WHERE post_id = ?", [postId])).n);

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
  author = await makeMember("author");
  other = await makeMember("other");
  third = await makeMember("third");
  post = await makePost(author, "좋아요 대상");
});

after(async () => {
  await pool.query("DELETE FROM post_likes WHERE post_id IN (SELECT id FROM posts WHERE title LIKE ?)", [`${PREFIX}%`]);
  await pool.query("DELETE FROM posts WHERE title LIKE ?", [`${PREFIX}%`]);
  await pool.query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username LIKE ?)", [
    `${PREFIX}%`,
  ]);
  await pool.query("DELETE FROM users WHERE username LIKE ?", [`${PREFIX}%`]);
  if (server) server.kill();
  await pool.end();
});

// ---------- 권한 ----------

test("비회원은 좋아요를 추가하거나 취소할 수 없다 (401 AUTH_REQUIRED)", async () => {
  const add = await call("POST", `/posts/${post.id}/like`);
  assert.equal(add.status, 401);
  assert.equal(add.body.code, "AUTH_REQUIRED");
  const remove = await call("DELETE", `/posts/${post.id}/like`);
  assert.equal(remove.status, 401);
  assert.equal(await likeCountInDb(post.id), 0);
});

test("회원이 좋아요를 누르면 200과 좋아요 수가 돌아온다", async () => {
  const r = await call("POST", `/posts/${post.id}/like`, undefined, other.session);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { liked: true, likeCount: 1 });
  assert.equal(await likeCountInDb(post.id), 1);
});

test("같은 회원이 다시 누르면 한 행만 남고 좋아요 수는 그대로다 (중복 방지)", async () => {
  const r = await call("POST", `/posts/${post.id}/like`, undefined, other.session);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { liked: true, likeCount: 1 });
  assert.equal(await likeCountInDb(post.id), 1);
});

test("같은 회원의 동시 좋아요 요청도 한 행만 남긴다", async () => {
  const results = await Promise.all(
    Array.from({ length: 5 }, () => call("POST", `/posts/${post.id}/like`, undefined, third.session)),
  );
  for (const r of results) assert.equal(r.status, 200);
  assert.equal(await likeCountInDb(post.id), 2);
});

test("본인 글에도 좋아요를 누를 수 있다", async () => {
  const r = await call("POST", `/posts/${post.id}/like`, undefined, author.session);
  assert.equal(r.status, 200);
  assert.equal(r.body.likeCount, 3);
});

test("좋아요 취소는 행을 지우고, 없는 좋아요를 취소해도 같은 결과다", async () => {
  const r = await call("DELETE", `/posts/${post.id}/like`, undefined, author.session);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { liked: false, likeCount: 2 });
  const again = await call("DELETE", `/posts/${post.id}/like`, undefined, author.session);
  assert.equal(again.status, 200);
  assert.deepEqual(again.body, { liked: false, likeCount: 2 });
});

test("없는 글에 좋아요하면 404, 삭제된 글에 좋아요하면 409 POST_DELETED", async () => {
  const missing = await call("POST", `/posts/999999999/like`, undefined, other.session);
  assert.equal(missing.status, 404);

  const doomed = await makePost(author, "삭제될 글");
  const del = await call("DELETE", `/posts/${doomed.id}`, undefined, author.session);
  assert.equal(del.status, 200);
  const r = await call("POST", `/posts/${doomed.id}/like`, undefined, other.session);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "POST_DELETED");
});

test("정지 회원은 좋아요 추가와 취소가 모두 403이고, 기존 좋아요 행은 그대로 남는다", async () => {
  const suspendedUser = await makeMember("suspended");
  const target = await makePost(author, "정지 테스트 글");
  const before1 = await call("POST", `/posts/${target.id}/like`, undefined, suspendedUser.session);
  assert.equal(before1.status, 200);

  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspended_at = CURRENT_TIMESTAMP, suspend_reason = ? WHERE id = ?",
    [`${PREFIX}정지`, suspendedUser.id],
  );
  const add = await call("POST", `/posts/${target.id}/like`, undefined, suspendedUser.session);
  assert.equal(add.status, 403);
  assert.equal(add.body.code, "ACCOUNT_SUSPENDED");
  const remove = await call("DELETE", `/posts/${target.id}/like`, undefined, suspendedUser.session);
  assert.equal(remove.status, 403);
  assert.equal(remove.body.code, "ACCOUNT_SUSPENDED");
  assert.equal(await likeCountInDb(target.id), 1, "정지 중 취소 요청은 행을 지우지 않는다");
});

// ---------- 응답 필드 ----------

test("목록과 상세: 누구에게나 likeCount가 있고, likedByMe는 로그인 회원에게만 있다", async () => {
  const anon = await call("GET", `/posts/${post.id}`);
  assert.equal(anon.status, 200);
  assert.equal(anon.body.likeCount, 2);
  assert.equal("likedByMe" in anon.body, false, "비회원 응답에는 likedByMe가 없다");

  const mine = await call("GET", `/posts/${post.id}`, undefined, other.session);
  assert.equal(mine.body.likeCount, 2);
  assert.equal(mine.body.likedByMe, true);

  const notLiked = await call("GET", `/posts/${post.id}`, undefined, author.session);
  assert.equal(notLiked.body.likedByMe, false);

  const list = await call("GET", `/posts?authorId=${author.id}`);
  const item = list.body.find((p) => p.id === post.id);
  assert.equal(item.likeCount, 2);
  assert.equal("likedByMe" in item, false);
});

test("좋아요 응답에는 비밀번호·해시·IP 값이 없다", async () => {
  const r = await call("GET", `/posts/${post.id}`, undefined, other.session);
  for (const forbidden of ["password", "passwordHash", "guestPasswordHash", "guestIpHmac", "guestIpMasked", "email"]) {
    assert.equal(r.text.includes(forbidden), false, `응답에 ${forbidden} 없어야 함`);
  }
});

// ---------- 인기순 정렬 ----------

test("sort=popular은 좋아요 수 내림차순이고, 같으면 최신순이다", async () => {
  await makePost(author, "인기 P1");
  const p2 = await makePost(author, "인기 P2");
  const p3 = await makePost(author, "인기 P3");
  // P2는 2명, P3는 1명, P1은 0명
  await call("POST", `/posts/${p2.id}/like`, undefined, other.session);
  await call("POST", `/posts/${p2.id}/like`, undefined, third.session);
  await call("POST", `/posts/${p3.id}/like`, undefined, other.session);

  const r = await call("GET", `/posts?sort=popular&authorId=${author.id}&limit=100`);
  assert.equal(r.status, 200);
  const titles = r.body.map((p) => p.title).filter((t) => t.startsWith(`${PREFIX}인기`));
  assert.deepEqual(titles, [`${PREFIX}인기 P2`, `${PREFIX}인기 P3`, `${PREFIX}인기 P1`]);
  assert.equal(r.body.find((p) => p.id === p2.id).likeCount, 2);
});

test("sort=popular에서 좋아요가 같은 글은 최신(id가 큰) 글이 먼저 온다", async () => {
  const older = await makePost(third, "동점 오래된");
  const newer = await makePost(third, "동점 새 글");
  const r = await call("GET", `/posts?sort=popular&authorId=${third.id}&limit=100`);
  const ids = r.body.map((p) => p.id);
  assert.ok(ids.indexOf(newer.id) < ids.indexOf(older.id));
});

test("기본 정렬은 기존처럼 최신순이다", async () => {
  const latest = await call("GET", `/posts?authorId=${author.id}&limit=100`);
  const ids = latest.body.map((p) => p.id);
  assert.deepEqual(
    ids,
    [...ids].sort((a, b) => b - a),
  );
});

test("sort에 다른 값을 주면 400 INVALID_SORT", async () => {
  const r = await call("GET", "/posts?sort=views");
  assert.equal(r.status, 400);
  assert.equal(r.body.code, "INVALID_SORT");
  const dup = await call("GET", "/posts?sort=popular&sort=latest");
  assert.equal(dup.status, 400);
});

test("sort=popular도 페이지네이션과 전체 건수 헤더가 맞는다", async () => {
  const r = await call("GET", `/posts?sort=popular&authorId=${author.id}&limit=1&page=1`);
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 1);
  assert.equal(Number(r.headers.get("X-Total-Count")) >= 3, true);
});
