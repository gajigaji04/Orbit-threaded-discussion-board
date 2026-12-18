// Phase 4C 이후: 비회원 글쓰기 테스트 (docs/10 3-10절, 확정 2026-12-05)
// - 비회원 작성: password 필요 (4자 이상, 72바이트 이하), nickname 선택 (50자 이하, 비우면 "ㅇㅇ", 2026-12-17 확정)
// - 응답: author null, authorStatus GUEST, guestNickname. 비밀번호·해시·IP 값(원본과 부분 IP 모두)은 공개 응답에 없다 (2026-12-18)
// - DB: 비밀번호는 bcrypt 해시, IP는 HMAC 값(64자 16진수)만 저장한다
// - 수정·삭제: 비밀번호로만 판정 (누락 400 PASSWORD_REQUIRED, 불일치 403 INVALID_PASSWORD). 회원은 비밀번호 없이 못 바꾼다
// - 삭제 시 비밀번호 해시와 IP 해시를 지운다
// - 도배 방지: 검증을 통과한 비회원 작성은 1분에 3회 (제안값). 4번째는 429 GUEST_WRITE_RATE_LIMITED
// - 계약 변경: 비로그인 POST /api/posts는 401이 아니라 비회원 글쓰기로 처리한다 (특성 테스트 auth.test.js에 반영)
// - 테스트 DB는 orbit_test만 사용한다. 데이터는 지우지 않고 gp_ 접두어로 구분한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5070;
const BASE = `http://localhost:${PORT}/api`;
const PREFIX = `gp${Date.now() % 1000000}_`;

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

// 비회원 글 작성 요청 (세션 없음)
const guestPost = (extra = {}) => ({ title: `${PREFIX}제목`, content: "본문", password: "guest-pass-1", ...extra });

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

test("비회원 작성: 201, 작성자는 GUEST이고 응답에는 비밀번호·해시·IP 값이 없다", async () => {
  const r = await call("POST", "/posts", guestPost({ nickname: "익명이" }));
  assert.equal(r.status, 201);
  assert.equal(r.body.title, `${PREFIX}제목`);
  assert.equal(r.body.authorStatus, "GUEST");
  assert.equal(r.body.author, null);
  assert.equal(r.body.guestNickname, "익명이");
  // 응답에 들어가면 안 되는 이름과 값 (guestNickname은 허용된 필드다)
  for (const forbidden of [
    "password",
    "passwordHash",
    "guestPasswordHash",
    "guestIpHmac",
    "hmac",
    "userId",
    "$2",
    "127.0.0.1",
  ]) {
    assert.equal(r.text.includes(forbidden), false, `응답에 ${forbidden} 없어야 함`);
  }

  const row = await dbOne("SELECT user_id, guest_password_hash, guest_ip_hmac FROM posts WHERE id = ?", [r.body.id]);
  assert.equal(row.user_id, null);
  assert.match(row.guest_password_hash, /^\$2[aby]\$10\$/, "bcrypt 해시로 저장");
  assert.match(row.guest_ip_hmac, /^[0-9a-f]{64}$/, "IP는 HMAC 값(64자 16진수)으로만 저장");
  assert.equal(row.guest_ip_hmac.includes("127.0.0.1"), false);
  assert.notEqual(row.guest_password_hash, "guest-pass-1");
});

test("비회원 작성: 닉네임 생략과 공백 닉네임은 'ㅇㅇ'으로 저장된다", async () => {
  const r = await call("POST", "/posts", guestPost({ title: `${PREFIX}닉없음`, nickname: "   " }));
  assert.equal(r.status, 201);
  assert.equal(r.body.guestNickname, "ㅇㅇ");
  assert.equal(r.body.authorStatus, "GUEST");
});

// ---------- 작성: 검증 (도배 방지 계산에 넣지 않는다) ----------

test("비회원 작성 검증: 비밀번호 누락·빈 값은 400 PASSWORD_REQUIRED", async () => {
  const none = await call("POST", "/posts", { title: `${PREFIX}x`, content: "c" });
  assert.equal(none.status, 400);
  assert.deepEqual(none.body, { error: "password is required", code: "PASSWORD_REQUIRED" });
  const blank = await call("POST", "/posts", guestPost({ password: "" }));
  assert.equal(blank.body.code, "PASSWORD_REQUIRED");
});

