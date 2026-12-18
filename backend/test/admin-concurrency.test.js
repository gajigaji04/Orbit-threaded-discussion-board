// Phase 4B-2 동시성 회귀 테스트 (docs/10 2-9-8 잠금 순서).
// 서비스 계층을 같은 프로세스에서 동시에 호출한다. HTTP 계층은 admin-term.test.js가 다룬다.
// - 테스트 DB는 orbit_test만 사용한다. 데이터는 지우지 않고, 실행마다 접두어로 구분한다.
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
const { db } = require("../src/db/client");
const AR = require("../src/services/adminRequest");
const CLI = require("../src/services/adminCli");
const TERM = require("../src/services/adminTerm");

// 로그인하지 않으므로 해시 형식만 맞으면 된다
const FAKE_HASH = "$2a$10$abcdefghijklmnopqrstuuJ3S0Zq8f9mF3oKz2q0m0m0m0m0m0m0m";
const PREFIX = `cc${Date.now() % 1000000}_`;
const ROUNDS = Number(process.env.CONCURRENCY_ROUNDS || 8);
let seq = 0;

// 예상한 업무 오류 코드. 이 밖의 오류(교착 포함)는 실패로 본다.
const EXPECTED = new Set([
  "CLI_NOT_ALLOWED",
  "REQUEST_ALREADY_PROCESSED",
  "REQUEST_EXPIRED",
  "REQUEST_ALREADY_PENDING",
  "NOMINATOR_NOT_ELIGIBLE",
  "TARGET_NOT_ELIGIBLE",
  "FORBIDDEN_ROLE",
  "LAST_ADMIN",
]);

function dbCode(e) {
  return e?.cause?.code || e?.code;
}
function bizCode(e) {
  return e && typeof e.code === "string" && EXPECTED.has(e.code) ? e.code : null;
}

async function mkUser(role = "USER") {
  seq += 1;
  const username = `${PREFIX}${seq}`;
  const email = `${username}@example.com`;
  const [res] = await pool.query(
    "INSERT INTO users (username, email, password_hash, role, status) VALUES (?, ?, ?, 'USER', 'ACTIVE')",
    [username, email, FAKE_HASH],
  );
  const id = res.insertId;
  if (role === "ADMIN") {
    await pool.query(
      "UPDATE users SET role = 'ADMIN', admin_expires_at = DATE_ADD(NOW(), INTERVAL 6 MONTH) WHERE id = ?",
      [id],
    );
  }
  return { id, email };
}

async function scalar(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return Number(rows[0].n);
}

// 외부 연결이 관리자 행을 잡아 두고, 그 뒤에 두 작업을 줄 세운 다음 풀어 준다 (인터리빙 강제)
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

before(() => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
});

after(() => pool.end());

test("CC-1 CLI 복구 vs 지명 (관리자 행 대기 중 동시 진입): 교착 없이 예상 응답만 나온다", async () => {
  let deadlocks = 0;
  const problems = [];
  for (let i = 0; i < ROUNDS; i++) {
    const x = await mkUser(); // 대상: id가 관리자보다 작다 (지명 경로가 대상을 먼저 잠그는 배치)
    const a = await mkUser("ADMIN");
    const [cli, nom] = await gatedRace(a.id, [
      () => CLI.cliGrant({ email: x.email, reason: "동시성 회귀", unsuspend: false, passwordHash: null }),
      () => AR.nominate(a.id, { userId: x.id, reason: "동시성 회귀" }),
    ]);
    for (const r of [cli, nom]) {
      if (r.status === "fulfilled") continue;
      if (dbCode(r.reason) === "ER_LOCK_DEADLOCK") deadlocks += 1;
      else if (!bizCode(r.reason)) problems.push(dbCode(r.reason) || r.reason?.message);
    }
    // 활성 관리자가 있으므로 CLI는 성공하면 안 된다
    if (cli.status === "fulfilled") problems.push("활성 관리자가 있는데 CLI가 성공함");
  }
  assert.equal(deadlocks, 0, "교착이 발생하면 안 됨");
  assert.deepEqual(problems, []);
});

