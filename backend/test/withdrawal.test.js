// Phase 4C-1 탈퇴·재가입 차단 테스트 (docs/10 3-8절, 3-9절 확정 2026-12-05)
// - 탈퇴: WITHDRAWN 전환, 이메일·아이디 NULL, 비밀번호 해시 NULL, 세션 무효화, 글·댓글 user_id 유지
// - 재가입 차단: 이메일·아이디 HMAC 30일, 가입과 이메일·아이디 변경에서 검사, 일반 409 "Duplicate entry"
// - 정규화: 가입·로그인 입력 trim. 차단 해시는 DB 콜레이션 가중치 기준 (2026-12-18, 1-A), 30일간 이전 해시(NFKC → 소문자 → trim)도 조회
// - 입력 문자 제한 (2026-12-18, 1-C): 아이디·이메일의 제어·서식·기본 무시 문자는 400 USERNAME_INVALID_CHARS / EMAIL_INVALID_CHARS
// - 로그인 계정 제한 키 (2026-12-18, C3): 콜레이션 가중치 기준이라 변형 입력이 같은 제한을 받는다
// - 테스트 DB는 orbit_test만 사용한다. 다른 DB를 쓰려 하면 중단한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5062;
const BASE = `http://localhost:${PORT}/api`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");
const { identifierHmac, normalizeIdentifier } = require("../src/utils/identifier");
const { db } = require("../src/db/client");
const { currentBlockHmac, loginLimitKey } = require("../src/services/identifierKey");
// 현재 방식(콜레이션 가중치) 차단 해시
const blockHmac = (kind, value) => currentBlockHmac(db, kind, value);

const PASSWORD = "withdraw-pass-123456";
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

async function call(method, urlPath, body, who) {
  const session = who === undefined ? owner.session : who;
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
  return {
    status: r.status,
    body: json,
    cookie: setCookie ? setCookie.split(";")[0] : null,
    csrf: json.csrfToken,
  };
}

async function signup(username, email) {
  return call("POST", "/users", { username, email, password: PASSWORD }, null);
}

async function makeUser(username, role = "USER") {
  const email = `${username}@example.com`;
  const created = await signup(username, email);
  if (created.status !== 201) throw new Error(`회원 생성 실패 ${created.status} ${JSON.stringify(created.body)}`);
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

let owner = null;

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
  owner = await makeUser("wd_owner");
});

after(async () => {
  // 정리: 이 파일이 만든 회원만 지운다 (wd_ 접두사). 차단 기록은 테스트 전용 DB이므로 모두 비운다
  await pool.query("DELETE FROM users WHERE username LIKE 'wd_%' OR username LIKE 'WD_%'");
  if (server) server.kill();
  await pool.end();
});

// ---------- 정규화 (순수 함수) ----------

test("4C 정규화: NFKC → 소문자 → trim 순서로 같은 값은 같은 해시", () => {
  assert.equal(normalizeIdentifier("  Test@Example.COM  "), "test@example.com");
  // 전각 문자는 NFKC로 반각이 된다
  assert.equal(normalizeIdentifier("ｔｅｓｔ@ｅｘａｍｐｌｅ.com"), "test@example.com");
  assert.equal(identifierHmac("EMAIL", "  Test@Example.com "), identifierHmac("EMAIL", "test@example.com"));
});

test("4C 종류 접두사: 같은 문자열이라도 이메일과 아이디의 해시는 다르다", () => {
  assert.notEqual(identifierHmac("EMAIL", "same_value"), identifierHmac("USERNAME", "same_value"));
  assert.match(identifierHmac("EMAIL", "a@b.co"), /^[0-9a-f]{64}$/);
});