test("비회원 작성 검증: 짧은 비밀번호·타입 오류·72바이트 초과는 400 PASSWORD_INVALID", async () => {
  const short = await call("POST", "/posts", guestPost({ password: "abc" }));
  assert.equal(short.status, 400);
  assert.deepEqual(short.body, { error: "password must be 4 characters or more", code: "PASSWORD_INVALID" });

  const num = await call("POST", "/posts", guestPost({ password: 12345678 }));
  assert.equal(num.status, 400);
  assert.deepEqual(num.body, { error: "password must be a string", code: "PASSWORD_INVALID" });

  // 한글 25자 = 75바이트 (72바이트 초과)
  const long = await call("POST", "/posts", guestPost({ password: "가".repeat(25) }));
  assert.equal(long.status, 400);
  assert.deepEqual(long.body, { error: "password must be 72 bytes or fewer", code: "PASSWORD_INVALID" });
});

test("비회원 작성 검증: 닉네임 51자와 숫자 닉네임은 400, 제목·본문 규칙은 기존과 같다", async () => {
  const tooLong = await call("POST", "/posts", guestPost({ nickname: "가".repeat(51) }));
  assert.equal(tooLong.status, 400);
  assert.deepEqual(tooLong.body, { error: "nickname must be 50 characters or fewer", code: "NICKNAME_TOO_LONG" });

  const numeric = await call("POST", "/posts", guestPost({ nickname: 7 }));
  assert.deepEqual(numeric.body, { error: "nickname must be a string", code: "NICKNAME_INVALID" });

  const noTitle = await call("POST", "/posts", { content: "c", password: "guest-pass-1" });
  assert.equal(noTitle.status, 400);
  assert.equal(noTitle.body.error, "title and content are required");
});

// ---------- 회원 작성은 그대로 ----------

test("회원 작성: 로그인 상태면 비밀번호 없이 회원 글로 저장되고, 비회원 필드는 붙지 않는다", async () => {
  const r = await call("POST", "/posts", { title: `${PREFIX}회원`, content: "c" }, member.session);
  assert.equal(r.status, 201);
  assert.equal(r.body.authorStatus, "ACTIVE");
  assert.equal(r.body.author.id, member.id);
  assert.equal("guestNickname" in r.body, false);
  const row = await dbOne("SELECT user_id, guest_password_hash FROM posts WHERE id = ?", [r.body.id]);
  assert.equal(row.user_id, member.id);
  assert.equal(row.guest_password_hash, null);
});

test("회원 작성: 로그인 상태에서 password를 보내도 비회원 글이 되지 않는다", async () => {
  const r = await call(
    "POST",
    "/posts",
    { title: `${PREFIX}회원2`, content: "c", password: "guest-pass-1" },
    member.session,
  );
  assert.equal(r.status, 201);
  assert.equal(r.body.authorStatus, "ACTIVE");
});

test("정지된 회원은 로그인 상태에서 글을 쓸 수 없다 (비회원으로 빠지지 않는다)", async () => {
  const u = await makeMember("suspended");
  await pool.query("UPDATE users SET status = 'SUSPENDED', suspended_until = NULL WHERE id = ?", [u.id]);
  const r = await call("POST", "/posts", { title: `${PREFIX}정지`, content: "c", password: "guest-pass-1" }, u.session);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "ACCOUNT_SUSPENDED");
});

// ---------- 조회 ----------

test("목록과 단건 조회: 비회원 글은 authorStatus GUEST와 닉네임을 주고, 해시는 주지 않는다", async () => {
  const created = await call("POST", "/posts", guestPost({ title: `${PREFIX}조회`, nickname: "조회자" }));
  assert.equal(created.status, 201);
  const one = await call("GET", `/posts/${created.body.id}`);
  assert.equal(one.body.authorStatus, "GUEST");
  assert.equal(one.body.guestNickname, "조회자");
  assert.equal(one.text.includes("$2"), false);
  const list = await call("GET", "/posts?limit=50");
  const item = list.body.find((p) => p.id === created.body.id);
  assert.ok(item, "목록에 있어야 한다");
  assert.equal(item.authorStatus, "GUEST");
  assert.equal(list.text.includes("$2"), false);
});

