// 공통 디자인 규칙 (Retro Web). 화면마다 스타일을 새로 만들지 않고 여기 있는 묶음을 쓴다.
// 색은 index.css의 @theme 토큰만 쓴다. 구분선은 얇은 실선과 점선, 포인트는 잉크색과 블루 링크다.
// 여러 곳에서 같은 속성을 나눠 갖지 않도록 묶음마다 역할을 나눴다 (충돌 시 생성 순서에 따라 결과가 달라지므로).

// ───────── 레이아웃 ─────────

// 사이트 머리글: 아이보리 면 + 위 줄(이름·동작) + 아래 줄(메뉴 띠). 사이드바 없음
export const siteHeader = "border-b-2 border-rule bg-paper text-ink";
export const siteHeaderInner =
  "mx-auto flex w-full max-w-[880px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 max-[720px]:px-4";
// 사이트 이름 (픽셀 글꼴). 머리글 안에서는 방문 색과 호버 배경을 쓰지 않는다
export const siteTitle =
  "inline-flex items-center gap-2 font-pixel text-[1.3rem] font-bold tracking-[0.02em] text-brand no-underline visited:text-brand hover:bg-transparent hover:text-link max-[720px]:text-[1.1rem]";
export const siteNav = "flex flex-wrap items-center gap-x-1 gap-y-1 font-pixel text-[0.95rem]";
// 메뉴 항목: 현재 페이지는 밝은 면에 잉크 글자로 뒤집힌다
export const siteNavLink =
  "border-b-2 border-transparent px-2 py-1 text-brand no-underline visited:text-brand hover:bg-transparent hover:text-link aria-[current=page]:border-brand aria-[current=page]:font-bold aria-[current=page]:text-brand";

// 본문: 가운데 정렬된 좁은 단
export const siteMain =
  "mx-auto w-full max-w-[880px] flex-1 px-5 pt-8 pb-14 max-[720px]:px-4 max-[720px]:pt-5 max-[720px]:pb-10 [&>*]:animate-page-in";

// ───────── 제목 ─────────
const pageTitleBase =
  "flex items-baseline gap-3 before:content-[''] before:size-2.5 before:shrink-0 before:-translate-y-[2px] before:bg-brand before:shadow-[3px_3px_0_var(--color-rule)]";

// 페이지 제목: 잉크 괘선 + 픽셀 사각점
export const pageTitle = `${pageTitleBase} mb-6 border-b-2 border-brand pb-2 text-[1.6rem] max-[720px]:text-[1.35rem]`;
// 제목 줄 머리글: 제목과 오른쪽 동작을 한 줄에 두고, 괘선은 줄 전체가 가진다
export const pageHead = "mb-6 flex flex-wrap items-end justify-between gap-3 border-b-2 border-brand pb-2";
export const pageTitleInline = `${pageTitleBase} text-[1.6rem] max-[720px]:text-[1.35rem]`;
// 글 상세 제목: 괘선 없이 크게
export const articleTitle = `${pageTitleBase} mb-1 text-[1.8rem] leading-[1.3] max-[720px]:text-[1.4rem]`;

// 구획 머리글 (댓글 목록, 관리자 섹션)
export const sectionTitle = "mb-3 flex items-center gap-2 font-pixel text-[1.05rem] font-bold tracking-[0.04em] text-brand";

// ───────── 카드와 폼 ─────────
// 얇은 실선 상자 (정보 묶음)
export const card = "my-4 border border-rule bg-paper-light px-5 py-4";
// 게시글 작성 폼: 잉크 테두리 상자
export const formCard =
  "m-0 mb-8 flex flex-col gap-2.5 border border-brand bg-paper-light px-5 pt-[18px] pb-5 shadow-[3px_3px_0_var(--color-rule-soft)]";
// 세로 폼 (편집 등)
export const formColumn = "flex flex-col gap-2.5";
// 한 줄 폼 (댓글 입력)
export const formRow = "flex flex-row items-stretch gap-2.5 max-[720px]:flex-wrap";