test("4C 시작 검증: 키가 32자 미만이면 서버가 기동하지 않는다 (fail-closed)", () => {
  const r = spawnSync(process.execPath, ["--import", "tsx", "-e", "require('./src/config/env')"], {
    cwd: BACKEND,
    env: { ...process.env, IDENTIFIER_HMAC_KEY: "short" },
    encoding: "utf8",
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /IDENTIFIER_HMAC_KEY/);
});

// ---------- 탈퇴 전환 ----------

test("4C 탈퇴: WITHDRAWN 전환, 이메일·아이디·해시 NULL, 세션 무효화, 글과 댓글의 user_id는 유지", async () => {
  const u = await makeUser("wd_convert");
  const post = await call("POST", "/posts", { title: "탈퇴 전 글", content: "본문" }, u.session);
  assert.equal(post.status, 201);
  const before = await dbOne("SELECT token_version FROM users WHERE id = ?", [u.id]);

  const del = await call("DELETE", `/users/${u.id}`, undefined, u.session);
  assert.equal(del.status, 200);
  assert.deepEqual(del.body, { message: "User deleted successfully" });

  const row = await dbOne(
    "SELECT status, username, email, password_hash, withdrawn_at, token_version FROM users WHERE id = ?",
    [u.id],
  );
  assert.equal(row.status, "WITHDRAWN");
  assert.equal(row.username, null);
  assert.equal(row.email, null);
  assert.equal(row.password_hash, null);
  assert.notEqual(row.withdrawn_at, null);
  assert.equal(row.token_version, before.token_version + 1);
  assert.equal(await dbOne("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", [u.id]).then((r) => r.n), 0);

  const postRow = await dbOne("SELECT user_id FROM posts WHERE id = ?", [post.body.id]);
  assert.equal(postRow.user_id, u.id);
});

test("4C 탈퇴 후 옛 세션은 401, 옛 이메일 로그인은 401 INVALID_CREDENTIALS", async () => {
  const u = await makeUser("wd_session");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  // 계약 변경 (guest 글쓰기): 옛 세션은 비로그인으로 보므로 비회원 작성 규칙을 따른다 (password 누락 → 400). auth.test.js와 같다
  const write = await call("POST", "/posts", { title: "x", content: "c" }, u.session);
  assert.equal(write.status, 400);
  assert.equal(write.body.code, "PASSWORD_REQUIRED");
  const login = await loginAs(u.email, PASSWORD);
  assert.equal(login.status, 401);
  assert.equal(login.body.code, "INVALID_CREDENTIALS");
});

test("4C 탈퇴 회원의 공개 프로필은 404", async () => {
  const u = await makeUser("wd_profile");
  assert.equal((await call("GET", `/users/${u.id}`, undefined, null)).status, 200);
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  const r = await call("GET", `/users/${u.id}`, undefined, null);
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "User not found" });
});

// ---------- 재가입 차단 ----------

test("4C 차단 기록: 이메일과 아이디의 HMAC 값만 저장되고 원본은 없다", async () => {
  const u = await makeUser("wd_hash_only");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  const emailHmac = await blockHmac("EMAIL", u.email);
  const userHmac = await blockHmac("USERNAME", u.username);
  // 새 기록은 현재 방식 해시만 쓴다 (이전 방식 해시는 기록하지 않는다)
  const legacy = await dbOne("SELECT COUNT(*) AS n FROM identifier_blocks WHERE value_hmac IN (?, ?)", [
    identifierHmac("EMAIL", u.email),
    identifierHmac("USERNAME", u.username),
  ]);
  assert.equal(legacy.n, 0);
  const emailRow = await dbOne(
    "SELECT expires_at > NOW() AS active FROM identifier_blocks WHERE kind = 'EMAIL' AND value_hmac = ?",
    [emailHmac],
  );
  const userRow = await dbOne(
    "SELECT expires_at > NOW() AS active FROM identifier_blocks WHERE kind = 'USERNAME' AND value_hmac = ?",
    [userHmac],
  );
  assert.equal(Number(emailRow.active), 1);
  assert.equal(Number(userRow.active), 1);
  const plain = await dbOne(
    "SELECT COUNT(*) AS n FROM identifier_blocks WHERE value_hmac LIKE ? OR value_hmac LIKE ?",
    [`%${u.email}%`, `%${u.username}%`],
  );
  assert.equal(plain.n, 0);
});

