// 재가입 차단용 식별자 해시 (docs/10 3-8절, 3-9절 확정 2026-12-05).
// - 이메일과 아이디는 각각 종류 접두사를 붙여 HMAC-SHA-256으로 계산한다 (키 1개 + 종류 접두사).
// - 정규화: NFKC → 소문자 → 앞뒤 공백 제거. 저장된 원본 값은 바꾸지 않는다 (해시 계산에만 쓴다).
// - 악센트 차이(é와 e)는 이 정규화로 맞춰지지 않는다. DB 콜레이션은 같은 값으로 보므로 우회 가능성이 남는다 (docs/10 3-9절 미결 1 기록).
import crypto from "crypto";
import { env } from "../config/env";

export type IdentifierKind = "EMAIL" | "USERNAME";

const PREFIX: Record<IdentifierKind, string> = { EMAIL: "email:", USERNAME: "username:" };

export function normalizeIdentifier(value: string): string {
  return value.normalize("NFKC").toLowerCase().trim();
}

// 64자 16진수 문자열 (identifier_blocks.value_hmac 컬럼 길이와 맞춘다)
export function identifierHmac(kind: IdentifierKind, value: string): string {
  return crypto
    .createHmac("sha256", env.IDENTIFIER_HMAC_KEY)
    .update(PREFIX[kind] + normalizeIdentifier(value))
    .digest("hex");
}

// 비회원 글쓰기용 IP 식별값 (docs/10 3-10절, 2026-12-05). 원본 IP는 저장하거나 기록하지 않고 이 값만 쓴다.
// 같은 키를 쓰되 접두사를 달리해, 이메일·아이디 해시와 값이 섞이지 않게 한다.
export function guestIpHmac(ip: string): string {
  return crypto
    .createHmac("sha256", env.IDENTIFIER_HMAC_KEY)
    .update("guest_ip:" + ip.trim())
    .digest("hex");
}