// ---------- 수정·삭제 (비밀번호) ----------

test("비회원 수정: 비밀번호 누락 400, 불일치 403, 일치하면 제목이 바뀐다", async () => {
  const created = await call("POST", "/posts", guestPost({ title: `${PREFIX}수정전`, password: "edit-pass-1" }));
  const id = created.body.id;

  const none = await call("PUT", `/posts/${id}`, { title: `${PREFIX}수정후` });
  assert.equal(none.status, 400);
  assert.equal(none.body.code, "PASSWORD_REQUIRED");

  const wrong = await call("PUT", `/posts/${id}`, { title: `${PREFIX}수정후`, password: "edit-pass-2" });
  assert.equal(wrong.status, 403);
  assert.deepEqual(wrong.body, { error: "Invalid password", code: "INVALID_PASSWORD" });

  const badType = await call("PUT", `/posts/${id}`, { title: "x", password: 123 });
  assert.equal(badType.status, 400);
  assert.equal(badType.body.code, "PASSWORD_INVALID");

  const ok = await call("PUT", `/posts/${id}`, { title: `${PREFIX}수정후`, password: "edit-pass-1" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.title, `${PREFIX}수정후`);
  assert.equal(ok.body.authorStatus, "GUEST");
});

test("비회원 글을 회원이 수정하려면 비밀번호가 필요하다 (로그인만으로는 안 된다)", async () => {
  const created = await call("POST", "/posts", guestPost({ title: `${PREFIX}회원수정`, password: "owner-pass-1" }));
  const id = created.body.id;
  const noPw = await call("PUT", `/posts/${id}`, { title: "바꿈" }, member.session);
  assert.equal(noPw.status, 400);
  assert.equal(noPw.body.code, "PASSWORD_REQUIRED");
  const withPw = await call("PUT", `/posts/${id}`, { title: "바꿈", password: "owner-pass-1" }, member.session);
  assert.equal(withPw.status, 200);
});

test("비회원 삭제: 불일치 403, 일치하면 삭제되고 해시와 IP 값이 지워진다", async () => {
  const created = await call("POST", "/posts", guestPost({ title: `${PREFIX}삭제`, password: "del-pass-1" }));
  const id = created.body.id;

  const wrong = await call("DELETE", `/posts/${id}`, { password: "del-pass-2" });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.body.code, "INVALID_PASSWORD");
  assert.equal((await dbOne("SELECT deleted_at FROM posts WHERE id = ?", [id])).deleted_at, null);

  const ok = await call("DELETE", `/posts/${id}`, { password: "del-pass-1" });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { message: "Post deleted successfully" });

  const row = await dbOne(
    "SELECT deleted_at, guest_password_hash, guest_ip_hmac, guest_ip_masked, guest_nickname FROM posts WHERE id = ?",
    [id],
  );
  assert.notEqual(row.deleted_at, null);
  assert.equal(row.guest_password_hash, null, "비밀번호 해시를 지운다");
  assert.equal(row.guest_ip_hmac, null, "IP 해시를 지운다");
  assert.equal(row.guest_ip_masked, null, "부분 IP를 지운다");

  const after = await call("GET", `/posts/${id}`);
  assert.equal(after.body.isDeleted, true);
  assert.equal(after.body.title, null);
  // 삭제된 비회원 글: 닉네임을 숨기고 GUEST_DELETED로 표시한다 (docs/10 3-14절, 2026-12-18 계약 변경)
  assert.equal(after.body.authorStatus, "GUEST_DELETED");
  assert.equal(after.body.author, null);
  assert.equal("guestNickname" in after.body, false, "삭제된 비회원 글에는 닉네임이 없어야 한다");
});

