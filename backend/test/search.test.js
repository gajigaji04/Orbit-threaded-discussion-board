// 검색 테스트 (검색 정책, 2026-12-05 승인)
// - GET /api/posts?q= : 제목 또는 본문에 검색어가 들어간 글 (삭제된 글 제외). 닉네임은 검색하지 않는다
// - 검색어는 앞뒤 공백을 뺀 뒤 2자 이상 100자 이하. 아니면 400 INVALID_QUERY
// - %, _, \ 는 와일드카드가 아니라 글자로 찾는다. SQL 문자열은 바인딩으로만 넘긴다
// - 페이지네이션과 X-Total-Count는 검색 결과 기준이다. 정렬(sort)과 작성자(authorId)와 함께 쓸 수 있다
// - 테스트 DB는 orbit_test만 사용한다. 데이터는 지우지 않고 sr 접두어로 구분하며 끝에 정리한다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5090;
const BASE = `http://localhost:${PORT}/api`;
const PREFIX = `sr${Date.now() % 1000000}_`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { pool, DB_NAME } = require("../src/config/db");

const PASSWORD = "member-pass-123456";
let server;
let serverLog = "";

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

async function makePost(member, title, content = "본문") {
  const r = await call("POST", "/posts", { title, content }, member.session);
  if (r.status !== 201) throw new Error(`글 작성 실패 ${r.status}`);
  return r.body;
}

async function dbOne(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows[0];
}

let author;
let other;

before(async () => {
  if (DB_NAME !== "orbit_test") throw new Error(`테스트 DB는 orbit_test만 허용 (현재 ${DB_NAME})`);
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "backend/drizzle") });
  // 비회원 글을 여러 번 만들므로 도배 한도를 올려 둔다
  await startServer({ GUEST_WRITE_LIMIT_MAX: "1000" });
  author = await makeMember("author");
  other = await makeMember("other");
});

after(async () => {
  await pool.query(
    "DELETE FROM post_likes WHERE post_id IN (SELECT id FROM posts WHERE title LIKE ? OR guest_nickname LIKE ?)",
    [`${PREFIX}%`, `${PREFIX}%`],
  );
  await pool.query("DELETE FROM posts WHERE title LIKE ? OR guest_nickname LIKE ?", [`${PREFIX}%`, `${PREFIX}%`]);
  await pool.query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username LIKE ?)", [
    `${PREFIX}%`,
  ]);
  await pool.query("DELETE FROM users WHERE username LIKE ?", [`${PREFIX}%`]);
  if (server) server.kill();
  await pool.end();
});

// ---------- 검색어 검증 ----------

test("검색어가 1자이거나 공백뿐이면 400 INVALID_QUERY", async () => {
  for (const q of ["a", "%20", "%20%20%20"]) {
    const r = await call("GET", `/posts?q=${q}`);
    assert.equal(r.status, 400, `q=${q}`);
    assert.equal(r.body.code, "INVALID_QUERY");
  }
});

test("검색어가 101자 이상이거나 여러 개면 400 INVALID_QUERY", async () => {
  const long = await call("GET", `/posts?q=${"가".repeat(101)}`);
  assert.equal(long.status, 400);
  assert.equal(long.body.code, "INVALID_QUERY");
  const many = await call("GET", "/posts?q=aa&q=bb");
  assert.equal(many.status, 400);
  assert.equal(many.body.code, "INVALID_QUERY");
});

// ---------- 찾기 ----------

test("제목 또는 본문에 검색어가 들어간 글을 찾는다", async () => {
  const byTitle = await makePost(author, `${PREFIX}제목검색 A`, "아무 내용");
  const byContent = await makePost(author, `${PREFIX}다른 제목`, `본문에 ${PREFIX}본문검색 있음`);
  const t = await call("GET", `/posts?q=${encodeURIComponent(`${PREFIX}제목검색`)}`);
  assert.equal(t.status, 200);
  assert.deepEqual(
    t.body.map((p) => p.id),
    [byTitle.id],
  );
  const c = await call("GET", `/posts?q=${encodeURIComponent(`${PREFIX}본문검색`)}`);
  assert.deepEqual(
    c.body.map((p) => p.id),
    [byContent.id],
  );
});

