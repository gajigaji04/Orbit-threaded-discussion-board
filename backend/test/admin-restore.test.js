// 관리자 게시글·댓글 복구 테스트 (Q2·Q4 확정 2026-12-19: 관리자만, 삭제 후 30일 이내, 사유 필수).
// - 테스트 DB는 orbit_test만 사용한다. 다른 DB를 쓰려 하면 중단한다.
// - 데이터는 지우지 않는다. 실행마다 다른 접두어로 새 회원을 만든다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5096;
const BASE = `http://localhost:${PORT}/api`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님). 서버 기동과 env 검증에 필요하다
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "member-pass-123456";
const PREFIX = `rs${Date.now() % 1000000}_`;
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

async function createPost(session, title) {
  const r = await req("POST", "/posts", { title, content: `${title} 본문` }, session);
  assert.equal(r.status, 201);
  return r.body;
}

// 삭제 시각을 과거로 옮긴다 (orbit_test 테스트 데이터만)
async function ageDeleted(table, id, days) {
  await pool.query(`UPDATE ${table} SET deleted_at = NOW() - INTERVAL ? DAY WHERE id = ?`, [days, id]);
}

test("게시글 복구: 관리자만, 사유 필수, deleted_at 해제, POST_RESTORE 로그, 목록의 restorable", async () => {
  const boss = await admin("boss");
  const writer = await member("writer");
  const post = await createPost(writer.session, `${PREFIX}복구 글`);

  // 삭제 전 복구 시도 409 NOT_DELETED
  const early = await req("POST", `/admin/posts/${post.id}/restore`, { reason: "복구" }, boss.session);
  assert.equal(early.status, 409);
  assert.equal(early.body.code, "NOT_DELETED");

  assert.equal((await req("POST", `/admin/posts/${post.id}/delete`, { reason: "삭제" }, writer.session)).status, 403);
  assert.equal((await req("POST", `/admin/posts/${post.id}/delete`, { reason: "삭제" }, boss.session)).status, 200);

  const listed = await req("GET", `/admin/posts?status=DELETED&q=${PREFIX}복구`, undefined, boss.session);
  assert.equal(listed.body.items.find((p) => p.id === post.id).restorable, true);

  // 일반 회원·비로그인은 복구할 수 없다
  const byMember = await req("POST", `/admin/posts/${post.id}/restore`, { reason: "내 글" }, writer.session);
  assert.equal(byMember.status, 403);
  assert.equal(byMember.body.code, "FORBIDDEN_ROLE");
  assert.equal((await req("POST", `/admin/posts/${post.id}/restore`, { reason: "x" })).status, 401);

  const noReason = await req("POST", `/admin/posts/${post.id}/restore`, {}, boss.session);
  assert.equal(noReason.status, 400);
  assert.equal(noReason.body.error, "reason is required");

  const ok = await req("POST", `/admin/posts/${post.id}/restore`, { reason: "오삭제 복구" }, boss.session);
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { id: post.id, isDeleted: false });
  assert.equal((await dbOne("SELECT deleted_at FROM posts WHERE id = ?", [post.id])).deleted_at, null);
  assert.equal(await countLogs("POST_RESTORE", post.id, "USER"), 1);
  const log = await dbOne(
    "SELECT reason, admin_user_id FROM admin_action_logs WHERE action = 'POST_RESTORE' AND target_id = ?",
    [post.id],
  );
  assert.equal(log.reason, "오삭제 복구");
  assert.equal(log.admin_user_id, boss.id);

  const pub = await req("GET", `/posts/${post.id}`);
  assert.notEqual(pub.body.isDeleted, true, "공개 조회에서 다시 보인다");
  assert.equal(pub.body.title, `${PREFIX}복구 글`);
  const active = await req("GET", `/admin/posts?status=ACTIVE&q=${PREFIX}복구`, undefined, boss.session);
  assert.equal(active.body.items.find((p) => p.id === post.id).restorable, false);

  const again = await req("POST", `/admin/posts/${post.id}/restore`, { reason: "중복" }, boss.session);
  assert.equal(again.body.code, "NOT_DELETED");
  assert.equal((await req("POST", "/admin/posts/999999999/restore", { reason: "없음" }, boss.session)).status, 404);
});

