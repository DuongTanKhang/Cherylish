import { Module } from "@nestjs/common";
import { MediaModule } from "../media/media.module.js";
import { PrismaModule } from "../prisma/prisma.module.js";
import { InstagramMarketingController, InstagramOAuthCallbackController, SocialController, SocialOAuthCallbackController, ThreadsOAuthCallbackController } from "./social.controller.js";
import { SocialPublishQueue } from "./social.queue.js";
import { SocialService } from "./social.service.js";

@Module({ imports: [PrismaModule, MediaModule], controllers: [SocialController, InstagramMarketingController, InstagramOAuthCallbackController, SocialOAuthCallbackController, ThreadsOAuthCallbackController], providers: [SocialService, SocialPublishQueue] })
export class SocialModule {}
