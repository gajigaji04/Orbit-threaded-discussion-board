import { FormEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { loginState } from "../utils/returnTo";
import { useAuth } from "../queries/auth";
import { useBoards } from "../queries/boards";
import { useCreatePost } from "../queries/posts";
import type { Post } from "../types";
import { getErrorMessage } from "../utils/apiError";
import { canWriteBoard } from "../utils/boards";
import { applyTool, MARKDOWN_TOOLS, type MarkdownTool } from "../utils/markdownTools";
import { useDocumentTitle } from "../utils/useDocumentTitle";
import {
  button,
  buttonRow,
  error as errorCls,
  formColumn,
  input,
  loading as loadingCls,
  notice,
  pageTitle,
  select,
  submitEnd,
  success,
  textarea,
} from "../ui/classes";

// 글쓰기 전용 화면. 로그인하지 않은 방문자는 비회원 글(닉네임·비밀번호)을 쓴다 (docs/10 3-10절)
// 본문은 마크다운 문법 도구로 쓴다. 저장된 글은 문법 그대로 보인다 (렌더링은 라이브러리 승인 후)
const TITLE_MAX = 200;

function Write() {
  useDocumentTitle("글쓰기");
  const auth = useAuth();
  const createMutation = useCreatePost();
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState("");
  const [created, setCreated] = useState<Post | null>(null);
  const [boardId, setBoardId] = useState<number | undefined>(undefined);

  const isGuestWriter = auth.data === null;
  const isSuspended = auth.data?.user.status === "SUSPENDED";
  // 확인 중(undefined)에는 폼을 보이지 않는다. 정지 회원은 서버가 막으므로 폼도 숨긴다
  const canWrite = isGuestWriter || auth.data?.user.status === "ACTIVE";

  // 게시판 선택 (2026-12-17). 내가 쓸 수 있는 게시판만 보인다. 기본은 자유 게시판이다
  const boardsQuery = useBoards();
  const writableBoards = (boardsQuery.data ?? []).filter((b) => canWriteBoard(b, auth.data?.user ?? null));
  const defaultBoard = writableBoards.find((b) => b.slug === "free") ?? writableBoards[0];
  const selectedBoardId = writableBoards.some((b) => b.id === boardId) ? boardId : defaultBoard?.id;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setFormError("제목과 내용을 모두 입력하세요.");
      return;
    }
    if (isGuestWriter && password.length < 4) {
      setFormError("비밀번호는 4자 이상 입력하세요. 수정과 삭제에 필요합니다.");
      return;
    }
    try {
      const post = await createMutation.mutateAsync(
        isGuestWriter
          ? { title, content, password, nickname, boardId: selectedBoardId }
          : { title, content, boardId: selectedBoardId },
      );
      setTitle("");
      setContent("");
      setNickname("");
      setPassword("");
      setFormError("");
      setCreated(post);
    } catch (err) {
      setFormError(getErrorMessage(err, "게시글 작성에 실패했습니다."));
    }
  };

  // 선택 영역을 문법으로 감싸고, 커서는 새 선택 영역에 다시 맞춘다 (상태가 반영된 뒤)
  const insertTool = (tool: MarkdownTool) => {
    const el = bodyRef.current;
    if (!el) return;
    const result = applyTool(content, el.selectionStart, el.selectionEnd, tool);
    setContent(result.value);
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(result.start, result.end);
    }, 0);
  };

  return (
    <div>
      <h2 className={pageTitle}>글쓰기</h2>

      {auth.data === undefined && (
        <p role="status" className={loadingCls}>
          불러오는 중...
        </p>
      )}
      {isGuestWriter && (
        <p role="status" className={notice}>
          로그인하지 않아도 글을 쓸 수 있습니다. 글은 쓸 때 정한 비밀번호로 수정·삭제합니다.{" "}
          <Link to="/login" state={loginState()}>
            로그인
          </Link>
          하면 회원 글로 씁니다.
        </p>
      )}
      {isSuspended && (
        <p role="status" className={notice}>
          정지된 계정은 글을 쓸 수 없습니다.
        </p>
      )}
      {created && (
        <p role="status" className={success}>
          글을 올렸습니다. <Link to={`/posts/${created.id}`}>올린 글 보기</Link>
        </p>
      )}
      {formError && (
        <p role="alert" className={errorCls}>
          {formError}
        </p>
      )}

      {canWrite && (
        <form className={formColumn} onSubmit={handleSubmit}>
          {writableBoards.length > 1 && (
            <select
              className={select}
              aria-label="게시판"
              value={selectedBoardId ?? ""}
              onChange={(e) => setBoardId(Number(e.target.value))}
            >
              {writableBoards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <input
            className={input}
            aria-label="제목"
            placeholder="제목"
            maxLength={TITLE_MAX}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <div role="toolbar" aria-label="본문 서식" className={buttonRow}>
            {MARKDOWN_TOOLS.map((tool) => (
              <button
                key={tool.label}
                type="button"
                className={button({ tone: "tertiary", small: true })}
                onClick={() => insertTool(tool)}
              >
                {tool.label}
              </button>
            ))}
          </div>
          <textarea
            ref={bodyRef}
            className={textarea}
            aria-label="내용"
            placeholder="내용"
            rows={14}
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
          <p className="m-0 text-right font-mono text-[0.75rem] text-ink-faint">{content.length}자</p>
          {isGuestWriter && (
            <>
              <input
                className={input}
                aria-label="닉네임"
                placeholder="닉네임 (선택, 비워 두면 ㅇㅇ)"
                maxLength={50}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
              />
              <input
                className={input}
                type="password"
                aria-label="비밀번호"
                placeholder="비밀번호 (4자 이상, 수정·삭제 때 필요)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </>
          )}
          <button type="submit" disabled={createMutation.isPending} className={`${button()} ${submitEnd}`}>
            {createMutation.isPending ? "올리는 중..." : "글쓰기"}
          </button>
        </form>
      )}
    </div>
  );
}

export default Write;
