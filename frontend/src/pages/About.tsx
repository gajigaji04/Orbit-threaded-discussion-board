import { card, pageTitle } from "../ui/classes";
import { useDocumentTitle } from "../utils/useDocumentTitle";

function About() {
  useDocumentTitle("소개");
  return (
    <div>
      <h2 className={pageTitle}>소개</h2>
      <section className={card}>
        <p className="m-0">Orbit은 글과 댓글로 소통하는 커뮤니티 게시판입니다.</p>
      </section>
    </div>
  );
}

export default About;
