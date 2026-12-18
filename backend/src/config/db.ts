import fs from "fs";
import mysql from "mysql2/promise";
import { env } from "./env";

export const DB_NAME = env.DB_NAME;

// TLS 설정. DB_SSL=false면 끈다. DB_SSL_CA가 있으면 서버 인증서를 검증하고, 없으면 암호화만 한다.
const ssl = env.DB_SSL
  ? env.DB_SSL_CA
    ? { ca: fs.readFileSync(env.DB_SSL_CA, "utf8"), rejectUnauthorized: true }
    : { rejectUnauthorized: false }
  : undefined;

const connectionOptions = {
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  ssl,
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