test("비회원 삭제 요청에 password가 없으면 400 PASSWORD_REQUIRED", async () => {
  const created = await call("POST", "/posts", guestPost({ title: `${PREFIX}삭제2` }));
  const r = await call("DELETE", `/posts/${created.body.id}`);
  assert.equal(r.status, 400);
  assert.equal(r.body.code, "PASSWORD_REQUIRED");
});

// ---------- DB 제약 ----------

test("DB 제약: 회원 글과 비밀번호 해시가 함께 있는 행은 저장되지 않는다 (chk_posts_author)", async () => {
  await assert.rejects(
    pool.query("INSERT INTO posts (title, content, user_id, guest_password_hash) VALUES (?, ?, ?, ?)", [
      `${PREFIX}제약`,
      "c",
      member.id,
      "$2a$10$abcdefghijklmnopqrstuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu",
    ]),
    (err) => /CHECK|check/.test(`${err.code} ${err.message}`),
  );
});

// ---------- 부분 IP: DB에는 부분 값만, 공개 응답에는 없고 관리자 목록에만 보인다 (2026-12-18 정책 변경) ----------

test("부분 IP: 비회원 글은 부분 IP만 저장하고, 공개 응답에는 없으며 관리자 목록에만 보인다", async () => {
  const created = await call("POST", "/posts", guestPost({ title: `${PREFIX}부분IP`, password: "ip-pass-1" }));
  assert.equal(created.status, 201);
  const id = created.body.id;

  // 테스트 요청은 로컬에서 오므로 IPv4-mapped(127.0.*.*) 또는 IPv6 루프백(0:0:0::*)이다. 원본 IP 형태는 저장되지 않는다
  const row = await dbOne("SELECT guest_ip_masked FROM posts WHERE id = ?", [id]);
  assert.ok(["127.0.*.*", "0:0:0::*"].includes(row.guest_ip_masked), `예상 밖의 값: ${row.guest_ip_masked}`);
  assert.equal("guestIpMasked" in created.body, false, "작성 응답에 부분 IP가 없어야 한다");

  const pub = await call("GET", `/posts/${id}`);
  assert.equal("guestIpMasked" in pub.body, false, "공개 상세에 부분 IP가 없어야 한다");
  const list = await call("GET", "/posts");
  assert.equal(list.text.includes(row.guest_ip_masked), false, "공개 목록에 부분 IP가 없어야 한다");

  const admin = await makeMember("admin");
  await pool.query(
    "UPDATE users SET role = 'ADMIN', admin_expires_at = DATE_ADD(NOW(), INTERVAL 6 MONTH) WHERE id = ?",
    [admin.id],
  );
  const adminSession = await loginAs(admin.email, PASSWORD);
  const adminList = await call(
    "GET",
    `/admin/posts?q=${encodeURIComponent(`${PREFIX}부분IP`)}`,
    undefined,
    adminSession,
  );
  assert.equal(adminList.status, 200);
  const item = adminList.body.items.find((p) => p.id === id);
  assert.ok(item, "관리자 목록에 있어야 한다");
  assert.equal(item.guestIpMasked, row.guest_ip_masked);
  assert.equal(item.isGuest, true);
  assert.equal(item.authorUsername, null);
});

// ---------- 비회원 판별과 삭제 기록 (docs/10 3-14·3-15절, 2026-12-18) ----------