const inputBase =
  "min-w-0 flex-1 border border-rule bg-paper-light px-3 py-[9px] leading-[1.6] text-ink transition-[border-color,background-color] duration-(--duration-fast) ease-std placeholder:text-ink-faint hover:border-ink-faint focus:border-link focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-link";
export const input = inputBase;
export const textarea = `${inputBase} min-h-[7.5em] resize-y`;
// 한 줄 폼의 입력창은 모바일에서 한 줄을 차지한다
export const inlineInput = `${input} max-[720px]:basis-full`;
// 답글 내용 입력창: 여러 줄을 쓸 수 있도록 세 줄 높이로 두고 세로 크기를 조절할 수 있게 한다
export const replyTextarea = `${inputBase} min-h-[5em] resize-y max-[720px]:basis-full`;

// ───────── 버튼 ─────────
// 크기·색·그림자를 분리해 조합한다
const BTN_BASE =
  "inline-flex items-center font-body justify-center gap-1.5 border leading-[1.2] font-medium cursor-pointer transition-[transform,box-shadow,background-color,color] duration-(--duration-fast) ease-std hover:-translate-x-px hover:-translate-y-px active:translate-x-[2px] active:translate-y-[2px] disabled:cursor-not-allowed disabled:opacity-50 disabled:translate-x-0 disabled:translate-y-0";
const BTN_MD = "min-h-9 px-4 py-1.5 text-[0.9rem]";
const BTN_SM = "min-h-7 px-2.5 py-0.5 text-[0.78rem]";
// 주 동작: 잉크 면
const BTN_PRIMARY =
  "border-brand bg-brand text-paper-light shadow-[2px_2px_0_var(--color-rule)] hover:bg-brand-deep hover:shadow-[3px_3px_0_var(--color-rule)] active:shadow-none";
// 위험 동작은 채우지 않고 붉은 선으로만 (hover에서만 채움)
const BTN_DANGER =
  "border-accent bg-transparent text-accent hover:bg-accent hover:text-paper-light hover:shadow-[2px_2px_0_var(--color-rule)] active:shadow-none";


// 보조 동작: 종이색 면에 잉크색 외곽선 (기본 버튼은 채움이다)
const BTN_SECONDARY =
  "border-ink bg-paper-light text-ink shadow-[2px_2px_0_var(--color-rule)] hover:bg-paper-deep hover:shadow-[3px_3px_0_var(--color-rule)] active:shadow-none";
// 가벼운 동작: 테두리와 그림자 없이 글자만 (취소, 닫기, 서식 도구)
const BTN_TERTIARY =
  "border-transparent bg-transparent px-1.5 text-ink-soft underline underline-offset-4 hover:bg-transparent hover:text-brand hover:translate-x-0 hover:translate-y-0 shadow-none";

export type ButtonTone = "primary" | "secondary" | "tertiary" | "danger";
const TONE_CLASS: Record<ButtonTone, string> = {
  primary: BTN_PRIMARY,
  secondary: BTN_SECONDARY,
  tertiary: BTN_TERTIARY,
  danger: BTN_DANGER,
};

// 기본 톤은 채움(primary). 화면마다 주 동작 하나에만 쓴다
export function button({ tone = "primary", small = false }: { tone?: ButtonTone; small?: boolean } = {}): string {
  return [BTN_BASE, small ? BTN_SM : BTN_MD, TONE_CLASS[tone]].join(" ");
}

// 폼 안의 제출 버튼: 데스크톱은 오른쪽 정렬, 모바일은 가로로 채움
export const submitEnd = "self-end max-[720px]:w-full max-[720px]:self-stretch";
export const submitStretch = "max-[720px]:w-full max-[720px]:self-stretch";

export const buttonRow = "mt-2 flex flex-wrap gap-2";

// ───────── 메타 정보 ─────────
const metaBase = "font-mono text-[0.75rem] tracking-[0.02em] tabular-nums text-ink-faint";
// 목록 항목의 날짜
export const listMeta = `${metaBase} flex-none`;
// 글 상세의 날짜 (머리글 안)
export const detailMeta = `${metaBase} mt-1 mb-0 block`;

