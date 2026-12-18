// 목록에 보일 본문 미리보기. 마크다운 문법을 걷어내고 공백을 줄인 뒤 글자 수(코드 포인트) 기준으로 자른다.
// 서버 응답은 그대로 두고 화면에서만 만든다 (API 계약 변경 없음)
export const PREVIEW_MAX = 120;

export function previewText(content: string | null | undefined, max: number = PREVIEW_MAX): string {
  if (!content) return "";
  const plain = content
    .replace(/```[\s\S]*?```/g, " ") // 코드 블록
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ") // 이미지
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // 링크는 글자만
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "") // 제목·인용·목록 표시
    .replace(/\*\*|__|~~|`/g, "") // 굵게·취소선·코드 표시
    .replace(/\s+/g, " ")
    .trim();
  const chars = [...plain];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : plain;
}
