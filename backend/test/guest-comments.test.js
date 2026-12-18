// Phase 4C 이후: 댓글 비회원 작성 테스트 (docs/10 3-11절, D-1~D-4 확정 2026-12-05)
// - 비회원 댓글: 닉네임 선택 (비우면 "ㅇㅇ", 2026-12-17 확정), 비밀번호 4자 이상. 최상위와 대댓글 모두 허용 (D-1)
// - 응답: author null, authorStatus GUEST, guestNickname. 비밀번호·해시·IP 값(원본과 부분 IP 모두)은 공개 응답에 없다 (2026-12-18)
// - DB: 비밀번호는 bcrypt 해시, IP는 HMAC과 부분 IP만 저장한다 (원본 IP 없음)
// - 수정·삭제: 비밀번호로만 판정. 로그인 회원도 비회원 댓글은 비밀번호가 필요하다
// - 도배 방지: 댓글 전용 카운터 (글 카운터와 분리, D-2). 1분 3회
// - 공개 응답에는 부분 IP를 넣지 않는다 (2026-12-18 정책 변경). 관리자 응답에서만 본다. 원본 IP와 해시는 없다
// - 테스트 DB는 orbit_test만 사용한다. 데이터는 지우지 않고 gc 접두어로 구분한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5072;
const BASE = `http://localhost:${PORT}/api`;
const PREFIX = `gc${Date.now() % 1000000}_`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "member-pass-123456";
let server;
let serverLog = "";

// extraEnv로 도배 한도 등을 덮어쓴다. 로그는 기동마다 비운다 (이전 기동의 문구에 속지 않도록)
function startServer(extraEnv = {}) {
  serverLog = "";
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
      cwd: BACKEND,
      env: { ...process.env, PORT: String(PORT), DB_NAME: "orbit_test", NODE_ENV: "production", ...extraEnv },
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

let member = null;

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "backend/drizzle") });
  // 이 파일의 대부분은 비회원 글을 여러 번 만들므로 한도를 올려 둔다. 도배 테스트는 기본 한도(3)로 다시 띄운다.
  await startServer({ GUEST_WRITE_LIMIT_MAX: "1000" });
  member = await makeMember("member");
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

// ---------- 작성: 정상 ----------

// 비회원 댓글 한 건 작성 (세션 없음)
const guestComment = (extra = {}) => ({
  postId: null,
  content: "댓글 본문",
  nickname: "익명댓글",
  password: "cmt-pass-1",
  ...extra,
});

// 테스트용 글 (회원이 쓴 글). 댓글 대상이 된다
async function makePost(title) {
  const r = await call("POST", "/posts", { title: `${PREFIX}${title}`, content: "글 본문" }, member.session);
  if (r.status !== 201) throw new Error(`글 작성 실패 ${r.status}`);
  return r.body.id;
}

// ---------- 작성 ----------

test("비회원 댓글 작성: 201, 작성자는 GUEST이고 응답에는 비밀번호·해시·IP 값이 없다", async () => {
  const postId = await makePost("댓글대상1");
  const r = await call("POST", "/comments", guestComment({ postId, content: `${PREFIX}본문`, nickname: "익명이" }));
  assert.equal(r.status, 201);
  assert.equal(r.body.authorStatus, "GUEST");
  assert.equal(r.body.guestNickname, "익명이");
  assert.equal(r.body.author, null);
  for (const forbidden of [
    "password",
    "passwordHash",
    "guestPasswordHash",
    "guestIpHmac",
    "hmac",
    "userId",
    "$2",
    "127.0.0.1",
    "cmt-pass-1",
  ]) {
    assert.equal(r.text.includes(forbidden), false, `응답에 ${forbidden}가 있으면 안 된다`);
  }
  const row = await dbOne(
    "SELECT user_id, guest_nickname, guest_password_hash, guest_ip_hmac, guest_ip_masked FROM comments WHERE id = ?",
    [r.body.id],
  );
  assert.equal(row.user_id, null);
  assert.equal(row.guest_nickname, "익명이");
  assert.match(row.guest_password_hash, /^\$2[aby]\$10\$/);
  assert.match(row.guest_ip_hmac, /^[0-9a-f]{64}$/);
  assert.ok(["127.0.*.*", "0:0:0::*"].includes(row.guest_ip_masked), `예상 밖의 부분 IP: ${row.guest_ip_masked}`);
  assert.equal("guestIpMasked" in r.body, false, "작성 응답에 부분 IP가 없어야 한다");
});

