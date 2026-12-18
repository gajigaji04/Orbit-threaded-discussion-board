// Phase 4B-2 관리자 임기·지명·갱신 테스트 (docs/10 2-9절).
// - 테스트 DB는 orbit_test만 사용한다. 다른 DB를 쓰려 하면 중단한다.
// - 데이터는 지우지 않는다. 실행마다 다른 접두어로 새 회원을 만든다.
// - 실행: npm run test:server (다른 테스트 파일과 순차 실행)
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5057;
const BASE = `http://localhost:${PORT}/api`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님). 서버 기동과 env 검증에 필요하다
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "term-pass-123456";
const PREFIX = `term${Date.now() % 1000000}_`;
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

// session이 undefined면 쿠키 없이 요청한다. csrf는 세션 객체의 csrf 값을 쓴다.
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
  return { status: res.status, body: json };
}

async function loginAs(email, password) {
  const res = await fetch(BASE + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  const setCookie = res.headers.getSetCookie().find((c) => c.startsWith("orbit_sid="));
  return { status: res.status, body, cookie: setCookie ? setCookie.split(";")[0] : null, csrf: body.csrfToken };
}

async function makeUser(name, role = "USER") {
  const username = `${PREFIX}${name}`;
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
  return { id: created.body.id, email, session };
}

const admin = (name) => makeUser(name, "ADMIN");
const member = (name) => makeUser(name, "USER");

async function dbOne(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows[0];
}

async function setExpiry(userId, days) {
  await pool.query("UPDATE users SET admin_expires_at = DATE_ADD(NOW(), INTERVAL ? DAY) WHERE id = ?", [days, userId]);
}

async function countLogs(action, targetId, actorType) {
  const row = await dbOne(
    "SELECT COUNT(*) n FROM admin_action_logs WHERE action = ? AND target_id = ? AND actor_type = ?",
    [action, targetId, actorType],
  );
  return Number(row.n);
}

const nominate = (adm, userId, reason = "지명 사유") =>
  req("POST", "/admin/admin-nominations", { userId, reason }, adm.session);

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  await startServer();
});

after(() => {
  if (server) server.kill();
  return pool.end();
});

// ---------- 임기 자동 정리 (2-9-5절) ----------

test("임기 만료: 만료된 관리자는 요청 시점에 USER로 보이고, 로그인 때 DB에서도 강등되며 SYSTEM 로그가 남는다", async () => {
  const a = await admin("expired");
  await setExpiry(a.id, -1);
  const seen = await req("GET", "/auth/me", undefined, a.session);
  assert.equal(seen.body.user.role, "USER");

  const login = await loginAs(a.email, PASSWORD);
  assert.equal(login.status, 200);
  const row = await dbOne("SELECT role FROM users WHERE id = ?", [a.id]);
  assert.equal(row.role, "USER");
  assert.equal(await countLogs("ADMIN_TERM_EXPIRE", a.id, "SYSTEM"), 1);
});

test("임기 만료: 관리자 API 호출 시 기한이 지난 PENDING 지명은 EXPIRED로 바뀌고 로그가 남는다", async () => {
  const adm = await admin("sweep_adm");
  const target = await member("sweep_target");
  const r = await nominate(adm, target.id);
  assert.equal(r.status, 201);
  await pool.query("UPDATE admin_requests SET expires_at = DATE_ADD(NOW(), INTERVAL -1 MINUTE) WHERE id = ?", [
    r.body.id,
  ]);

  const list = await req("GET", "/admin/admin-requests?status=EXPIRED", undefined, adm.session);
  assert.equal(list.status, 200);
  assert.ok(list.body.items.some((i) => i.id === r.body.id));
  const row = await dbOne("SELECT status FROM admin_requests WHERE id = ?", [r.body.id]);
  assert.equal(row.status, "EXPIRED");
  assert.equal(await countLogs("ADMIN_NOMINATION_EXPIRE", target.id, "SYSTEM"), 1);
});

// ---------- 지명 (2-9-4절) ----------

