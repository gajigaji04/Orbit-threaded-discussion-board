// Phase 4B-3a 관리자 회원·콘텐츠·대시보드 API 테스트 (docs/10 2-10절, 3절, 8절).
// - 테스트 DB는 orbit_test만 사용한다. 다른 DB를 쓰려 하면 중단한다.
// - 데이터는 지우지 않는다. 실행마다 다른 접두어로 새 회원을 만든다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5059;
const BASE = `http://localhost:${PORT}/api`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님). 서버 기동과 env 검증에 필요하다
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "member-pass-123456";
const PREFIX = `mb${Date.now() % 1000000}_`;
let server;
let serverLog = "";
let seq = 0;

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

// session이 없으면 쿠키 없이 요청한다. 변경 요청에는 세션의 csrf를 붙인다.
async function req(method, urlPath, body, session) {
  const headers = { "Content-Type": "application/json" };
  if (session) {
    headers.Cookie = session.cookie;
    if (!["GET", "HEAD"].includes(method)) headers["X-CSRF-Token"] = session.csrf;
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
  const r = await req("POST", "/auth/login", { email, password });
  const setCookie = r.headers.getSetCookie().find((c) => c.startsWith("orbit_sid="));
  return { status: r.status, body: r.body, cookie: setCookie ? setCookie.split(";")[0] : null, csrf: r.body.csrfToken };
}

async function makeUser(name, role = "USER") {
  seq += 1;
  const username = `${PREFIX}${name}${seq}`;
  const email = `${username}@example.com`;
  const created = await req("POST", "/users", { username, email, password: PASSWORD });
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

async function countLogs(action, targetId, actorType) {
  const row = await dbOne(
    "SELECT COUNT(*) n FROM admin_action_logs WHERE action = ? AND target_id = ? AND actor_type = ?",
    [action, targetId, actorType],
  );
  return Number(row.n);
}

const admin = (n) => makeUser(n, "ADMIN");
const member = (n) => makeUser(n);

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  await startServer();
});

after(() => {
  if (server) server.kill();
  return pool.end();
});

// ---------- 권한 ----------

test("권한: 비로그인 401, 일반 회원 403 FORBIDDEN_ROLE, 임기 만료 관리자 403", async () => {
  const u = await member("perm_user");
  const a = await admin("perm_adm");
  assert.equal((await req("GET", "/admin/users")).status, 401);
  const denied = await req("GET", "/admin/users", undefined, u.session);
  assert.equal(denied.status, 403);
  assert.equal(denied.body.code, "FORBIDDEN_ROLE");
  await pool.query("UPDATE users SET admin_expires_at = DATE_ADD(NOW(), INTERVAL -1 DAY) WHERE id = ?", [a.id]);
  assert.equal((await req("GET", "/admin/dashboard", undefined, a.session)).status, 403);
});

// ---------- 회원 목록·상세 ----------

test("회원 목록: 이메일과 비밀번호 해시가 없고, 상태·역할 필터와 페이지가 동작한다", async () => {
  const boss = await admin("list_boss");
  const sus = await member("list_sus");
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspend_reason = '테스트', suspended_until = NULL WHERE id = ?",
    [sus.id],
  );

  const all = await req("GET", `/admin/users?q=${PREFIX}list_`, undefined, boss.session);
  assert.equal(all.status, 200);
  assert.ok(Array.isArray(all.body.items));
  for (const item of all.body.items) {
    assert.equal("email" in item, false, "목록에 이메일 없음");
    assert.equal("passwordHash" in item, false);
    assert.equal("password_hash" in item, false);
  }
  const onlySus = await req("GET", `/admin/users?status=SUSPENDED&q=${PREFIX}list_sus`, undefined, boss.session);
  assert.equal(onlySus.body.items.length, 1);
  assert.equal(onlySus.body.items[0].id, sus.id);
  assert.equal(onlySus.body.items[0].status, "SUSPENDED");

  const admins = await req("GET", `/admin/users?role=ADMIN&q=${PREFIX}list_boss`, undefined, boss.session);
  assert.equal(admins.body.items[0].role, "ADMIN");

  const paged = await req("GET", "/admin/users?limit=1&page=2", undefined, boss.session);
  assert.equal(paged.status, 200);
  assert.equal(paged.body.items.length, 1);
  assert.equal(typeof paged.body.total, "number");

  const badStatus = await req("GET", "/admin/users?status=NOPE", undefined, boss.session);
  assert.equal(badStatus.status, 400);
  assert.equal(badStatus.body.error, "status is invalid");
});