test("비회원 댓글 닉네임: 생략·공백만 있으면 'ㅇㅇ'으로 저장, 51자는 NICKNAME_TOO_LONG, 숫자는 NICKNAME_INVALID", async () => {
  const postId = await makePost("댓글대상2");
  const missing = await call("POST", "/comments", { postId, content: "c", password: "cmt-pass-1" });
  assert.equal(missing.status, 201);
  assert.equal(missing.body.guestNickname, "ㅇㅇ");
  const blank = await call("POST", "/comments", guestComment({ postId, nickname: "   " }));
  assert.equal(blank.status, 201);
  assert.equal(blank.body.guestNickname, "ㅇㅇ");
  const long = await call("POST", "/comments", guestComment({ postId, nickname: "가".repeat(51) }));
  assert.equal(long.status, 400);
  assert.equal(long.body.code, "NICKNAME_TOO_LONG");
  const numeric = await call("POST", "/comments", guestComment({ postId, nickname: 7 }));
  assert.equal(numeric.status, 400);
  assert.equal(numeric.body.code, "NICKNAME_INVALID");
});

test("비회원 댓글 비밀번호: 누락·빈 값은 PASSWORD_REQUIRED, 짧거나 72바이트 초과·타입 오류는 PASSWORD_INVALID", async () => {
  const postId = await makePost("댓글대상3");
  const none = await call("POST", "/comments", { postId, content: "c", nickname: "a" });
  assert.equal(none.status, 400);
  assert.equal(none.body.code, "PASSWORD_REQUIRED");
  const blank = await call("POST", "/comments", guestComment({ postId, password: "" }));
  assert.equal(blank.body.code, "PASSWORD_REQUIRED");
  const short = await call("POST", "/comments", guestComment({ postId, password: "abc" }));
  assert.equal(short.body.code, "PASSWORD_INVALID");
  const long = await call("POST", "/comments", guestComment({ postId, password: "가".repeat(25) }));
  assert.equal(long.body.code, "PASSWORD_INVALID");
  const num = await call("POST", "/comments", guestComment({ postId, password: 12345678 }));
  assert.equal(num.body.code, "PASSWORD_INVALID");
});

test("비회원 댓글: 글이 없으면 404, 다른 기존 검증(내용 누락, postId 누락)은 그대로", async () => {
  const missingPost = await call("POST", "/comments", guestComment({ postId: 987654321 }));
  assert.equal(missingPost.status, 404);
  const noContent = await call("POST", "/comments", { postId: 1, nickname: "a", password: "cmt-pass-1" });
  assert.equal(noContent.status, 400);
  assert.equal(noContent.body.error, "postId and content are required");
  const noPost = await call("POST", "/comments", { content: "c", nickname: "a", password: "cmt-pass-1" });
  assert.equal(noPost.status, 400);
});

test("로그인 회원이 같은 요청을 하면 회원 댓글이 된다 (비밀번호·닉네임은 무시)", async () => {
  const postId = await makePost("회원댓글대상");
  const u = await makeMember("cmt_member");
  const r = await call(
    "POST",
    "/comments",
    { postId, content: "회원 댓글", nickname: "무시", password: "ignored-1" },
    u.session,
  );
  assert.equal(r.status, 201);
  assert.equal(r.body.authorStatus, "ACTIVE");
  assert.equal(r.body.guestNickname, undefined);
  const row = await dbOne("SELECT user_id, guest_password_hash FROM comments WHERE id = ?", [r.body.id]);
  assert.equal(row.user_id, u.id);
  assert.equal(row.guest_password_hash, null);
});

test("정지된 회원은 로그인 상태에서 댓글을 쓸 수 없다 (비회원 경로로 빠지지 않는다)", async () => {
  const postId = await makePost("정지대상");
  const u = await makeMember("cmt_suspended");
  await pool.query("UPDATE users SET status = 'SUSPENDED' WHERE id = ?", [u.id]);
  const r = await call(
    "POST",
    "/comments",
    { postId, content: "정지 중", nickname: "x", password: "cmt-pass-1" },
    u.session,
  );
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "ACCOUNT_SUSPENDED");
});

// ---------- 대댓글 ----------

test("비회원 대댓글: 최상위 비회원 댓글에 답글 허용, 대댓글의 대댓글은 400 REPLY_DEPTH_EXCEEDED", async () => {
  const postId = await makePost("대댓글대상");
  const top = await call("POST", "/comments", guestComment({ postId, nickname: "원댓글" }));
  assert.equal(top.status, 201);
  const reply = await call(
    "POST",
    "/comments",
    guestComment({ postId, nickname: "답글러", parentId: top.body.id, content: "답글" }),
  );
  assert.equal(reply.status, 201);
  assert.equal(reply.body.parentId, top.body.id);
  assert.equal(reply.body.authorStatus, "GUEST");
  const deeper = await call("POST", "/comments", guestComment({ postId, parentId: reply.body.id }));
  assert.equal(deeper.status, 400);
  assert.equal(deeper.body.code, "REPLY_DEPTH_EXCEEDED");
});