test("4C 재가입 차단: 탈퇴한 이메일·아이디로 가입하면 409 Duplicate entry (대소문자와 공백 무시)", async () => {
  const u = await makeUser("wd_block_src");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);

  const sameEmail = await signup("wd_new_one", u.email);
  assert.equal(sameEmail.status, 409);
  assert.deepEqual(sameEmail.body, { error: "Duplicate entry" });

  const variantEmail = await signup("wd_new_two", `  ${u.email.toUpperCase()}  `);
  assert.equal(variantEmail.status, 409);
  assert.deepEqual(variantEmail.body, { error: "Duplicate entry" });

  const sameName = await signup(u.username, "wd_other_mail@example.com");
  assert.equal(sameName.status, 409);
  assert.deepEqual(sameName.body, { error: "Duplicate entry" });

  const variantName = await signup(`  ${u.username.toUpperCase()} `, "wd_other_mail2@example.com");
  assert.equal(variantName.status, 409);
});

test("4C 차단 만료: 만료 시각이 지난 기록은 가입을 막지 않는다", async () => {
  const u = await makeUser("wd_expire");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  assert.equal((await signup("wd_expire_try", u.email)).status, 409);
  await pool.query(
    "UPDATE identifier_blocks SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE value_hmac IN (?, ?)",
    [await blockHmac("EMAIL", u.email), await blockHmac("USERNAME", u.username)],
  );
  const again = await signup(u.username, u.email);
  assert.equal(again.status, 201);
  assert.notEqual(again.body.id, u.id);
});

test("4C 재탈퇴: 같은 값은 기록이 하나이고 만료 시각이 새로 연장된다", async () => {
  const u = await makeUser("wd_retire_again");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  const emailHmac = await blockHmac("EMAIL", u.email);
  // 이메일과 아이디 차단을 모두 만료시킨 뒤, 같은 계정 정보로 다시 가입해 탈퇴시킨다
  await pool.query(
    "UPDATE identifier_blocks SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE value_hmac IN (?, ?)",
    [emailHmac, await blockHmac("USERNAME", u.username)],
  );
  const second = await signup(u.username, u.email);
  assert.equal(second.status, 201);
  const session = await loginAs(u.email, PASSWORD);
  assert.equal((await call("DELETE", `/users/${second.body.id}`, undefined, session)).status, 200);
  const count = await dbOne("SELECT COUNT(*) AS n FROM identifier_blocks WHERE value_hmac = ?", [emailHmac]);
  assert.equal(count.n, 1);
  const row = await dbOne(
    "SELECT expires_at > DATE_ADD(NOW(), INTERVAL 29 DAY) AS extended FROM identifier_blocks WHERE value_hmac = ?",
    [emailHmac],
  );
  assert.equal(Number(row.extended), 1);
});

test("4C 이메일 변경 차단: 차단된 이메일로 바꾸면 409 Duplicate entry", async () => {
  const gone = await makeUser("wd_gone_mail");
  assert.equal((await call("DELETE", `/users/${gone.id}`, undefined, gone.session)).status, 200);
  const active = await makeUser("wd_changer");
  const r = await call("PUT", `/users/${active.id}`, { email: gone.email }, active.session);
  assert.equal(r.status, 409);
  assert.deepEqual(r.body, { error: "Duplicate entry" });
  const row = await dbOne("SELECT email FROM users WHERE id = ?", [active.id]);
  assert.equal(row.email, active.email);
});

test("4C 아이디 변경 차단: 차단된 아이디로 바꾸면 409 Duplicate entry", async () => {
  const gone = await makeUser("wd_gone_name");
  assert.equal((await call("DELETE", `/users/${gone.id}`, undefined, gone.session)).status, 200);
  const active = await makeUser("wd_renamer");
  const r = await call("PUT", `/users/${active.id}`, { username: "WD_GONE_NAME" }, active.session);
  assert.equal(r.status, 409);
  assert.deepEqual(r.body, { error: "Duplicate entry" });
});

// ---------- 입력 정규화 ----------

