import mysql from "mysql2/promise";
import { env } from "./env";

export const DB_NAME = env.DB_NAME;

const connectionOptions = {
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
};

// 앱 전체에서 공유하는 커넥션 풀
// DB와 테이블은 서버가 만들지 않는다. 스키마는 `npm run db:migrate`(Drizzle 마이그레이션)로 만든다.
export const pool = mysql.createPool({
  ...connectionOptions,
  database: DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  // 새 연결이 이 시간(ms) 안에 안 되면 실패로 본다. 무한 대기하지 않도록 제한한다 (/ready 확인용)
  connectTimeout: 5000,
  dateStrings: true,
});