test("비회원 대댓글: 삭제된 부모에는 409 PARENT_DELETED, 다른 글의 부모는 400 PARENT_POST_MISMATCH", async () => {
  const postA = await makePost("대댓글A");
  const postB = await makePost("대댓글B");
  const top = await call("POST", "/comments", guestComment({ postId: postA, nickname: "원" }));
  const other = await call("POST", "/comments", guestComment({ postId: postB, nickname: "원" }));
  const mismatch = await call("POST", "/comments", guestComment({ postId: postA, parentId: other.body.id }));
  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.body.code, "PARENT_POST_MISMATCH");
  const del = await call("DELETE", `/comments/${top.body.id}`, { password: "cmt-pass-1" });
  assert.equal(del.status, 200);
  const deadParent = await call("POST", "/comments", guestComment({ postId: postA, parentId: top.body.id }));
  assert.equal(deadParent.status, 409);
  assert.equal(deadParent.body.code, "PARENT_DELETED");
});

// ---------- 수정·삭제 (비밀번호) ----------

test("비회원 댓글 수정: 비밀번호 누락 400, 불일치 403, 일치하면 내용이 바뀐다", async () => {
  const postId = await makePost("수정대상");
  const created = await call(
    "POST",
    "/comments",
    guestComment({ postId, content: "수정 전", password: "edit-pass-1" }),
  );
  const id = created.body.id;

  const none = await call("PUT", `/comments/${id}`, { content: "수정 후" });
  assert.equal(none.status, 400);
  assert.equal(none.body.code, "PASSWORD_REQUIRED");

  const wrong = await call("PUT", `/comments/${id}`, { content: "수정 후", password: "edit-pass-2" });
  assert.equal(wrong.status, 403);
  assert.deepEqual(wrong.body, { error: "Invalid password", code: "INVALID_PASSWORD" });

  const ok = await call("PUT", `/comments/${id}`, { content: "수정 후", password: "edit-pass-1" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.content, "수정 후");
  assert.equal(ok.body.authorStatus, "GUEST");
});

test("비회원 댓글은 로그인 회원도 비밀번호 없이 수정·삭제할 수 없다", async () => {
  const postId = await makePost("회원수정대상");
  const created = await call("POST", "/comments", guestComment({ postId, password: "owner-pass-1" }));
  const noPw = await call("PUT", `/comments/${created.body.id}`, { content: "바꿈" }, member.session);
  assert.equal(noPw.status, 400);
  assert.equal(noPw.body.code, "PASSWORD_REQUIRED");
  const withPw = await call(
    "PUT",
    `/comments/${created.body.id}`,
    { content: "바꿈", password: "owner-pass-1" },
    member.session,
  );
  assert.equal(withPw.status, 200);
});

test("비회원 댓글 삭제: 불일치 403, 일치하면 삭제되고 해시와 IP 값이 지워지며 닉네임은 남는다", async () => {
  const postId = await makePost("삭제대상");
  const created = await call(
    "POST",
    "/comments",
    guestComment({ postId, nickname: "지워질이", password: "del-pass-1" }),
  );
  const id = created.body.id;

  const wrong = await call("DELETE", `/comments/${id}`, { password: "del-pass-2" });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.body.code, "INVALID_PASSWORD");

  const noPw = await call("DELETE", `/comments/${id}`);
  assert.equal(noPw.status, 400);
  assert.equal(noPw.body.code, "PASSWORD_REQUIRED");

  const ok = await call("DELETE", `/comments/${id}`, { password: "del-pass-1" });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { message: "Comment deleted successfully" });

  const row = await dbOne(
    "SELECT deleted_at, guest_password_hash, guest_ip_hmac, guest_ip_masked, guest_nickname FROM comments WHERE id = ?",
    [id],
  );
  assert.notEqual(row.deleted_at, null);
  assert.equal(row.guest_password_hash, null, "비밀번호 해시를 지운다");
  assert.equal(row.guest_ip_hmac, null, "IP 해시를 지운다");
  assert.equal(row.guest_ip_masked, null, "부분 IP를 지운다");
  assert.equal(row.guest_nickname, "지워질이", "닉네임은 남긴다");

  const after = await call("GET", `/comments/${id}`);
  assert.equal(after.body.isDeleted, true);
  assert.equal(after.body.content, null);
  // 삭제된 비회원 댓글: 닉네임을 숨기고 GUEST_DELETED로 표시한다 (docs/10 3-14절)
  assert.equal(after.body.authorStatus, "GUEST_DELETED");
  assert.equal("guestNickname" in after.body, false);
  const list = await call("GET", `/comments?postId=${after.body.postId}`);
  const listed = list.body.find ? list.body.find((c) => c.id === id) : list.body.items.find((c) => c.id === id);
  assert.equal(listed.authorStatus, "GUEST_DELETED");
  assert.equal(list.text.includes("지워질이"), false, "공개 목록에 삭제된 비회원 닉네임이 없어야 한다");
});

