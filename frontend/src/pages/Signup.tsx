// 회원가입 (/signup). 가입 성공 뒤에는 세션을 만들지 않으므로 로그인 화면으로 안내한다.
// 입력 검사는 화면에서 먼저 하고, 최종 판단은 서버가 한다 (공백 제거, 길이, 형식, 재가입 차단).
import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth, useSignup } from "../queries/auth";
import { getErrorCode, getErrorStatus, getErrorMessage } from "../utils/apiError";
import { useDocumentTitle } from "../utils/useDocumentTitle";
import {
  button,
  buttonRow,
  error as errorCls,
  field,
  fieldLabel,
  formColumn,
  input,
  notice,
  pageTitle,
} from "../ui/classes";

// 서버 규칙과 맞춘다 (아이디·닉네임 50자, 이메일 100자). 길이는 글자 수(코드 포인트) 기준
const USERNAME_MAX = 50;
const NICKNAME_MAX = 50;
const EMAIL_MAX = 100;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const charLength = (s: string) => [...s].length;

// 화면 검사. 통과하면 null, 아니면 안내 문구
export function validateSignup(v: {
  username: string;
  nickname: string;
  email: string;
  password: string;
}): string | null {
  const username = v.username.trim();
  const nickname = v.nickname.trim();
  const email = v.email.trim();
  if (username === "") return "아이디를 입력하세요.";
  if (charLength(username) > USERNAME_MAX) return `아이디는 ${USERNAME_MAX}자 이하로 입력하세요.`;
  if (charLength(nickname) > NICKNAME_MAX) return `닉네임은 ${NICKNAME_MAX}자 이하로 입력하세요.`;
  if (email === "") return "이메일을 입력하세요.";
  if (charLength(email) > EMAIL_MAX) return `이메일은 ${EMAIL_MAX}자 이하로 입력하세요.`;
  if (!EMAIL_RE.test(email)) return "이메일 형식이 올바르지 않습니다.";
  if (v.password === "") return "비밀번호를 입력하세요.";
  return null;
}

export default function Signup() {
  useDocumentTitle("회원가입");
  const auth = useAuth();
  const signup = useSignup();
  const [username, setUsername] = useState("");
  const [nickname, setNickname] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [validation, setValidation] = useState<string | null>(null);

  // 이미 로그인된 활성 회원은 가입 화면을 쓸 필요가 없다
  if (auth.data?.user.status === "ACTIVE") return <Navigate to="/" replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const message = validateSignup({ username, nickname, email, password });
    setValidation(message);
    if (message) return;
    signup.mutate({
      username: username.trim(),
      email: email.trim(),
      password,
      // 닉네임을 비우면 서버가 아이디를 기본값으로 쓴다
      ...(nickname.trim() !== "" ? { nickname: nickname.trim() } : {}),
    });
  };

  const status = getErrorStatus(signup.error);
  const code = getErrorCode(signup.error);

  // 서버 오류 문구는 영어이므로 화면에는 상태와 코드로 고른 한국어만 쓴다
  const serverMessage = (() => {
    if (code && ["USERNAME_BLANK", "EMAIL_BLANK", "USERNAME_INVALID_CHARS", "EMAIL_INVALID_CHARS"].includes(code))
      return getErrorMessage(signup.error, "입력값을 확인하세요.");
    if (status === 409) return "이미 사용 중이거나 사용할 수 없는 아이디 또는 이메일입니다.";
    if (status === 400) return "입력값을 다시 확인해 주세요.";
    return "가입에 실패했습니다. 잠시 후 다시 시도하세요.";
  })();

  if (signup.isSuccess) {
    return (
      <div>
        <h2 className={pageTitle}>회원가입</h2>
        <div role="status" className={notice}>
          <p className="m-0">가입이 완료되었습니다. 이제 로그인할 수 있습니다.</p>
        </div>
        <div className={buttonRow}>
          <Link to="/login" className={button()}>
            로그인하러 가기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2 className={pageTitle}>회원가입</h2>
      <form className={formColumn} onSubmit={submit} noValidate>
        <label className={field}>
          <span className={fieldLabel}>아이디</span>
          <input
            className={input}
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className={field}>
          <span className={fieldLabel}>닉네임 (선택)</span>
          <input className={input} value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </label>
        <label className={field}>
          <span className={fieldLabel}>이메일</span>
          <input
            className={input}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className={field}>
          <span className={fieldLabel}>비밀번호</span>
          <input
            className={input}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <div className={buttonRow}>
          <button type="submit" className={button()} disabled={signup.isPending}>
            회원가입
          </button>
        </div>
      </form>

      <p className="mt-4 text-[0.92rem] text-ink-soft">
        이미 회원이라면 <Link to="/login">로그인</Link>하세요.
      </p>

      {validation && (
        <p role="alert" className={errorCls}>
          {validation}
        </p>
      )}
      {signup.isError && (
        <p role="alert" className={errorCls}>
          {serverMessage}
        </p>
      )}
    </div>
  );
}
