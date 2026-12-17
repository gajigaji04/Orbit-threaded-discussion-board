// /admin 아래의 접근 가드와 관리자 화면 틀.
// 판정은 auth/access.ts의 adminAccess가 한다 (역할·상태·임기는 서버 응답 기준).
import { useEffect } from "react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { setCsrfToken, setUnauthorizedHandler } from "../../auth/session";
import { adminAccess, type AdminAccess } from "../../auth/access";
import { authKeys, ADMIN_KEY, useAuth, useLogout } from "../../queries/auth";
import { useAcceptNomination, useRejectNomination } from "../../queries/admin";
import type { AuthSession } from "../../types";
import { ROLE_LABEL, shortDateTime } from "../../utils/adminFormat";
import { useDocumentTitle } from "../../utils/useDocumentTitle";
import { adminNav, adminNavLink, button, buttonRow, card, error as errorCls, loading, notice, pageTitle } from "../../ui/classes";
import { ErrorText } from "./AdminUi";

// 가드 상태별 문서 제목. null이면 하위 관리자 화면이 제목을 정한다 (자식 effect가 먼저 실행되므로 덮어쓰지 않도록)
const GUARD_TITLE: Record<AdminAccess["kind"], string | null> = {
  checking: "관리자 확인 중",
  anonymous: null,
  nominee: "관리자 권한 없음",
  admin: null,
};

const NAV: { to: string; label: string }[] = [
  { to: "/admin", label: "대시보드" },
  { to: "/admin/members", label: "회원" },
  { to: "/admin/content", label: "게시글·댓글" },
  { to: "/admin/reports", label: "신고" },
  { to: "/admin/nominations", label: "지명" },
  { to: "/admin/term", label: "임기" },
  { to: "/admin/logs", label: "감사 로그" },
];

export default function AdminGuard() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const auth = useAuth();

  // API가 401을 주면 (세션 만료·정지) 로그인 상태를 지워 로그인 화면으로 보낸다
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCsrfToken(null);
      queryClient.setQueryData(authKeys.me, null);
      queryClient.removeQueries({ queryKey: ADMIN_KEY });
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient]);

  const access = adminAccess(auth.data);
  useDocumentTitle(auth.isError ? "관리자 연결 오류" : GUARD_TITLE[access.kind]);

  if (auth.isError) {
    return (
      <div>
        <h2 className={pageTitle}>관리자</h2>
        <p role="alert" className={errorCls}>
          서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.
        </p>
        <div className={buttonRow}>
          <button className={button()} onClick={() => auth.refetch()}>
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  switch (access.kind) {
    case "checking":
      return <p className={loading}>확인 중</p>;
    case "anonymous":
      return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
    case "nominee":
      return <NomineeNotice session={access.session} />;
    case "admin":
      return (
        <div>
          <AdminHeader session={access.session} />
          <Outlet />
        </div>
      );
  }
}

// 관리자가 아닌 로그인 회원. 대기 중인 지명이 있으면 수락·거절을 보여 준다
function NomineeNotice({ session }: { session: AuthSession }) {
  const pending = session.adminTerm.pendingNomination;
  const accept = useAcceptNomination();
  const reject = useRejectNomination();
  const logout = useLogout();
  return (
    <div>
      <h2 className={pageTitle}>관리자</h2>
      <p className={notice}>이 계정에는 관리자 권한이 없습니다.</p>
      {pending && (
        <section className={card} aria-label="관리자 지명">
          <p className="m-0">관리자 지명을 받았습니다. 응답 기한: {shortDateTime(pending.expiresAt)}</p>
          <div className={buttonRow}>
            <button className={button()} disabled={accept.isPending || reject.isPending} onClick={() => accept.mutate(pending.id)}>
              수락
            </button>
            <button
              className={button({ tone: "danger" })}
              disabled={accept.isPending || reject.isPending}
              onClick={() => reject.mutate(pending.id)}
            >
              거절
            </button>
          </div>
          <ErrorText error={accept.error} fallback="지명 수락에 실패했습니다." />
          <ErrorText error={reject.error} fallback="지명 거절에 실패했습니다." />
        </section>
      )}
      <div className={buttonRow}>
        <button className={button({ tone: "secondary", small: true })} disabled={logout.isPending} onClick={() => logout.mutate()}>
          로그아웃
        </button>
      </div>
    </div>
  );
}

function AdminHeader({ session }: { session: AuthSession }) {
  const logout = useLogout();
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
        <p className="m-0 text-[0.9rem] text-ink-soft">
          {session.user.username} · {ROLE_LABEL[session.user.role]}
          {session.adminTerm.adminExpiresAt && <> · 임기 {shortDateTime(session.adminTerm.adminExpiresAt)}까지</>}
        </p>
        <button className={button({ tone: "secondary", small: true })} disabled={logout.isPending} onClick={() => logout.mutate()}>
          로그아웃
        </button>
      </div>
      <nav aria-label="관리자 메뉴" className={adminNav}>
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === "/admin"} className={adminNavLink}>
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