// ───────── 상태 문구 ─────────
export const loading =
  "font-pixel text-[0.85rem] text-ink-faint after:ml-2 after:inline-block after:size-1 after:align-middle after:bg-current after:shadow-[8px_0_0_currentColor,16px_0_0_currentColor] after:content-[''] after:animate-loading-dots";
export const error = "border border-l-4 border-l-accent bg-paper-light px-3.5 py-2.5 text-[0.92rem] text-accent";
export const notice = "my-4 border border-dashed border-rule bg-paper-light px-3.5 py-2.5 text-[0.92rem] text-ink-soft";
export const deletedText = "italic text-ink-faint";
export const success = "my-4 border border-l-4 border-l-brand bg-paper-light px-3.5 py-2.5 text-[0.92rem] text-ink";

// ───────── 스레드 게시판 (표) ─────────
// 표 바깥 상자: 위쪽 잉크 굵은 선
export const boardWrap = "overflow-x-auto border-t-2 border-brand";
export const boardTable = "w-full border-collapse text-[0.95rem]";
export const boardHead =
  "border-b border-brand bg-paper-deep px-3 py-2 text-left font-pixel text-[0.85rem] font-normal text-brand";
const boardCellBase = "border-b border-dotted border-rule px-3 py-2 align-middle";
// 번호 열
export const boardNum = `${boardCellBase} w-[64px] text-center font-mono text-[0.8rem] tabular-nums text-ink-faint`;
// 제목 열
export const boardTitle = `${boardCellBase} min-w-0 break-words`;
// 작성자 열 (좁은 화면에서는 숨기고 제목 아래에 붙인다)
export const boardAuthor = `${boardCellBase} w-[140px] truncate text-ink-soft max-[720px]:hidden`;
// 날짜 열 (좁은 화면에서는 숨긴다)
export const boardDate = `${boardCellBase} w-[120px] whitespace-nowrap text-right font-mono text-[0.8rem] tabular-nums text-ink-faint max-[720px]:hidden`;
// 표 안의 상태 칸 (로딩·오류·빈 목록 공통)
export const boardStatusCell = "px-4 py-10 text-center";
export const boardStatusText = "m-0 font-pixel text-[0.85rem] text-ink-faint";
// 표 안의 빈 상태 칸
export const boardEmpty = "px-4 py-10 text-center font-pixel text-[0.85rem] text-ink-faint";
// 행 호버: 옅은 면만 바꾼다
export const boardRow = "transition-colors duration-(--duration-fast) ease-std hover:bg-paper-light";

// ───────── 목록 (관리자 목록에서 쓰는 줄 목록) ─────────
export const postList = "m-0 list-none border-t-2 border-brand p-0";
export const postItem =
  "relative m-0 flex items-center justify-between gap-4 border-b border-dotted border-rule bg-transparent py-3 pr-2 pl-[26px] transition-colors duration-(--duration-fast) ease-std hover:bg-paper-light max-[720px]:flex-col max-[720px]:items-start max-[720px]:gap-0.5 before:absolute before:top-1/2 before:left-2 before:-mt-[3px] before:size-1.5 before:bg-rule before:content-[''] before:transition-[background-color,transform] before:duration-(--duration-fast) before:ease-std hover:before:translate-x-[2px] hover:before:bg-brand max-[720px]:before:top-[1.45em] last:border-solid last:border-brand";
// 목록의 빈 상태 문구
export const postListEmpty = "m-0 border-b border-brand px-4 py-10 text-center font-pixel text-[0.85rem] text-ink-faint";
// 글 제목 링크. 호버 시 아래 밑줄이 그어진다
export const postLink =
  "group min-w-0 text-link no-underline visited:text-link-visited hover:bg-transparent hover:bg-none";
export const postLinkTitle =
  "font-medium bg-[linear-gradient(currentColor,currentColor)] bg-[length:0_1px] bg-[position:0_100%] bg-no-repeat transition-[background-size] duration-(--duration-slow) ease-std group-hover:bg-[length:100%_1px] group-focus-visible:bg-[length:100%_1px]";
// 목록 항목의 보조 문구 (사유, 대상 등)
export const rowSub = "text-[0.85rem] text-ink-soft";

