// 게시판 저장소 (2026-12-17, 마이그레이션 0013). 쓰기 권한 판정은 services/board.ts에 둔다.
import { asc, eq } from "drizzle-orm";
import { db } from "../db/client";
import { boards } from "../db/schema";

export type BoardRow = typeof boards.$inferSelect;

export async function findById(id: number): Promise<BoardRow | null> {
  const [row] = await db.select().from(boards).where(eq(boards.id, id)).limit(1);
  return row ?? null;
}

export async function listAll(): Promise<BoardRow[]> {
  return db.select().from(boards).orderBy(asc(boards.sortOrder), asc(boards.id));
}

// 게시판 만들기 (2026-12-17). 쓰기 권한은 ANY로 시작한다. 회원은 creatorUserId, 비회원은 닉네임과 IP 값(해시·부분 IP)을 받는다.
export async function insert(input: {
  slug: string;
  name: string;
  description: string | null;
  creatorUserId: number | null;
  guestNickname: string | null;
  guestIpHmac: string | null;
  guestIpMasked: string | null;
}): Promise<BoardRow> {
  const [result] = await db.insert(boards).values(input).$returningId();
  const [row] = await db.select().from(boards).where(eq(boards.id, result.id)).limit(1);
  return row;
}