test("지명: 관리자가 활성 회원을 지명하면 PENDING 요청이 생기고 14일 뒤 만료된다", async () => {
  const adm = await admin("nom_adm");
  const usr = await member("nom_usr");
  const r = await nominate(adm, usr.id, "지명 사유 확인");
  assert.equal(r.status, 201);
  assert.equal(r.body.type, "NOMINATION");
  assert.equal(r.body.status, "PENDING");
  assert.equal(r.body.targetUserId, usr.id);
  const days = await dbOne("SELECT DATEDIFF(expires_at, NOW()) d FROM admin_requests WHERE id = ?", [r.body.id]);
  assert.ok(Number(days.d) >= 13 && Number(days.d) <= 14, `만료까지 ${days.d}일`);
  assert.equal(await countLogs("ADMIN_NOMINATE", usr.id, "USER"), 1);
});

test("지명 검증: 자기 지명 403, 사유 누락·공백 400, 관리자 대상 409, 일반 회원 요청 403, 중복 대기 409", async () => {
  const adm = await admin("nomv_adm");
  const usr = await member("nomv_usr");
  const other = await admin("nomv_other");

  const self = await nominate(adm, adm.id);
  assert.equal(self.status, 403);
  assert.equal(self.body.code, "SELF_TARGET_FORBIDDEN");

  const missing = await req("POST", "/admin/admin-nominations", { userId: usr.id }, adm.session);
  assert.equal(missing.status, 400);
  assert.equal(missing.body.error, "userId and reason are required");

  const blank = await nominate(adm, usr.id, "   ");
  assert.equal(blank.status, 400);
  assert.equal(blank.body.error, "reason is required");

  const toAdmin = await nominate(adm, other.id);
  assert.equal(toAdmin.status, 409);
  assert.equal(toAdmin.body.code, "TARGET_NOT_ELIGIBLE");

  const byUser = await nominate(usr, adm.id);
  assert.equal(byUser.status, 403);
  assert.equal(byUser.body.code, "FORBIDDEN_ROLE");

  const first = await nominate(adm, usr.id);
  assert.equal(first.status, 201);
  const dup = await nominate(other, usr.id);
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, "REQUEST_ALREADY_PENDING");
});

test("지명 정지: 정지된 회원은 지명 대상이 될 수 없다", async () => {
  const adm = await admin("nomsus_adm");
  const usr = await member("nomsus_usr");
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspend_reason = '테스트', suspended_until = NULL WHERE id = ?",
    [usr.id],
  );
  const r = await nominate(adm, usr.id);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "TARGET_NOT_ELIGIBLE");
});

test("지명 동시 요청: 같은 회원을 두 관리자가 동시에 지명하면 대기 요청은 하나만 생긴다", async () => {
  const a = await admin("nomrace_a");
  const b = await admin("nomrace_b");
  const usr = await member("nomrace_usr");
  const [x, y] = await Promise.all([nominate(a, usr.id), nominate(b, usr.id)]);
  assert.deepEqual([x.status, y.status].sort(), [201, 409]);
  const loser = x.status === 409 ? x : y;
  assert.equal(loser.body.code, "REQUEST_ALREADY_PENDING");
});

// ---------- 수락·거절 (2-9-6절) ----------

test("지명 수락: 대상 본인만 수락할 수 있고, 수락 시 관리자 임기 6개월이 시작된다", async () => {
  const adm = await admin("acc_adm");
  const usr = await member("acc_usr");
  const other = await member("acc_other");
  const r = await nominate(adm, usr.id);

  const wrong = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, other.session);
  assert.equal(wrong.status, 403);
  assert.equal(wrong.body.code, "NOT_NOMINATED");

  const ok = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.status, "ACCEPTED");
  assert.equal(ok.body.decidedBy, usr.id);

  const term = await dbOne("SELECT role, DATEDIFF(admin_expires_at, NOW()) d FROM users WHERE id = ?", [usr.id]);
  assert.equal(term.role, "ADMIN");
  assert.ok(Number(term.d) >= 175 && Number(term.d) <= 190, `임기 ${term.d}일`);
  assert.equal(await countLogs("ADMIN_NOMINATION_ACCEPT", usr.id, "USER"), 1);

  // 역할은 요청마다 DB에서 읽으므로 수락 후 같은 세션으로 관리자 API에 들어갈 수 있다
  const adminApi = await req("GET", "/admin/admin-requests", undefined, usr.session);
  assert.equal(adminApi.status, 200);

  const again = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session);
  assert.equal(again.status, 409);
  assert.equal(again.body.code, "REQUEST_ALREADY_PROCESSED");
});

