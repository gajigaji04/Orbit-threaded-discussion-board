// 상태 확인 판정 (GET /health, GET /ready).
// - checkHealth: 프로세스가 응답하는지만 본다. DB를 건드리지 않는다.
// - checkReady: DB 연결(SELECT 1)과 필수 스키마를 본다. 요청마다 새로 확인하므로 DB가 복구되면 다시 200이 된다.
// 응답에는 외부에 보여도 되는 값만 담는다 (SQL, 접속 정보, 호스트, 계정, 내부 예외 메시지 제외).
// 원인은 서버 로그에만 남기며, 로그에도 오류 코드와 누락된 이름만 쓴다.
import { is } from "drizzle-orm";
import { getTableConfig, MySqlTable } from "drizzle-orm/mysql-core";
import { pool } from "../config/db";
import * as schema from "../db/schema";

// DB 확인 한 번의 제한 시간 (ms). 이 시간을 넘기면 연결 실패로 본다
export const READY_TIMEOUT_MS = 2000;

// ───────── 생존 확인 (/health) ─────────

export type HealthResult = {
  status: "ok";
  uptimeSec: number;
  checkedAt: string;
};

export function checkHealth(): HealthResult {
  return {
    status: "ok",
    uptimeSec: Math.floor(process.uptime()),
    checkedAt: new Date().toISOString(),
  };
}

// ───────── 필수 스키마 ─────────

// 필수 테이블과 컬럼 목록. schema.ts(Drizzle 스키마)에서 읽으므로 따로 관리하지 않는다.
// 마이그레이션으로 만든 테이블이 빠졌거나 컬럼이 없으면 /ready가 503이 된다.
export function requiredSchema(): Map<string, string[]> {
  const required = new Map<string, string[]>();
  for (const value of Object.values(schema)) {
    if (!is(value, MySqlTable)) continue;
    const config = getTableConfig(value);
    required.set(
      config.name,
      config.columns.map((column) => column.name),
    );
  }
  return required;
}

type SchemaRow = { t: string; c: string };

// information_schema 결과와 필수 목록을 비교해 빠진 항목을 "table" 또는 "table.column"으로 돌려준다
export function findMissing(required: Map<string, string[]>, rows: SchemaRow[]): string[] {
  const present = new Map<string, Set<string>>();
  for (const row of rows) {
    const columns = present.get(row.t) ?? new Set<string>();
    columns.add(row.c);
    present.set(row.t, columns);
  }
  const missing: string[] = [];
  for (const [table, columns] of required) {
    const have = present.get(table);
    if (!have) {
      missing.push(table);
      continue;
    }
    for (const column of columns) {
      if (!have.has(column)) missing.push(`${table}.${column}`);
    }
  }
  return missing;
}

// ───────── DB 준비 상태 (/ready) ─────────

export type DatabaseState = "ok" | "unreachable" | "timeout";
export type SchemaState = "ok" | "missing" | "error" | "skipped";

// 외부에 보이는 응답. 누락된 테이블·컬럼 이름이나 오류 원문은 넣지 않는다
export type ReadyResult = {
  status: "ok" | "unavailable";
  checks: {
    database: DatabaseState;
    schema: SchemaState;
  };
  dbLatencyMs: number | null;
  checkedAt: string;
};

// 서버 로그용 상세. 응답에는 쓰지 않는다
export type ReadyCheck = {
  result: ReadyResult;
  notes: string[];
};

export type QueryFn = (sql: string, params: unknown[]) => Promise<SchemaRow[]>;

// 실제 풀 쿼리. 행만 돌려준다
const poolQuery: QueryFn = async (sql, params) => {
  const [rows] = await pool.query(sql, params);
  return rows as SchemaRow[];
};

// 필수 컬럼 조회: DB 안의 현재 데이터베이스에서 필수 테이블의 컬럼만 읽는다 (데이터는 읽지 않는다)
const SCHEMA_SQL =
  "SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?)";

class TimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new TimeoutError("timeout")), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// 로그에 쓸 오류 코드 (예: ECONNREFUSED, ER_ACCESS_DENIED_ERROR). 메시지와 호스트는 쓰지 않는다
function errorCode(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : "UNKNOWN";
}

export async function checkReady(
  options: { query?: QueryFn; timeoutMs?: number; required?: Map<string, string[]> } = {},
): Promise<ReadyCheck> {
  const query = options.query ?? poolQuery;
  const timeoutMs = options.timeoutMs ?? READY_TIMEOUT_MS;
  const required = options.required ?? requiredSchema();
  const notes: string[] = [];
  const started = Date.now();

  let database: DatabaseState = "ok";
  try {
    await withTimeout(query("SELECT 1", []), timeoutMs);
  } catch (err) {
    database = err instanceof TimeoutError ? "timeout" : "unreachable";
    notes.push(`database ${database} (${errorCode(err)})`);
  }
  const dbLatencyMs = database === "ok" ? Date.now() - started : null;

  let schemaState: SchemaState = "skipped";
  if (database === "ok") {
    try {
      const rows = await withTimeout(query(SCHEMA_SQL, [[...required.keys()]]), timeoutMs);
      const missing = findMissing(required, rows);
      if (missing.length > 0) {
        schemaState = "missing";
        notes.push(`schema missing: ${missing.join(", ")}`);
      } else {
        schemaState = "ok";
      }
    } catch (err) {
      schemaState = "error";
      notes.push(`schema check failed (${errorCode(err)})`);
    }
  }

  const ready = database === "ok" && schemaState === "ok";
  return {
    result: {
      status: ready ? "ok" : "unavailable",
      checks: { database, schema: schemaState },
      dbLatencyMs,
      checkedAt: new Date().toISOString(),
    },
    notes,
  };
}
