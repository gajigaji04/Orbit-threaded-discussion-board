import { useEffect } from "react";

const APP_NAME = "Orbit";

// 페이지 제목을 "페이지 · Orbit" 형식으로 맞춘다. 빈 문자열이면 앱 이름만 쓴다.
// null이면 아무것도 바꾸지 않는다 (하위 화면이 제목을 정하는 경우. 부모 effect가 자식 제목을 덮지 않게 한다)
export function useDocumentTitle(title: string | null): void {
  useEffect(() => {
    if (title === null) return;
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
}