test("비회원 판별: 닉네임도 해시도 없는 작성자 없는 기존 글은 NONE으로 둔다", async () => {
  const [ins] = await pool.query("INSERT INTO posts (title, content) VALUES (?, ?)", [`${PREFIX}기존글`, "c"]);
  const r = await call("GET", `/posts/${ins.insertId}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.authorStatus, "NONE");
  await pool.query("UPDATE posts SET deleted_at = NOW() WHERE id = ?", [ins.insertId]);
  const del = await call("GET", `/posts/${ins.insertId}`);
  assert.equal(del.body.authorStatus, "NONE", "닉네임이 없으면 삭제 후에도 비회원으로 추정하지 않는다");
});

test("관리자 삭제: 비회원 글의 해시와 IP를 지우고, 관리자 목록에서 비회원 여부와 삭제 기록을 보여 준다", async () => {
  const created = await call(
    "POST",
    "/posts",
    guestPost({ title: `${PREFIX}관리자삭제`, nickname: "지울손님", password: "adm-pass-1" }),
  );
  const id = created.body.id;
  const selfDel = await call("POST", "/posts", guestPost({ title: `${PREFIX}관리자삭제본인`, password: "adm-pass-2" }));
  await call("DELETE", `/posts/${selfDel.body.id}`, { password: "adm-pass-2" });

  const admin = await makeMember("deladmin");
  await pool.query(
    "UPDATE users SET role = 'ADMIN', admin_expires_at = DATE_ADD(NOW(), INTERVAL 6 MONTH) WHERE id = ?",
    [admin.id],
  );
  const adminSession = await loginAs(admin.email, PASSWORD);

  const del = await call("POST", `/admin/posts/${id}/delete`, { reason: "광고 글" }, adminSession);
  assert.equal(del.status, 200);
  const row = await dbOne(
    "SELECT guest_password_hash, guest_ip_hmac, guest_ip_masked, guest_nickname FROM posts WHERE id = ?",
    [id],
  );
  assert.equal(row.guest_password_hash, null);
  assert.equal(row.guest_ip_hmac, null);
  assert.equal(row.guest_ip_masked, null);
  assert.equal(row.guest_nickname, "지울손님", "닉네임은 판별용으로 남긴다");

  const pub = await call("GET", `/posts/${id}`);
  assert.equal(pub.body.authorStatus, "GUEST_DELETED");
  assert.equal(pub.text.includes("지울손님"), false, "공개 응답에 닉네임이 없어야 한다");

  const list = await call(
    "GET",
    `/admin/posts?status=DELETED&q=${encodeURIComponent(`${PREFIX}관리자삭제`)}`,
    undefined,
    adminSession,
  );
  assert.equal(list.status, 200);
  const item = list.body.items.find((p) => p.id === id);
  assert.ok(item, "관리자 목록에 있어야 한다");
  assert.equal(item.isGuest, true, "삭제 뒤에도 닉네임으로 비회원임을 안다");
  assert.equal(item.deleteLog.reason, "광고 글");
  assert.equal(item.deleteLog.actorType, "USER");
  assert.equal(item.deleteLog.adminUserId, admin.id);
  assert.equal(item.deleteLog.adminUsername, admin.username);
  assert.equal("email" in item.deleteLog, false);

  const self = list.body.items.find((p) => p.id === selfDel.body.id);
  assert.ok(self);
  assert.equal(self.isGuest, true);
  assert.equal(self.deleteLog, null, "작성자 삭제는 로그가 없으므로 추정하지 않는다");

  const active = await call("GET", `/admin/posts?status=ACTIVE`, undefined, adminSession);
  assert.ok(active.body.items.every((p) => p.deleteLog === null));
});

// ---------- 도배 방지 (마지막에 둔다: 카운터는 프로세스 안에 쌓인다) ----------

test("도배 방지: 비회원 작성은 1분에 3회까지, 4번째는 429 GUEST_WRITE_RATE_LIMITED와 Retry-After", async () => {
  // 기본 한도(3)로 서버를 다시 띄운다 (카운터는 새 프로세스에서 0부터 시작)
  server.kill();
  await new Promise((resolve) => server.once("exit", resolve));
  await startServer({ GUEST_WRITE_LIMIT_MAX: "3" });

  let last = null;
  for (let i = 0; i < 10; i += 1) {
    last = await call("POST", "/posts", guestPost({ title: `${PREFIX}도배${i}` }));
    if (last.status === 429) break;
  }
  assert.equal(last.status, 429, "한도에 닿으면 429여야 한다");
  assert.equal(last.body.code, "GUEST_WRITE_RATE_LIMITED");
  const retry = Number(last.headers.get("Retry-After"));
  assert.ok(retry >= 1 && retry <= 60, `Retry-After ${retry}`);

  // 회원은 이 제한을 받지 않는다
  const memberOk = await call("POST", "/posts", { title: `${PREFIX}회원도배`, content: "c" }, member.session);
  assert.equal(memberOk.status, 201);
});
