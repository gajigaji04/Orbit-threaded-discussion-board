// 머리글의 알림 링크 (2026-12-17). 로그인한 회원에게만 보이고, 읽지 않은 수를 함께 보여 준다.
import { Link } from "react-router-dom";
import { useAuth } from "../queries/auth";
import { useUnreadCount } from "../queries/notifications";
import { button } from "../ui/classes";

function NotificationLink() {
  const auth = useAuth();
  const signedIn = Boolean(auth.data);
  const unread = useUnreadCount(signedIn);
  if (!signedIn) return null;
  const count = unread.data?.count ?? 0;
  return (
    <Link to="/notifications" className={button({ tone: "secondary", small: true })}>
      {count > 0 ? `알림 (${count})` : "알림"}
    </Link>
  );
}

export default NotificationLink;
