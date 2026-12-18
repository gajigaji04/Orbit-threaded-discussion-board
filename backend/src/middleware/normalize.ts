// 입력 정규화 미들웨어. validateBody보다 앞에 둔다 (docs/10 3-9절 확정: 입력 단계에서 trim 적용).
// 이메일 형식 검사가 공백이 붙은 입력을 거부하지 않도록, 검증 전에 앞뒤 공백을 제거한다.
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/AppError";

// 문자열 필드의 앞뒤 공백을 제거한다. 문자열이 아니면 그대로 둔다 (타입 검사는 validateBody가 맡는다).
export function trimStringFields(fields: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (req.body && typeof req.body === "object") {
      for (const field of fields) {
        const value = (req.body as Record<string, unknown>)[field];
        if (typeof value === "string") {
          (req.body as Record<string, unknown>)[field] = value.trim();
        }
      }
    }
    next();
  };
}

// 가입·아이디·이메일 변경용: trim 후 빈 값이면 400 USERNAME_BLANK / EMAIL_BLANK (신규 오류는 code를 붙인다).
// null과 누락은 "바꾸지 않음"이므로 건드리지 않는다 (수정 요청).
export function trimIdentifierFields(req: Request, _res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== "object") return next();
  const body = req.body as Record<string, unknown>;
  for (const field of ["username", "email"] as const) {
    const value = body[field];
    if (typeof value !== "string" || value === "") continue; // 빈 값은 필수값 검사가 처리한다
    const trimmed = value.trim();
    if (trimmed === "") {
      return next(
        new AppError(400, `${field} must not be blank`, field === "username" ? "USERNAME_BLANK" : "EMAIL_BLANK"),
      );
    }
    body[field] = trimmed;
  }
  next();
}