test("회원 목록 검색어의 LIKE 와일드카드는 문자 그대로 검색한다", async () => {
  const boss = await admin("like_boss");
  const r = await req("GET", "/admin/users?q=%25", undefined, boss.session);
  assert.equal(r.status, 200);
  assert.equal(r.body.items.length, 0, "% 한 글자는 아이디에 없으므로 결과 없음");
});

test("회원 상세: 관리자에게만 이메일을 주고, 비밀번호 해시·토큰 버전은 주지 않는다", async () => {
  const boss = await admin("det_boss");
  const u = await member("det_user");
  const r = await req("GET", `/admin/users/${u.id}`, undefined, boss.session);
  assert.equal(r.status, 200);
  assert.equal(r.body.email, u.email);
  assert.equal("passwordHash" in r.body, false);
  assert.equal("tokenVersion" in r.body, false);
  assert.equal((await req("GET", `/admin/users/999999999`, undefined, boss.session)).status, 404);
});

// ---------- 정지 ----------

test("정지 프리셋 7일: SUSPENDED와 기한, 기존 세션 무효, USER_SUSPEND 로그(actor USER)", async () => {
  const boss = await admin("sus_boss");
  const u = await member("sus_target");
  const r = await req("POST", `/admin/users/${u.id}/suspend`, { reason: "반복 광고", duration: "7D" }, boss.session);
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "SUSPENDED");
  const row = await dbOne(
    "SELECT DATEDIFF(suspended_until, NOW()) d, suspend_reason, suspended_by FROM users WHERE id = ?",
    [u.id],
  );
  assert.ok(Number(row.d) >= 6 && Number(row.d) <= 7, `정지 기간 ${row.d}일`);
  assert.equal(row.suspend_reason, "반복 광고");
  assert.equal(row.suspended_by, boss.id ?? (await dbOne("SELECT id FROM users WHERE email = ?", [boss.email])).id);
  assert.equal((await req("GET", "/auth/me", undefined, u.session)).status, 204, "기존 세션은 무효 (세션 없음 204)");
  const login = await loginAs(u.email, PASSWORD);
  assert.equal(login.status, 403);
  assert.equal(login.body.code, "ACCOUNT_SUSPENDED");
  assert.equal(await countLogs("USER_SUSPEND", u.id, "USER"), 1);
});

test("정지 프리셋 무기한: suspended_until이 NULL", async () => {
  const boss = await admin("sus_inf_boss");
  const u = await member("sus_inf");
  const r = await req(
    "POST",
    `/admin/users/${u.id}/suspend`,
    { reason: "무기한 정지", duration: "INDEFINITE" },
    boss.session,
  );
  assert.equal(r.status, 200);
  assert.equal((await dbOne("SELECT suspended_until FROM users WHERE id = ?", [u.id])).suspended_until, null);
});

test("정지 사용자 지정 종료일: 미래 시각이면 저장, 과거면 400", async () => {
  const boss = await admin("sus_until_boss");
  const u = await member("sus_until");
  const past = await req(
    "POST",
    `/admin/users/${u.id}/suspend`,
    { reason: "과거 종료일", until: "2000-01-01 00:00:00" },
    boss.session,
  );
  assert.equal(past.status, 400);
  assert.equal(past.body.error, "until must be in the future");
  assert.equal(past.body.code, "INVALID_UNTIL");
  const future = await req(
    "POST",
    `/admin/users/${u.id}/suspend`,
    { reason: "지정 종료일", until: "2099-06-30 12:00:00" },
    boss.session,
  );
  assert.equal(future.status, 200);
  const row = await dbOne("SELECT DATE_FORMAT(suspended_until, '%Y-%m-%d %H:%i:%s') u FROM users WHERE id = ?", [u.id]);
  assert.equal(row.u, "2099-06-30 12:00:00");
});

