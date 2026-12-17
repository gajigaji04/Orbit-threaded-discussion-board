// 알림 API 컨트롤러 (2026-12-17). HTTP 입출력만 다룬다.
import { Request, Response } from "express";
import { actorOf } from "../middleware/auth";
import * as notificationService from "../services/notification";
import type { Pagination } from "../schemas/pagination";

// GET /api/notifications?page=&limit= : 최신순, 전체 건수는 X-Total-Count
export async function listNotifications(req: Request, res: Response): Promise<void> {
  const page = res.locals.pagination as Pagination;
  const { items, total } = await notificationService.list(actorOf(req).userId, page);
  res.set("X-Total-Count", String(total));
  res.json(items);
}

// GET /api/notifications/unread-count
export async function unreadCount(req: Request, res: Response): Promise<void> {
  res.json({ count: await notificationService.unreadCount(actorOf(req).userId) });
}

// POST /api/notifications/read-all (정지 회원은 막는다)
export async function markAllRead(req: Request, res: Response): Promise<void> {
  res.json({ updated: await notificationService.markAllRead(actorOf(req).userId) });
}
