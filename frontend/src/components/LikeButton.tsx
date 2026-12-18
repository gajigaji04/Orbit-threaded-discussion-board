// 좋아요 버튼. 활성 회원만 누를 수 있고, 나머지는 수만 본다 (docs/04 좋아요 절, 정지 회원은 추가·취소 모두 막힘)
// 요청 중에는 버튼을 막아 중복 클릭을 피한다. 성공하면 목록과 상세 캐시를 서버 수치로 맞춘다
import { useRef } from "react";
import { Link } from "react-router-dom";
import { loginState } from "../utils/returnTo";
import { useAuth } from "../queries/auth";
import { useLikePost } from "../queries/posts";
import { getErrorMessage } from "../utils/apiError";
import { button, error as errorCls } from "../ui/classes";

interface LikeButtonProps {
  postId: number | string;
  likeCount?: number;
  likedByMe?: boolean;
}

function LikeButton({ postId, likeCount = 0, likedByMe = false }: LikeButtonProps) {
  const auth = useAuth();
  const like = useLikePost(String(postId));
  // 상태 갱신보다 먼저 두 번 눌리는 경우를 막는 표식 (렌더 전에 바뀌어야 한다)
  const busy = useRef(false);

  const countText = `좋아요 ${likeCount}`;
  const status = auth.data === undefined ? "checking" : auth.data === null ? "guest" : auth.data.user.status;

  if (status !== "ACTIVE") {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-[0.85rem] text-ink-soft">
        <span>{countText}</span>
        {status === "guest" && (
          <Link to="/login" state={loginState()} className="text-[0.85rem]">
            로그인하고 좋아요 누르기
          </Link>
        )}
        {status === "SUSPENDED" && <span className="text-ink-faint">정지 중에는 좋아요를 누를 수 없습니다.</span>}
      </span>
    );
  }

  const toggle = () => {
    if (busy.current || like.isPending) return;
    busy.current = true;
    like.mutate(!likedByMe, {
      onSettled: () => {
        busy.current = false;
      },
    });
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={button({ tone: "secondary", small: true })}
        aria-pressed={likedByMe}
        disabled={like.isPending}
        onClick={toggle}
      >
        {countText}
      </button>
      {like.isError && (
        <span role="alert" className={`${errorCls} px-2 py-0.5`}>
          {getErrorMessage(like.error, "좋아요를 처리하지 못했습니다.")}
        </span>
      )}
    </span>
  );
}

export default LikeButton;
