// Drizzle 마이그레이션 기록 테이블을 만들고 0000 마이그레이션을 "적용됨"으로 기록한다.
// - DB_NAME이 'orbit'이 아니면 실행을 거부한다 (bit_universe 등 다른 DB 금지).
// - 서비스 테이블(users, posts, comments)에는 DDL이나 DML을 실행하지 않는다.
// - 기록 형식은 drizzle-orm mysql 마이그레이터와 같다 (__drizzle_migrations: id, hash, created_at).
// - 이미 같은 hash가 기록되어 있으면 아무것도 하지 않는다.
import "../config/env";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { RowDataPacket } from "mysql2";
import { pool, DB_NAME } from "../config/db";

const MIGRATIONS_DIR = path.join(__dirname, "../../drizzle");
const EXPECTED_TABLES = ["users", "posts", "comments"];

interface JournalEntry {
  tag: string;
  when: number;
}

async function main(): Promise<void> {
  if (DB_NAME !== "orbit") {
    throw new Error(`baseline은 orbit DB에서만 실행합니다 (현재 DB_NAME=${DB_NAME})`);
  }

  const journal = JSON.parse(
    fs.readFileSync(path.join(MIGRATIONS_DIR, "meta/_journal.json"), "utf8"),
  ) as { entries: JournalEntry[] };
  const entry = journal.entries[0];
  const sqlText = fs.readFileSync(path.join(MIGRATIONS_DIR, `${entry.tag}.sql`), "utf8");
  const hash = crypto.createHash("sha256").update(sqlText).digest("hex");

  const conn = await pool.getConnection();
  try {
    // 1. 서비스 테이블이 모두 있는지 확인 (없으면 중단)
    const [tables] = await conn.query<RowDataPacket[]>(
      "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()",
    );
    const names = (tables as { TABLE_NAME: string }[]).map((r) => r.TABLE_NAME);
    for (const t of EXPECTED_TABLES) {
      if (!names.includes(t)) throw new Error(`서비스 테이블 ${t} 없음. 중단`);
    }

    // 2. 기록 테이블 생성 (drizzle 마이그레이터와 같은 DDL)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`__drizzle_migrations\` (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      )
    `);

    // 3. 이미 기록됐는지 확인
    const [existing] = await conn.query<RowDataPacket[]>(
      "SELECT id, hash, created_at FROM `__drizzle_migrations` WHERE hash = ?",
      [hash],
    );
    const rows = existing as { id: number; hash: string; created_at: number }[];
    if (rows.length > 0) {
      console.log("이미 기록되어 있음. 변경 없음:", rows[0]);
      return;
    }

    // 4. baseline 기록 (created_at = 저널의 when, 마이그레이터가 "적용됨"으로 판단하는 값)
    await conn.query("INSERT INTO `__drizzle_migrations` (`hash`, `created_at`) VALUES (?, ?)", [
      hash,
      entry.when,
    ]);
    console.log("baseline 기록 완료:", { tag: entry.tag, when: entry.when, hash });
  } finally {
    conn.release();
  }
}

main()
  .catch((e: Error) => {
    console.error("baseline 실패:", e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