test("CC-2 CLI 복구 vs 지명 수락 (임기 만료로 활성 관리자 0명): 예상 응답만, 활성 관리자 1명 이상", async () => {
  const problems = [];
  for (let i = 0; i < ROUNDS; i++) {
    await pool.query("UPDATE users SET role = 'USER' WHERE role = 'ADMIN'");
    const a = await mkUser("ADMIN");
    const z = await mkUser();
    const y = await mkUser();
    const nomination = await AR.nominate(a.id, { userId: z.id, reason: "동시성 회귀" });
    await pool.query("UPDATE users SET admin_expires_at = DATE_ADD(NOW(), INTERVAL -1 DAY) WHERE id = ?", [a.id]);
    await TERM.settleExpired();
    const [cli, acc] = await Promise.allSettled([
      CLI.cliGrant({ email: y.email, reason: "동시성 회귀", unsuspend: false, passwordHash: null }),
      AR.acceptNomination(z.id, nomination.id),
    ]);
    for (const r of [cli, acc]) {
      if (r.status === "rejected" && !bizCode(r.reason)) problems.push(dbCode(r.reason) || r.reason?.message);
    }
    const active = await scalar(
      "SELECT COUNT(*) n FROM users WHERE role = 'ADMIN' AND admin_expires_at > NOW() AND status = 'ACTIVE'",
    );
    if (active < 1) problems.push("수락과 복구가 모두 실패했는데 활성 관리자가 없음");
  }
  assert.deepEqual(problems, []);
});

test("CC-3 지명 수락 vs 지명자 권한 해제 (guard 강등): 교착 없이 성공 또는 NOMINATOR_NOT_ELIGIBLE", async () => {
  let deadlocks = 0;
  const problems = [];
  for (let i = 0; i < ROUNDS; i++) {
    const nominator = await mkUser("ADMIN");
    const keeper = await mkUser("ADMIN"); // 해제 후에도 활성 관리자가 남도록
    const target = await mkUser();
    const r = await AR.nominate(nominator.id, { userId: target.id, reason: "동시성 회귀" });
    const [acc, rev] = await gatedRace(nominator.id, [
      () => AR.acceptNomination(target.id, r.id),
      () =>
        db.transaction((tx) =>
          TERM.revokeAdmin(tx, {
            userId: nominator.id,
            actor: { type: "USER", adminUserId: keeper.id },
            action: "ADMIN_DEMOTE",
            reason: "동시성 회귀",
            guard: true,
          }),
        ),
    ]);
    if (acc.status === "rejected") {
      if (dbCode(acc.reason) === "ER_LOCK_DEADLOCK") deadlocks += 1;
      else if (bizCode(acc.reason) !== "NOMINATOR_NOT_ELIGIBLE")
        problems.push(dbCode(acc.reason) || acc.reason?.message);
    }
    if (rev.status === "rejected") {
      if (dbCode(rev.reason) === "ER_LOCK_DEADLOCK") deadlocks += 1;
      else problems.push(`revoke:${bizCode(rev.reason) || dbCode(rev.reason) || rev.reason?.message}`);
    }
    // 수락이 성공했다면 대상은 ADMIN이어야 한다
    if (acc.status === "fulfilled") {
      const t = await scalar("SELECT COUNT(*) n FROM users WHERE id = ? AND role = 'ADMIN'", [target.id]);
      if (t !== 1) problems.push("수락 성공인데 대상 역할이 ADMIN이 아님");
    }
  }
  assert.equal(deadlocks, 0, "교착이 발생하면 안 됨");
  assert.deepEqual(problems, []);
});

async function termDays(id) {
  const [rows] = await pool.query("SELECT DATEDIFF(admin_expires_at, NOW()) d FROM users WHERE id = ?", [id]);
  return Number(rows[0].d);
}

