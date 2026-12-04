import { useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter as Router, Route, Routes } from "react-router-dom";
import { queryClient } from "./lib/queryClient";
import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import Footer from "./components/Footer";
import Home from "./pages/Home";
import About from "./pages/About";
import Contact from "./pages/Contact";
import Posts from "./pages/Posts";
import PostDetail from "./pages/PostDetail";

// 본문 영역: 여백과 최대 너비, 페이지 전환 애니메이션 (자식 요소에 적용)
const mainCls =
  "min-w-0 flex-1 px-[48px] pt-[40px] pb-[72px] max-[960px]:px-[28px] max-[960px]:pt-[32px] max-[960px]:pb-[56px] max-[720px]:px-[16px] max-[720px]:pt-[24px] max-[720px]:pb-[48px] [&>*]:max-w-[760px] [&>*]:animate-page-in";

function App() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  return (
    <QueryClientProvider client={queryClient}>
      <Router>
        <Header toggleSidebar={() => setIsSidebarOpen((open) => !open)} />
        <div className="flex w-full flex-1 items-stretch max-[720px]:flex-col">
          <Sidebar isOpen={isSidebarOpen} />
          <main className={mainCls}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/posts" element={<Posts />} />
              <Route path="/posts/:postId" element={<PostDetail />} />
              <Route path="/about" element={<About />} />
              <Route path="/contact" element={<Contact />} />
            </Routes>
          </main>
        </div>
        <Footer />
      </Router>
    </QueryClientProvider>
  );
}

export default App;