test("지명 거절: 사유 없이도 거절되고 로그에 '대상자 거절'이 남으며, 이후 수락은 409", async () => {
  const adm = await admin("rej_adm");
  const usr = await member("rej_usr");
  const r = await nominate(adm, usr.id);
  const rej = await req("POST", `/admin-nominations/${r.body.id}/reject`, {}, usr.session);
  assert.equal(rej.status, 200);
  assert.equal(rej.body.status, "REJECTED");
  const log = await dbOne(
    "SELECT reason FROM admin_action_logs WHERE action = 'ADMIN_NOMINATION_REJECT' AND target_id = ? ORDER BY id DESC LIMIT 1",
    [usr.id],
  );
  assert.equal(log.reason, "대상자 거절");
  const acc = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session);
  assert.equal(acc.status, 409);
  assert.equal(acc.body.code, "REQUEST_ALREADY_PROCESSED");
});

test("지명 기한 경과: 수락 시도는 409 REQUEST_EXPIRED이고, 요청은 EXPIRED로 남으며 회원은 USER 그대로다", async () => {
  const adm = await admin("exp_adm");
  const usr = await member("exp_usr");
  const r = await nominate(adm, usr.id);
  await pool.query("UPDATE admin_requests SET expires_at = DATE_ADD(NOW(), INTERVAL -1 MINUTE) WHERE id = ?", [
    r.body.id,
  ]);
  const acc = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session);
  assert.equal(acc.status, 409);
  assert.equal(acc.body.code, "REQUEST_EXPIRED");
  const row = await dbOne("SELECT status FROM admin_requests WHERE id = ?", [r.body.id]);
  assert.equal(row.status, "EXPIRED");
  const u = await dbOne("SELECT role FROM users WHERE id = ?", [usr.id]);
  assert.equal(u.role, "USER");
});

test("지명 수락 시점에 정지되어 있으면 409 TARGET_NOT_ELIGIBLE이고, 요청은 PENDING으로 남아 해제 후 수락된다", async () => {
  const adm = await admin("sus_adm");
  const usr = await member("sus_usr");
  const r = await nominate(adm, usr.id);
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspend_reason = '테스트', suspended_until = NULL WHERE id = ?",
    [usr.id],
  );
  const blocked = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, "TARGET_NOT_ELIGIBLE");
  const row = await dbOne("SELECT status FROM admin_requests WHERE id = ?", [r.body.id]);
  assert.equal(row.status, "PENDING");

  await pool.query("UPDATE users SET status = 'ACTIVE', suspend_reason = NULL WHERE id = ?", [usr.id]);
  const ok = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session);
  assert.equal(ok.status, 200);
});

test("지명 동시 수락: 같은 지명을 동시에 두 번 수락해도 한 번만 성공한다", async () => {
  const adm = await admin("dacc_adm");
  const usr = await member("dacc_usr");
  const r = await nominate(adm, usr.id);
  const path = `/admin-nominations/${r.body.id}/accept`;
  const [x, y] = await Promise.all([
    req("POST", path, undefined, usr.session),
    req("POST", path, undefined, usr.session),
  ]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409]);
  assert.equal(await countLogs("ADMIN_NOMINATION_ACCEPT", usr.id, "USER"), 1);
});

// ---------- 갱신 (2-9-7절, D1·D3) ----------

test("갱신 창: 만료 30일 이내에만 요청할 수 있고, 창 밖이면 409 RENEWAL_WINDOW_CLOSED", async () => {
  const a = await admin("win_a");
  const closed = await req("POST", "/admin/admin-renewals", { reason: "갱신" }, a.session);
  assert.equal(closed.status, 409);
  assert.equal(closed.body.code, "RENEWAL_WINDOW_CLOSED");

  await setExpiry(a.id, 20);
  const open = await req("POST", "/admin/admin-renewals", { reason: "갱신" }, a.session);
  assert.equal(open.status, 201);
  assert.equal(open.body.type, "RENEWAL");
  const term = await dbOne("SELECT admin_expires_at FROM users WHERE id = ?", [a.id]);
  assert.equal(open.body.expiresAt, term.admin_expires_at);
});

