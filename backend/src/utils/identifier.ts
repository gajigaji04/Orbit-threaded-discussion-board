// 재가입 차단용 식별자 해시 (docs/10 3-8절, 3-9절).
// - 이메일과 아이디는 각각 종류 접두사를 붙여 HMAC-SHA-256으로 계산한다 (키 1개 + 종류 접두사).
// - 현재 방식 (2026-12-18, 1-A): DB 콜레이션(utf8mb4_0900_ai_ci)의 WEIGHT_STRING 값에 HMAC을 적용한다.
//   UNIQUE 비교와 같은 기준이라 악센트·제로폭 공백·ß 같은 차이로 차단을 피할 수 없다. 가중치는 models/User에서 읽는다.
// - 이전 방식 (identifierHmac): NFKC → 소문자 → trim. NFKC는 악센트를 지우지 않아 DB와 어긋났다.
//   배포 전 기록과 호환하려고 30일 동안 차단 조회에만 함께 쓴다 (services/identifierKey). 새 기록에는 쓰지 않는다.
import crypto from "crypto";
import { env } from "../config/env";

export type IdentifierKind = "EMAIL" | "USERNAME";

const PREFIX: Record<IdentifierKind, string> = { EMAIL: "email:", USERNAME: "username:" };

// 가중치를 구할 때 쓰는 콜레이션. users.username·email의 콜레이션과 같아야 한다 (docs/10 3-9절)
export const IDENTIFIER_COLLATION = "utf8mb4_0900_ai_ci";

// 이전 방식의 정규화 (전환 기간 조회용)
export function normalizeIdentifier(value: string): string {
  return value.normalize("NFKC").toLowerCase().trim();
}

// 64자 16진수 문자열 (identifier_blocks.value_hmac 컬럼 길이와 맞춘다)
const hmacHex = (input: string): string =>
  crypto.createHmac("sha256", env.IDENTIFIER_HMAC_KEY).update(input).digest("hex");

// 이전 방식 해시. 전환 기간(배포 후 30일)의 차단 조회에만 쓴다
export function identifierHmac(kind: IdentifierKind, value: string): string {
  return hmacHex(PREFIX[kind] + normalizeIdentifier(value));
}

// 현재 방식 해시: 콜레이션 가중치(16진수)에 종류 접두사를 붙인다. "w0900:"은 가중치 기반임을 구분하는 표시다
export function identifierHmacFromWeight(kind: IdentifierKind, weightHex: string): string {
  return hmacHex(PREFIX[kind] + "w0900:" + weightHex);
}

// 로그인 계정 시도 제한 키 (2026-12-18, C3). 회원 존재 여부와 관계없이 같은 가중치 기준으로 계산한다
export function loginLimitKeyFromWeight(weightHex: string): string {
  return hmacHex("login_email:w0900:" + weightHex);
}

// 비회원 글쓰기용 IP 식별값 (docs/10 3-10절, 2026-12-05). 원본 IP는 저장하거나 기록하지 않고 이 값만 쓴다.
// 같은 키를 쓰되 접두사를 달리해, 이메일·아이디 해시와 값이 섞이지 않게 한다.
export function guestIpHmac(ip: string): string {
  return crypto
    .createHmac("sha256", env.IDENTIFIER_HMAC_KEY)
    .update("guest_ip:" + ip.trim())
    .digest("hex");
}
