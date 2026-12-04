import { z } from "zod";
import { charCount, EMAIL_RE } from "./common";

const REQUIRED = "username, email and password are required";

// 값이 있을 때(null, undefined 제외)만 검사한다. 검사 순서: 길이 → 형식
const usernameRule = z.any().superRefine((v, ctx) => {
  if (v === undefined || v === null) return;
  if (charCount(String(v)) > 50) {
    ctx.addIssue({ code: "custom", message: "username must be 50 characters or fewer" });
  }
});

const emailRule = z.any().superRefine((v, ctx) => {
  if (v === undefined || v === null) return;
  const s = String(v);
  if (charCount(s) > 100) {
    ctx.addIssue({ code: "custom", message: "email must be 100 characters or fewer" });
  } else if (!EMAIL_RE.test(s)) {
    ctx.addIssue({ code: "custom", message: "invalid email" });
  }
});

// 필수값 (생성): 기존과 같이 falsy 값을 누락으로 본다
export const createUserPresence = z.object({
  username: z.any().refine(Boolean, { message: REQUIRED }),
  email: z.any().refine(Boolean, { message: REQUIRED }),
  password: z.any().refine(Boolean, { message: REQUIRED }),
});

// 길이와 형식 (생성)
export const createUserBody = z.object({
  username: usernameRule,
  email: emailRule,
});

// 비밀번호 타입 (수정). 길이 정책은 역할에 따라 달라 서비스에서 검사한다 (관리자 12자)
const passwordRule = z.any().superRefine((v, ctx) => {
  if (v === undefined || v === null) return;
  if (typeof v !== "string") {
    ctx.addIssue({ code: "custom", message: "password must be a string" });
  }
});

// 수정: 제공한 필드만 검사한다 (미제공은 기존 값 유지)
export const updateUserBody = z.object({
  username: usernameRule.optional(),
  email: emailRule.optional(),
  password: passwordRule.optional(),
});
