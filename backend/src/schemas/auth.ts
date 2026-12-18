// 로그인 입력 검증 (검사 순서: 필수값 → 타입 → 길이)
import { z } from "zod";
import { charCount, presentOrMissing } from "./common";

const REQUIRED = "email and password are required";

export const loginPresence = z.object({
  email: presentOrMissing(REQUIRED),
  password: presentOrMissing(REQUIRED),
});

export const loginBody = z.object({
  email: z
    .string({ error: "email must be a string" })
    .refine((s) => charCount(s) <= 100, { message: "email must be 100 characters or fewer" }),
  password: z.string({ error: "password must be a string" }),
});
