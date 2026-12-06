// 본문 서식 도구: 선택 영역을 마크다운 문법으로 감싸거나, 줄 앞에 문법 기호를 붙인다.
// 화면과 떨어진 순수 함수라 따로 검사한다. 저장된 글은 문법 그대로 보인다 (렌더링은 라이브러리 승인 후).
export type MarkdownTool = {
  label: string;
  // 선택 영역이 없을 때 넣는 자리표시 글
  placeholder: string;
  // 선택 영역을 앞뒤 문법으로 감싼다
  wrap?: [string, string];
  // 줄 맨 앞에 붙인다 (제목, 인용, 목록)
  linePrefix?: string;
};

export const MARKDOWN_TOOLS: MarkdownTool[] = [
  { label: "굵게", placeholder: "굵은 글", wrap: ["**", "**"] },
  { label: "기울임", placeholder: "기울인 글", wrap: ["*", "*"] },
  { label: "코드", placeholder: "코드", wrap: ["`", "`"] },
  { label: "제목", placeholder: "제목", linePrefix: "## " },
  { label: "인용", placeholder: "인용", linePrefix: "> " },
  { label: "목록", placeholder: "항목", linePrefix: "- " },
];

export type ToolResult = { value: string; start: number; end: number };

// 커서 위치(start, end)를 받아 바뀐 본문과 새 선택 영역을 돌려준다
export function applyTool(value: string, start: number, end: number, tool: MarkdownTool): ToolResult {
  if (tool.linePrefix !== undefined) {
    // 첫 줄 맨 앞은 줄 시작이다 (lastIndexOf에 -1을 넘기지 않도록 따로 처리)
    const lineStart = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
    const shift = tool.linePrefix.length;
    return {
      value: value.slice(0, lineStart) + tool.linePrefix + value.slice(lineStart),
      start: start + shift,
      end: end + shift,
    };
  }
  const [open, close] = tool.wrap ?? ["", ""];
  const selected = value.slice(start, end) || tool.placeholder;
  return {
    value: value.slice(0, start) + open + selected + close + value.slice(end),
    start: start + open.length,
    end: start + open.length + selected.length,
  };
}
