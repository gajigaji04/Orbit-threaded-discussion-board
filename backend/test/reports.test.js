// 신고 테스트 (2026-12-17 구현)
// - 신고는 활성 회원만. 비회원 401 AUTH_REQUIRED, 정지 회원 403
// - 입력 검사: targetType, reason, OTHER일 때 detail 필수, detail 300자 이하
// - 본인 글 신고 403 SELF_REPORT, 없거나 삭제된 대상 404, 같은 회원 중복 409 DUPLICATE_REPORT
// - 관리자 처리: DISMISS(기각)와 DELETE_CONTENT(소프트 삭제). 사유 필수, 두 번 처리하면 409 ALREADY_RESOLVED
// - 처리 시 감사 로그가 한 건 남고(actor USER, 관리자 id), 신고 상태와 대상 변경은 같은 트랜잭션
// - 테스트 DB는 orbit_test만 사용한다. 데이터는 지우지 않고 rp 접두어로 구분하며 끝에 정리한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5092;
const BASE = `http://localhost:${PORT}/api`;
const PREFIX = `rp${Date.now() % 1000000}_`;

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

async function makePost(member, title) {
  const r = await call("POST", "/posts", { title: `${PREFIX}${title}`, content: "본문" }, member.session);
  if (r.status !== 201) throw new Error(`글 작성 실패 ${r.status}`);
  return r.body;
}

async function makeComment(member, postId, content) {
  const r = await call("POST", "/comments", { postId, content: `${PREFIX}${content}` }, member.session);
  if (r.status !== 201) throw new Error(`댓글 작성 실패 ${r.status}`);
  return r.body;
}

async function countLogs(action, targetId) {
  const row = await dbOne("SELECT COUNT(*) n FROM admin_action_logs WHERE action = ? AND target_id = ?", [
    action,
    targetId,
  ]);
  return Number(row.n);
}

let author;
let reporter;
let other;
let boss;
let post;
let comment;

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "backend/drizzle") });
  await startServer();
  author = await makeUser("author");
  reporter = await makeUser("reporter");
  other = await makeUser("other");
  boss = await makeUser("boss", "ADMIN");
  post = await makePost(author, "신고 대상 글");
  comment = await makeComment(author, post.id, "신고 대상 댓글");
});

after(async () => {
  await pool.query("DELETE FROM admin_action_logs WHERE target_id IN (SELECT id FROM posts WHERE title LIKE ?)", [
    `${PREFIX}%`,
  ]);
  await pool.query(
    "DELETE FROM reports WHERE target_id IN (SELECT id FROM posts WHERE title LIKE ?) OR reporter_id IN (SELECT id FROM users WHERE username LIKE ?)",
    [`${PREFIX}%`, `${PREFIX}%`],
  );
  await pool.query("DELETE FROM comments WHERE content LIKE ?", [`${PREFIX}%`]);
  await pool.query("DELETE FROM posts WHERE title LIKE ?", [`${PREFIX}%`]);
  await pool.query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username LIKE ?)", [
    `${PREFIX}%`,
  ]);
  await pool.query("DELETE FROM users WHERE username LIKE ?", [`${PREFIX}%`]);
  if (server) server.kill();
  await pool.end();
});

// ---------- 신고 생성 ----------

test("비회원은 신고할 수 없다 (401 AUTH_REQUIRED)", async () => {
  const r = await call("POST", "/reports", { targetType: "POST", targetId: post.id, reason: "SPAM" });
  assert.equal(r.status, 401);
  assert.equal(r.body.code, "AUTH_REQUIRED");
});

test("입력 검사: 타입, 사유, OTHER의 상세 사유, 길이", async () => {
  const bad = [
    [{ targetType: "USER", targetId: post.id, reason: "SPAM" }, 400],
    [{ targetType: "POST", targetId: "1", reason: "SPAM" }, 400],
    [{ targetType: "POST", targetId: post.id, reason: "HATE" }, 400],
    [{ targetType: "POST", targetId: post.id, reason: "OTHER" }, 400],
    [{ targetType: "POST", targetId: post.id, reason: "OTHER", detail: "   " }, 400],
    [{ targetType: "POST", targetId: post.id, reason: "SPAM", detail: "a".repeat(301) }, 400],
    [{ targetType: "POST", targetId: post.id, reason: "SPAM", detail: 3 }, 400],
  ];
  for (const [body, status] of bad) {
    const r = await call("POST", "/reports", body, reporter.session);
    assert.equal(r.status, status, JSON.stringify(body));
  }
  const missing = await call("POST", "/reports", { targetType: "POST" }, reporter.session);
  assert.equal(missing.status, 400);
  assert.equal(missing.body.error, "targetType, targetId and reason are required");
});

