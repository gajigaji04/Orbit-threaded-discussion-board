import { describe, expect, it } from "vitest";
import { applyTool, MARKDOWN_TOOLS } from "./markdownTools";

const tool = (label: string) => MARKDOWN_TOOLS.find((t) => t.label === label)!;

describe("applyTool", () => {
  it("선택 영역을 굵게 문법으로 감싸고 선택을 그대로 둔다", () => {
    expect(applyTool("가나다", 1, 2, tool("굵게"))).toEqual({ value: "가**나**다", start: 3, end: 4 });
  });

  it("선택이 없으면 자리표시 글을 넣고 그 글을 선택한다", () => {
    expect(applyTool("가", 1, 1, tool("굵게"))).toEqual({ value: "가**굵은 글**", start: 3, end: 7 });
  });

  it("제목 도구는 커서가 있는 줄의 맨 앞에 기호를 붙인다", () => {
    // "첫 줄\n둘째": 둘째 줄 시작은 4번째 글자
    expect(applyTool("첫 줄\n둘째", 4, 4, tool("제목"))).toEqual({ value: "첫 줄\n## 둘째", start: 7, end: 7 });
  });

  it("본문 첫 줄의 맨 앞에서도 기호를 줄 시작에 붙인다", () => {
    expect(applyTool("\n가", 0, 0, tool("인용"))).toEqual({ value: "> \n가", start: 2, end: 2 });
  });
});
