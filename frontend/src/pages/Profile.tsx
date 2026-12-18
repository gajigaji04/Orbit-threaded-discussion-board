// 프로필 화면 (/users/:userId, docs/10 4-4절). 공개 정보(아이디, 닉네임, 자기소개)만 보인다.
// 본인이 보면 닉네임과 자기소개를 고칠 수 있다. 정지 중이면 수정 폼 대신 안내만 보인다.
// 주소는 회원 번호 기준이다 (공개 API가 번호로 조회한다). 아이디 기준 주소는 미결 항목이다.
import { useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { useAuth } from "../queries/auth";
import { useUpdateProfile, useUserProfile } from "../queries/users";
import { getErrorMessage, getErrorStatus } from "../utils/apiError";
import { useDocumentTitle } from "../utils/useDocumentTitle";
import type { PublicProfile } from "../types";
import {
  button,
  buttonRow,
  card,
  error as errorCls,
  field,
  fieldLabel,
  formColumn,
  infoGrid,
  infoKey,
  infoValue,
  input,
  loading,
  notice,
  pageTitle,
  success,
  textarea,
} from "../ui/classes";

// 서버 규칙과 맞춘다 (닉네임 50자, 자기소개 300자). 길이는 글자 수(코드 포인트) 기준
export const NICKNAME_MAX = 50;
export const BIO_MAX = 300;

const charLength = (s: string) => [...s].length;

// 화면 검사. 통과하면 null, 아니면 안내 문구. 빈 닉네임은 서버가 아이디로 바꾸므로 허용한다
export function validateProfileForm(v: { nickname: string; bio: string }): string | null {
  if (charLength(v.nickname.trim()) > NICKNAME_MAX) return `닉네임은 ${NICKNAME_MAX}자 이하로 입력하세요.`;
  if (charLength(v.bio.trim()) > BIO_MAX) return `자기소개는 ${BIO_MAX}자 이하로 입력하세요.`;
  return null;
}

function ProfileInfo({ profile }: { profile: PublicProfile }) {
  return (
    <dl className={`${infoGrid} ${card}`}>
      <dt className={infoKey}>아이디</dt>
      <dd className={infoValue}>{profile.username}</dd>
      <dt className={infoKey}>닉네임</dt>
      <dd className={infoValue}>{profile.nickname}</dd>
      <dt className={infoKey}>자기소개</dt>
      <dd className={infoValue}>{profile.bio ? profile.bio : "아직 자기소개가 없습니다."}</dd>
    </dl>
  );
}

// 본인 수정 폼. 저장된 값으로 시작한다 (프로필을 받은 뒤에만 마운트된다)
function ProfileEditForm({ profile }: { profile: PublicProfile }) {
  const update = useUpdateProfile(profile.id);
  const [nickname, setNickname] = useState(profile.nickname);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [validation, setValidation] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const message = validateProfileForm({ nickname, bio });
    setValidation(message);
    if (message) return;
    update.mutate(
      { nickname: nickname.trim(), bio: bio.trim() },
      {
        onSuccess: (next) => {
          // 서버가 돌려준 값으로 맞춘다 (빈 닉네임은 아이디가 된다)
          setNickname(next.nickname);
          setBio(next.bio ?? "");
          setSaved(true);
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className={`${formColumn} ${card}`} aria-label="프로필 수정">
      <h2 className="m-0 font-pixel text-[1rem] text-brand">프로필 수정</h2>
      <label className={field}>
        <span className={fieldLabel}>닉네임</span>
        <input
          className={input}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="비우면 아이디를 닉네임으로 씁니다"
        />
      </label>
      <label className={field}>
        <span className={fieldLabel}>
          자기소개 ({charLength(bio)}/{BIO_MAX})
        </span>
        <textarea className={textarea} value={bio} onChange={(e) => setBio(e.target.value)} />
      </label>
      {validation && (
        <p className={errorCls} role="alert">
          {validation}
        </p>
      )}
      {update.isError && (
        <p className={errorCls} role="alert">
          {getErrorMessage(update.error, "프로필을 저장하지 못했습니다. 잠시 후 다시 시도하세요.")}
        </p>
      )}
      {saved && (
        <p className={success} role="status">
          프로필을 저장했습니다.
        </p>
      )}
      <div className={buttonRow}>
        <button type="submit" className={button({ tone: "primary" })} disabled={update.isPending}>
          {update.isPending ? "저장 중…" : "저장"}
        </button>
      </div>
    </form>
  );
}

export default function Profile() {
  const { userId: rawUserId } = useParams<{ userId: string }>();
  const userId = Number(rawUserId);
  const validId = Number.isInteger(userId) && userId > 0;
  const auth = useAuth();
  const profile = useUserProfile(validId ? userId : 0);
  useDocumentTitle(profile.data?.nickname ?? "프로필");

  if (!validId) return <p className={errorCls}>회원을 찾을 수 없습니다.</p>;
  if (profile.isPending) return <p className={loading}>불러오는 중…</p>;
  if (profile.isError) {
    const status = getErrorStatus(profile.error);
    const message = status === 404 ? "회원을 찾을 수 없습니다." : "프로필을 불러오지 못했습니다.";
    return <p className={errorCls}>{message}</p>;
  }

  const data = profile.data;
  // 확인 중(undefined)이거나 로그인하지 않았으면 본인이 아니다
  const isOwner = auth.data?.user.id === data.id;
  const isSuspended = isOwner && auth.data?.user.status === "SUSPENDED";

  return (
    <>
      <h1 className={pageTitle}>{data.nickname}</h1>
      <ProfileInfo profile={data} />
      {isOwner && !isSuspended && <ProfileEditForm profile={data} />}
      {isSuspended && (
        <p className={notice}>정지 중에는 프로필을 수정할 수 없습니다. 정지가 풀리면 다시 고칠 수 있습니다.</p>
      )}
    </>
  );
}