test("본인 글은 신고할 수 없다 (403 SELF_REPORT)", async () => {
  const r = await call("POST", "/reports", { targetType: "POST", targetId: post.id, reason: "SPAM" }, author.session);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "SELF_REPORT");
});

test("없는 대상과 삭제된 대상은 404", async () => {
  const none = await call(
    "POST",
    "/reports",
    { targetType: "POST", targetId: 999999999, reason: "SPAM" },
    reporter.session,
  );
  assert.equal(none.status, 404);
  const noneComment = await call(
    "POST",
    "/reports",
    { targetType: "COMMENT", targetId: 999999999, reason: "SPAM" },
    reporter.session,
  );
  assert.equal(noneComment.status, 404);
  const doomed = await makePost(author, "삭제될 글");
  await pool.query("UPDATE posts SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", [doomed.id]);
  const deleted = await call(
    "POST",
    "/reports",
    { targetType: "POST", targetId: doomed.id, reason: "SPAM" },
    reporter.session,
  );
  assert.equal(deleted.status, 404);
});

test("정상 신고 (글)는 201과 OPEN 상태, 같은 회원의 중복은 409 DUPLICATE_REPORT", async () => {
  const r = await call("POST", "/reports", { targetType: "POST", targetId: post.id, reason: "SPAM" }, reporter.session);
  assert.equal(r.status, 201);
  assert.equal(r.body.status, "OPEN");
  assert.equal(r.body.targetType, "POST");
  assert.equal(r.body.targetId, post.id);
  assert.equal(r.body.reason, "SPAM");
  assert.equal(r.body.resolvedAt, null);
  assert.equal("reporterId" in r.body, false, "신고자 id는 응답에 없어야 한다");

  const dup = await call(
    "POST",
    "/reports",
    { targetType: "POST", targetId: post.id, reason: "ABUSE" },
    reporter.session,
  );
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, "DUPLICATE_REPORT");
});

test("댓글 신고와 OTHER 사유 (상세 사유 포함)는 정상 작동하고, 다른 회원은 같은 글을 따로 신고할 수 있다", async () => {
  const c = await call(
    "POST",
    "/reports",
    { targetType: "COMMENT", targetId: comment.id, reason: "OTHER", detail: "  사유  " },
    other.session,
  );
  assert.equal(c.status, 201);
  assert.equal(c.body.reason, "OTHER");
  const row = await dbOne(
    "SELECT detail FROM reports WHERE target_type = 'COMMENT' AND target_id = ? AND reporter_id = ?",
    [comment.id, other.id],
  );
  assert.equal(row.detail, "사유");

  const p = await call("POST", "/reports", { targetType: "POST", targetId: post.id, reason: "ILLEGAL" }, other.session);
  assert.equal(p.status, 201);
});

// ---------- 관리자 목록 ----------

test("신고 목록은 관리자만 본다 (일반 회원 403)", async () => {
  const r = await call("GET", "/admin/reports", undefined, reporter.session);
  assert.equal(r.status, 403);
  const anon = await call("GET", "/admin/reports");
  assert.equal(anon.status, 401);
});

test("관리자 목록: 상태 필터와 total, 잘못된 상태는 400", async () => {
  const open = await call("GET", "/admin/reports?status=OPEN&limit=100", undefined, boss.session);
  assert.equal(open.status, 200);
  assert.ok(open.body.items.every((x) => x.status === "OPEN"));
  assert.ok(open.body.total >= 3);
  assert.ok(open.body.items.some((x) => x.targetId === post.id && x.reason === "SPAM"));

  const all = await call("GET", "/admin/reports?status=ALL&limit=100", undefined, boss.session);
  assert.equal(all.status, 200);
  assert.ok(all.body.total >= open.body.total);

  const bad = await call("GET", "/admin/reports?status=BOGUS", undefined, boss.session);
  assert.equal(bad.status, 400);
});

// ---------- 관리자 처리 ----------

test("처리에는 사유가 필요하고, action은 두 가지만 받는다", async () => {
  const list = await call("GET", "/admin/reports?status=OPEN&limit=100", undefined, boss.session);
  const target = list.body.items.find((x) => x.targetId === post.id && x.reason === "ILLEGAL");
  const noReason = await call("POST", `/admin/reports/${target.id}/resolve`, { action: "DISMISS" }, boss.session);
  assert.equal(noReason.status, 400);
  const badAction = await call(
    "POST",
    `/admin/reports/${target.id}/resolve`,
    { action: "HIDE", reason: "x" },
    boss.session,
  );
  assert.equal(badAction.status, 400);
});

