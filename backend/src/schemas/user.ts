import { z } from "zod";
import { charCount, EMAIL_RE, INVISIBLE_CHAR_RE } from "./common";

const REQUIRED = "username, email and password are required";

// 값이 있을 때(null, undefined 제외)만 검사한다. 검사 순서: 길이 → 허용 문자 → 형식
const usernameRule = z.any().superRefine((v, ctx) => {
  if (v === undefined || v === null) return;
  const s = String(v);
  if (charCount(s) > 50) {
    ctx.addIssue({ code: "custom", message: "username must be 50 characters or fewer" });
  } else if (INVISIBLE_CHAR_RE.test(s)) {
    ctx.addIssue({
      code: "custom",
      message: "username contains invalid characters",
      params: { code: "USERNAME_INVALID_CHARS" },
    });
  }
});

const emailRule = z.any().superRefine((v, ctx) => {
  if (v === undefined || v === null) return;
  const s = String(v);
  if (charCount(s) > 100) {
    ctx.addIssue({ code: "custom", message: "email must be 100 characters or fewer" });
  } else if (INVISIBLE_CHAR_RE.test(s)) {
    ctx.addIssue({
      code: "custom",
      message: "email contains invalid characters",
      params: { code: "EMAIL_INVALID_CHARS" },
    });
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

// 닉네임 (선택). 타입 → 길이 순서. 빈 값은 "미입력"으로 보고 아이디를 기본값으로 쓴다 (서비스·컨트롤러에서 처리)
// 길이 50자는 구현 기본값이다 (닉네임 길이는 docs/10에 확정 기록이 없어 아이디와 같은 기준으로 둔다).
const nicknameRule = z.any().superRefine((v, ctx) => {
  if (v === undefined || v === null) return;
  if (typeof v !== "string") {
    ctx.addIssue({ code: "custom", message: "nickname must be a string" });
    return;
  }
  if (charCount(v) > 50) {
    ctx.addIssue({ code: "custom", message: "nickname must be 50 characters or fewer" });
  }
});

// 자기소개 (수정, 선택). 제안 300자 (docs/10 4-5절, 3-9절 확정 2026-12-05)
const bioRule = z.any().superRefine((v, ctx) => {
  if (v === undefined || v === null) return;
  if (typeof v !== "string") {
    ctx.addIssue({ code: "custom", message: "bio must be a string" });
    return;
  }
  if (charCount(v) > 300) {
    ctx.addIssue({ code: "custom", message: "bio must be 300 characters or fewer" });
  }
});

// 길이와 형식 (생성)
export const createUserBody = z.object({
  username: usernameRule,
  email: emailRule,
  nickname: nicknameRule.optional(),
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
  nickname: nicknameRule.optional(),
  bio: bioRule.optional(),
});
