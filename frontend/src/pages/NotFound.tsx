import { Link } from "react-router-dom";
import { card, pageTitle } from "../ui/classes";
import { useDocumentTitle } from "../utils/useDocumentTitle";

// 등록되지 않은 주소 (클라이언트 라우트의 마지막 대체 화면)
function NotFound() {
  useDocumentTitle("페이지를 찾을 수 없습니다");
  return (
    <div>
      <h2 className={pageTitle}>페이지를 찾을 수 없습니다</h2>
      <section className={card}>
        <p className="m-0">주소가 바뀌었거나 없는 페이지입니다.</p>
        <p className="mt-3 mb-0">
          <Link to="/">홈으로 돌아가기</Link>
        </p>
      </section>
    </div>
  );
}

export default NotFound;
