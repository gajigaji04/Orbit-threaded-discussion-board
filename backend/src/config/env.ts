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
  // DB 연결에 TLS 사용 여부. 기본 true (caching_sha2_password의 공개 키 조회 오류를 피하기 위함).
  DB_SSL: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  // 서버 인증서 검증용 CA 파일 경로 (선택). 없으면 인증서 검증 없이 암호화만 한다 (로컬 개발용).
  DB_SSL_CA: z.string().optional(),
  // 기본값은 production이다. Secure 쿠키는 development·test가 아니면 항상 붙는다 (utils/cookie.ts)
  NODE_ENV: z.string().min(1).default("production"),
  // 재가입 차단용 HMAC 비밀키 (docs/10 3-8절). 필수이며 없거나 짧으면 기동하지 않는다 (fail-closed).
  // 값은 DB, 로그, 응답, 문서에 기록하지 않는다.
  // 비회원 글쓰기 도배 방지 한도 (IP당 1분 동안 허용 횟수, docs/10 3-10절). 기본 3 (제안값). 테스트에서만 올린다.
  GUEST_WRITE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(3),
  IDENTIFIER_HMAC_KEY: z
    .string({ error: "IDENTIFIER_HMAC_KEY is required" })
    .min(32, { message: "IDENTIFIER_HMAC_KEY must be at least 32 characters" }),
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
