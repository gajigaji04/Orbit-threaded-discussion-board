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