test("복구 기한: 삭제 후 30일 이내만 가능, 지나면 409 RESTORE_EXPIRED (로그 없음)", async () => {
  const boss = await admin("term_boss");
  const writer = await member("term_writer");
  const inside = await createPost(writer.session, `${PREFIX}기한 안`);
  const outside = await createPost(writer.session, `${PREFIX}기한 밖`);
  for (const p of [inside, outside]) {
    assert.equal((await req("POST", `/admin/posts/${p.id}/delete`, { reason: "삭제" }, boss.session)).status, 200);
  }
  await ageDeleted("posts", inside.id, 29);
  await ageDeleted("posts", outside.id, 31);

  const list = await req("GET", `/admin/posts?status=DELETED&q=${PREFIX}기한`, undefined, boss.session);
  assert.equal(list.body.items.find((p) => p.id === inside.id).restorable, true);
  assert.equal(list.body.items.find((p) => p.id === outside.id).restorable, false);

  const expired = await req("POST", `/admin/posts/${outside.id}/restore`, { reason: "늦은 복구" }, boss.session);
  assert.equal(expired.status, 409);
  assert.equal(expired.body.code, "RESTORE_EXPIRED");
  assert.notEqual((await dbOne("SELECT deleted_at FROM posts WHERE id = ?", [outside.id])).deleted_at, null);
  assert.equal(await countLogs("POST_RESTORE", outside.id, "USER"), 0);

  assert.equal((await req("POST", `/admin/posts/${inside.id}/restore`, { reason: "복구" }, boss.session)).status, 200);
});

test("댓글 복구: 글이 삭제돼 있으면 409 POST_DELETED, 글 복구 후 가능, COMMENT_RESTORE 로그, 기한 경과 409", async () => {
  const boss = await admin("cmt_boss");
  const writer = await member("cmt_writer");
  const post = await createPost(writer.session, `${PREFIX}댓글 복구 글`);
  const c = await req("POST", "/comments", { postId: post.id, content: "복구될 댓글" }, writer.session);
  const old = await req("POST", "/comments", { postId: post.id, content: "오래된 댓글" }, writer.session);
  assert.equal(c.status, 201);
  for (const id of [c.body.id, old.body.id]) {
    assert.equal((await req("POST", `/admin/comments/${id}/delete`, { reason: "삭제" }, boss.session)).status, 200);
  }
  assert.equal((await req("POST", `/admin/posts/${post.id}/delete`, { reason: "글 삭제" }, boss.session)).status, 200);

  const byMember = await req("POST", `/admin/comments/${c.body.id}/restore`, { reason: "x" }, writer.session);
  assert.equal(byMember.status, 403);

  const blocked = await req("POST", `/admin/comments/${c.body.id}/restore`, { reason: "복구" }, boss.session);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, "POST_DELETED");

  assert.equal((await req("POST", `/admin/posts/${post.id}/restore`, { reason: "글 복구" }, boss.session)).status, 200);
  const ok = await req("POST", `/admin/comments/${c.body.id}/restore`, { reason: "댓글 복구" }, boss.session);
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { id: c.body.id, isDeleted: false });
  assert.equal(await countLogs("COMMENT_RESTORE", c.body.id, "USER"), 1);
  const list = await req("GET", `/admin/comments?postId=${post.id}&status=ACTIVE`, undefined, boss.session);
  assert.ok(list.body.items.some((x) => x.id === c.body.id && x.restorable === false));

  await ageDeleted("comments", old.body.id, 31);
  const expired = await req("POST", `/admin/comments/${old.body.id}/restore`, { reason: "늦음" }, boss.session);
  assert.equal(expired.body.code, "RESTORE_EXPIRED");
  const notDeleted = await req("POST", `/admin/comments/${c.body.id}/restore`, { reason: "중복" }, boss.session);
  assert.equal(notDeleted.body.code, "NOT_DELETED");
});

