// 정지 중 관리자 임기 판정 (docs/10 2-10-1절, 승인 결정 1).
// - 정지 중에는 권한이 없다 (유효 역할 USER). 역할은 DB에 ADMIN으로 남는다.
// - 해제 시 임기가 남아 있으면 ADMIN 권한을 되찾는다.
// - 정지 중 임기가 끝났으면 해제 시 USER로 강등된다.
// 테스트 DB는 orbit_test만 사용한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님). 서버 기동과 env 검증에 필요하다
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");
const AM = require("../src/services/adminMember");

const FAKE_HASH = "$2a$10$abcdefghijklmnopqrstuuJ3S0Zq8f9mF3oKz2q0m0m0m0m0m0m0m";
const PREFIX = `st${Date.now() % 1000000}_`;
let seq = 0;

async function mkUser(role = "USER", remainingSql = "INTERVAL 6 MONTH") {
  seq += 1;
  const username = `${PREFIX}${seq}`;
  const [res] = await pool.query(
    "INSERT INTO users (username, email, password_hash, role, status) VALUES (?, ?, ?, 'USER', 'ACTIVE')",
    [username, `${username}@example.com`, FAKE_HASH],
  );
  if (role === "ADMIN") {
    await pool.query(
      `UPDATE users SET role = 'ADMIN', admin_expires_at = DATE_ADD(NOW(), ${remainingSql}) WHERE id = ?`,
      [res.insertId],
    );
  }
  return { id: res.insertId };
}

async function row(id) {
  const [rows] = await pool.query(
    "SELECT role, status, admin_expires_at, (admin_expires_at > NOW()) AS term_valid FROM users WHERE id = ?",
    [id],
  );
  return rows[0];
}

before(() => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
});
after(() => pool.end());

test("정지 중 임기 유지: 역할은 DB에 ADMIN으로 남고, 해제 시 ADMIN 권한이 돌아온다", async () => {
  const boss = await mkUser("ADMIN");
  const target = await mkUser("ADMIN");
  await AM.suspend(boss.id, target.id, { reason: "정지 유지 검증", duration: "1D" });

  const suspended = await row(target.id);
  assert.equal(suspended.status, "SUSPENDED");
  assert.equal(suspended.role, "ADMIN", "정지 중에도 역할 값은 ADMIN이어야 한다");

  await AM.unsuspend(boss.id, target.id, "정지 해제 검증");
  const restored = await row(target.id);
  assert.equal(restored.status, "ACTIVE");
  assert.equal(restored.role, "ADMIN");
  assert.equal(Number(restored.term_valid), 1);
});

test("정지 중 임기 만료: 해제 시 USER로 강등된다", async () => {
  const boss = await mkUser("ADMIN");
  // 임기가 이미 지난 상태를 만든다 (정지 중 만료를 재현하기 위해 정지 후 만료일을 과거로 옮긴다)
  const target = await mkUser("ADMIN");
  await AM.suspend(boss.id, target.id, { reason: "만료 검증 정지", duration: "1D" });
  await pool.query("UPDATE users SET admin_expires_at = DATE_SUB(NOW(), INTERVAL 1 DAY) WHERE id = ?", [target.id]);

  await AM.unsuspend(boss.id, target.id, "만료 검증 해제");
  const finalRow = await row(target.id);
  assert.equal(finalRow.status, "ACTIVE");
  assert.equal(finalRow.role, "USER", "임기가 끝났으면 해제 후에도 USER여야 한다");
});
