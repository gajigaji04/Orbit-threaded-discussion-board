// 알림 목록 (/notifications). 본인 알림만 최신순으로 보이고, 읽음 처리는 활성 회원만 한다 (서버 규칙과 같다).
import { Link, useSearchParams } from "react-router-dom";
import { loginState } from "../utils/returnTo";
import Pager from "../components/Pager";
import { useAuth } from "../queries/auth";
import { useMarkAllNotificationsRead, useNotifications, useUnreadCount } from "../queries/notifications";
import { button, card, error as errorCls, loading, notice, pageTitle, rowSub } from "../ui/classes";
import type { NotificationType } from "../types";
import { formatDate } from "../utils/formatDate";
import { PAGE_SIZE, parsePage } from "../utils/pagination";
import { useDocumentTitle } from "../utils/useDocumentTitle";

const MESSAGE: Record<NotificationType, string> = {
  COMMENT_ON_POST: "내 글에 새 댓글이 달렸습니다.",
  REPLY_TO_COMMENT: "내 댓글에 새 답글이 달렸습니다.",
};

function Notifications() {
  useDocumentTitle("알림");
  const [params, setParams] = useSearchParams();
  const page = parsePage(params.get("page"));
  const auth = useAuth();
  const signedIn = Boolean(auth.data);
  const isActive = auth.data?.user.status === "ACTIVE";

  const list = useNotifications(page, PAGE_SIZE, signedIn);
  const unread = useUnreadCount(signedIn);
  const markAll = useMarkAllNotificationsRead();

  if (auth.data === undefined) return <p className={loading}>불러오는 중...</p>;
  if (auth.data === null) {
    return (
      <div>
        <h2 className={pageTitle}>알림</h2>
        <p className={notice}>
          알림은 로그인한 회원에게만 보입니다.{" "}
          <Link to="/login" state={loginState()}>
            로그인
          </Link>
        </p>
      </div>
    );
  }

  const goPage = (next: number) => {
    const search = new URLSearchParams(params);
    if (next > 1) search.set("page", String(next));
    else search.delete("page");
    setParams(search);
  };

  const unreadCount = unread.data?.count ?? 0;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 className={pageTitle}>알림</h2>
        {isActive && unreadCount > 0 && (
          <button
            type="button"
            className={button({ tone: "secondary", small: true })}
            disabled={markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            모두 읽음으로 표시
          </button>
        )}
      </div>

      {!isActive && <p className={notice}>정지된 계정은 알림을 읽음으로 바꿀 수 없습니다. 목록만 볼 수 있습니다.</p>}
      {list.isPending && <p className={loading}>불러오는 중...</p>}
      {list.isError && <p className={errorCls}>알림을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>}
      {list.data && list.data.items.length === 0 && <p className={rowSub}>받은 알림이 없습니다.</p>}

      {list.data?.items.map((n) => (
        <article key={n.id} className={card} aria-label={n.isRead ? "읽은 알림" : "읽지 않은 알림"}>
          <p className="m-0 text-[0.95rem]">
            {!n.isRead && <strong className="mr-1 text-accent">새 알림</strong>}
            {MESSAGE[n.type]}
          </p>
          <p className={rowSub}>
            <time dateTime={n.createdAt}>{formatDate(n.createdAt)}</time>
            {" · "}
            <Link to={`/posts/${n.postId}`}>글 보기</Link>
          </p>
        </article>
      ))}

      {list.data && <Pager page={page} total={list.data.total} label="알림 페이지" onChange={goPage} />}
    </div>
  );
}

export default Notifications;