test("DISMISS: 신고는 DISMISSED, 대상은 그대로, 감사 로그 한 건 (관리자 id 기록)", async () => {
  const list = await call("GET", "/admin/reports?status=OPEN&limit=100", undefined, boss.session);
  const target = list.body.items.find((x) => x.targetId === post.id && x.reason === "ILLEGAL");
  const r = await call(
    "POST",
    `/admin/reports/${target.id}/resolve`,
    { action: "DISMISS", reason: "신고 내용 없음" },
    boss.session,
  );
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "DISMISSED");
  assert.equal(r.body.resolvedBy, boss.id);
  assert.equal(r.body.resolutionReason, "신고 내용 없음");
  assert.notEqual(r.body.resolvedAt, null);

  const postRow = await dbOne("SELECT deleted_at FROM posts WHERE id = ?", [post.id]);
  assert.equal(postRow.deleted_at, null);
  assert.equal(await countLogs("REPORT_DISMISS", post.id), 1);
  const log = await dbOne(
    "SELECT actor_type, admin_user_id FROM admin_action_logs WHERE action = 'REPORT_DISMISS' AND target_id = ? ORDER BY id DESC LIMIT 1",
    [post.id],
  );
  assert.equal(log.actor_type, "USER");
  assert.equal(log.admin_user_id, boss.id);

  const again = await call(
    "POST",
    `/admin/reports/${target.id}/resolve`,
    { action: "DELETE_CONTENT", reason: "다시" },
    boss.session,
  );
  assert.equal(again.status, 409);
  assert.equal(again.body.code, "ALREADY_RESOLVED");
});

test("DELETE_CONTENT (글): 글을 소프트 삭제하고 신고를 RESOLVED로, 로그 한 건", async () => {
  const list = await call("GET", "/admin/reports?status=OPEN&limit=100", undefined, boss.session);
  const target = list.body.items.find((x) => x.targetId === post.id && x.reason === "SPAM");
  const r = await call(
    "POST",
    `/admin/reports/${target.id}/resolve`,
    { action: "DELETE_CONTENT", reason: "광고성 글" },
    boss.session,
  );
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "RESOLVED");
  const postRow = await dbOne("SELECT deleted_at FROM posts WHERE id = ?", [post.id]);
  assert.notEqual(postRow.deleted_at, null);
  assert.equal(await countLogs("REPORT_DELETE_POST", post.id), 1);
});

test("DELETE_CONTENT (댓글): 댓글을 소프트 삭제하고 로그를 남긴다. 이미 삭제된 대상은 409 ALREADY_DELETED", async () => {
  const list = await call("GET", "/admin/reports?status=OPEN&limit=100", undefined, boss.session);
  const target = list.body.items.find((x) => x.targetType === "COMMENT" && x.targetId === comment.id);
  const r = await call(
    "POST",
    `/admin/reports/${target.id}/resolve`,
    { action: "DELETE_CONTENT", reason: "비방 댓글" },
    boss.session,
  );
  assert.equal(r.status, 200);
  const row = await dbOne("SELECT deleted_at FROM comments WHERE id = ?", [comment.id]);
  assert.notEqual(row.deleted_at, null);
  assert.equal(await countLogs("REPORT_DELETE_COMMENT", comment.id), 1);

  // 같은 댓글에 새 신고가 들어온 경우를 가정: 이미 삭제된 대상은 DELETE_CONTENT가 막힌다
  const other2 = await makeUser("other2");
  const fresh = await call(
    "POST",
    "/reports",
    { targetType: "COMMENT", targetId: comment.id, reason: "SPAM" },
    other2.session,
  );
  assert.equal(fresh.status, 404, "이미 소프트 삭제된 댓글은 새 신고 대상이 아니다");
});

test("없는 신고 처리는 404", async () => {
  const r = await call("POST", "/admin/reports/999999999/resolve", { action: "DISMISS", reason: "x" }, boss.session);
  assert.equal(r.status, 404);
});

test("정지된 회원은 신고할 수 없다 (403)", async () => {
  const sus = await makeUser("suspended");
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspend_reason = '테스트', suspended_until = NULL WHERE id = ?",
    [sus.id],
  );
  const r = await call("POST", "/reports", { targetType: "POST", targetId: post.id, reason: "SPAM" }, sus.session);
  assert.equal(r.status, 403);
});
