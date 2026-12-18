// 식별자 키 계산 (docs/10 3-9절, 2026-12-18 1-A·C3).
// - 차단 해시와 로그인 제한 키는 DB 콜레이션 가중치(WEIGHT_STRING)에 HMAC을 적용한다. UNIQUE 비교와 같은 기준이다.
// - 앞뒤 공백은 입력 단계에서 지우지만, 탈퇴 시 읽는 저장값(4C 이전 가입분)에 남아 있을 수 있어 여기서도 trim한다.
//   콜레이션이 NO PAD라 끝 공백도 구분하므로, trim하지 않으면 입력값과 가중치가 달라진다.
import * as User from "../models/User";
import {
  identifierHmac,
  identifierHmacFromWeight,
  loginLimitKeyFromWeight,
  type IdentifierKind,
} from "../utils/identifier";

// 새 차단 기록에 쓰는 해시 (현재 방식만)
export async function currentBlockHmac(exec: User.Exec, kind: IdentifierKind, value: string): Promise<string> {
  return identifierHmacFromWeight(kind, await User.collationWeightHex(exec, value.trim()));
}

// 차단 조회에 쓰는 해시 목록. 전환 기간에는 이전 방식 해시도 함께 본다.
// 전환 기간: 운영 배포 후 30일 (차단 기록 유효 기간). 그 뒤에는 이전 방식 항목을 지운다 (TODO.md E절)
export async function blockLookupHmacs(exec: User.Exec, kind: IdentifierKind, value: string): Promise<string[]> {
  return [await currentBlockHmac(exec, kind, value), identifierHmac(kind, value)];
}

// 로그인 계정 시도 제한 키. 회원 조회 전에 계산하며, 회원이 없어도 같은 기준이다 (계정 존재 여부를 드러내지 않는다)
export async function loginLimitKey(exec: User.Exec, email: string): Promise<string> {
  return loginLimitKeyFromWeight(await User.collationWeightHex(exec, email.trim()));
}
