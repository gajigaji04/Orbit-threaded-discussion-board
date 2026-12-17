// 상태 확인 테스트 (GET /health, GET /ready, 호환용 GET /health/api)
// - 단위 테스트: 주입한 조회 함수로 스키마 누락, DB 장애, 제한 시간, 복구를 확인한다 (DB를 바꾸지 않는다).
// - HTTP 테스트: 서버를 띄우고, 중간에 끊을 수 있는 TCP 프록시로 DB 연결 장애와 복구를 재현한다.
//   테이블과 데이터는 건드리지 않는다. 테스트 DB는 orbit_test만 쓴다.
// - 실행: npm run test:server
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const BACKEND = path.join(__dirname, "..");
const PORT = 5091;
const PORT_DOWN = 5092;
const BASE = `http://localhost:${PORT}`;

process.env.DB_NAME = "orbit_test";
// 테스트 전용 HMAC 키 (실제 키가 아님)
process.env.IDENTIFIER_HMAC_KEY ||= "test-only-identifier-hmac-key-0000000000";
require("dotenv").config({ path: path.join(ROOT, ".env") });

const hs = require("../src/services/healthService");

// ───────── 단위 테스트 (DB 없이) ─────────

function fullRows(required) {
  const rows = [];
  for (const [table, columns] of required) {
    for (const column of columns) rows.push({ t: table, c: column });
  }
  return rows;
}

test("필수 스키마는 schema.ts의 11개 테이블을 모두 포함하고 posts.board_id, post_likes, reports, notifications를 포함한다", () => {
  const required = hs.requiredSchema();
  // 2026-12-17: reports(0012), notifications(0014) 추가
  assert.equal(required.size, 11);
  assert.ok(required.get("posts").includes("board_id"));
  assert.ok(required.has("post_likes"));
  assert.ok(required.has("reports"));
  assert.ok(required.has("notifications"));
  assert.ok(required.has("users"));
});

test("findMissing: 테이블 누락과 컬럼 누락을 구분해 알려준다", () => {
  const required = new Map([
    ["posts", ["id", "board_id"]],
    ["post_likes", ["post_id"]],
  ]);
  assert.deepEqual(hs.findMissing(required, [{ t: "posts", c: "id" }, { t: "posts", c: "board_id" }, { t: "post_likes", c: "post_id" }]), []);
  assert.deepEqual(hs.findMissing(required, [{ t: "posts", c: "id" }, { t: "post_likes", c: "post_id" }]), ["posts.board_id"]);
  assert.deepEqual(hs.findMissing(required, [{ t: "posts", c: "id" }, { t: "posts", c: "board_id" }]), ["post_likes"]);
});

test("checkReady 정상: 200 대응 상태 ok, 응답 키는 외부 공개 항목만", async () => {
  const required = hs.requiredSchema();
  const rows = fullRows(required);
  const { result, notes } = await hs.checkReady({
    required,
    query: async (sql) => (sql === "SELECT 1" ? [] : rows),
  });
  assert.equal(result.status, "ok");
  assert.deepEqual(result.checks, { database: "ok", schema: "ok" });
  assert.deepEqual(Object.keys(result).sort(), ["checkedAt", "checks", "dbLatencyMs", "status"]);
  assert.deepEqual(notes, []);
});

test("checkReady DB 연결 실패: unavailable, 스키마는 건너뜀, 응답에 원문 오류와 접속 정보가 없다", async () => {
  const err = Object.assign(new Error("connect ECONNREFUSED 10.9.8.7:3306 for user root"), { code: "ECONNREFUSED" });
  const { result, notes } = await hs.checkReady({
    query: async () => {
      throw err;
    },
  });
  assert.equal(result.status, "unavailable");
  assert.deepEqual(result.checks, { database: "unreachable", schema: "skipped" });
  const body = JSON.stringify(result);
  for (const secret of ["10.9.8.7", "3306", "root", "ECONNREFUSED", "connect"]) {
    assert.ok(!body.includes(secret), `응답에 ${secret} 없음`);
  }
  assert.ok(notes.some((note) => note.includes("ECONNREFUSED")), "로그에는 오류 코드가 남는다");
});

test("checkReady 응답 지연: 제한 시간 안에 timeout으로 판정한다", async () => {
  const started = Date.now();
  const { result } = await hs.checkReady({
    timeoutMs: 50,
    query: () => new Promise(() => {}),
  });
  assert.equal(result.checks.database, "timeout");
  assert.equal(result.status, "unavailable");
  assert.ok(Date.now() - started < 1000, "무한 대기하지 않는다");
});

