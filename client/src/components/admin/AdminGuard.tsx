// /admin 아래의 접근 가드와 관리자 화면 틀.
// 판정은 auth/access.ts의 adminAccess가 한다 (역할·상태·임기는 서버 응답 기준).
import { useEffect } from "react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { setCsrfToken, setUnauthorizedHandler } from "../../auth/session";
import { adminAccess } from "../../auth/access";
import { authKeys, ADMIN_KEY, useAuth, useLogout } from "../../queries/auth";
import { useAcceptNomination, useRejectNomination } from "../../queries/admin";
import type { AuthSession } from "../../types";
import { ROLE_LABEL, shortDateTime } from "../../utils/adminFormat";
import { adminNav, adminNavLink, button, buttonRow, card, error as errorCls, loading, notice, pageTitle } from "../../ui/classes";
import { ErrorText } from "./AdminUi";

const NAV: { to: string; label: string }[] = [
  { to: "/admin", label: "대시보드" },
  { to: "/admin/members", label: "회원" },
  { to: "/admin/content", label: "게시글·댓글" },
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

  const access = adminAccess(auth.data);
  switch (access.kind) {
    case "checking":
      return <p className={loading}>확인 중</p>;
    case "anonymous":
      return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
    case "withdrawn":
      return <Notice title="탈퇴한 계정입니다." />;
    case "suspended":
      return <Notice title="정지된 계정입니다. 관리자 화면을 이용할 수 없습니다." />;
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

function Notice({ title }: { title: string }) {
  return (
    <div>
      <h2 className={pageTitle}>관리자</h2>
      <p className={notice}>{title}</p>
    </div>
  );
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
        <button className={button({ small: true })} disabled={logout.isPending} onClick={() => logout.mutate()}>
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
        <button className={button({ small: true })} disabled={logout.isPending} onClick={() => logout.mutate()}>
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
