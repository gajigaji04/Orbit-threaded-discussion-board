// Drizzle 마이그레이션 실행 (npm run db:migrate).
// - DB 자체는 만들지 않는다. DB가 없으면 실패한다 (Compose의 MYSQL_DATABASE가 만든다).
// - 이미 적용된 마이그레이션은 건너뛴다. 기존 데이터와 테이블은 바꾸지 않는다 (새 마이그레이션만 적용).
import "../config/env";
import path from "path";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { pool, DB_NAME } from "../config/db";
import { db } from "../db/client";

async function main(): Promise<void> {
  console.log(`마이그레이션 대상 DB: ${DB_NAME}`);
  await migrate(db, { migrationsFolder: path.join(__dirname, "../../drizzle") });
  console.log("✅ 마이그레이션 완료");
}

main()
  .catch((e: Error) => {
    console.error("❌ 마이그레이션 실패:", e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
