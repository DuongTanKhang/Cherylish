import { Module } from "@nestjs/common";
import { MediaModule } from "../media/media.module.js";
import { PrismaModule } from "../prisma/prisma.module.js";
import { InstagramMarketingController, InstagramOAuthCallbackController, SocialController, SocialOAuthCallbackController, ThreadsMarketingController, ThreadsOAuthCallbackController } from "./social.controller.js";
import { SocialPublishQueue } from "./social.queue.js";
import { SocialService } from "./social.service.js";
import { ThreadsWebhookService } from "./threads-webhook.service.js";

@Module({ imports: [PrismaModule, MediaModule], controllers: [SocialController, InstagramMarketingController, ThreadsMarketingController, InstagramOAuthCallbackController, SocialOAuthCallbackController, ThreadsOAuthCallbackController], providers: [SocialService, SocialPublishQueue, ThreadsWebhookService] })
export class SocialModule {}
