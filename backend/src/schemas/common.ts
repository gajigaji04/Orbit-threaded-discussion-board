// 입력 검증 공통 규칙 (Zod 4). 검사 순서: 필수값 → 타입 → 길이 → 형식.
import { z } from "zod";

// 문자 수 기준 길이 검사 (VARCHAR 길이는 코드 포인트 기준)
export const charCount = (s: string): number => Array.from(s).length;

// 필수값: undefined 또는 빈 문자열이면 누락으로 본다 (기존 필수값 메시지 유지)
export const presentOrMissing = (message: string) =>
  z.unknown().refine((v) => v !== undefined && v !== "", { message });

// 값이 있을 때만(null, undefined 제외) 검사하는 문자열 길이 규칙 (부분 수정용)
export const nullishOr = (check: (v: unknown) => boolean, message: string) =>
  z.any().refine((v) => v === undefined || v === null || check(v), { message });

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 아이디·이메일에 쓸 수 없는 문자 (2026-12-18, docs/10 3-9절 1-C): 제어 문자(Cc), 서식 문자(Cf),
// 기본 무시 문자(Default_Ignorable_Code_Point). 제로폭 공백·ZWJ·ZWNJ·BOM·이모지 표시 선택자(U+FE0F 등)·한글 채움 문자(U+3164 등)가 해당한다.
// 화면에서 보이지 않아 같은 아이디처럼 보이게 하거나 재가입 차단을 피하는 데 쓰일 수 있다. 중간 공백과 비ASCII 문자는 허용한다
export const INVISIBLE_CHAR_RE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
