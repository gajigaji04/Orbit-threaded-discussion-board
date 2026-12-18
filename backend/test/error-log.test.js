// 500 오류 로그 문구 테스트 (2026-12-18, 운영 점검 R2)
// - 예상하지 못한 DB 오류의 로그에 쿼리 값(params)이 남지 않는지 확인한다
// - 실제 DB 오류 확인은 orbit_test에서 SELECT만 실행한다 (데이터를 바꾸지 않는다)
// - 실행: npm run test:server
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(__dirname, "../..", ".env") });
const { DrizzleQueryError } = require("drizzle-orm/errors");
const { sql } = require("drizzle-orm");
const { describeUnexpectedError } = require("../src/utils/errorLog");
const { pool, DB_NAME } = require("../src/config/db");
const { db } = require("../src/db/client");

const SECRET_EMAIL = "leak-check@example.com";
const SECRET_HASH = "$2a$10$abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQ";

after(async () => {
  await pool.end();
});

test("R2 Drizzle 쿼리 오류: params(이메일·해시)와 mysql2 메시지는 로그에 없고, 코드와 쿼리 문장만 남는다", () => {
  const cause = Object.assign(new Error(`Data too long for column 'email' at row 1 (${SECRET_EMAIL})`), {
    code: "ER_DATA_TOO_LONG",
    errno: 1406,
    sqlState: "22001",
    sqlMessage: `Data too long (${SECRET_EMAIL})`,
    sql: `insert into users values ('${SECRET_EMAIL}', '${SECRET_HASH}')`,
  });
  const err = new DrizzleQueryError(
    "insert into `users` (`email`, `password_hash`) values (?, ?)",
    [SECRET_EMAIL, SECRET_HASH],
    cause,
  );
  assert.match(err.message, /leak-check@example\.com/, "전제: Drizzle 메시지에는 값이 들어 있다");
  const out = describeUnexpectedError(err);
  assert.doesNotMatch(out, /leak-check@example\.com/);
  assert.doesNotMatch(out, /abcdefghijklmnop/);
  assert.match(out, /code=ER_DATA_TOO_LONG/);
  assert.match(out, /errno=1406/);
  assert.match(out, /query: insert into `users` \(`email`, `password_hash`\) values \(\?, \?\)/);
});

test("R2 실제 DB 오류 (orbit_test, SELECT만): 넘긴 값이 로그에 남지 않는다", async () => {
  assert.equal(DB_NAME, "orbit_test");
  let caught;
  try {
    await db.execute(sql`SELECT * FROM no_such_table_for_log_test WHERE email = ${SECRET_EMAIL}`);
  } catch (e) {
    caught = e;
  }
  assert.ok(caught, "DB 오류가 나야 한다");
  assert.match(String(caught.message), /leak-check@example\.com/, "전제: 원래 오류 메시지에는 값이 들어 있다");
  const out = describeUnexpectedError(caught);
  assert.doesNotMatch(out, /leak-check@example\.com/);
  assert.match(out, /\(DB\)/);
  assert.match(out, /code=ER_NO_SUCH_TABLE/);
});

test("R2 DB가 아닌 오류: 이름과 메시지, 호출 위치를 남긴다", () => {
  const out = describeUnexpectedError(new TypeError("Cannot read properties of undefined"));
  assert.match(out, /^TypeError: Cannot read properties of undefined/);
  assert.match(out, /\n {0}at /);
});

test("R2 객체가 아닌 값을 던져도 로그 문구를 만든다", () => {
  assert.equal(describeUnexpectedError("boom"), "Unexpected error: string");
  assert.equal(describeUnexpectedError(null), "Unexpected error: object");
});
