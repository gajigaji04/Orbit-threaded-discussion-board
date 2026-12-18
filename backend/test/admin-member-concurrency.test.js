// Phase 4B-3a 회원 관리 동시성 회귀 테스트 (docs/10 2-7절, 2-9-8절).
// 서비스 계층을 같은 프로세스에서 동시에 호출한다. 테스트 DB는 orbit_test만 사용하며 데이터는 지우지 않는다.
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
const AR = require("../src/services/adminRequest");

const FAKE_HASH = "$2a$10$abcdefghijklmnopqrstuuJ3S0Zq8f9mF3oKz2q0m0m0m0m0m0m0m";
const PREFIX = `mc${Date.now() % 1000000}_`;
const ROUNDS = Number(process.env.CONCURRENCY_ROUNDS || 6);
let seq = 0;

function dbCode(e) {
  return e?.cause?.code || e?.code;
}

async function mkUser(role = "USER") {
  seq += 1;
  const username = `${PREFIX}${seq}`;
  const [res] = await pool.query(
    "INSERT INTO users (username, email, password_hash, role, status) VALUES (?, ?, ?, 'USER', 'ACTIVE')",
    [username, `${username}@example.com`, FAKE_HASH],
  );
  if (role === "ADMIN") {
    await pool.query(
      "UPDATE users SET role = 'ADMIN', admin_expires_at = DATE_ADD(NOW(), INTERVAL 6 MONTH) WHERE id = ?",
      [res.insertId],
    );
  }
  return { id: res.insertId };
}

async function one(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows[0];
}

before(() => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
});
after(() => pool.end());

// 외부 연결로 관리자 행을 잡고 두 작업을 줄 세운 뒤 풀어 준다
async function gatedRace(adminId, fns) {
  const gate = await pool.getConnection();
  try {
    await gate.beginTransaction();
    await gate.query("SELECT id FROM users WHERE id = ? FOR UPDATE", [adminId]);
    const promises = fns.map((fn) => fn());
    await new Promise((r) => setTimeout(r, 300));
    await gate.commit();
    return await Promise.allSettled(promises);
  } finally {
    gate.release();
  }
}

test("MC-1 서로 상대를 정지 (관리자 둘만 있을 때): 한쪽만 성공, 나머지는 409 LAST_ADMIN, 활성 관리자 1명 이상", async () => {
  const problems = [];
  let deadlocks = 0;
  for (let i = 0; i < ROUNDS; i++) {
    await pool.query("UPDATE users SET role = 'USER' WHERE role = 'ADMIN'");
    const a = await mkUser("ADMIN");
    const b = await mkUser("ADMIN");
    const [x, y] = await Promise.allSettled([
      AM.suspend(a.id, b.id, { reason: "동시 정지 A", duration: "1D" }),
      AM.suspend(b.id, a.id, { reason: "동시 정지 B", duration: "1D" }),
    ]);
    const wins = [x, y].filter((r) => r.status === "fulfilled").length;
    if (wins !== 1) problems.push(`성공 ${wins}건 (1건이어야 함)`);
    for (const r of [x, y]) {
      if (r.status !== "rejected") continue;
      if (dbCode(r.reason) === "ER_LOCK_DEADLOCK") deadlocks += 1;
      else if (r.reason?.code !== "LAST_ADMIN") problems.push(r.reason?.code || dbCode(r.reason) || r.reason?.message);
    }
    const active = await one(
      "SELECT COUNT(*) n FROM users WHERE role = 'ADMIN' AND admin_expires_at > NOW() AND status = 'ACTIVE' AND id IN (?, ?)",
      [a.id, b.id],
    );
    if (Number(active.n) < 1) problems.push("두 관리자가 모두 정지됨");
  }
  assert.equal(deadlocks, 0, "교착이 발생하면 안 됨");
  assert.deepEqual(problems, []);
});

test("MC-2 정지 vs 지명 수락 (지명 대상이 같은 회원): 예상 응답만, 정지 회원이 관리자가 되지 않는다", async () => {
  const problems = [];
  let deadlocks = 0;
  for (let i = 0; i < ROUNDS; i++) {
    const nominator = await mkUser("ADMIN");
    const target = await mkUser();
    const nom = await AR.nominate(nominator.id, { userId: target.id, reason: "동시성 회귀" });
    const [acc, sus] = await gatedRace(nominator.id, [
      () => AR.acceptNomination(target.id, nom.id),
      () => AM.suspend(nominator.id, target.id, { reason: "동시 정지", duration: "1D" }),
    ]);
    if (sus.status === "rejected") problems.push(`정지 실패: ${sus.reason?.code || dbCode(sus.reason)}`);
    if (acc.status === "rejected") {
      if (dbCode(acc.reason) === "ER_LOCK_DEADLOCK") deadlocks += 1;
      else if (!["TARGET_NOT_ELIGIBLE", "NOMINATOR_NOT_ELIGIBLE"].includes(acc.reason?.code)) {
        problems.push(`수락 실패: ${acc.reason?.code || dbCode(acc.reason)}`);
      }
    }
    // 정지된 회원은 최종적으로 SUSPENDED이며, 역할은 유효 판정상 USER여야 한다 (수락이 먼저 끝난 경우 ADMIN 행이 생길 수 있으나 판정식상 권한 없음)
    const row = await one("SELECT status FROM users WHERE id = ?", [target.id]);
    if (row.status !== "SUSPENDED") problems.push(`최종 상태 ${row.status}`);
  }
  assert.equal(deadlocks, 0, "교착이 발생하면 안 됨");
  assert.deepEqual(problems, []);
});

test("MC-3 강등 vs 정지 (같은 관리자, 다른 관리자가 각각 처리): 교착 없이 둘 중 하나 이상 성공, 활성 관리자 1명 이상", async () => {
  const problems = [];
  let deadlocks = 0;
  for (let i = 0; i < ROUNDS; i++) {
    await pool.query("UPDATE users SET role = 'USER' WHERE role = 'ADMIN'");
    const keeper = await mkUser("ADMIN");
    const target = await mkUser("ADMIN");
    const other = await mkUser("ADMIN");
    const [dem, sus] = await gatedRace(keeper.id, [
      () => AM.demote(other.id, target.id, "동시 강등"),
      () => AM.suspend(keeper.id, target.id, { reason: "동시 정지", duration: "1D" }),
    ]);
    for (const r of [dem, sus]) {
      if (r.status !== "rejected") continue;
      if (dbCode(r.reason) === "ER_LOCK_DEADLOCK") deadlocks += 1;
      else if (!["TARGET_NOT_ADMIN", "ALREADY_SUSPENDED", "LAST_ADMIN"].includes(r.reason?.code)) {
        problems.push(r.reason?.code || dbCode(r.reason) || r.reason?.message);
      }
    }
    if (dem.status === "rejected" && sus.status === "rejected") problems.push("두 작업이 모두 실패");
    const row = await one("SELECT role, status FROM users WHERE id = ?", [target.id]);
    if (row.role !== "USER" && row.status !== "SUSPENDED") problems.push(`대상 상태 불일치 ${row.role}/${row.status}`);
    const active = await one(
      "SELECT COUNT(*) n FROM users WHERE role = 'ADMIN' AND admin_expires_at > NOW() AND status = 'ACTIVE'",
    );
    if (Number(active.n) < 1) problems.push("활성 관리자가 없음");
  }
  assert.equal(deadlocks, 0, "교착이 발생하면 안 됨");
  assert.deepEqual(problems, []);
});