test("비회원 글 복구: 닉네임으로 다시 표시되고, 지워진 비밀번호는 되살리지 않는다", async () => {
  const boss = await admin("guest_boss");
  const created = await req("POST", "/posts", {
    title: `${PREFIX}비회원 복구`,
    content: "본문",
    password: "guest-pass-1",
    nickname: "손님",
  });
  assert.equal(created.status, 201);
  const id = created.body.id;
  assert.equal((await req("POST", `/admin/posts/${id}/delete`, { reason: "광고" }, boss.session)).status, 200);
  assert.equal((await req("GET", `/posts/${id}`)).body.authorStatus, "GUEST_DELETED");

  assert.equal((await req("POST", `/admin/posts/${id}/restore`, { reason: "오삭제" }, boss.session)).status, 200);
  const pub = await req("GET", `/posts/${id}`);
  assert.equal(pub.body.authorStatus, "GUEST");
  assert.equal(pub.body.guestNickname, "손님");
  const row = await dbOne("SELECT guest_password_hash, guest_ip_hmac, guest_ip_masked FROM posts WHERE id = ?", [id]);
  assert.deepEqual(row, { guest_password_hash: null, guest_ip_hmac: null, guest_ip_masked: null });

  // 비밀번호 해시가 없으므로 작성자 비밀번호로는 수정할 수 없고, 관리자도 일반 API로는 바꿀 수 없다 (2026-12-19 결정)
  const edit = await req("PUT", `/posts/${id}`, { title: "수정", content: "수정", password: "guest-pass-1" });
  assert.equal(edit.status, 403);
  assert.equal(edit.body.code, "GUEST_CONTENT_LOCKED");
  const adminEdit = await req("PUT", `/posts/${id}`, { title: "관리자 수정", content: "수정" }, boss.session);
  assert.equal(adminEdit.status, 403);
  assert.equal(adminEdit.body.code, "GUEST_CONTENT_LOCKED");
  const adminDelete = await req("DELETE", `/posts/${id}`, undefined, boss.session);
  assert.equal(adminDelete.body.code, "GUEST_CONTENT_LOCKED");
  assert.equal((await dbOne("SELECT title, deleted_at FROM posts WHERE id = ?", [id])).deleted_at, null);
  // 관리자 콘텐츠 화면 경로로는 삭제할 수 있다
  assert.equal((await req("POST", `/admin/posts/${id}/delete`, { reason: "재삭제" }, boss.session)).status, 200);
});

test("비회원 댓글 복구 후에도 일반 API 수정·삭제는 403 GUEST_CONTENT_LOCKED", async () => {
  const boss = await admin("gc_boss");
  const writer = await member("gc_writer");
  const post = await createPost(writer.session, `${PREFIX}비회원 댓글 글`);
  const c = await req("POST", "/comments", {
    postId: post.id,
    content: "손님 댓글",
    password: "guest-pass-1",
    nickname: "손님",
  });
  assert.equal(c.status, 201);
  assert.equal(
    (await req("POST", `/admin/comments/${c.body.id}/delete`, { reason: "삭제" }, boss.session)).status,
    200,
  );
  assert.equal(
    (await req("POST", `/admin/comments/${c.body.id}/restore`, { reason: "복구" }, boss.session)).status,
    200,
  );
  const edit = await req("PUT", `/comments/${c.body.id}`, { content: "수정", password: "guest-pass-1" });
  assert.equal(edit.body.code, "GUEST_CONTENT_LOCKED");
  const adminDelete = await req("DELETE", `/comments/${c.body.id}`, undefined, boss.session);
  assert.equal(adminDelete.status, 403);
  assert.equal(adminDelete.body.code, "GUEST_CONTENT_LOCKED");
});
