import { Module } from "@nestjs/common";
import { AdminNotificationsController } from "./admin-notifications.controller.js";
import { AdminNotificationsService } from "./admin-notifications.service.js";

@Module({ controllers: [AdminNotificationsController], providers: [AdminNotificationsService] })
export class AdminNotificationsModule {}