async function requestStatus(id) {
  const [rows] = await pool.query("SELECT status FROM admin_requests WHERE id = ?", [id]);
  return rows[0].status;
}

test("CC-4 갱신 승인 vs 요청자 취소: 정확히 한쪽만 성공, 교착 없음, 임기 변화는 결과와 일치", async () => {
  let deadlocks = 0;
  const problems = [];
  for (let i = 0; i < ROUNDS; i++) {
    const a = await mkUser("ADMIN");
    await pool.query("UPDATE users SET admin_expires_at = DATE_ADD(NOW(), INTERVAL 10 DAY) WHERE id = ?", [a.id]);
    const b = await mkUser("ADMIN");
    const r = await AR.requestRenewal(a.id, "동시성 회귀");
    const [ap, cn] = await gatedRace(a.id, [
      () => AR.approveRenewal(b.id, r.id, "동시성 회귀"),
      () => AR.cancelRequest(a.id, r.id, "동시성 회귀"),
    ]);
    for (const x of [ap, cn]) {
      if (x.status === "rejected") {
        if (dbCode(x.reason) === "ER_LOCK_DEADLOCK") deadlocks += 1;
        else if (bizCode(x.reason) !== "REQUEST_ALREADY_PROCESSED")
          problems.push(dbCode(x.reason) || x.reason?.message);
      }
    }
    const wins = [ap, cn].filter((x) => x.status === "fulfilled").length;
    if (wins !== 1) problems.push(`성공 ${wins}건 (1건이어야 함)`);
    const status = await requestStatus(r.id);
    const days = await termDays(a.id);
    if (ap.status === "fulfilled") {
      if (status !== "APPROVED" || days < 175) problems.push(`승인 결과 불일치: ${status}, ${days}일`);
    } else if (status !== "CANCELLED" || days > 11) {
      problems.push(`취소 결과 불일치: ${status}, ${days}일`);
    }
  }
  assert.equal(deadlocks, 0, "교착이 발생하면 안 됨");
  assert.deepEqual(problems, []);
});

test("CC-5 갱신 승인 vs 갱신 거절 (서로 다른 승인자): 정확히 한쪽만 성공, 임기는 승인일 때만 바뀐다", async () => {
  let deadlocks = 0;
  const problems = [];
  for (let i = 0; i < ROUNDS; i++) {
    const a = await mkUser("ADMIN");
    await pool.query("UPDATE users SET admin_expires_at = DATE_ADD(NOW(), INTERVAL 10 DAY) WHERE id = ?", [a.id]);
    const b = await mkUser("ADMIN");
    const c = await mkUser("ADMIN");
    const r = await AR.requestRenewal(a.id, "동시성 회귀");
    const [ap, rj] = await gatedRace(a.id, [
      () => AR.approveRenewal(b.id, r.id, "동시성 회귀"),
      () => AR.rejectRenewal(c.id, r.id, "동시성 회귀"),
    ]);
    for (const x of [ap, rj]) {
      if (x.status === "rejected") {
        if (dbCode(x.reason) === "ER_LOCK_DEADLOCK") deadlocks += 1;
        else if (bizCode(x.reason) !== "REQUEST_ALREADY_PROCESSED")
          problems.push(dbCode(x.reason) || x.reason?.message);
      }
    }
    const wins = [ap, rj].filter((x) => x.status === "fulfilled").length;
    if (wins !== 1) problems.push(`성공 ${wins}건 (1건이어야 함)`);
    const status = await requestStatus(r.id);
    const days = await termDays(a.id);
    if (ap.status === "fulfilled" && (status !== "APPROVED" || days < 175))
      problems.push(`승인 결과 불일치: ${status}, ${days}일`);
    if (rj.status === "fulfilled" && (status !== "REJECTED" || days > 11))
      problems.push(`거절 결과 불일치: ${status}, ${days}일`);
  }
  assert.equal(deadlocks, 0, "교착이 발생하면 안 됨");
  assert.deepEqual(problems, []);
});
