import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class AdminNotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(adminId: string, requestedLimit?: number) {
    const limit = Number.isInteger(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit!)) : 30;
    const [notifications, unreadCount] = await Promise.all([
      this.prisma.adminNotification.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit,
        include: { reads: { where: { adminId }, select: { readAt: true }, take: 1 } },
      }),
      this.prisma.adminNotification.count({ where: { reads: { none: { adminId } } } }),
    ]);

    return {
      items: notifications.map(({ reads, ...notification }) => ({ ...notification, readAt: reads[0]?.readAt ?? null })),
      unreadCount,
    };
  }

  async markRead(adminId: string, notificationId: string) {
    const exists = await this.prisma.adminNotification.findUnique({ where: { id: notificationId }, select: { id: true } });
    if (!exists) throw new NotFoundException("Không tìm thấy thông báo.");
    const read = await this.prisma.adminNotificationRead.upsert({
      where: { notificationId_adminId: { notificationId, adminId } },
      create: { notificationId, adminId },
      update: {},
      select: { readAt: true },
    });
    return { ok: true, readAt: read.readAt };
  }

  async markAllRead(adminId: string) {
    const unread = await this.prisma.adminNotification.findMany({
      where: { reads: { none: { adminId } } },
      select: { id: true },
    });
    if (unread.length) {
      await this.prisma.adminNotificationRead.createMany({
        data: unread.map(({ id }) => ({ notificationId: id, adminId })),
        skipDuplicates: true,
      });
    }
    return { ok: true, markedCount: unread.length };
  }
}
