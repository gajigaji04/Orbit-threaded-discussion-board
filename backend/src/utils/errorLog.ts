// 예상하지 못한 오류(500)의 서버 로그 문구. 입력값이 로그에 남지 않게 한다 (2026-12-18, 운영 점검 R2).
// - Drizzle의 쿼리 오류는 메시지에 "params: ..."(이메일, 아이디, 비밀번호 해시, IP 해시 등)를 넣는다.
//   mysql2 오류의 sql·sqlMessage에도 값이 들어갈 수 있다. 그래서 DB 오류는 메시지 대신 코드와 쿼리 문장(플레이스홀더)만 남긴다.
// - DB 오류가 아닌 오류는 메시지를 남기되, 스택의 첫 줄(메시지)은 빼고 호출 위치만 남긴다.
type DbCause = { code?: unknown; errno?: unknown; sqlState?: unknown };
type LoggableError = {
  name?: unknown;
  message?: unknown;
  stack?: unknown;
  query?: unknown;
  params?: unknown;
  cause?: unknown;
};

const MAX_QUERY_LENGTH = 500;
const MAX_STACK_FRAMES = 8;

// "    at ..." 줄만 남긴다 (메시지 줄은 버린다)
function stackFrames(stack: unknown): string[] {
  if (typeof stack !== "string") return [];
  return stack
    .split("\n")
    .filter((line) => line.trimStart().startsWith("at "))
    .slice(0, MAX_STACK_FRAMES)
    .map((line) => line.trim());
}

function isDbError(err: LoggableError): boolean {
  if ("params" in err || typeof err.query === "string") return true;
  const cause = err.cause as DbCause | undefined;
  return typeof cause === "object" && cause !== null && ("sqlState" in cause || "errno" in cause);
}

export function describeUnexpectedError(error: unknown): string {
  if (typeof error !== "object" || error === null) return `Unexpected error: ${typeof error}`;
  const err = error as LoggableError;
  const name = typeof err.name === "string" ? err.name : "Error";
  const lines: string[] = [];
  if (isDbError(err)) {
    const cause = (typeof err.cause === "object" && err.cause !== null ? err.cause : {}) as DbCause;
    const parts = [`${name} (DB)`];
    if (cause.code !== undefined) parts.push(`code=${String(cause.code)}`);
    if (cause.errno !== undefined) parts.push(`errno=${String(cause.errno)}`);
    if (cause.sqlState !== undefined) parts.push(`sqlState=${String(cause.sqlState)}`);
    lines.push(parts.join(" "));
    // Drizzle의 query는 플레이스홀더(?)가 든 SQL 문장이다. 값(params)은 남기지 않는다
    if (typeof err.query === "string") lines.push(`query: ${err.query.slice(0, MAX_QUERY_LENGTH)}`);
  } else {
    lines.push(`${name}: ${typeof err.message === "string" ? err.message : ""}`);
  }
  lines.push(...stackFrames(err.stack));
  return lines.join("\n");
}
