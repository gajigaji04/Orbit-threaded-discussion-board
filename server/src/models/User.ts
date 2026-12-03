import { asc, eq, sql } from "drizzle-orm";
import { db } from "../db/client";
import { users } from "../db/schema";

// password 컬럼은 절대 응답에 포함하지 않음
const columns = {
  id: users.id,
  username: users.username,
  email: users.email,
  createdAt: users.createdAt,
};

export type User = {
  id: number;
  username: string;
  email: string;
  createdAt: string;
};

export async function findAll(): Promise<User[]> {
  return db.select(columns).from(users).orderBy(asc(users.id));
}

export async function findById(id: number | string): Promise<User | null> {
  const rows = await db.select(columns).from(users).where(eq(users.id, id as number)).limit(1);
  return rows[0] ?? null;
}

// passwordHash는 컨트롤러에서 bcrypt로 해싱한 값
export async function create({
  username,
  email,
  passwordHash,
}: {
  username: string;
  email: string;
  passwordHash: string;
}): Promise<User | null> {
  const result = await db.insert(users).values({ username, email, password: passwordHash });
  return findById(result[0].insertId);
}

export async function update(
  id: number | string,
  {
    username,
    email,
    passwordHash,
  }: { username?: string | null; email?: string | null; passwordHash?: string | null },
): Promise<User | null> {
  const result = await db
    .update(users)
    .set({
      username: sql`coalesce(${username ?? null}, ${users.username})`,
      email: sql`coalesce(${email ?? null}, ${users.email})`,
      password: sql`coalesce(${passwordHash ?? null}, ${users.password})`,
    })
    .where(eq(users.id, id as number));
  return result[0].affectedRows ? findById(id) : null;
}

export async function remove(id: number | string): Promise<boolean> {
  const result = await db.delete(users).where(eq(users.id, id as number));
  return result[0].affectedRows > 0;
}
