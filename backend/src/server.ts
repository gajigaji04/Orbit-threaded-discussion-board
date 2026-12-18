// .env 로드를 가장 먼저 해야 하므로 첫 import로 둔다.
import { env } from "./config/env";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";

import { AppError } from "./utils/AppError";
import { describeUnexpectedError } from "./utils/errorLog";
import * as healthService from "./services/healthService";
import postRoutes from "./routes/postRoutes";
import reportRoutes from "./routes/reportRoutes";
import boardRoutes from "./routes/boardRoutes";
import notificationRoutes from "./routes/notificationRoutes";
import commentRoutes from "./routes/commentRoutes";
import userRoutes from "./routes/userRoutes";
import authRoutes from "./routes/authRoutes";
import healthRoutes from "./routes/healthRoutes";
import { adminRouter, nominationResponseRouter } from "./routes/adminRoutes";
import { csrfGuard, loadSession } from "./middleware/auth";

const app = express();
const PORT = env.PORT;

// 1. 미들웨어 설정
// CORS: credentials를 쓰지 않는다. 기본 설정은 Access-Control-Allow-Credentials를 보내지 않으므로
// 다른 출처의 페이지는 세션 쿠키를 실어 보낼 수 없다. credentials를 켜려면 origin을 명시하고 CSRF 방어를 다시 검토한다.
app.use(cors());
app.use(helmet());
app.use(express.json());

// 상태 확인 (GET /health, GET /ready). 프론트엔드와 무관하게 백엔드 자체 상태를 본다
app.use(healthRoutes);

// 2. API 라우트

// 세션 로딩과 CSRF 검사는 모든 API 요청에 먼저 적용한다 (req.auth 설정)
app.use("/api", loadSession, csrfGuard);

app.use("/api", authRoutes);
app.use("/api", postRoutes);
app.use("/api", reportRoutes);
app.use("/api", boardRoutes);
app.use("/api", notificationRoutes);
app.use("/api", commentRoutes);
app.use("/api", userRoutes);
app.use("/api/admin", adminRouter);
app.use("/api", nominationResponseRouter);

// 정의되지 않은 API 경로는 index.html 대신 404 JSON 반환
app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({ error: "Not Found" });
});

// 3. 공통 에러 핸들러 (백엔드는 API만 제공한다. 프론트엔드는 frontend/에서 따로 실행)
type HttpError = Error & { type?: string; code?: string; cause?: { code?: string } };

app.use((err: HttpError, _req: Request, res: Response, _next: NextFunction) => {
  // 서비스 계층의 업무 오류. 새 오류는 code를 함께 준다 (기존 오류 형식은 유지)
  if (err instanceof AppError) {
    const body = { error: err.message, ...(err.code ? { code: err.code } : {}), ...(err.details ?? {}) };
    if (typeof err.details?.retryAfterSec === "number") res.set("Retry-After", String(err.details.retryAfterSec));
    return res.status(err.status).json(body);
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON body" });
  }
  // Drizzle는 mysql2 오류를 cause로 감싸므로 두 위치 모두 확인한다
  if (err.code === "ER_DUP_ENTRY" || err.cause?.code === "ER_DUP_ENTRY") {
    return res.status(409).json({ error: "Duplicate entry" });
  }
  // 입력값(쿼리 params 등)은 로그에 남기지 않는다 (utils/errorLog)
  console.error(describeUnexpectedError(err));
  res.status(500).json({ error: "Internal Server Error" });
});

// 5. 서버 실행
// - 구성 오류(필수 환경변수 누락, 잘못된 값)는 config/env.ts에서 이미 시작을 막는다.
// - DB 연결 실패나 스키마 누락은 시작을 막지 않는다. 상태는 /ready가 요청마다 다시 확인한다 (재시도 루프 없음).
// - 시작 시에는 확인 결과를 한 번만 로그에 남긴다.
app.listen(PORT, () => {
  console.log(`🚀 Server is running on http://localhost:${PORT}`);
});

healthService
  .checkReady()
  .then(({ result, notes }) => {
    if (result.status === "ok") {
      console.log("✅ DB 연결과 필수 스키마 확인 완료 (/ready 200)");
    } else {
      console.warn(`⚠️  시작 시 DB 상태: ${result.checks.database}, 스키마: ${result.checks.schema} (/ready 503)`);
      for (const note of notes) console.warn(`   - ${note}`);
      console.warn('   DB 복구 뒤 /ready가 200으로 돌아온다. 스키마 누락이면 "npm run db:migrate"를 실행하세요.');
    }
  })
  .catch(() => {
    console.warn("⚠️  시작 시 상태 확인 실패 (/ready는 요청마다 다시 확인한다)");
  });