test("4C 가입 입력: 앞뒤 공백을 제거해 저장하고, 공백만 있으면 400 USERNAME_BLANK", async () => {
  const ok = await signup("  wd_trimmed  ", "  wd_trimmed@example.com  ");
  assert.equal(ok.status, 201);
  assert.equal(ok.body.username, "wd_trimmed");
  assert.equal(ok.body.email, "wd_trimmed@example.com");
  const blank = await signup("   ", "wd_blank@example.com");
  assert.equal(blank.status, 400);
  assert.equal(blank.body.code, "USERNAME_BLANK");
});

test("4C 로그인 입력: 이메일 앞뒤 공백은 무시한다", async () => {
  const u = await makeUser("wd_login_trim");
  const r = await loginAs(`  ${u.email}  `, PASSWORD);
  assert.equal(r.status, 200);
});

// ---------- 식별자 정규화 (2026-12-18, docs/10 3-9절) ----------

// 앱 해시가 DB UNIQUE 비교와 같은 기준인지 확인하는 12쌍
const COLLATION_PAIRS = [
  ["josé", "jose", true], // 악센트
  ["jose\u0301", "josé", true], // 분해형과 조합형
  ["ｊｏｓｅ", "jose", true], // 전각
  ["JOSE", "jose", true], // 대소문자
  ["straße", "strasse", true], // ß
  ["jo\u200bse", "jose", true], // 제로폭 공백 (DB가 무시)
  ["jo\u200cse", "jose", true], // ZWNJ (DB가 무시)
  ["jo\u3164se", "jose", false], // 한글 채움 문자 (DB도 다른 값, 입력에서 거부)
  ["jose ", "jose", true], // 끝 공백: 차단 해시는 trim 후 계산 (입력도 trim됨)
  ["jo se", "jose", false], // 중간 공백
  ["김오르", "김오르", true],
  ["가", "\u1100\u1161", true], // 한글 완성형과 자모 조합
];

