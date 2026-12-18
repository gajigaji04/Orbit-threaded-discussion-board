// Phase 4B-1 스키마 테스트: 마이그레이션 0003의 테이블·제약·인덱스 확인 (docs/10 2-9-3절, 7-2절)
// - 테스트 DB는 orbit_test만 사용한다. 다른 DB를 쓰려 하면 중단한다.
// - 실행: npm run test:server (순차 실행, 다른 테스트 파일과 동시에 돌리지 않는다)
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님). 서버 기동과 env 검증에 필요하다
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const created = [];

async function insertUser(username) {
  const [res] = await pool.query("INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)", [
    username,
    `${username}@example.com`,
    "x".repeat(60),
  ]);
  created.push(res.insertId);
  return res.insertId;
}

async function expectCode(promise, code) {
  await assert.rejects(promise, (err) => err.code === code, `${code} 오류가 나야 함`);
}

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "backend/drizzle") });
  await pool.query("DELETE FROM admin_requests");
  await pool.query("DELETE FROM admin_action_logs");
  await pool.query("DELETE FROM users WHERE username LIKE 'schema_%'");
});

after(async () => {
  await pool.query(
    "DELETE FROM admin_requests WHERE target_user_id IN (SELECT id FROM users WHERE username LIKE 'schema_%')",
  );
  await pool.query("DELETE FROM users WHERE username LIKE 'schema_%'");
  await pool.query("DELETE FROM admin_action_logs WHERE reason LIKE 'schema-test%'");
  await pool.end();
});

test("0003: users.admin_expires_at, admin_requests, admin_action_logs가 생성된다", async () => {
  const [cols] = await pool.query("SHOW COLUMNS FROM users LIKE 'admin_expires_at'");
  assert.equal(cols.length, 1);
  const [reqCols] = await pool.query("SHOW COLUMNS FROM admin_requests");
  const names = reqCols.map((c) => c.Field);
  for (const name of [
    "type",
    "target_user_id",
    "requested_by",
    "decided_by",
    "status",
    "reason",
    "expires_at",
    "pending_key",
    "created_at",
    "decided_at",
  ]) {
    assert.ok(names.includes(name), `admin_requests.${name} 없음`);
  }
  const [logCols] = await pool.query("SHOW COLUMNS FROM admin_action_logs");
  const logNames = logCols.map((c) => c.Field);
  for (const name of [
    "actor_type",
    "admin_user_id",
    "action",
    "target_type",
    "target_id",
    "reason",
    "before_state",
    "after_state",
    "created_at",
  ]) {
    assert.ok(logNames.includes(name), `admin_action_logs.${name} 없음`);
  }
});

test("admin_action_logs: USER 행위자는 admin_user_id가 없으면 CHECK 제약으로 거부된다", async () => {
  await expectCode(
    pool.query(
      "INSERT INTO admin_action_logs (actor_type, admin_user_id, action, target_type, target_id, reason) VALUES ('USER', NULL, 'USER_SUSPEND', 'USER', 1, 'schema-test user null')",
    ),
    "ER_CHECK_CONSTRAINT_VIOLATED",
  );
});

test("admin_action_logs: CLI와 SYSTEM 행위자는 admin_user_id NULL을 허용한다", async () => {
  await pool.query(
    "INSERT INTO admin_action_logs (actor_type, admin_user_id, action, target_type, target_id, reason) VALUES ('CLI', NULL, 'ADMIN_CLI_GRANT', 'USER', 1, 'schema-test cli')",
  );
  await pool.query(
    "INSERT INTO admin_action_logs (actor_type, admin_user_id, action, target_type, target_id, reason) VALUES ('SYSTEM', NULL, 'ADMIN_TERM_EXPIRE', 'USER', 1, 'schema-test system')",
  );
  const [rows] = await pool.query(
    "SELECT actor_type, admin_user_id FROM admin_action_logs WHERE reason LIKE 'schema-test%' ORDER BY id",
  );
  assert.deepEqual(
    rows.map((r) => r.actor_type),
    ["CLI", "SYSTEM"],
  );
  assert.ok(rows.every((r) => r.admin_user_id === null));
});