test("찾지 못하면 빈 목록과 전체 건수 0을 돌려준다", async () => {
  const r = await call("GET", `/posts?q=${encodeURIComponent(`${PREFIX}없는검색어`)}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, []);
  assert.equal(r.headers.get("X-Total-Count"), "0");
});

test("%는 와일드카드가 아니라 글자다 (10%는 100을 찾지 않는다)", async () => {
  const hit = await makePost(author, `${PREFIX}할인10% A`, "본문");
  const miss = await makePost(author, `${PREFIX}할인100 B`, "본문");
  const r = await call("GET", `/posts?q=${encodeURIComponent(`${PREFIX}할인10%`)}`);
  assert.equal(r.status, 200);
  const ids = r.body.map((p) => p.id);
  assert.ok(ids.includes(hit.id));
  assert.equal(ids.includes(miss.id), false);
});

test("_는 한 글자 와일드카드가 아니다 (a_b는 axb를 찾지 않는다)", async () => {
  const hit = await makePost(author, `${PREFIX}a_b 이름`, "본문");
  const miss = await makePost(author, `${PREFIX}axb 이름`, "본문");
  const r = await call("GET", `/posts?q=${encodeURIComponent(`${PREFIX}a_b`)}`);
  const ids = r.body.map((p) => p.id);
  assert.ok(ids.includes(hit.id));
  assert.equal(ids.includes(miss.id), false);
});

test("백슬래시는 글자로 찾고, 백슬래시가 있어도 오류 없이 검색한다", async () => {
  const hit = await makePost(author, `${PREFIX}경로 C`, `${PREFIX}\\temp 위치`);
  const found = await call("GET", `/posts?q=${encodeURIComponent(`${PREFIX}\\temp`)}`);
  assert.equal(found.status, 200);
  assert.ok(found.body.map((p) => p.id).includes(hit.id));
  const edge = await call("GET", `/posts?q=${encodeURIComponent(`${PREFIX}\\`)}`);
  assert.equal(edge.status, 200);
});

test("SQL 문법처럼 보이는 검색어도 글자로만 취급한다 (주입되지 않는다)", async () => {
  await makePost(author, `${PREFIX}주입 확인`, "본문");
  const r = await call("GET", `/posts?q=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, []);
});

test("삭제된 글은 검색되지 않는다", async () => {
  const doomed = await makePost(author, `${PREFIX}삭제검색`, "본문");
  const del = await call("DELETE", `/posts/${doomed.id}`, undefined, author.session);
  assert.equal(del.status, 200);
  const r = await call("GET", `/posts?q=${encodeURIComponent(`${PREFIX}삭제검색`)}`);
  assert.deepEqual(r.body, []);
});

test("검색 결과의 전체 건수와 페이지네이션은 검색 결과 기준이다", async () => {
  const term = `${PREFIX}페이지검색`;
  for (let i = 0; i < 3; i += 1) await makePost(author, `${term} ${i}`, "본문");
  const first = await call("GET", `/posts?q=${encodeURIComponent(term)}&limit=2&page=1`);
  assert.equal(first.body.length, 2);
  assert.equal(first.headers.get("X-Total-Count"), "3");
  const second = await call("GET", `/posts?q=${encodeURIComponent(term)}&limit=2&page=2`);
  assert.equal(second.body.length, 1);
  assert.equal(second.headers.get("X-Total-Count"), "3");
});

test("비회원 글도 검색되고, 응답에는 비밀번호와 IP 값이 없다", async () => {
  const term = `${PREFIX}비회원검색`;
  const guest = await call("POST", "/posts", { title: `${term} 글`, content: "본문", password: "guest-pass-1" });
  assert.equal(guest.status, 201);
  const r = await call("GET", `/posts?q=${encodeURIComponent(term)}`);
  assert.equal(r.body.length, 1);
  assert.equal(r.body[0].authorStatus, "GUEST");
  for (const forbidden of ["password", "passwordHash", "guestPasswordHash", "guestIpHmac", "email"]) {
    assert.equal(r.text.includes(forbidden), false, `응답에 ${forbidden} 없어야 함`);
  }
});

test("닉네임은 검색하지 않는다 (제목과 본문만)", async () => {
  const nick = `${PREFIX}닉네임검색`;
  await call("POST", "/posts", { title: `${PREFIX}닉 글`, content: "본문", password: "guest-pass-1", nickname: nick });
  const r = await call("GET", `/posts?q=${encodeURIComponent(nick)}`);
  assert.deepEqual(r.body, []);
});

// ---------- 다른 조건과 함께 ----------

test("검색은 작성자 필터, 인기순과 함께 쓸 수 있다", async () => {
  const term = `${PREFIX}조합검색`;
  const low = await makePost(other, `${term} 낮음`, "본문");
  const high = await makePost(other, `${term} 높음`, "본문");
  await call("POST", `/posts/${high.id}/like`, undefined, author.session);
  const r = await call("GET", `/posts?q=${encodeURIComponent(term)}&sort=popular&authorId=${other.id}`);
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.body.map((p) => p.id),
    [high.id, low.id],
  );
  assert.equal(r.body[0].likeCount, 1);
});

test("검색 결과에도 좋아요 수와 likedByMe가 붙는다 (로그인 회원에게만 likedByMe)", async () => {
  const term = `${PREFIX}좋아요검색`;
  const p = await makePost(author, `${term}`, "본문");
  await call("POST", `/posts/${p.id}/like`, undefined, other.session);
  const anon = await call("GET", `/posts?q=${encodeURIComponent(term)}`);
  assert.equal(anon.body[0].likeCount, 1);
  assert.equal("likedByMe" in anon.body[0], false);
  const mine = await call("GET", `/posts?q=${encodeURIComponent(term)}`, undefined, other.session);
  assert.equal(mine.body[0].likedByMe, true);
});

test("검색어 q가 없으면 기존 목록과 같다", async () => {
  const r = await call("GET", `/posts?limit=5`);
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.body));
  const row = await dbOne("SELECT COUNT(*) n FROM posts WHERE deleted_at IS NULL");
  assert.equal(r.headers.get("X-Total-Count"), String(row.n));
});
