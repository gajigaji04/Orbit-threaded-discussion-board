// 회원 목록 (/admin/members). 공개 회원 목록이 아니라 관리자용 목록이며 이메일은 보이지 않는다 (docs/10 2-10절).
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ErrorText, Pager } from "../../components/admin/AdminUi";
import { useMembers } from "../../queries/admin";
import {
  badge,
  button,
  field,
  fieldLabel,
  filterRow,
  input,
  loading,
  pageTitle,
  postItem,
  postLink,
  postLinkTitle,
  postList,
  postListEmpty,
  rowSub,
  select,
} from "../../ui/classes";
import { ROLE_LABEL, STATUS_LABEL, shortDateTime } from "../../utils/adminFormat";
import { PAGE_SIZE, parsePage } from "../../utils/pagination";
import { useDocumentTitle } from "../../utils/useDocumentTitle";

interface Filter {
  status: string;
  role: string;
  q: string;
}

export default function MembersPage() {
  useDocumentTitle("회원 관리");
  const [params, setParams] = useSearchParams();
  const page = parsePage(params.get("page"));
  const applied: Filter = {
    status: params.get("status") ?? "",
    role: params.get("role") ?? "",
    q: params.get("q") ?? "",
  };
  const [draft, setDraft] = useState<Filter>(applied);

  const list = useMembers({
    status: applied.status || undefined,
    role: applied.role || undefined,
    q: applied.q || undefined,
    page,
    limit: PAGE_SIZE,
  });

  const apply = (e: FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams();
    if (draft.status) next.set("status", draft.status);
    if (draft.role) next.set("role", draft.role);
    if (draft.q.trim()) next.set("q", draft.q.trim());
    setParams(next);
  };

  const goPage = (p: number) => {
    const next = new URLSearchParams(params);
    next.set("page", String(p));
    setParams(next);
  };

  return (
    <div>
      <h2 className={pageTitle}>회원</h2>

      <form onSubmit={apply} className={filterRow} aria-label="회원 검색">
        <label className={field}>
          <span className={fieldLabel}>상태</span>
          <select
            className={select}
            value={draft.status}
            onChange={(e) => setDraft({ ...draft, status: e.target.value })}
          >
            <option value="">전체</option>
            <option value="ACTIVE">정상</option>
            <option value="SUSPENDED">정지</option>
            <option value="WITHDRAWN">탈퇴</option>
          </select>
        </label>
        <label className={field}>
          <span className={fieldLabel}>역할</span>
          <select className={select} value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })}>
            <option value="">전체</option>
            <option value="USER">일반</option>
            <option value="ADMIN">관리자</option>
          </select>
        </label>
        <label className={field}>
          <span className={fieldLabel}>아이디</span>
          <input
            className={input}
            value={draft.q}
            maxLength={50}
            onChange={(e) => setDraft({ ...draft, q: e.target.value })}
          />
        </label>
        <button type="submit" className={button()}>
          검색
        </button>
      </form>

      <ErrorText error={list.error} fallback="회원 목록을 불러오지 못했습니다." />
      {list.isPending && <p className={loading}>불러오는 중</p>}

      {list.data && list.data.items.length === 0 && <p className={postListEmpty}>조건에 맞는 회원이 없습니다.</p>}
      {list.data && list.data.items.length > 0 && (
        <ul className={postList}>
          {list.data.items.map((m) => (
            <li key={m.id} className={postItem}>
              <Link to={`/admin/members/${m.id}`} className={postLink}>
                <strong className={postLinkTitle}>{m.username}</strong>
              </Link>
              <span className="flex flex-wrap items-center gap-2">
                <span className={badge}>{ROLE_LABEL[m.role]}</span>
                <span className={badge}>{STATUS_LABEL[m.status]}</span>
                <span className={rowSub}>가입 {shortDateTime(m.createdAt)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {list.data && <Pager page={page} limit={PAGE_SIZE} total={list.data.total} onPage={goPage} />}
    </div>
  );
}
