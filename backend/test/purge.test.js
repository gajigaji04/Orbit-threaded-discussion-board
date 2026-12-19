// 보관 기간 정리(purge) 테스트 (Q2 확정 2026-12-19: 30일). services/purge.ts를 직접 호출한다.
// - 테스트 DB는 orbit_test만 사용한다. 다른 DB를 쓰려 하면 중단한다.
// - purge는 orbit_test 전체에서 30일이 지난 대상을 지운다. 검증은 이 테스트가 만든 행만 본다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

process.env.DB_NAME = "orbit_test";
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(__dirname, "../..", ".env") });
const { pool, DB_NAME } = require("../src/config/db");
const purge = require("../src/services/purge");

const PREFIX = `pg${Date.now() % 1000000}_`;
let userId;

async function exec(sql, params = []) {
  const [r] = await pool.query(sql, params);
  return r;
}
const exists = async (table, id) => (await exec(`SELECT id FROM ${table} WHERE id = ?`, [id])).length === 1;

// days: 삭제된 지 며칠인지 (null이면 삭제 안 됨)
async function post(title, days) {
  const r = await exec(
    "INSERT INTO posts (title, content, user_id, deleted_at) VALUES (?, '본문', ?, IF(? IS NULL, NULL, NOW() - INTERVAL ? DAY))",
    [`${PREFIX}${title}`, userId, days, days],
  );
  return r.insertId;
}
async function comment(postId, days, parentId = null) {
  const r = await exec(
    "INSERT INTO comments (post_id, content, user_id, parent_id, deleted_at) VALUES (?, '댓글 본문', ?, ?, IF(? IS NULL, NULL, NOW() - INTERVAL ? DAY))",
    [postId, userId, parentId, days, days],
  );
  return r.insertId;
}

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  const r = await exec("INSERT INTO users (username, email, password_hash, nickname) VALUES (?, ?, 'x', ?)", [
    `${PREFIX}u`,
    `${PREFIX}u@example.com`,
    `${PREFIX}u`,
  ]);
  userId = r.insertId;
});

after(() => pool.end());

test("게시글: 삭제 후 30일 지난 글만 물리 삭제, 댓글·좋아요·알림 CASCADE. 29일·삭제 안 된 글은 남는다", async () => {
  const old = await post("old", 31);
  const recent = await post("recent", 29);
  const live = await post("live", null);
  const oldComment = await comment(old, null);
  await exec("INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)", [old, userId]);

  const before = await purge.countPurgeable();
  assert.ok(before.posts >= 1);
  assert.equal(await exists("posts", old), true, "dry-run은 바꾸지 않는다");

  await purge.purgeExpired();
  assert.equal(await exists("posts", old), false);
  assert.equal(await exists("comments", oldComment), false, "CASCADE");
  assert.equal((await exec("SELECT COUNT(*) n FROM post_likes WHERE post_id = ?", [old]))[0].n, 0);
  assert.equal(await exists("posts", recent), true);
  assert.equal(await exists("posts", live), true);
});

test("댓글: 30일 지난 삭제 댓글은 지우고, 남는 답글이 있는 부모는 행을 남기고 본문만 비운다", async () => {
  const p = await post("thread", null);
  const leaf = await comment(p, 31);
  const recentDeleted = await comment(p, 10);
  const parentWithLiveReply = await comment(p, 31);
  const liveReply = await comment(p, null, parentWithLiveReply);
  const parentWithOldReply = await comment(p, 31);
  const oldReply = await comment(p, 31, parentWithOldReply);

  const counted = await purge.countPurgeable();
  assert.ok(counted.commentsBlanked >= 1);

  await purge.purgeExpired();
  assert.equal(await exists("comments", leaf), false);
  assert.equal(await exists("comments", recentDeleted), true, "30일 안 된 삭제 댓글은 남는다");
  assert.equal(await exists("comments", parentWithLiveReply), true, "살아 있는 답글을 지키려고 행은 남긴다");
  const [parentRow] = await exec("SELECT content, deleted_at FROM comments WHERE id = ?", [parentWithLiveReply]);
  assert.equal(parentRow.content, "");
  assert.notEqual(parentRow.deleted_at, null);
  assert.equal(await exists("comments", liveReply), true, "살아 있는 답글은 그대로");
  assert.equal(await exists("comments", parentWithOldReply), false, "답글도 모두 기한이 지났으면 함께 지운다");
  assert.equal(await exists("comments", oldReply), false);

  // 두 번째 실행은 같은 행을 다시 바꾸지 않는다
  const again = await purge.purgeExpired();
  const [stillThere] = await exec("SELECT content FROM comments WHERE id = ?", [parentWithLiveReply]);
  assert.equal(stillThere.content, "");
  assert.equal(typeof again.commentsBlanked, "number");
});

test("세션: 만료 후 30일 지난 행만, 알림: 읽은 지 30일 지난 행만 지운다. 관리자 로그·신고는 건드리지 않는다", async () => {
  const h = (n) => `${PREFIX}${n}`.padEnd(64, "0");
  await exec(
    "INSERT INTO sessions (token_hash, user_id, token_version, csrf_token, expires_at) VALUES (?, ?, 0, ?, NOW() - INTERVAL 31 DAY), (?, ?, 0, ?, NOW() - INTERVAL 1 DAY)",
    [h("s_old"), userId, h("c1"), h("s_new"), userId, h("c2")],
  );
  const p = await post("noti", null);
  const c = await comment(p, null);
  const n1 = (
    await exec(
      "INSERT INTO notifications (user_id, type, post_id, comment_id, read_at) VALUES (?, 'COMMENT_ON_POST', ?, ?, NOW() - INTERVAL 31 DAY)",
      [userId, p, c],
    )
  ).insertId;
  const n2 = (
    await exec(
      "INSERT INTO notifications (user_id, type, post_id, comment_id, read_at) VALUES (?, 'COMMENT_ON_POST', ?, ?, NOW() - INTERVAL 5 DAY)",
      [userId, p, c],
    )
  ).insertId;
  const n3 = (
    await exec(
      "INSERT INTO notifications (user_id, type, post_id, comment_id, created_at) VALUES (?, 'COMMENT_ON_POST', ?, ?, NOW() - INTERVAL 60 DAY)",
      [userId, p, c],
    )
  ).insertId;
  const logsBefore = (await exec("SELECT COUNT(*) n FROM admin_action_logs"))[0].n;
  const reportsBefore = (await exec("SELECT COUNT(*) n FROM reports"))[0].n;

  await purge.purgeExpired();
  const sessionsLeft = (await exec("SELECT token_hash FROM sessions WHERE user_id = ?", [userId])).map(
    (r) => r.token_hash,
  );
  assert.deepEqual(sessionsLeft, [h("s_new")]);
  assert.equal(await exists("notifications", n1), false);
  assert.equal(await exists("notifications", n2), true);
  assert.equal(await exists("notifications", n3), true, "읽지 않은 알림은 오래돼도 남긴다");
  assert.equal((await exec("SELECT COUNT(*) n FROM admin_action_logs"))[0].n, logsBefore);
  assert.equal((await exec("SELECT COUNT(*) n FROM reports"))[0].n, reportsBefore);
});