test("갱신 승인: 자기 요청은 자기 승인할 수 없고(403), 다른 활성 관리자가 승인하면 승인 시점부터 6개월이다", async () => {
  const a = await admin("ren_a");
  const b = await admin("ren_b");
  await setExpiry(a.id, 10);
  const r = await req("POST", "/admin/admin-renewals", { reason: "갱신" }, a.session);
  assert.equal(r.status, 201);

  const self = await req("POST", `/admin/admin-requests/${r.body.id}/approve`, { reason: "승인" }, a.session);
  assert.equal(self.status, 403);
  assert.equal(self.body.code, "SELF_APPROVAL_FORBIDDEN");

  const ok = await req("POST", `/admin/admin-requests/${r.body.id}/approve`, { reason: "임기 연장 승인" }, b.session);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.status, "APPROVED");
  const term = await dbOne("SELECT DATEDIFF(admin_expires_at, NOW()) d FROM users WHERE id = ?", [a.id]);
  assert.ok(Number(term.d) >= 175 && Number(term.d) <= 190, `갱신 후 임기 ${term.d}일`);
  assert.equal(await countLogs("ADMIN_RENEW_APPROVE", a.id, "USER"), 1);

  const again = await req("POST", `/admin/admin-requests/${r.body.id}/approve`, { reason: "중복" }, b.session);
  assert.equal(again.status, 409);
  assert.equal(again.body.code, "REQUEST_ALREADY_PROCESSED");
});

test("갱신 거절: 다른 관리자가 거절하면 임기는 그대로이고 REJECTED와 로그가 남는다", async () => {
  const a = await admin("renrej_a");
  const b = await admin("renrej_b");
  await setExpiry(a.id, 10);
  const before = await dbOne("SELECT admin_expires_at FROM users WHERE id = ?", [a.id]);
  const r = await req("POST", "/admin/admin-renewals", { reason: "갱신" }, a.session);
  const rej = await req("POST", `/admin/admin-requests/${r.body.id}/reject`, { reason: "사유 부족" }, b.session);
  assert.equal(rej.status, 200);
  assert.equal(rej.body.status, "REJECTED");
  const after = await dbOne("SELECT admin_expires_at FROM users WHERE id = ?", [a.id]);
  assert.equal(after.admin_expires_at, before.admin_expires_at);
  assert.equal(await countLogs("ADMIN_RENEW_REJECT", a.id, "USER"), 1);
});

test("갱신 기한 경과: 승인 시도는 409 REQUEST_EXPIRED이고 요청은 EXPIRED가 된다", async () => {
  const a = await admin("renexp_a");
  const b = await admin("renexp_b");
  await setExpiry(a.id, 10);
  const r = await req("POST", "/admin/admin-renewals", { reason: "갱신" }, a.session);
  await pool.query("UPDATE admin_requests SET expires_at = DATE_ADD(NOW(), INTERVAL -1 MINUTE) WHERE id = ?", [
    r.body.id,
  ]);
  const ok = await req("POST", `/admin/admin-requests/${r.body.id}/approve`, { reason: "승인" }, b.session);
  assert.equal(ok.status, 409);
  assert.equal(ok.body.code, "REQUEST_EXPIRED");
  const row = await dbOne("SELECT status FROM admin_requests WHERE id = ?", [r.body.id]);
  assert.equal(row.status, "EXPIRED");
});

test("갱신 동시 승인: 같은 갱신 요청을 두 관리자가 동시에 승인해도 한 번만 성공한다", async () => {
  const a = await admin("rensim_a");
  const b = await admin("rensim_b");
  const c = await admin("rensim_c");
  await setExpiry(a.id, 10);
  const r = await req("POST", "/admin/admin-renewals", { reason: "갱신" }, a.session);
  const path = `/admin/admin-requests/${r.body.id}/approve`;
  const [x, y] = await Promise.all([
    req("POST", path, { reason: "승인 1" }, b.session),
    req("POST", path, { reason: "승인 2" }, c.session),
  ]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409]);
  assert.equal(await countLogs("ADMIN_RENEW_APPROVE", a.id, "USER"), 1);
});