test("정지 입력 검증: 사유 누락·짧음, 기간 누락·중복·잘못된 값, 종료일 형식", async () => {
  const boss = await admin("sus_val_boss");
  const u = await member("sus_val");
  const p = `/admin/users/${u.id}/suspend`;
  const cases = [
    [{ duration: "1D" }, 400, "reason is required"],
    [{ reason: "a", duration: "1D" }, 400, "reason must be at least 2 characters"],
    [{ reason: "사유" }, 400, "duration or until is required"],
    [{ reason: "사유", duration: "1D", until: "2099-01-01 00:00:00" }, 400, "provide only one of duration or until"],
    [{ reason: "사유", duration: "90D" }, 400, "duration is invalid (1D, 7D, 30D, INDEFINITE)"],
    [{ reason: "사유", until: "2099/01/01" }, 400, "until must be a datetime (YYYY-MM-DD HH:MM:SS)"],
  ];
  for (const [body, status, message] of cases) {
    const r = await req("POST", p, body, boss.session);
    assert.equal(r.status, status, JSON.stringify(body));
    assert.equal(r.body.error, message);
  }
  const notSelfSuspend = await req(
    "POST",
    `/admin/users/${boss.id}/suspend`,
    { reason: "자기", duration: "1D" },
    boss.session,
  );
  assert.equal(notSelfSuspend.status, 403);
  assert.equal(notSelfSuspend.body.code, "SELF_TARGET_FORBIDDEN");
});

test("이미 정지된 회원 재정지는 409 ALREADY_SUSPENDED", async () => {
  const boss = await admin("sus_twice_boss");
  const u = await member("sus_twice");
  assert.equal(
    (await req("POST", `/admin/users/${u.id}/suspend`, { reason: "첫 정지", duration: "1D" }, boss.session)).status,
    200,
  );
  const again = await req("POST", `/admin/users/${u.id}/suspend`, { reason: "재정지", duration: "1D" }, boss.session);
  assert.equal(again.status, 409);
  assert.equal(again.body.code, "ALREADY_SUSPENDED");
});

test("정지 기간이 지나면 자동 해제로 보고 재정지할 수 있다 (수동 해제는 409 NOT_SUSPENDED)", async () => {
  const boss = await admin("sus_exp_boss");
  const u = await member("sus_exp");
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspend_reason = '만료', suspended_until = DATE_ADD(NOW(), INTERVAL -1 MINUTE) WHERE id = ?",
    [u.id],
  );
  const un = await req("POST", `/admin/users/${u.id}/unsuspend`, { reason: "해제 시도" }, boss.session);
  assert.equal(un.status, 409);
  assert.equal(un.body.code, "NOT_SUSPENDED");
  const again = await req("POST", `/admin/users/${u.id}/suspend`, { reason: "새 정지", duration: "1D" }, boss.session);
  assert.equal(again.status, 200);
});

test("수동 해제: 사유 필수, 정지 필드 비움, USER_UNSUSPEND 로그, 다시 로그인 가능", async () => {
  const boss = await admin("unsus_boss");
  const u = await member("unsus");
  await req("POST", `/admin/users/${u.id}/suspend`, { reason: "정지", duration: "30D" }, boss.session);
  const noReason = await req("POST", `/admin/users/${u.id}/unsuspend`, {}, boss.session);
  assert.equal(noReason.status, 400);
  const ok = await req("POST", `/admin/users/${u.id}/unsuspend`, { reason: "소명 확인" }, boss.session);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.status, "ACTIVE");
  const row = await dbOne("SELECT suspended_until, suspend_reason FROM users WHERE id = ?", [u.id]);
  assert.equal(row.suspended_until, null);
  assert.equal(row.suspend_reason, null);
  assert.equal(await countLogs("USER_UNSUSPEND", u.id, "USER"), 1);
  assert.equal((await loginAs(u.email, PASSWORD)).status, 200);
});

// ---------- 강등 ----------