test("admin_action_logs: USER 행위자는 admin_user_id가 있으면 기록된다", async () => {
  const admin = await insertUser("schema_logger");
  await pool.query(
    "INSERT INTO admin_action_logs (actor_type, admin_user_id, action, target_type, target_id, reason) VALUES ('USER', ?, 'USER_SUSPEND', 'USER', 1, 'schema-test user ok')",
    [admin],
  );
  const [rows] = await pool.query("SELECT admin_user_id FROM admin_action_logs WHERE reason = 'schema-test user ok'");
  assert.equal(rows[0].admin_user_id, admin);
});

test("admin_requests: 같은 대상·같은 유형의 PENDING 요청은 하나만 허용된다 (pending_key UNIQUE)", async () => {
  const target = await insertUser("schema_target");
  const actor = await insertUser("schema_actor");
  const insert = (status) =>
    pool.query(
      "INSERT INTO admin_requests (type, target_user_id, requested_by, status, reason, expires_at) VALUES ('NOMINATION', ?, ?, ?, 'schema-test', DATE_ADD(NOW(), INTERVAL 14 DAY))",
      [target, actor, status],
    );
  await insert("PENDING");
  await expectCode(insert("PENDING"), "ER_DUP_ENTRY");
});

test("admin_requests: PENDING이 아니면 pending_key가 NULL이라 같은 대상의 과거 요청은 여러 개 가능", async () => {
  const target = await insertUser("schema_history");
  const actor = await insertUser("schema_history_actor");
  for (const status of ["REJECTED", "EXPIRED", "ACCEPTED"]) {
    await pool.query(
      "INSERT INTO admin_requests (type, target_user_id, requested_by, status, reason, expires_at) VALUES ('NOMINATION', ?, ?, ?, 'schema-test', NOW())",
      [target, actor, status],
    );
  }
  const [rows] = await pool.query("SELECT pending_key FROM admin_requests WHERE target_user_id = ?", [target]);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.pending_key === null));
});

test("admin_requests: 같은 대상이라도 유형이 다르면(RENEWAL) PENDING을 따로 가질 수 있다", async () => {
  const target = await insertUser("schema_renewal");
  const actor = await insertUser("schema_renewal_actor");
  await pool.query(
    "INSERT INTO admin_requests (type, target_user_id, requested_by, status, reason, expires_at) VALUES ('NOMINATION', ?, ?, 'PENDING', 'schema-test', NOW())",
    [target, actor],
  );
  await pool.query(
    "INSERT INTO admin_requests (type, target_user_id, requested_by, status, reason, expires_at) VALUES ('RENEWAL', ?, ?, 'PENDING', 'schema-test', NOW())",
    [target, actor],
  );
  const [rows] = await pool.query(
    "SELECT pending_key FROM admin_requests WHERE target_user_id = ? AND status = 'PENDING' ORDER BY pending_key",
    [target],
  );
  assert.deepEqual(
    rows.map((r) => r.pending_key),
    [`NOMINATION:${target}`, `RENEWAL:${target}`],
  );
});

test("admin_requests: 대상 회원이 삭제되면 요청이 함께 삭제된다 (CASCADE)", async () => {
  const target = await insertUser("schema_cascade");
  const actor = await insertUser("schema_cascade_actor");
  await pool.query(
    "INSERT INTO admin_requests (type, target_user_id, requested_by, status, reason, expires_at) VALUES ('NOMINATION', ?, ?, 'PENDING', 'schema-test', NOW())",
    [target, actor],
  );
  await pool.query("DELETE FROM users WHERE id = ?", [target]);
  const [rows] = await pool.query("SELECT id FROM admin_requests WHERE target_user_id = ?", [target]);
  assert.equal(rows.length, 0);
});

test("admin_requests: 승인자(decided_by)가 삭제되면 NULL로 바뀐다 (SET NULL)", async () => {
  const target = await insertUser("schema_decider_target");
  const actor = await insertUser("schema_decider_actor");
  const [res] = await pool.query(
    "INSERT INTO admin_requests (type, target_user_id, requested_by, decided_by, status, reason, expires_at) VALUES ('RENEWAL', ?, ?, ?, 'APPROVED', 'schema-test', NOW())",
    [target, target, actor],
  );
  await pool.query("DELETE FROM users WHERE id = ?", [actor]);
  const [rows] = await pool.query("SELECT decided_by FROM admin_requests WHERE id = ?", [res.insertId]);
  assert.equal(rows[0].decided_by, null);
});