test("1-A 콜레이션 기준 해시: 12쌍에서 해시 일치 여부가 DB 비교(끝 공백은 trim 후)와 같다", async () => {
  for (const [a, b, expected] of COLLATION_PAIRS) {
    const eq = await dbOne(
      "SELECT (CONVERT(? USING utf8mb4) COLLATE utf8mb4_0900_ai_ci) = (CONVERT(? USING utf8mb4) COLLATE utf8mb4_0900_ai_ci) AS same",
      [a.trim(), b.trim()],
    );
    const dbSame = Number(eq.same) === 1;
    const hashSame = (await blockHmac("USERNAME", a)) === (await blockHmac("USERNAME", b));
    assert.equal(dbSame, expected, `DB 비교 ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    assert.equal(hashSame, dbSame, `해시와 DB 비교가 달라짐: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
  }
  // 종류 접두사는 유지된다
  assert.notEqual(await blockHmac("EMAIL", "same_value"), await blockHmac("USERNAME", "same_value"));
  assert.match(await blockHmac("EMAIL", "a@b.co"), /^[0-9a-f]{64}$/);
});

test("1-A 재가입 우회 차단: 탈퇴 후 대소문자·전각·악센트 변형은 409, 보이지 않는 문자 변형은 400", async () => {
  const u = await makeUser("wd_nfkc_jose");
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  const cases = [
    ["WD_NFKC_JOSE", 409],
    ["ｗｄ＿ｎｆｋｃ＿ｊｏｓｅ", 409],
    ["wd_nfkc_josé", 409],
    ["wd_nfkc_jösé", 409],
    ["wd_nfkc_jo\u200bse", 400],
    ["wd_nfkc_jo\u3164se", 400],
  ];
  let i = 0;
  for (const [name, status] of cases) {
    const r = await signup(name, `wd_nfkc_u${i++}@example.com`);
    assert.equal(r.status, status, `아이디 ${JSON.stringify(name)}`);
  }

  const e = await makeUser("wd_nfkc_mail");
  assert.equal((await call("DELETE", `/users/${e.id}`, undefined, e.session)).status, 200);
  const emailCases = [
    ["WD_NFKC_MAIL@EXAMPLE.COM", 409],
    ["ｗｄ＿ｎｆｋｃ＿ｍａｉｌ@example.com", 409],
    ["wd_nfkc_máil@example.com", 409],
    ["wd_nfkc_ma\u200bil@example.com", 400],
  ];
  i = 0;
  for (const [email, status] of emailCases) {
    const r = await signup(`wd_nfkc_e${i++}`, email);
    assert.equal(r.status, status, `이메일 ${JSON.stringify(email)}`);
  }
});

test("1-A 이메일·아이디 변경도 콜레이션 기준으로 차단한다 (악센트 변형 409)", async () => {
  const gone = await makeUser("wd_nfkc_gone");
  assert.equal((await call("DELETE", `/users/${gone.id}`, undefined, gone.session)).status, 200);
  const active = await makeUser("wd_nfkc_changer");
  const byName = await call("PUT", `/users/${active.id}`, { username: "wd_nfkc_góne" }, active.session);
  assert.equal(byName.status, 409);
  const byMail = await call("PUT", `/users/${active.id}`, { email: "wd_nfkc_góne@example.com" }, active.session);
  assert.equal(byMail.status, 409);
});

test("1-A 전환 기간: 이전 방식 해시로 남은 차단 기록도 가입을 막고, 만료되면 막지 않는다", async () => {
  // 배포 전에 기록된 차단을 흉내 낸다 (이전 방식: NFKC → 소문자 → trim)
  const name = "wd_legacy_name";
  const email = "wd_legacy@example.com";
  await pool.query(
    "INSERT INTO identifier_blocks (kind, value_hmac, expires_at) VALUES ('USERNAME', ?, DATE_ADD(NOW(), INTERVAL 30 DAY)), ('EMAIL', ?, DATE_ADD(NOW(), INTERVAL 30 DAY))",
    [identifierHmac("USERNAME", name), identifierHmac("EMAIL", email)],
  );
  assert.equal((await signup(name, "wd_legacy_other@example.com")).status, 409);
  assert.equal((await signup("WD_LEGACY_NAME", "wd_legacy_other2@example.com")).status, 409);
  assert.equal((await signup("wd_legacy_x", email.toUpperCase())).status, 409);
  await pool.query(
    "UPDATE identifier_blocks SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE value_hmac IN (?, ?)",
    [identifierHmac("USERNAME", name), identifierHmac("EMAIL", email)],
  );
  assert.equal((await signup(name, email)).status, 201);
});

test("1-A 탈퇴 시 저장값의 앞뒤 공백(4C 이전 가입분)은 지우고 해시한다", async () => {
  const u = await makeUser("wd_legacy_space");
  // 4C 이전에 trim 없이 저장된 값을 흉내 낸다
  await pool.query("UPDATE users SET username = ? WHERE id = ?", ["  wd_legacy_space ", u.id]);
  assert.equal((await call("DELETE", `/users/${u.id}`, undefined, u.session)).status, 200);
  const row = await dbOne("SELECT COUNT(*) AS n FROM identifier_blocks WHERE kind = 'USERNAME' AND value_hmac = ?", [
    await blockHmac("USERNAME", "wd_legacy_space"),
  ]);
  assert.equal(row.n, 1);
  assert.equal((await signup("wd_legacy_space", "wd_legacy_space2@example.com")).status, 409);
});

// ---------- 입력 문자 제한 (1-C) ----------

const INVISIBLE_SAMPLES = [
  ["제로폭 공백", "\u200b"],
  ["ZWNJ", "\u200c"],
  ["ZWJ 이모지 조합", "\u{1F468}\u200d\u{1F469}"],
  ["이모지 표시 선택자", "\u2764\ufe0f"],
  ["BOM (가운데)", "\ufeff"],
  ["한글 채움 문자", "\u3164"],
  ["제어 문자", "\u0007"],
];

test("1-C 가입: 보이지 않는 문자가 든 아이디는 400 USERNAME_INVALID_CHARS", async () => {
  let i = 0;
  for (const [label, ch] of INVISIBLE_SAMPLES) {
    const r = await signup(`wd_inv${ch}x${i}`, `wd_inv_u${i++}@example.com`);
    assert.equal(r.status, 400, label);
    assert.deepEqual(r.body, { error: "username contains invalid characters", code: "USERNAME_INVALID_CHARS" }, label);
  }
});

test("1-C 가입: 보이지 않는 문자가 든 이메일은 400 EMAIL_INVALID_CHARS", async () => {
  let i = 0;
  for (const [label, ch] of INVISIBLE_SAMPLES) {
    const r = await signup(`wd_inv_e${i}`, `wd_inv${ch}m${i++}@example.com`);
    assert.equal(r.status, 400, label);
    assert.deepEqual(r.body, { error: "email contains invalid characters", code: "EMAIL_INVALID_CHARS" }, label);
  }
});

test("1-C 검사 순서: 길이 → 허용 문자 → 이메일 형식", async () => {
  const tooLong = await signup(`${"a".repeat(50)}\u200b`, "wd_order1@example.com");
  assert.deepEqual(tooLong.body, { error: "username must be 50 characters or fewer" });
  // 형식도 틀리고 보이지 않는 문자도 있으면 허용 문자 오류가 먼저다
  const both = await signup("wd_order2", "no\u200bat-sign");
  assert.equal(both.body.code, "EMAIL_INVALID_CHARS");
  const formatOnly = await signup("wd_order3", "no-at-sign");
  assert.deepEqual(formatOnly.body, { error: "invalid email" });
});

test("1-C 허용 유지: 한글·악센트·중간 공백·비ASCII 이메일은 가입된다", async () => {
  for (const [name, email] of [
    ["wd_한글아이디", "wd_hangul@example.com"],
    ["wd_josé_ok", "wd_accent@example.com"],
    ["wd inner space", "wd_space@example.com"],
    ["wd_idn_ok", "wd_메일@example.com"],
  ]) {
    const r = await signup(name, email);
    assert.equal(r.status, 201, `${name} / ${email}`);
  }
});

test("1-C 회원 정보 수정도 같은 규칙: 보이지 않는 문자는 400, 값은 바뀌지 않는다", async () => {
  const u = await makeUser("wd_inv_editor");
  const byName = await call("PUT", `/users/${u.id}`, { username: "wd_inv\u200beditor2" }, u.session);
  assert.equal(byName.status, 400);
  assert.equal(byName.body.code, "USERNAME_INVALID_CHARS");
  const byMail = await call("PUT", `/users/${u.id}`, { email: "wd_inv\u2060ed@example.com" }, u.session);
  assert.equal(byMail.status, 400);
  assert.equal(byMail.body.code, "EMAIL_INVALID_CHARS");
  const row = await dbOne("SELECT username, email FROM users WHERE id = ?", [u.id]);
  assert.deepEqual({ ...row }, { username: u.username, email: u.email });
});

test("1-C 로그인에는 문자 제한을 두지 않는다 (보이지 않는 문자 입력은 401)", async () => {
  const r = await loginAs("wd_no\u200bsuch@example.com", PASSWORD);
  assert.equal(r.status, 401);
  assert.equal(r.body.code, "INVALID_CREDENTIALS");
});

// ---------- 로그인 계정 제한 키 (C3) ----------

test("C3 로그인 제한 키: 변형 이메일은 같은 키, 다른 이메일은 다른 키", async () => {
  const base = await loginLimitKey(db, "wd_key@example.com");
  for (const v of [
    "WD_KEY@EXAMPLE.COM",
    "  wd_key@example.com ",
    "ｗｄ＿ｋｅｙ@example.com",
    "wd_kéy@example.com",
    "wd_k\u200bey@example.com",
  ]) {
    assert.equal(await loginLimitKey(db, v), base, JSON.stringify(v));
  }
  assert.notEqual(await loginLimitKey(db, "wd_key2@example.com"), base);
  // 차단 해시와 같은 값이 아니다 (용도별로 분리)
  assert.notEqual(base, await blockHmac("EMAIL", "wd_key@example.com"));
});

test("C3 존재하는 계정: 5회 실패 후에는 대소문자·전각·악센트·제로폭 변형으로도 맞는 비밀번호가 429", async () => {
  const u = await makeUser("wd_rl_exist");
  for (let i = 0; i < 5; i += 1) assert.equal((await loginAs(u.email, "wrong-password")).status, 401);
  for (const email of [
    u.email,
    u.email.toUpperCase(),
    "ｗｄ＿ｒｌ＿ｅｘｉｓｔ@example.com",
    "wd_rl_éxist@example.com",
    "wd_rl_ex\u200bist@example.com",
  ]) {
    const r = await loginAs(email, PASSWORD);
    assert.equal(r.status, 429, JSON.stringify(email));
    assert.equal(r.body.code, "LOGIN_RATE_LIMITED");
  }
});

test("C3 없는 이메일: 변형 입력끼리 실패 횟수를 공유한다 (존재하는 계정과 같은 동작)", async () => {
  const variants = [
    "wd_rl_ghost@example.com",
    "WD_RL_GHOST@EXAMPLE.COM",
    "ｗｄ＿ｒｌ＿ｇｈｏｓｔ@example.com",
    "wd_rl_ghóst@example.com",
    "wd_rl_gh\u200bost@example.com",
  ];
  for (const email of variants)
    assert.equal((await loginAs(email, "wrong-password")).status, 401, JSON.stringify(email));
  const sixth = await loginAs("wd_rl_ghost@example.com", "wrong-password");
  assert.equal(sixth.status, 429);
  assert.equal(sixth.body.code, "LOGIN_RATE_LIMITED");
});

// ---------- 정지·관리자 ----------

test("4C 정지 중인 계정은 탈퇴할 수 없다 (403 ACCOUNT_SUSPENDED)", async () => {
  const u = await makeUser("wd_suspended");
  await pool.query(
    "UPDATE users SET status = 'SUSPENDED', suspended_at = NOW(), suspended_until = NULL, suspend_reason = '테스트' WHERE id = ?",
    [u.id],
  );
  const r = await call("DELETE", `/users/${u.id}`, undefined, u.session);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "ACCOUNT_SUSPENDED");
  const row = await dbOne("SELECT status FROM users WHERE id = ?", [u.id]);
  assert.equal(row.status, "SUSPENDED");
});