export const pager = "mt-6 flex items-center justify-center gap-3 font-mono text-[0.85rem]";

// ───────── 글과 댓글 (원글 → 댓글 흐름) ─────────
// 원글 상자: 머리글 띠(제목·날짜), 본문, 하단 버튼
export const articleBox = "m-0 mb-8 border border-brand bg-paper-light";
export const articleHead = "border-b border-dotted border-rule bg-paper-deep px-5 pt-4 pb-3";
export const articleBody = "px-5 py-5";
export const articleFoot = "border-t border-dotted border-rule px-5 py-3";
export const postContent = "m-0 max-w-[66ch] text-[1.02rem] leading-[1.9] whitespace-pre-wrap max-[720px]:text-base";
// 마크다운으로 그린 본문 (2026-12-17, react-markdown). 줄바꿈은 문법을 따르므로 pre-wrap을 쓰지 않는다.
export const markdownBody =
  "max-w-[66ch] break-words text-[1.02rem] leading-[1.9] max-[720px]:text-base [&_p]:my-3 [&_h1]:my-4 [&_h1]:text-[1.4rem] [&_h1]:font-bold [&_h2]:my-3 [&_h2]:text-[1.2rem] [&_h2]:font-bold [&_h3]:my-2 [&_h3]:font-bold [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_blockquote]:my-3 [&_blockquote]:border-l-4 [&_blockquote]:border-rule [&_blockquote]:pl-3 [&_blockquote]:text-ink-soft [&_code]:font-mono [&_code]:bg-paper-light [&_code]:px-1 [&_pre]:overflow-x-auto [&_pre]:bg-paper-light [&_pre]:p-3 [&_a]:underline";

// 댓글 목록: 원글 아래로 이어지는 얇은 줄기
export const commentList = "mb-5 list-none border-t border-dotted border-rule p-0";
// 댓글 작성자·날짜 줄 (본문 위)
export const commentMeta = "mb-0.5 flex flex-wrap items-center gap-x-2 text-[0.8rem] text-ink-soft";
// 최상위 댓글 한 줄 (가지 기호 없이 얇은 점선 구분)
export const commentRoot = "relative m-0 flex items-start justify-between gap-4 border-b border-dotted border-rule py-3 pr-2";
// 대댓글 묶음: 원댓글 아래에 들여쓰기와 세로 줄기
export const replyList = "m-0 mb-1 ml-5 list-none border-l border-dotted border-rule p-0 max-[720px]:ml-2";
// 대댓글 한 줄 (가지 기호 없이 들여쓰기만)
export const replyItem = "relative m-0 flex items-start justify-between gap-4 border-b border-dotted border-rule py-2.5 pr-2 pl-4";
// 답글 입력 칸 (원댓글 아래 또는 대댓글 묶음 아래)
export const replyForm = "mt-2 mb-3 ml-5 flex flex-row items-stretch gap-2.5 max-[720px]:ml-2 max-[720px]:flex-wrap";
// 댓글 한 줄: 왼쪽 화살표 가지 (원글에서 이어짐)
export const commentItem =
  "relative m-0 flex items-start justify-between gap-4 border-b border-dotted border-rule py-3 pr-2 pl-9 transition-colors duration-(--duration-fast) ease-std hover:bg-paper-light before:absolute before:top-3 before:left-3 before:font-mono before:text-ink-faint before:content-['↳']";
export const commentText = "min-w-0 flex-1 break-words";

// 뒤로 가기 링크
export const backLink =
  "mb-5 inline-block font-pixel text-[0.8rem] text-ink-soft no-underline visited:text-ink-soft hover:text-brand";

// 목록 노출 중 흐림 (다른 페이지를 불러오는 동안)
export const stale = "opacity-50 transition-opacity duration-(--duration-fast) ease-std";

