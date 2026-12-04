import { Link } from "react-router-dom";
import { pageTitle } from "../ui/classes";

function Home() {
  return (
    <div>
      <h2 className={pageTitle}>Welcome to Orbit</h2>
      <p>자유롭게 글을 쓰고 댓글로 소통하는 커뮤니티입니다.</p>
      <Link to="/posts">게시판 바로가기 →</Link>
    </div>
  );
}

export default Home;
