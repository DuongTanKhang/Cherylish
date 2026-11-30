import { Injectable, Logger } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service.js";

type ThreadsWebhookValue = {
  id?: unknown;
  username?: unknown;
  text?: unknown;
  timestamp?: unknown;
  deleted_at?: unknown;
};

type ThreadsWebhookChange = {
  field?: unknown;
  value?: unknown;
};

type ThreadsWebhookEnvelope = {
  app_id?: unknown;
  topic?: unknown;
  target_id?: unknown;
  time?: unknown;
  values?: unknown;
  changes?: unknown;
};

type ThreadsNotificationEvent = {
  topic: string;
  field: "replies" | "mentions" | "publish" | "delete";
  targetId: string;
  value: ThreadsWebhookValue;
  eventTime: string;
};

const supportedFields = new Set(["replies", "mentions", "publish", "delete"]);

@Injectable()
export class ThreadsWebhookService {
  private readonly logger = new Logger(ThreadsWebhookService.name);

  constructor(private readonly prisma: PrismaService) {}

  async handle(payload: unknown) {
    const events = this.extractEvents(payload);
    let created = 0;
    let duplicates = 0;

    for (const event of events) {
      const notification = this.toNotification(event);
      if (!notification) continue;

      const id = this.notificationId(event);
      try {
        await this.prisma.adminNotification.create({
          data: {
            id,
            type: `THREADS_${event.field.toUpperCase()}`,
            title: notification.title,
            message: notification.message,
            entityType: "THREADS",
            entityId: event.targetId || String(event.value.id || "").slice(0, 80) || null,
          },
        });
        created += 1;
      } catch (error) {
        if (this.isUniqueConflict(error)) {
          duplicates += 1;
          continue;
        }
        throw error;
      }
    }

    if (created || duplicates) {
      this.logger.log(JSON.stringify({ event: "social.threads.webhook_processed", created, duplicates }));
    }
    return { received: events.length, created, duplicates };
  }

  private extractEvents(payload: unknown): ThreadsNotificationEvent[] {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];
    const root = payload as ThreadsWebhookEnvelope & { entry?: unknown };
    const appId = process.env.SOCIAL_THREADS_APP_ID?.trim();
    if (appId && root.app_id != null && String(root.app_id) !== appId) return [];

    const envelopes: ThreadsWebhookEnvelope[] = Array.isArray(root.entry)
      ? root.entry.filter((entry): entry is ThreadsWebhookEnvelope => Boolean(entry) && typeof entry === "object")
      : [root];
    const events: ThreadsNotificationEvent[] = [];

    for (const envelope of envelopes) {
      const rawChanges = Array.isArray(envelope.values)
        ? envelope.values
        : envelope.values && typeof envelope.values === "object"
          ? [envelope.values]
          : Array.isArray(envelope.changes)
            ? envelope.changes
            : [];

      for (const rawChange of rawChanges) {
        if (!rawChange || typeof rawChange !== "object") continue;
        const change = rawChange as ThreadsWebhookChange;
        const field = String(change.field || "");
        if (!supportedFields.has(field) || !change.value || typeof change.value !== "object") continue;
        const topic = String(envelope.topic || (field === "replies" || field === "delete" ? "moderate" : "interaction"));
        const value = change.value as ThreadsWebhookValue;
        const targetId = String(envelope.target_id || "").slice(0, 80);
        const eventTime = String(value.timestamp || value.deleted_at || envelope.time || "");
        events.push({ topic, field: field as ThreadsNotificationEvent["field"], targetId, value, eventTime });
      }
    }
    return events;
  }

  private toNotification(event: ThreadsNotificationEvent) {
    const username = typeof event.value.username === "string" && event.value.username.trim()
      ? `@${event.value.username.trim().replace(/^@/, "")}`
      : "Một tài khoản Threads";
    const text = typeof event.value.text === "string" ? event.value.text.trim().replace(/\s+/g, " ").slice(0, 280) : "";

    switch (event.field) {
      case "replies":
        return { title: "Phản hồi mới trên Threads", message: `${username}${text ? `: ${text}` : " đã trả lời bài viết của bạn."}` };
      case "mentions":
        return { title: "Bạn được nhắc đến trên Threads", message: `${username}${text ? `: ${text}` : " có bài viết nhắc đến bạn."}` };
      case "publish":
        return { title: "Có bài viết mới trên Threads", message: `${username}${text ? `: ${text}` : " vừa đăng bài viết mới."}` };
      case "delete":
        return { title: "Bài viết Threads đã bị xóa", message: `${username}${text ? `: ${text}` : " đã xóa một bài viết."}` };
    }
  }

  private notificationId(event: ThreadsNotificationEvent) {
    const identity = [event.topic, event.field, event.targetId, String(event.value.id || ""), event.eventTime].join("|");
    const bytes = createHash("sha256").update(identity).digest().subarray(0, 16);
    bytes[6] = (bytes[6] & 0x0f) | 0x50;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytes.toString("hex");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  private isUniqueConflict(error: unknown) {
    return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === "P2002");
  }
}