// ───────── 관리자 화면 ─────────
// 선택 상자는 입력창과 같은 모양을 쓴다
export const select = input;
// 관리자 메뉴 줄 (상단 가로 메뉴, 사이드바 없음)
export const adminNav = "mb-6 flex flex-wrap gap-x-4 gap-y-2 border-b border-rule pb-2 font-pixel text-[0.85rem]";
export const adminNavLink =
  "text-ink-soft no-underline visited:text-ink-soft hover:text-brand aria-[current=page]:border-b-2 aria-[current=page]:border-brand aria-[current=page]:font-bold aria-[current=page]:text-brand";
// 입력 묶음 (라벨 + 입력)
export const field = "flex min-w-0 flex-col gap-1";
export const fieldLabel = "font-pixel text-[0.8rem] text-ink-soft";
// 가로로 늘어놓는 필터·입력 줄
export const filterRow = "mb-4 flex flex-wrap items-end gap-3";
// 정의 목록 (상세 정보)
export const infoGrid = "m-0 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-[0.95rem] max-[720px]:grid-cols-1";
export const infoKey = "text-ink-faint";
export const infoValue = "m-0 min-w-0 break-words";
// 작은 상태 표지
export const badge = "inline-block border border-brand px-1.5 py-px font-mono text-[0.72rem] text-brand";

// ───────── 홈 입구 ─────────
// 소개 상자: 잉크 점선 테두리
export const intro = "mb-8 border border-dashed border-brand bg-paper-light px-5 py-5";
// 입구의 바로가기 줄
export const shortcutRow = "mt-3 flex flex-wrap gap-x-5 gap-y-2 font-pixel text-[0.9rem]";

// ───────── 머리글 (2줄: 이름·동작 / 메뉴 띠) ─────────
export const siteHeaderTop =
  "mx-auto flex w-full max-w-[880px] items-center justify-between gap-4 px-5 pt-4 pb-2 max-[720px]:px-4";
export const siteHeaderNav =
  "mx-auto flex w-full max-w-[880px] gap-1 overflow-x-auto border-t border-rule px-5 [scrollbar-width:none] max-[720px]:px-4 [&::-webkit-scrollbar]:hidden";

// ───────── 홈 피드 ─────────
// 피드 머리: 정렬 탭과 글쓰기 버튼. 아래 굵은 선이 본문 영역의 시작이다
export const feedBar = "flex flex-wrap items-end justify-between gap-3 border-b-2 border-brand";
export const feedTabs = "-mb-[2px] flex gap-6 font-pixel text-[0.95rem]";
export const feedTab =
  "border-b-2 border-transparent px-0.5 pb-1.5 text-ink-soft no-underline visited:text-ink-soft hover:text-link aria-[current=true]:border-brand aria-[current=true]:font-bold aria-[current=true]:text-brand";
// 데스크톱은 피드 옆에 인기 열을 두고, 좁은 화면에서는 피드 아래로 내린다
export const feedLayout = "min-[800px]:grid min-[800px]:grid-cols-[minmax(0,1fr)_220px] min-[800px]:gap-10";
export const feedList = "m-0 list-none p-0";
// 구분선 목록 (카드 없음)
export const feedItem = "flex flex-col gap-1.5 border-b border-rule py-4";
export const feedTitle =
  "font-head text-[1.12rem] font-bold leading-[1.4] break-words no-underline hover:underline underline-offset-4 max-[720px]:text-[1.02rem]";
export const feedPreview = "m-0 line-clamp-2 text-[0.94rem] leading-[1.6] break-words text-ink-soft";
export const feedMeta = "m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8rem] text-ink-faint";
export const feedEmpty = "m-0 border-b border-rule py-10 text-center text-ink-soft";
export const feedAside = "mt-8 min-[800px]:mt-6 min-[800px]:border-l min-[800px]:border-rule min-[800px]:pl-6";
export const asideTitle = "mb-2 font-pixel text-[0.9rem] text-brand";
export const asideList = "m-0 list-none p-0";
export const asideItem = "flex items-baseline gap-2 border-b border-dotted border-rule py-2 text-[0.92rem]";
export const asideRank = "w-4 shrink-0 text-right font-mono text-[0.8rem] text-ink-faint";
export const asideMeta = "ml-auto shrink-0 whitespace-nowrap font-mono text-[0.75rem] text-ink-faint";
