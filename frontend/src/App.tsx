import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter as Router, Route, Routes } from "react-router-dom";
import { queryClient } from "./lib/queryClient";
import Header from "./components/Header";
import Footer from "./components/Footer";
import Home from "./pages/Home";
import About from "./pages/About";
import Contact from "./pages/Contact";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Posts from "./pages/Posts";
import PostDetail from "./pages/PostDetail";
import Write from "./pages/Write";
import Search from "./pages/Search";
import Profile from "./pages/Profile";
import NotFound from "./pages/NotFound";
import AdminGuard from "./components/admin/AdminGuard";
import LoginPage from "./pages/admin/LoginPage";
import DashboardPage from "./pages/admin/DashboardPage";
import MembersPage from "./pages/admin/MembersPage";
import MemberDetailPage from "./pages/admin/MemberDetailPage";
import ContentPage from "./pages/admin/ContentPage";
import ReportsPage from "./pages/admin/ReportsPage";
import NominationsPage from "./pages/admin/NominationsPage";
import TermPage from "./pages/admin/TermPage";
import LogsPage from "./pages/admin/LogsPage";
import Notifications from "./pages/Notifications";
import { siteMain } from "./ui/classes";

// 상단 메뉴 + 가운데 정렬 본문 (사이드바 없음). 본문 너비와 여백은 siteMain에서 정한다
function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Router>
        <Header />
        <main className={siteMain}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/posts" element={<Posts />} />
            <Route path="/write" element={<Write />} />
            <Route path="/search" element={<Search />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/posts/:postId" element={<PostDetail />} />
            <Route path="/users/:userId" element={<Profile />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/admin/login" element={<LoginPage />} />
            <Route path="/admin" element={<AdminGuard />}>
              <Route index element={<DashboardPage />} />
              <Route path="members" element={<MembersPage />} />
              <Route path="members/:memberId" element={<MemberDetailPage />} />
              <Route path="content" element={<ContentPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="nominations" element={<NominationsPage />} />
              <Route path="term" element={<TermPage />} />
              <Route path="logs" element={<LogsPage />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
        <Footer />
      </Router>
    </QueryClientProvider>
  );
}

export default App;