test("checkReady 필수 테이블 누락: schema missing, 응답에 테이블 이름이 없다 (로그에만 남김)", async () => {
  const required = hs.requiredSchema();
  const rows = fullRows(required).filter((row) => row.t !== "post_likes");
  const { result, notes } = await hs.checkReady({
    required,
    query: async (sql) => (sql === "SELECT 1" ? [] : rows),
  });
  assert.equal(result.status, "unavailable");
  assert.deepEqual(result.checks, { database: "ok", schema: "missing" });
  assert.ok(!JSON.stringify(result).includes("post_likes"));
  assert.ok(notes.some((note) => note.includes("post_likes")));
});

test("checkReady 필수 컬럼 누락: posts.board_id가 없으면 503 상태", async () => {
  const required = hs.requiredSchema();
  const rows = fullRows(required).filter((row) => !(row.t === "posts" && row.c === "board_id"));
  const { result, notes } = await hs.checkReady({
    required,
    query: async (sql) => (sql === "SELECT 1" ? [] : rows),
  });
  assert.equal(result.status, "unavailable");
  assert.equal(result.checks.schema, "missing");
  assert.ok(notes.some((note) => note.includes("posts.board_id")));
});

test("checkReady DB 복구: 실패하던 뒤 연결이 살아나면 다시 ok가 된다 (재시도 루프 없이 요청마다 확인)", async () => {
  const required = hs.requiredSchema();
  const rows = fullRows(required);
  let up = false;
  const query = async (sql) => {
    if (!up) throw Object.assign(new Error("down"), { code: "ECONNREFUSED" });
    return sql === "SELECT 1" ? [] : rows;
  };
  assert.equal((await hs.checkReady({ query, required })).result.status, "unavailable");
  up = true;
  assert.equal((await hs.checkReady({ query, required })).result.status, "ok");
});

test("checkHealth는 DB와 무관하게 ok이고 공개 항목만 준다", () => {
  const result = hs.checkHealth();
  assert.equal(result.status, "ok");
  assert.deepEqual(Object.keys(result).sort(), ["checkedAt", "status", "uptimeSec"]);
});

// ───────── HTTP 테스트 (서버 기동) ─────────

const realDbHost = process.env.DB_HOST || "127.0.0.1";
const realDbPort = Number(process.env.DB_PORT || 3306);
const SECRETS = [process.env.DB_USER, process.env.DB_PASSWORD, process.env.IDENTIFIER_HMAC_KEY, "orbit_test", "SELECT", "information_schema", "ECONNREFUSED", "Access denied"]
  .filter((value) => typeof value === "string" && value.length >= 4);

function assertNoSecrets(text) {
  for (const secret of SECRETS) {
    assert.ok(!text.includes(secret), "응답에 민감 정보가 없어야 한다");
  }
}

// DB 연결을 중간에 끊을 수 있는 TCP 프록시. setUp(false)는 열린 연결도 끊고 새 연결을 거부한다
function makeProxy() {
  const sockets = new Set();
  let up = true;
  const server = net.createServer((client) => {
    if (!up) {
      client.destroy();
      return;
    }
    const upstream = net.connect(realDbPort, realDbHost);
    sockets.add(client);
    sockets.add(upstream);
    const close = () => {
      client.destroy();
      upstream.destroy();
      sockets.delete(client);
      sockets.delete(upstream);
    };
    client.on("error", close);
    upstream.on("error", close);
    client.on("close", close);
    upstream.on("close", close);
    client.pipe(upstream);
    upstream.pipe(client);
  });
  return {
    listen: () =>
      new Promise((resolve) => {
        server.listen(0, "127.0.0.1", () => resolve(server.address().port));
      }),
    setUp(value) {
      up = value;
      if (!value) for (const socket of sockets) socket.destroy();
    },
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

function startServer({ port, dbPort, extraEnv = {} }) {
  return new Promise((resolve, reject) => {
    let log = "";
    const proc = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
      cwd: BACKEND,
      env: {
        ...process.env,
        PORT: String(port),
        DB_NAME: "orbit_test",
        DB_HOST: realDbHost,
        DB_PORT: String(dbPort),
        NODE_ENV: "production",
        ...extraEnv,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const timer = setTimeout(() => reject(new Error(`서버 기동 시간 초과: ${log}`)), 30000);
    const onData = (chunk) => {
      log += chunk;
      if (log.includes("Server is running")) {
        clearTimeout(timer);
        resolve({ proc, log: () => log });
      }
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", (chunk) => (log += chunk));
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`서버 종료 (code ${code}): ${log}`));
    });
  });
}

async function get(url) {
  const res = await fetch(url);
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, headers: res.headers, body, text };
}

async function waitFor(check, timeoutMs, label) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    last = await check();
    if (last) return last;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`${label} 시간 초과 (마지막 결과: ${JSON.stringify(last)})`);
}

let proxy;
let server;
let proxyPort;

