// .env 로드를 가장 먼저 해야 하므로 첫 import로 둔다.
import { ROOT, env } from "./config/env";
import path from "path";
import fs from "fs";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import { RowDataPacket } from "mysql2";

import { pool, DB_NAME } from "./config/db";
import { AppError } from "./utils/AppError";
import postRoutes from "./routes/postRoutes";
import commentRoutes from "./routes/commentRoutes";
import userRoutes from "./routes/userRoutes";

const app = express();
const PORT = env.PORT;
const CLIENT_BUILD = path.join(ROOT, "client/build");

// 1. 미들웨어 설정
app.use(cors());
app.use(helmet());
app.use(express.json());

// 2. API 라우트
app.get("/api/data", (_req: Request, res: Response) => {
  res.json({ message: "Hello, world!" });
});

app.use("/api", postRoutes);
app.use("/api", commentRoutes);
app.use("/api", userRoutes);

// 정의되지 않은 API 경로는 index.html 대신 404 JSON 반환
app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({ error: "Not Found" });
});

// 3. React 빌드 결과물 서빙 (client/build가 있을 때만)
if (fs.existsSync(CLIENT_BUILD)) {
  app.use(express.static(CLIENT_BUILD));
  app.get("*", (_req: Request, res: Response) => {
    res.sendFile(path.join(CLIENT_BUILD, "index.html"));
  });
}

// 4. 공통 에러 핸들러
type HttpError = Error & { type?: string; code?: string; cause?: { code?: string } };

app.use((err: HttpError, _req: Request, res: Response, _next: NextFunction) => {
  // 서비스 계층의 업무 오류. 새 오류는 code를 함께 준다 (기존 오류 형식은 유지)
  if (err instanceof AppError) {
    return res.status(err.status).json(err.code ? { error: err.message, code: err.code } : { error: err.message });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON body" });
  }
  // Drizzle는 mysql2 오류를 cause로 감싸므로 두 위치 모두 확인한다
  if (err.code === "ER_DUP_ENTRY" || err.cause?.code === "ER_DUP_ENTRY") {
    return res.status(409).json({ error: "Duplicate entry" });
  }
  console.error(err);
  res.status(500).json({ error: "Internal Server Error" });
});

// 5. DB 연결과 스키마 확인 후 서버 실행 (스키마는 서버가 만들지 않는다)
const SERVICE_TABLES = ["users", "posts", "comments"];

async function checkSchema(): Promise<void> {
  await pool.query("SELECT 1");
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()",
  );
  const names = (rows as { TABLE_NAME: string }[]).map((r) => r.TABLE_NAME);
  const missing = SERVICE_TABLES.filter((t) => !names.includes(t));
  if (missing.length > 0) {
    throw new Error(`테이블 없음: ${missing.join(", ")}. "npm run db:migrate"를 먼저 실행하세요.`);
  }
}

checkSchema()
  .then(() => {
    console.log(`✅ MySQL 연결 성공! (database: ${DB_NAME})`);
    app.listen(PORT, () => {
      console.log(`🚀 Server is running on http://localhost:${PORT}`);
    });
  })
  .catch((err: Error) => {
    console.error("❌ 서버 시작 실패:", err.message);
    console.error("   .env의 DB_HOST / DB_USER / DB_PASSWORD / DB_NAME 값을 확인하세요.");
    process.exit(1);
  });
