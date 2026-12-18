import { z } from "zod";
import { charCount, presentOrMissing } from "./common";

const REQUIRED = "title and content are required";

// 빈 값 차단 (docs/13 D6): 앞뒤 공백을 제거한 결과가 빈 문자열이면 차단. 저장 값은 변형하지 않는다.
const notBlank = (field: "title" | "content") => ({
  message: `${field} must not be blank`,
  params: { code: field === "title" ? "TITLE_BLANK" : "CONTENT_BLANK" },
});

const titleSchema = z
  .string({ error: "title must be a string" })
  .refine((s) => charCount(s) <= 200, { message: "title must be 200 characters or fewer" })
  .refine((s) => s.trim() !== "", notBlank("title"));

const contentSchema = z
  .string({ error: "content must be a string" })
  .refine((s) => s.trim() !== "", notBlank("content"));

// 1단계: 필수값 (생성)
export const createPostPresence = z.object({
  title: presentOrMissing(REQUIRED),
  content: presentOrMissing(REQUIRED),
});

// 게시판 번호 (2026-12-17). 없으면 자유 게시판이다. 있으면 양의 정수여야 한다
export const boardIdField = z
  .number({ error: "boardId must be a number" })
  .refine(Number.isInteger, { message: "boardId must be an integer" })
  .refine((n) => n > 0, { message: "boardId must be a positive integer" })
  .optional();

// 2단계: 타입과 길이 (생성)
export const createPostBody = z.object({
  title: titleSchema,
  content: contentSchema,
  boardId: boardIdField,
});

// 수정: 제공한 필드만 검사한다 (미제공은 기존 값 유지)
export const updatePostBody = z.object({
  title: titleSchema.optional(),
  content: contentSchema.optional(),
});

// ---------- 비회원 글쓰기 (docs/10 3-10절) ----------

export const PASSWORD_MIN_CHARS = 4;
// bcrypt는 72바이트까지만 쓰므로 그보다 긴 비밀번호는 받지 않는다 (잘린 채 비교되는 것을 막는다)
export const PASSWORD_MAX_BYTES = 72;
export const NICKNAME_MAX_CHARS = 50;

export const passwordIssue = (message: string, code: string) => ({ message, params: { code } });

// 누락 또는 빈 값: 400 PASSWORD_REQUIRED
export const passwordPresence = z
  .unknown()
  .refine((v) => v !== undefined && v !== null && v !== "", passwordIssue("password is required", "PASSWORD_REQUIRED"));

// 타입 → 길이 (문자 4자 이상, UTF-8 72바이트 이하). 실패는 400 PASSWORD_INVALID
export const passwordSchema = z
  .unknown()
  .refine((v) => typeof v === "string", passwordIssue("password must be a string", "PASSWORD_INVALID"))
  .refine(
    (v) => typeof v === "string" && charCount(v) >= PASSWORD_MIN_CHARS,
    passwordIssue(`password must be ${PASSWORD_MIN_CHARS} characters or more`, "PASSWORD_INVALID"),
  )
  .refine(
    (v) => typeof v === "string" && Buffer.byteLength(v, "utf8") <= PASSWORD_MAX_BYTES,
    passwordIssue(`password must be ${PASSWORD_MAX_BYTES} bytes or fewer`, "PASSWORD_INVALID"),
  );

// 닉네임은 선택 입력. 공백만 있으면 없는 것으로 본다 (컨트롤러가 null로 저장)
export const nicknameSchema = z
  .unknown()
  .refine(
    (v) => v === undefined || v === null || typeof v === "string",
    passwordIssue("nickname must be a string", "NICKNAME_INVALID"),
  )
  .refine(
    (v) => typeof v !== "string" || charCount(v.trim()) <= NICKNAME_MAX_CHARS,
    passwordIssue(`nickname must be ${NICKNAME_MAX_CHARS} characters or fewer`, "NICKNAME_TOO_LONG"),
  );

// 비회원 작성 1단계: 필수값 (제목, 본문, 비밀번호)
export const createGuestPostPresence = z.object({
  title: presentOrMissing(REQUIRED),
  content: presentOrMissing(REQUIRED),
  password: passwordPresence,
});

// 비회원 작성 2단계: 타입과 길이
export const createGuestPostBody = z.object({
  title: titleSchema,
  content: contentSchema,
  password: passwordSchema,
  nickname: nicknameSchema.optional(),
  boardId: boardIdField,
});

// 수정·삭제의 비밀번호: 값이 있으면 문자열이어야 한다 (일치 여부는 서비스에서 판정)
export const passwordField = z
  .unknown()
  .refine(
    (v) => v === undefined || v === null || typeof v === "string",
    passwordIssue("password must be a string", "PASSWORD_INVALID"),
  );

// 수정: 제공한 필드만 검사하고, 비회원 글이면 password가 필요하다 (서비스에서 판정)
export const updatePostPasswordBody = z.object({ password: passwordField.optional() });
export const deletePostBody = z.object({ password: passwordField.optional() });
