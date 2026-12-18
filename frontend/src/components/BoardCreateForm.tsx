// 게시판 만들기 (2026-12-17). 회원과 비회원 모두 쓸 수 있다. 비회원은 닉네임을 적을 수 있다.
// 만든 게시판의 쓰기 권한은 모두에게 열려 있다. 비회원 IP는 서버에 관리자용으로만 저장된다.
import { useState, type FormEvent } from "react";
import { useAuth } from "../queries/auth";
import { useCreateBoard } from "../queries/boards";
import { getErrorMessage } from "../utils/apiError";
import {
  button,
  buttonRow,
  error as errorCls,
  field,
  fieldLabel,
  formColumn,
  input,
  success,
  textarea,
} from "../ui/classes";

function BoardCreateForm() {
  const auth = useAuth();
  const create = useCreateBoard();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [nickname, setNickname] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  // 정지 회원은 서버가 막으므로 버튼을 숨긴다. 확인 중에도 숨긴다
  const status = auth.data === undefined ? "checking" : auth.data === null ? "guest" : auth.data.user.status;
  if (status === "checking" || status === "SUSPENDED" || status === "WITHDRAWN") return null;
  const isGuest = status === "guest";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() === "") {
      setLocalError("게시판 이름을 입력하세요.");
      return;
    }
    setLocalError(null);
    create.mutate(
      {
        name: name.trim(),
        description: description.trim() === "" ? undefined : description.trim(),
        nickname: isGuest && nickname.trim() !== "" ? nickname.trim() : undefined,
      },
      {
        onSuccess: (board) => {
          setDone(`'${board.name}' 게시판을 만들었습니다.`);
          setName("");
          setDescription("");
          setNickname("");
          setOpen(false);
        },
      },
    );
  };

  if (!open) {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button type="button" className={button({ tone: "secondary", small: true })} onClick={() => setOpen(true)}>
          게시판 만들기
        </button>
        {done && <p className={`${success} m-0`}>{done}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className={`${formColumn} mb-4`} aria-label="게시판 만들기 양식">
      <label className={field}>
        <span className={fieldLabel}>게시판 이름 (50자 이하)</span>
        <input className={input} value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className={field}>
        <span className={fieldLabel}>소개 (선택, 200자 이하)</span>
        <textarea
          className={textarea}
          value={description}
          maxLength={200}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      {isGuest && (
        <label className={field}>
          <span className={fieldLabel}>닉네임 (선택, 50자 이하)</span>
          <input className={input} value={nickname} maxLength={50} onChange={(e) => setNickname(e.target.value)} />
        </label>
      )}
      {localError && <p className={errorCls}>{localError}</p>}
      {create.isError && <p className={errorCls}>{getErrorMessage(create.error, "게시판을 만들지 못했습니다.")}</p>}
      <div className={buttonRow}>
        <button type="submit" className={button()} disabled={create.isPending}>
          만들기
        </button>
        <button type="button" className={button({ tone: "tertiary", small: true })} onClick={() => setOpen(false)}>
          취소
        </button>
      </div>
    </form>
  );
}

export default BoardCreateForm;