// ---------- 공개 응답과 관리자 ----------

test("공개 댓글 목록과 단건에는 부분 IP가 없고, 관리자 댓글 목록에는 같은 값이 보인다", async () => {
  const postId = await makePost("관리자대상");
  const created = await call(
    "POST",
    "/comments",
    guestComment({ postId, content: `${PREFIX}관리자댓글`, nickname: "관리자확인" }),
  );
  const row = await dbOne("SELECT guest_ip_masked FROM comments WHERE id = ?", [created.body.id]);

  const list = await call("GET", `/comments?postId=${postId}`);
  assert.equal(list.status, 200);
  assert.equal(list.text.includes(row.guest_ip_masked), false, "공개 목록에 부분 IP가 없어야 한다");
  const single = await call("GET", `/comments/${created.body.id}`);
  assert.equal("guestIpMasked" in single.body, false, "공개 단건에 부분 IP가 없어야 한다");

  const admin = await makeMember("cmt_admin");
  await pool.query(
    "UPDATE users SET role = 'ADMIN', admin_expires_at = DATE_ADD(NOW(), INTERVAL 6 MONTH) WHERE id = ?",
    [admin.id],
  );
  const adminSession = await loginAs(admin.email, PASSWORD);
  const adminList = await call("GET", `/admin/comments?postId=${postId}`, undefined, adminSession);
  assert.equal(adminList.status, 200);
  const item = adminList.body.items.find((c) => c.id === created.body.id);
  assert.ok(item, "관리자 목록에 있어야 한다");
  assert.equal(item.isGuest, true);
  assert.equal(item.guestNickname, "관리자확인");
  assert.equal(item.guestIpMasked, row.guest_ip_masked);

  const notAdmin = await call("GET", `/admin/comments?postId=${postId}`, undefined, member.session);
  assert.equal(notAdmin.status, 403);
});

// ---------- DB 제약 ----------

test("DB 제약: 회원 댓글과 비밀번호 해시가 함께 있는 행은 저장되지 않는다 (chk_comments_author)", async () => {
  const postId = await makePost("제약대상");
  await assert.rejects(
    pool.query("INSERT INTO comments (post_id, content, user_id, guest_password_hash) VALUES (?, ?, ?, ?)", [
      postId,
      "x",
      member.id,
      "$2a$10$abcdefghijklmnopqrstuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu",
    ]),
  );
});

// ---------- 도배 방지 (마지막에 둔다: 카운터는 프로세스 안에 쌓인다) ----------

test("도배 방지: 비회원 댓글은 1분에 3회까지, 4번째는 429와 Retry-After. 글 작성 카운터와 분리되어 있다", async () => {
  // 기본 한도(3)로 서버를 다시 띄운다 (카운터는 새 프로세스에서 0부터 시작)
  server.kill();
  await new Promise((resolve) => server.once("exit", resolve));
  await startServer({ GUEST_WRITE_LIMIT_MAX: "3" });

  const postId = await makePost("도배대상");
  for (let i = 0; i < 3; i += 1) {
    const ok = await call("POST", "/comments", guestComment({ postId, content: `도배${i}` }));
    assert.equal(ok.status, 201, `${i + 1}번째 댓글`);
  }
  const limited = await call("POST", "/comments", guestComment({ postId, content: "도배4" }));
  assert.equal(limited.status, 429);
  assert.equal(limited.body.code, "GUEST_WRITE_RATE_LIMITED");
  const retry = Number(limited.headers.get("Retry-After"));
  assert.ok(retry >= 1 && retry <= 60, `Retry-After ${retry}`);

  // 글 작성 카운터는 따로 세므로 비회원 글은 아직 쓸 수 있다
  const guestPostAfter = await call("POST", "/posts", {
    title: `${PREFIX}도배글`,
    content: "c",
    password: "post-pass-1",
  });
  assert.equal(guestPostAfter.status, 201);

  // 회원 댓글은 이 제한을 받지 않는다
  const memberOk = await call("POST", "/comments", { postId, content: "회원 댓글" }, member.session);
  assert.equal(memberOk.status, 201);
});
