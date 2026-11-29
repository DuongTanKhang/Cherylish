import { Controller, Get, ParseIntPipe, Patch, Param, ParseUUIDPipe, Query, Req, UseGuards } from "@nestjs/common";
import { AdminAuthGuard } from "../admin-auth/admin-auth.guard.js";
import type { AdminIdentity } from "../admin-auth/admin-auth.service.js";
import { AdminNotificationsService } from "./admin-notifications.service.js";

type AdminRequest = { adminIdentity: AdminIdentity };

@Controller("notifications")
@UseGuards(AdminAuthGuard)
export class AdminNotificationsController {
  constructor(private readonly notifications: AdminNotificationsService) {}

  @Get()
  list(@Req() request: AdminRequest, @Query("limit", new ParseIntPipe({ optional: true })) limit?: number) {
    return this.notifications.list(request.adminIdentity.id, limit);
  }

  @Patch("read-all")
  markAllRead(@Req() request: AdminRequest) {
    return this.notifications.markAllRead(request.adminIdentity.id);
  }

  @Patch(":id/read")
  markRead(@Req() request: AdminRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.notifications.markRead(request.adminIdentity.id, id);
  }
}