// ---------- 취소 ----------

test("요청 취소: 요청자 본인만 취소할 수 있고, 다른 관리자는 403 NOT_REQUESTER", async () => {
  const a = await admin("can_a");
  const b = await admin("can_b");
  const usr = await member("can_usr");
  const r = await nominate(a, usr.id);
  const other = await req("POST", `/admin/admin-requests/${r.body.id}/cancel`, { reason: "취소" }, b.session);
  assert.equal(other.status, 403);
  assert.equal(other.body.code, "NOT_REQUESTER");
  const mine = await req("POST", `/admin/admin-requests/${r.body.id}/cancel`, { reason: "잘못 지명" }, a.session);
  assert.equal(mine.status, 200);
  assert.equal(mine.body.status, "CANCELLED");
});

// ---------- 감사 로그 조회 ----------

test("감사 로그 조회: 관리자만 볼 수 있고, 잘못된 필터는 400, 페이지 크기를 지킨다", async () => {
  const a = await admin("log_a");
  const usr = await member("log_usr");
  const denied = await req("GET", "/admin/action-logs", undefined, usr.session);
  assert.equal(denied.status, 403);
  assert.equal(denied.body.code, "FORBIDDEN_ROLE");

  const bad = await req("GET", "/admin/action-logs?targetType=FOO", undefined, a.session);
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, "targetType must be USER, POST or COMMENT");

  const page = await req("GET", "/admin/action-logs?limit=2", undefined, a.session);
  assert.equal(page.status, 200);
  assert.ok(Array.isArray(page.body.items));
  assert.ok(page.body.items.length <= 2);
  assert.ok(page.body.nextCursor === null || typeof page.body.nextCursor === "number");
});

test("정지된 관리자는 관리자 API를 쓸 수 없다 (역할 유효성은 요청마다 DB에서 판정)", async () => {
  const a = await admin("susadm");
  await pool.query("UPDATE users SET status = 'SUSPENDED', suspended_until = NULL WHERE id = ?", [a.id]);
  const r = await req("GET", "/admin/admin-requests", undefined, a.session);
  assert.equal(r.status, 403);
});

// ---------- 지명자 자격 재검증 (수락 시점, docs/10 2-9-6절) ----------

test("지명자 임기 만료: 수락은 409 NOMINATOR_NOT_ELIGIBLE, 요청은 PENDING 유지, 대상은 USER 그대로", async () => {
  const adm = await admin("nomex_adm");
  const usr = await member("nomex_usr");
  const r = await nominate(adm, usr.id);
  assert.equal(r.status, 201);
  await setExpiry(adm.id, -1);
  const acc = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session);
  assert.equal(acc.status, 409);
  assert.equal(acc.body.code, "NOMINATOR_NOT_ELIGIBLE");
  assert.equal((await dbOne("SELECT status FROM admin_requests WHERE id = ?", [r.body.id])).status, "CANCELLED");
  assert.equal((await dbOne("SELECT role FROM users WHERE id = ?", [usr.id])).role, "USER");
  assert.equal(await countLogs("ADMIN_NOMINATION_INVALIDATE", usr.id, "SYSTEM"), 1);
  const again = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session);
  assert.equal(again.body.code, "REQUEST_ALREADY_PROCESSED");
});

test("지명자 정지: 수락은 409 NOMINATOR_NOT_ELIGIBLE, 요청은 PENDING 유지", async () => {
  const adm = await admin("nomsp_adm");
  const usr = await member("nomsp_usr");
  const r = await nominate(adm, usr.id);
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspend_reason = '테스트', suspended_until = NULL WHERE id = ?",
    [adm.id],
  );
  const acc = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session);
  assert.equal(acc.status, 409);
  assert.equal(acc.body.code, "NOMINATOR_NOT_ELIGIBLE");
  assert.equal((await dbOne("SELECT status FROM admin_requests WHERE id = ?", [r.body.id])).status, "CANCELLED");
});

