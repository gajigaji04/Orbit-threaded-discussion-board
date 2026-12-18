// 일반 회원 로그인 (/login). 로그인에 성공하면 홈으로 보낸다.
// 관리자 로그인(/admin/login)과 같은 API를 쓰지만, 권한 판정은 관리자 가드가 맡는다.
import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth, useLogin } from "../queries/auth";
import { getErrorBody, getErrorCode, getErrorMessage } from "../utils/apiError";
import { fromState } from "../utils/returnTo";
import { shortDateTime } from "../utils/adminFormat";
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

export default function Login() {
  useDocumentTitle("로그인");
  const auth = useAuth();
  const login = useLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [validation, setValidation] = useState<string | null>(null);
  const location = useLocation();
  const from = fromState(location.state);

  // 이미 로그인된 활성 회원이면 보던 화면(없으면 홈)으로 보낸다
  if (auth.data?.user.status === "ACTIVE") return <Navigate to={from ?? "/"} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim() === "" || password === "") {
      setValidation("이메일과 비밀번호를 입력하세요.");
      return;
    }
    setValidation(null);
    login.mutate({ email: email.trim(), password });
  };

  const body = getErrorBody(login.error);
  const code = getErrorCode(login.error);

  return (
    <div>
      <h2 className={pageTitle}>로그인</h2>
      <form className={formColumn} onSubmit={submit} noValidate>
        <label className={field}>
          <span className={fieldLabel}>이메일</span>
          <input
            className={input}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className={field}>
          <span className={fieldLabel}>비밀번호</span>
          <input
            className={input}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <div className={buttonRow}>
          <button type="submit" className={button()} disabled={login.isPending}>
            로그인
          </button>
        </div>
      </form>

      <p className="mt-4 text-[0.92rem] text-ink-soft">
        아직 회원이 아니라면 <Link to="/signup">회원가입</Link>을 하세요.
      </p>

      {validation && (
        <p role="alert" className={errorCls}>
          {validation}
        </p>
      )}
      {login.isError && code === "ACCOUNT_SUSPENDED" && (
        <div role="alert" className={notice}>
          <p className="m-0">정지된 계정입니다.</p>
          {body.suspendReason && <p className="m-0">사유: {body.suspendReason}</p>}
          <p className="m-0">해제 예정: {body.suspendedUntil ? shortDateTime(body.suspendedUntil) : "무기한"}</p>
        </div>
      )}
      {login.isError && code === "LOGIN_RATE_LIMITED" && (
        <p role="alert" className={errorCls}>
          {getErrorMessage(login.error, "로그인 시도가 너무 많습니다.")}
          {typeof body.retryAfterSec === "number" && ` (${body.retryAfterSec}초 후 다시 시도)`}
        </p>
      )}
      {login.isError && code !== "ACCOUNT_SUSPENDED" && code !== "LOGIN_RATE_LIMITED" && (
        <p role="alert" className={errorCls}>
          {getErrorMessage(login.error, "로그인에 실패했습니다.")}
        </p>
      )}
    </div>
  );
}
