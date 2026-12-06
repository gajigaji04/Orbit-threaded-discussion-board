// Drizzle 클라이언트. 기존 mysql2 풀(dateStrings: true)을 그대로 쓴다.
import { drizzle } from "drizzle-orm/mysql2";
import { pool } from "../config/db";
import * as schema from "./schema";

export const db = drizzle(pool, { schema, mode: "default" });