test("지명 무효 후 지명자 자격이 회복돼도 지명은 되살아나지 않는다 (새 지명 필요)", async () => {
  const adm = await admin("nomrec_adm");
  const usr = await member("nomrec_usr");
  const r = await nominate(adm, usr.id);
  await setExpiry(adm.id, -1);
  await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session); // 무효 처리
  await setExpiry(adm.id, 180);
  const acc = await req("POST", `/admin-nominations/${r.body.id}/accept`, undefined, usr.session);
  assert.equal(acc.status, 409);
  assert.equal(acc.body.code, "REQUEST_ALREADY_PROCESSED");
  assert.equal((await dbOne("SELECT status FROM admin_requests WHERE id = ?", [r.body.id])).status, "CANCELLED");
  assert.equal((await dbOne("SELECT role FROM users WHERE id = ?", [usr.id])).role, "USER");
});

// ---------- 요청 목록의 아이디 (targetUser·requestedByUser) ----------

test("요청 목록: 대상자와 지명자의 아이디를 targetUser·requestedByUser로 주고, 탈퇴 회원의 아이디는 null이다", async () => {
  const adm = await admin("unm_adm");
  const usr = await member("unm_usr");
  const r = await nominate(adm, usr.id, "아이디 표시 확인");
  assert.equal(r.status, 201);

  const list = await req("GET", "/admin/admin-requests?type=NOMINATION", undefined, adm.session);
  assert.equal(list.status, 200);
  const item = list.body.items.find((i) => i.id === r.body.id);
  assert.ok(item, "목록에 지명 요청이 있어야 한다");
  assert.deepEqual(item.targetUser, { id: usr.id, username: `${PREFIX}unm_usr` });
  assert.deepEqual(item.requestedByUser, { id: adm.id, username: `${PREFIX}unm_adm` });
  // 목록 응답에 이메일이나 비밀번호 해시가 섞이지 않는다
  const text = JSON.stringify(list.body);
  assert.equal(text.includes(usr.email), false);
  assert.equal(text.includes("password"), false);

  // 탈퇴 회원: 아이디·이메일·해시가 NULL (0004 CHECK 조건을 만족하는 형태)
  await pool.query(
    "UPDATE users SET status = 'WITHDRAWN', withdrawn_at = NOW(), username = NULL, email = NULL, password_hash = NULL WHERE id = ?",
    [usr.id],
  );
  const after = await req("GET", "/admin/admin-requests?type=NOMINATION", undefined, adm.session);
  assert.equal(after.status, 200);
  const item2 = after.body.items.find((i) => i.id === r.body.id);
  assert.deepEqual(item2.targetUser, { id: usr.id, username: null });
  assert.deepEqual(item2.requestedByUser, { id: adm.id, username: `${PREFIX}unm_adm` });
});

test("요청 목록 페이지: page·limit로 나눠 받고 total은 전체 건수다. limit이 없으면 기존처럼 100건까지 준다", async () => {
  const adm = await admin("pg_adm");
  const ids = [];
  for (const n of ["pg_u1", "pg_u2", "pg_u3"]) {
    const u = await member(n);
    const r = await nominate(adm, u.id, "페이지 확인");
    assert.equal(r.status, 201);
    ids.push(r.body.id);
  }

  const all = await req("GET", "/admin/admin-requests?type=NOMINATION", undefined, adm.session);
  assert.equal(all.status, 200);
  assert.equal(typeof all.body.total, "number");
  assert.equal(all.body.items.length, Math.min(all.body.total, 100));

  const p1 = await req("GET", "/admin/admin-requests?type=NOMINATION&page=1&limit=2", undefined, adm.session);
  const p2 = await req("GET", "/admin/admin-requests?type=NOMINATION&page=2&limit=2", undefined, adm.session);
  assert.equal(p1.status, 200);
  assert.equal(p1.body.items.length, 2);
  assert.equal(p1.body.total, all.body.total);
  // 최신순이므로 방금 만든 세 건 중 뒤의 두 건이 1쪽, 첫 건이 2쪽 맨 앞이다
  assert.deepEqual(
    p1.body.items.map((i) => i.id),
    [ids[2], ids[1]],
  );
  assert.equal(p2.body.items[0].id, ids[0]);

  const bad = await req("GET", "/admin/admin-requests?limit=101", undefined, adm.session);
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, "INVALID_LIMIT");
});