test("4C 마지막 활성 관리자는 탈퇴할 수 없다 (409 LAST_ADMIN)", async () => {
  await pool.query("UPDATE users SET role = 'USER', admin_expires_at = NULL WHERE role = 'ADMIN'");
  const only = await makeUser("wd_only_admin", "ADMIN");
  const r = await call("DELETE", `/users/${only.id}`, undefined, only.session);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "LAST_ADMIN");
  const row = await dbOne("SELECT status, role FROM users WHERE id = ?", [only.id]);
  assert.equal(row.status, "ACTIVE");
  assert.equal(row.role, "ADMIN");
});

test("4C 관리자 탈퇴: 역할과 임기가 지워지고, 대기 중 지명 요청은 취소된다", async () => {
  await pool.query("UPDATE users SET role = 'USER', admin_expires_at = NULL WHERE role = 'ADMIN'");
  const a = await makeUser("wd_admin_a", "ADMIN");
  await makeUser("wd_admin_b", "ADMIN");
  const target = await makeUser("wd_nominee");
  const [req] = await pool.query(
    "INSERT INTO admin_requests (type, target_user_id, requested_by, status, reason, expires_at) VALUES ('NOMINATION', ?, ?, 'PENDING', '테스트', DATE_ADD(NOW(), INTERVAL 14 DAY))",
    [target.id, a.id],
  );
  const r = await call("DELETE", `/users/${a.id}`, undefined, a.session);
  assert.equal(r.status, 200);
  const row = await dbOne("SELECT status, role, admin_expires_at FROM users WHERE id = ?", [a.id]);
  assert.equal(row.status, "WITHDRAWN");
  assert.equal(row.role, "USER");
  assert.equal(row.admin_expires_at, null);
  const reqRow = await dbOne("SELECT status FROM admin_requests WHERE id = ?", [req.insertId]);
  assert.equal(reqRow.status, "CANCELLED");
});

test("4C 탈퇴 요청은 본인만 가능 (NOT_SELF 유지)", async () => {
  const a = await makeUser("wd_self_a");
  const b = await makeUser("wd_self_b");
  const r = await call("DELETE", `/users/${b.id}`, undefined, a.session);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "NOT_SELF");
});
