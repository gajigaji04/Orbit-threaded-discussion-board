// 알림 업무 규칙 (2026-12-17). 목록과 읽지 않은 수는 본인 것만 보인다.
import * as Notification from "../models/Notification";
import type { Pagination } from "../schemas/pagination";

export type NotificationView = {
  id: number;
  type: Notification.NotificationType;
  postId: number;
  commentId: number;
  isRead: boolean;
  createdAt: string;
};

export async function list(userId: number, page: Pagination): Promise<{ items: NotificationView[]; total: number }> {
  const [rows, total] = await Promise.all([
    Notification.findPage(userId, page.limit, page.offset),
    Notification.countAll(userId),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      type: r.type,
      postId: r.postId,
      commentId: r.commentId,
      isRead: r.readAt !== null,
      createdAt: r.createdAt,
    })),
    total,
  };
}

export function unreadCount(userId: number): Promise<number> {
  return Notification.countUnread(userId);
}

export function markAllRead(userId: number): Promise<number> {
  return Notification.markAllRead(userId);
}