test("강등: 대상이 관리자가 아니면 409 TARGET_NOT_ADMIN, 본인은 403, 다른 관리자는 강등되고 세션 무효", async () => {
  const boss = await admin("dem_boss");
  const other = await admin("dem_other");
  const plain = await member("dem_plain");
  const notAdmin = await req("POST", `/admin/users/${plain.id}/demote`, { reason: "강등" }, boss.session);
  assert.equal(notAdmin.status, 409);
  assert.equal(notAdmin.body.code, "TARGET_NOT_ADMIN");
  const self = await req("POST", `/admin/users/${boss.id}/demote`, { reason: "본인" }, boss.session);
  assert.equal(self.status, 403);
  assert.equal(self.body.code, "SELF_TARGET_FORBIDDEN");

  const ok = await req("POST", `/admin/users/${other.id}/demote`, { reason: "임기 외 활동" }, boss.session);
  assert.equal(ok.status, 200);
  const row = await dbOne("SELECT role, admin_expires_at FROM users WHERE id = ?", [other.id]);
  assert.equal(row.role, "USER");
  assert.equal(row.admin_expires_at, null);
  // 강등은 세션을 무효화하므로 기존 세션은 401 (관리자 권한 판정 이전 단계)
  assert.equal((await req("GET", "/admin/dashboard", undefined, other.session)).status, 401);
  assert.equal((await loginAs(other.email, PASSWORD)).body.adminTerm.adminExpiresAt, null, "재로그인해도 관리자 아님");
  assert.equal(await countLogs("ADMIN_DEMOTE", other.id, "USER"), 1);
});

test("관리자 정지: 정지된 관리자는 관리자 API에서 403 (정지 해제 전까지)", async () => {
  const boss = await admin("susadm_boss");
  const target = await admin("susadm_target");
  const r = await req(
    "POST",
    `/admin/users/${target.id}/suspend`,
    { reason: "관리자 정지", duration: "1D" },
    boss.session,
  );
  assert.equal(r.status, 200);
  assert.equal((await req("GET", "/admin/dashboard", undefined, target.session)).status, 401, "세션 무효");
  const login = await loginAs(target.email, PASSWORD);
  assert.equal(login.status, 403);
});

// ---------- 지명 후보 ----------

test("지명 후보: 활성 일반 회원만 나오고, 정지·관리자·탈퇴 회원과 이메일은 제외된다", async () => {
  const boss = await admin("cand_boss");
  const okUser = await member("cand_ok");
  const susUser = await member("cand_sus");
  const adminUser = await admin("cand_adm");
  await pool.query("UPDATE users SET status = 'SUSPENDED', suspended_until = NULL WHERE id = ?", [susUser.id]);
  const r = await req("GET", `/admin/nomination-candidates?q=${PREFIX}cand_`, undefined, boss.session);
  assert.equal(r.status, 200);
  const ids = r.body.items.map((i) => i.id);
  assert.ok(ids.includes(okUser.id));
  assert.ok(!ids.includes(susUser.id), "정지 회원 제외");
  assert.ok(!ids.includes(adminUser.id), "관리자 제외");
  assert.ok(!ids.includes(boss.id), "관리자 제외");
  for (const item of r.body.items) assert.equal("email" in item, false);
});

// ---------- 대시보드·임기 정보 ----------

test("대시보드: 집계, 대기 요청 수, 경고 값을 서버가 계산한다", async () => {
  const boss = await admin("dash_boss");
  const r = await req("GET", "/admin/dashboard", undefined, boss.session);
  assert.equal(r.status, 200);
  for (const k of ["total", "active", "suspended", "withdrawn", "admins"])
    assert.equal(typeof r.body.members[k], "number", k);
  assert.equal(typeof r.body.requests.pendingNominations, "number");
  assert.equal(typeof r.body.requests.pendingRenewals, "number");
  assert.ok(r.body.activeAdminCount >= 1);
  assert.equal(r.body.warnings.lastAdmin, r.body.activeAdminCount === 1);
  assert.equal(r.body.warnings.renewalAvailable, false, "임기 6개월이면 갱신 경고 아님");
  assert.ok(r.body.me.adminExpiresAt);
});

test("임기 정보: 관리자는 adminExpiresAt을 받고, 지명 대상은 pendingNomination을 받는다 (user 객체 밖)", async () => {
  const boss = await admin("term_boss");
  const usr = await member("term_usr");
  const me = await req("GET", "/auth/me", undefined, boss.session);
  assert.equal(me.status, 200);
  assert.ok(me.body.adminTerm.adminExpiresAt);
  assert.equal(me.body.adminTerm.pendingNomination, null);
  assert.equal("adminExpiresAt" in me.body.user, false, "user 객체 계약 유지");

  const nom = await req("POST", "/admin/admin-nominations", { userId: usr.id, reason: "임기 정보 확인" }, boss.session);
  assert.equal(nom.status, 201);
  const mine = await req("GET", "/auth/me", undefined, usr.session);
  assert.equal(mine.body.adminTerm.adminExpiresAt, null);
  assert.equal(mine.body.adminTerm.pendingNomination.id, nom.body.id);
  const login = await loginAs(usr.email, PASSWORD);
  assert.equal(login.body.adminTerm.pendingNomination.id, nom.body.id);
});

