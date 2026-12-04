// 환경변수 로드와 검증. 이 모듈은 다른 설정 모듈보다 먼저 import해야 한다.
// TypeScript는 import를 끌어올리므로, dotenv 호출을 별도 모듈로 분리해 순서를 보장한다.
import path from "path";
import dotenv from "dotenv";
import { z } from "zod";

// src/config 또는 dist/config 에서 실행되므로 프로젝트 루트는 세 단계 위다.
export const ROOT = path.resolve(__dirname, "../../..");
dotenv.config({ path: path.join(ROOT, ".env") });

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  DB_HOST: z.string().min(1).default("localhost"),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().min(1).default("root"),
  DB_PASSWORD: z.string().default(""),
  DB_NAME: z.string().min(1).default("orbit"),
  // 기본값은 production이다. Secure 쿠키는 development·test가 아니면 항상 붙는다 (utils/cookie.ts)
  NODE_ENV: z.string().min(1).default("production"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // 값은 출력하지 않고 키 이름과 사유만 출력한다 (비밀번호 보호)
  const keys = parsed.error.issues.map((i) => `${i.path.join(".")} (${i.message})`);
  console.error(`❌ 환경변수 검증 실패: ${keys.join(", ")}`);
  console.error("   .env.example을 기준으로 값을 확인하세요.");
  process.exit(1);
}

export const env = parsed.data;