before(async () => {
  if (process.env.DB_NAME && process.env.DB_NAME !== "orbit_test") {
    throw new Error("테스트 DB는 orbit_test만 허용");
  }
  // 마이그레이션은 orbit_test에만 적용한다 (다른 테스트와 같은 방식)
  const { migrate } = require("drizzle-orm/mysql2/migrator");
  const { db } = require("../src/db/client");
  await migrate(db, { migrationsFolder: path.join(ROOT, "backend/drizzle") });

  proxy = makeProxy();
  proxyPort = await proxy.listen();
  server = await startServer({ port: PORT, dbPort: proxyPort });
});

after(async () => {
  if (server) server.proc.kill();
  if (proxy) await proxy.close();
  // 이 테스트 프로세스가 가진 DB 풀을 닫아야 프로세스가 끝난다
  const { pool } = require("../src/config/db");
  await pool.end();
});

test("DB 정상: /health 200, /ready 200 (checks ok)", async () => {
  const health = await get(`${BASE}/health`);
  assert.equal(health.status, 200);
  assert.equal(health.body.status, "ok");

  const ready = await get(`${BASE}/ready`);
  assert.equal(ready.status, 200);
  assert.equal(ready.body.status, "ok");
  assert.deepEqual(ready.body.checks, { database: "ok", schema: "ok" });
  assert.equal(ready.headers.get("cache-control"), "no-store");
  assertNoSecrets(ready.text);
  assertNoSecrets(health.text);
});

test("호환: /health/api는 /health와 같은 생존 결과이고 사용 중단 헤더를 붙인다", async () => {
  const legacy = await get(`${BASE}/health/api`);
  assert.equal(legacy.status, 200);
  assert.deepEqual(Object.keys(legacy.body).sort(), ["checkedAt", "status", "uptimeSec"]);
  assert.equal(legacy.headers.get("deprecation"), "true");
  assert.match(legacy.headers.get("link") || "", /<\/health>; rel="successor-version"/);
});

test("/api/data 제거: 404 JSON (프런트엔드와 테스트에서 쓰지 않던 확인용 엔드포인트)", async () => {
  const res = await get(`${BASE}/api/data`);
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: "Not Found" });
});

test("DB 끊김: 프로세스는 살아 있고 /health는 200, /ready는 503", async () => {
  proxy.setUp(false);
  const ready = await waitFor(
    async () => {
      const res = await get(`${BASE}/ready`);
      return res.status === 503 ? res : null;
    },
    20000,
    "/ready 503",
  );
  assert.equal(ready.body.status, "unavailable");
  assert.equal(ready.body.checks.database, "unreachable");
  assertNoSecrets(ready.text);

  const health = await get(`${BASE}/health`);
  assert.equal(health.status, 200, "DB가 끊겨도 /health는 응답한다");
  assert.equal(server.proc.exitCode, null, "프로세스는 종료되지 않는다");
});

test("DB 복구: 연결이 돌아오면 /ready가 다시 200이 된다", async () => {
  proxy.setUp(true);
  const ready = await waitFor(
    async () => {
      const res = await get(`${BASE}/ready`);
      return res.status === 200 ? res : null;
    },
    30000,
    "/ready 복구",
  );
  assert.deepEqual(ready.body.checks, { database: "ok", schema: "ok" });
});

test("DB 연결 불가 상태로 시작해도 프로세스는 기동하고 /health 200, /ready 503", async () => {
  // 닫혀 있는 포트를 DB로 지정한다 (DB 서버가 꺼진 상황)
  const down = await startServer({ port: PORT_DOWN, dbPort: 1 });
  try {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(down.proc.exitCode, null, "시작 중 DB 연결 실패로 종료하지 않는다");
    const health = await get(`http://localhost:${PORT_DOWN}/health`);
    assert.equal(health.status, 200);
    const ready = await get(`http://localhost:${PORT_DOWN}/ready`);
    assert.equal(ready.status, 503);
    assert.equal(ready.body.checks.database, "unreachable");
    assertNoSecrets(ready.text);
    assert.ok(!ready.text.includes(String(PORT_DOWN)) && !ready.text.includes("127.0.0.1"));
  } finally {
    down.proc.kill();
  }
});

test("구성 오류: 필수 설정이 잘못되면 시작 단계에서 종료한다", async () => {
  const code = await new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
      cwd: BACKEND,
      env: { ...process.env, PORT: String(PORT_DOWN), IDENTIFIER_HMAC_KEY: "short", NODE_ENV: "production" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error("구성 오류인데 종료하지 않음"));
    }, 20000);
    proc.on("exit", (exitCode) => {
      clearTimeout(timer);
      resolve(exitCode);
    });
  });
  assert.notEqual(code, 0);
});