// ---------- 게시글·댓글 관리 ----------

async function createPost(session, title) {
  const r = await req("POST", "/posts", { title, content: `${title} 본문` }, session);
  assert.equal(r.status, 201);
  return r.body;
}

test("게시글 관리: 기본 목록에 삭제 글 포함, 상태 필터, 사유 필수, 삭제 로그(POST_DELETE, actor USER)", async () => {
  const boss = await admin("post_boss");
  const writer = await member("post_writer");
  const post = await createPost(writer.session, `${PREFIX}관리 대상 글`);

  const noReason = await req("POST", `/admin/posts/${post.id}/delete`, {}, boss.session);
  assert.equal(noReason.status, 400);
  assert.equal(noReason.body.error, "reason is required");

  const all = await req("GET", `/admin/posts?q=${PREFIX}관리`, undefined, boss.session);
  assert.equal(all.status, 200);
  assert.ok(
    all.body.items.some((p) => p.id === post.id),
    "기본은 삭제 포함",
  );

  const del = await req("POST", `/admin/posts/${post.id}/delete`, { reason: "부적절한 내용" }, boss.session);
  assert.equal(del.status, 200);
  assert.equal(del.body.isDeleted, true);
  assert.equal((await dbOne("SELECT deleted_at FROM posts WHERE id = ?", [post.id])).deleted_at !== null, true);

  const active = await req("GET", `/admin/posts?status=ACTIVE&q=${PREFIX}관리`, undefined, boss.session);
  assert.ok(!active.body.items.some((p) => p.id === post.id));
  const deleted = await req("GET", `/admin/posts?status=DELETED&q=${PREFIX}관리`, undefined, boss.session);
  assert.ok(deleted.body.items.some((p) => p.id === post.id));

  const twice = await req("POST", `/admin/posts/${post.id}/delete`, { reason: "중복" }, boss.session);
  assert.equal(twice.status, 409);
  assert.equal(twice.body.code, "ALREADY_DELETED");

  const pub = await req("GET", `/posts/${post.id}`);
  assert.equal(pub.body.isDeleted, true, "공개 조회는 삭제 표시");
  assert.equal(await countLogs("POST_DELETE", post.id, "USER"), 1);
  const log = await dbOne(
    "SELECT target_type, reason FROM admin_action_logs WHERE action = 'POST_DELETE' AND target_id = ?",
    [post.id],
  );
  assert.equal(log.target_type, "POST");
  assert.equal(log.reason, "부적절한 내용");
});

test("댓글 관리: postId 필터와 상태 필터, 삭제 로그(COMMENT_DELETE)", async () => {
  const boss = await admin("cmt_boss");
  const writer = await member("cmt_writer");
  const post = await createPost(writer.session, `${PREFIX}댓글 글`);
  const c = await req("POST", "/comments", { postId: post.id, content: "삭제될 댓글" }, writer.session);
  assert.equal(c.status, 201);

  const list = await req("GET", `/admin/comments?postId=${post.id}`, undefined, boss.session);
  assert.equal(list.status, 200);
  assert.equal(list.body.items.length, 1);
  assert.equal(list.body.items[0].content, "삭제될 댓글");

  const del = await req("POST", `/admin/comments/${c.body.id}/delete`, { reason: "욕설" }, boss.session);
  assert.equal(del.status, 200);
  const deletedOnly = await req("GET", `/admin/comments?postId=${post.id}&status=DELETED`, undefined, boss.session);
  assert.equal(deletedOnly.body.items.length, 1);
  const activeOnly = await req("GET", `/admin/comments?postId=${post.id}&status=ACTIVE`, undefined, boss.session);
  assert.equal(activeOnly.body.items.length, 0);
  assert.equal(
    (await req("POST", `/admin/comments/${c.body.id}/delete`, { reason: "중복" }, boss.session)).body.code,
    "ALREADY_DELETED",
  );
  assert.equal(await countLogs("COMMENT_DELETE", c.body.id, "USER"), 1);
  const bad = await req("GET", "/admin/comments?postId=abc", undefined, boss.session);
  assert.equal(bad.status, 400);
});
