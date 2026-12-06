import { previewText, PREVIEW_MAX } from "./preview";

test("빈 본문은 빈 문자열이다", () => {
  expect(previewText(null)).toBe("");
  expect(previewText("")).toBe("");
});

test("마크다운 기호를 걷어내고 공백을 한 칸으로 줄인다", () => {
  expect(previewText("# 제목\n\n**굵게** 그리고 `코드`\n- 항목  [링크](https://example.com)")).toBe(
    "제목 굵게 그리고 코드 항목 링크",
  );
});

test("코드 블록과 이미지는 미리보기에서 뺀다", () => {
  expect(previewText("앞\n```js\nconst a = 1;\n```\n![그림](a.png)뒤")).toBe("앞 뒤");
});

test("길이가 넘으면 잘라서 말줄임표를 붙인다 (글자 단위)", () => {
  const long = "가".repeat(PREVIEW_MAX + 5);
  const out = previewText(long);
  expect([...out].length).toBe(PREVIEW_MAX + 1);
  expect(out.endsWith("…")).toBe(true);
});

test("한도 이내 글은 그대로 둔다", () => {
  expect(previewText("짧은 글", 10)).toBe("짧은 글");
});
