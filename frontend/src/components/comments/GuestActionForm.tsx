// 비회원 댓글 수정·삭제 입력 폼 (비밀번호 필수, 수정은 내용도 받는다). 화면 전용 컴포넌트다 (2026-12-18 분리).
import type { FormEvent } from "react";
import { buttonRow, button, inlineInput, replyForm } from "../../ui/classes";

// 비회원 댓글 수정·삭제 입력 폼 (비밀번호 필수, 수정은 내용도 받는다)
interface GuestActionFormProps {
  mode: "edit" | "delete";
  content: string;
  password: string;
  pending: boolean;
  onContentChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

export function GuestActionForm({
  mode,
  content,
  password,
  pending,
  onContentChange,
  onPasswordChange,
  onSubmit,
  onCancel,
}: GuestActionFormProps) {
  return (
    <form className={replyForm} onSubmit={onSubmit}>
      {mode === "edit" && (
        <input
          className={inlineInput}
          aria-label="댓글 수정 내용"
          value={content}
          onChange={(e) => onContentChange(e.target.value)}
        />
      )}
      <input
        className={inlineInput}
        type="password"
        aria-label="댓글 비밀번호"
        placeholder="비밀번호"
        value={password}
        onChange={(e) => onPasswordChange(e.target.value)}
      />
      <div className={buttonRow}>
        <button
          type="submit"
          disabled={pending}
          className={
            mode === "delete" ? button({ tone: "danger", small: true }) : button({ tone: "secondary", small: true })
          }
        >
          {mode === "edit" ? "저장" : "삭제 확인"}
        </button>
        <button
          type="button"
          className={button({ tone: "tertiary", small: true })}
          onClick={onCancel}
          disabled={pending}
        >
          취소
        </button>
      </div>
    </form>
  );
}
