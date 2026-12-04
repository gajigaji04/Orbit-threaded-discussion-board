// 관리자 로그인 (/admin/login). 로그인 후 /admin 가드가 권한·정지·지명 상태를 판정한다.
import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth, useLogin } from "../../queries/auth";
import { getErrorBody, getErrorCode, getErrorMessage } from "../../utils/apiError";
import { shortDateTime } from "../../utils/adminFormat";
import { button, buttonRow, error as errorCls, field, fieldLabel, formColumn, input, notice, pageTitle } from "../../ui/classes";

export default function LoginPage() {
  const auth = useAuth();
  const login = useLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [validation, setValidation] = useState<string | null>(null);

  // 이미 로그인되어 있으면 관리자 화면으로 보낸다 (권한 판정은 가드가 한다)
  if (auth.data) return <Navigate to="/admin" replace />;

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
      <h2 className={pageTitle}>관리자 로그인</h2>
      <form className={formColumn} onSubmit={submit} noValidate>
        <label className={field}>
          <span className={fieldLabel}>이메일</span>
          <input className={input} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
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
