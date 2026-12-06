// 백엔드 상태 확인 (GET /health/api). DB에 SELECT 1만 보내 응답 시간을 잰다. 테이블과 데이터는 읽지 않는다.
// 오류 메시지는 응답에 넣지 않는다 (DB 주소·계정 정보 노출 방지). 원인은 서버 로그로만 남긴다.
import { pool } from "../config/db";

export type HealthResult = {
  status: "ok" | "error";
  db: "up" | "down";
  dbLatencyMs: number | null;
  uptimeSec: number;
  checkedAt: string;
};

export async function check(): Promise<HealthResult> {
  const started = Date.now();
  try {
    await pool.query("SELECT 1");
    return {
      status: "ok",
      db: "up",
      dbLatencyMs: Date.now() - started,
      uptimeSec: Math.floor(process.uptime()),
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.error("[health] DB 확인 실패:", (err as Error).message);
    return {
      status: "error",
      db: "down",
      dbLatencyMs: null,
      uptimeSec: Math.floor(process.uptime()),
      checkedAt: new Date().toISOString(),
    };
  }
}
