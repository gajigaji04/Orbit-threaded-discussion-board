// 게시판 만들기 업무 규칙 (2026-12-17). 회원과 비회원 모두 만들 수 있다. 만든 게시판의 쓰기 권한은 ANY다.
// 비회원이 만든 게시판은 IP 값(해시·부분 IP)을 함께 저장한다. 부분 IP의 공개 표기는 규칙 승인 전까지 하지 않는다.
import * as Board from "../models/Board";
import type { Actor } from "./ownership";
import { AppError } from "../utils/AppError";

export type CreatedBoard = { id: number; slug: string; name: string; description: string | null; writeRole: string };

const trimOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

// 주소용 slug: 영문·숫자와 시각 기반이므로 충돌이 사실상 없다. 충돌하면 409로 알린다
function makeSlug(): string {
  return `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

async function create(
  fields: { name: string; description: unknown },
  owner: {
    creatorUserId: number | null;
    guestNickname: string | null;
    guestIpHmac: string | null;
    guestIpMasked: string | null;
  },
): Promise<CreatedBoard> {
  try {
    const row = await Board.insert({
      slug: makeSlug(),
      name: fields.name.trim(),
      description: trimOrNull(fields.description),
      ...owner,
    });
    return { id: row.id, slug: row.slug, name: row.name, description: row.description, writeRole: row.writeRole };
  } catch (e) {
    const code =
      (e as { code?: string; cause?: { code?: string } }).code ?? (e as { cause?: { code?: string } }).cause?.code;
    if (code === "ER_DUP_ENTRY") throw new AppError(409, "Board slug already exists", "BOARD_SLUG_TAKEN");
    throw e;
  }
}

export function createByMember(actor: Actor, fields: { name: string; description: unknown }): Promise<CreatedBoard> {
  return create(fields, { creatorUserId: actor.userId, guestNickname: null, guestIpHmac: null, guestIpMasked: null });
}

export function createByGuest(
  fields: { name: string; description: unknown; nickname: unknown },
  ip: { hmac: string; masked: string | null },
): Promise<CreatedBoard> {
  return create(fields, {
    creatorUserId: null,
    guestNickname: trimOrNull(fields.nickname),
    guestIpHmac: ip.hmac,
    guestIpMasked: ip.masked,
  });
}
