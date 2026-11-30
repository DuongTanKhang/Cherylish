import { Body, Controller, Delete, Get, HttpException, Logger, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import { createHmac, timingSafeEqual } from "node:crypto";
import { AdminAuthGuard } from "../admin-auth/admin-auth.guard.js";
import { RequireAdminPermissions } from "../admin-auth/admin-permissions.js";
import type { AdminIdentity } from "../admin-auth/admin-auth.service.js";
import { SocialService } from "./social.service.js";
import { MetaRequestError } from "./social-meta.client.js";
import { ThreadsWebhookService } from "./threads-webhook.service.js";

type AdminRequest = { adminIdentity: AdminIdentity };
type RedirectResponse = { redirect(statusCode: number, url: string): unknown };
type SocialWebhookRequest = { rawBody?: Buffer; headers: Record<string, string | string[] | undefined> };
type WebhookResponse = { status(statusCode: number): WebhookResponse; send(body?: string): unknown };

@Controller("admin/social")
@UseGuards(AdminAuthGuard)
@RequireAdminPermissions("social.read")
export class SocialController {
  constructor(private readonly social: SocialService) {}

  @Get("status") status() { return this.social.status(); }
  @Get("accounts") accounts() { return this.social.accounts(); }
  @Post("meta/authorize") @RequireAdminPermissions("social.connect") authorize(@Req() request: AdminRequest) { return this.social.startOAuth(request.adminIdentity); }
  @Post("instagram/authorize") @RequireAdminPermissions("social.connect") authorizeInstagram(@Req() request: AdminRequest) { return this.social.startInstagramOAuth(request.adminIdentity); }
  @Get("instagram/media") instagramMedia(@Req() request: AdminRequest, @Query("cursor") cursor?: string) { return this.social.instagramMediaPage(request.adminIdentity, cursor); }
  @Get("instagram/conversations") instagramConversations(@Req() request: AdminRequest, @Query("cursor") cursor?: string) { return this.social.instagramConversationsPage(request.adminIdentity, cursor); }
  @Get("instagram/conversations/:conversationId") instagramConversation(@Req() request: AdminRequest, @Param("conversationId") conversationId: string) { return this.social.instagramConversationDetails(request.adminIdentity, conversationId); }
  @Post("instagram/conversations/:conversationId/replies") @RequireAdminPermissions("social.publish") replyToInstagramConversation(@Req() request: AdminRequest, @Param("conversationId") conversationId: string, @Body() body: Record<string, unknown>) { return this.social.replyToInstagramConversation(request.adminIdentity, conversationId, body?.message); }
  @Get("instagram/media/:mediaId/comments") instagramComments(@Req() request: AdminRequest, @Param("mediaId") mediaId: string, @Query("cursor") cursor?: string) { return this.social.instagramCommentsPage(request.adminIdentity, mediaId, cursor); }
  @Post("instagram/comments/:commentId/replies") @RequireAdminPermissions("social.publish") replyToInstagramComment(@Req() request: AdminRequest, @Param("commentId") commentId: string, @Body() body: Record<string, unknown>) { return this.social.replyToInstagramComment(request.adminIdentity, commentId, body?.message); }
  @Patch("instagram/comments/:commentId/visibility") @RequireAdminPermissions("social.publish") setInstagramCommentVisibility(@Req() request: AdminRequest, @Param("commentId") commentId: string, @Body() body: Record<string, unknown>) { return this.social.setInstagramCommentVisibility(request.adminIdentity, commentId, body?.hidden); }
  @Delete("instagram/comments/:commentId") @RequireAdminPermissions("social.publish") deleteInstagramComment(@Req() request: AdminRequest, @Param("commentId") commentId: string) { return this.social.deleteInstagramComment(request.adminIdentity, commentId); }
  @Patch("instagram/media/:mediaId/comments") @RequireAdminPermissions("social.publish") updateInstagramComments(@Req() request: AdminRequest, @Param("mediaId") mediaId: string, @Body() body: Record<string, unknown>) { return this.social.updateInstagramComments(request.adminIdentity, mediaId, body?.enabled); }
  @Post("threads/authorize") @RequireAdminPermissions("social.connect") authorizeThreads(@Req() request: AdminRequest) { return this.social.startThreadsOAuth(request.adminIdentity); }
  @Get("threads/media") threadsMedia(@Req() request: AdminRequest, @Query("cursor") cursor?: string) { return this.social.threadsMediaPage(request.adminIdentity, cursor); }
  @Get("threads/mentions") threadsMentions(@Req() request: AdminRequest, @Query("cursor") cursor?: string) { return this.social.threadsMentionsPage(request.adminIdentity, cursor); }
  @Get("threads/insights") threadsInsights(@Req() request: AdminRequest, @Query("days") days?: string) { return this.social.threadsMarketingInsights(request.adminIdentity, days); }
  @Get("threads/search") searchThreads(@Req() request: AdminRequest, @Query("q") query?: string, @Query("cursor") cursor?: string) { return this.social.searchThreadsPosts(request.adminIdentity, query, cursor); }
  @Get("threads/profile") discoverThreadsProfile(@Req() request: AdminRequest, @Query("username") username?: string) { return this.social.discoverThreadsProfile(request.adminIdentity, username); }
  @Get("threads/media/:mediaId/replies") threadsReplies(@Req() request: AdminRequest, @Param("mediaId") mediaId: string, @Query("cursor") cursor?: string) { return this.social.threadsRepliesPage(request.adminIdentity, mediaId, cursor); }
  @Post("threads/media/:mediaId/replies") @RequireAdminPermissions("social.publish") replyToThreadsMedia(@Req() request: AdminRequest, @Param("mediaId") mediaId: string, @Body() body: Record<string, unknown>) { return this.social.replyToThreadsMedia(request.adminIdentity, mediaId, body?.text); }
  @Patch("threads/replies/:replyId/visibility") @RequireAdminPermissions("social.publish") setThreadsReplyVisibility(@Req() request: AdminRequest, @Param("replyId") replyId: string, @Body() body: Record<string, unknown>) { return this.social.setThreadsReplyVisibility(request.adminIdentity, replyId, body?.hidden); }
  @Delete("threads/media/:mediaId") @RequireAdminPermissions("social.publish") deleteThreadsMedia(@Req() request: AdminRequest, @Param("mediaId") mediaId: string) { return this.social.deleteThreadsMedia(request.adminIdentity, mediaId); }
  @Patch("accounts/selection") @RequireAdminPermissions("social.connect") selectAccounts(@Req() request: AdminRequest, @Body() body: Record<string, unknown>) { return this.social.selectAccounts(request.adminIdentity, body?.accountIds); }
  @Post("connections/:id/disconnect") @RequireAdminPermissions("social.connect") disconnect(@Req() request: AdminRequest, @Param("id", new ParseUUIDPipe()) id: string) { return this.social.disconnect(request.adminIdentity, id); }
  @Get("products") products(@Query("search") search?: string) { return this.social.products(search); }
  @Get("posts") posts(@Query("status") status?: string, @Query("q") search?: string, @Query("limit") limit?: string, @Query("cursor") cursor?: string) { return this.social.listPosts(status, search, limit, cursor); }
  @Get("posts/calendar") calendar(@Query("from") from?: string, @Query("to") to?: string, @Query("status") status?: string) { return this.social.calendar(from, to, status); }
  @Get("posts/:id") getPost(@Param("id", new ParseUUIDPipe()) id: string) { return this.social.getPost(id); }
  @Post("posts") @RequireAdminPermissions("social.draft") createPost(@Req() request: AdminRequest, @Body() body: unknown) { return this.social.createPost(request.adminIdentity, body); }
  @Patch("posts/:id") @RequireAdminPermissions("social.draft") updatePost(@Req() request: AdminRequest, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: unknown) { return this.social.updatePost(request.adminIdentity, id, body); }
  @Post("posts/:id/approve") @RequireAdminPermissions("social.approve") approve(@Req() request: AdminRequest, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: unknown) { return this.social.approvePost(request.adminIdentity, id, body); }
  @Post("posts/:id/publish-now") @RequireAdminPermissions("social.publish") publishNow(@Req() request: AdminRequest, @Param("id", new ParseUUIDPipe()) id: string) { return this.social.publishNow(request.adminIdentity, id); }
  @Post("posts/:id/retry-failed") @RequireAdminPermissions("social.publish") retryFailed(@Req() request: AdminRequest, @Param("id", new ParseUUIDPipe()) id: string) { return this.social.retryFailed(request.adminIdentity, id); }
  @Post("posts/:postId/targets/:targetId/verify") @RequireAdminPermissions("social.publish") verifyTarget(@Req() request: AdminRequest, @Param("postId", new ParseUUIDPipe()) postId: string, @Param("targetId", new ParseUUIDPipe()) targetId: string) { return this.social.verifyUnknownTarget(request.adminIdentity, postId, targetId); }
  @Post("posts/:postId/targets/:targetId/reconcile") @RequireAdminPermissions("social.publish") reconcileTarget(@Req() request: AdminRequest, @Param("postId", new ParseUUIDPipe()) postId: string, @Param("targetId", new ParseUUIDPipe()) targetId: string, @Body() body: unknown) { return this.social.recordManualReconciliation(request.adminIdentity, postId, targetId, body); }
  @Post("posts/:postId/targets/:targetId/retry-after-reconciliation") @RequireAdminPermissions("social.publish") retryUnknown(@Req() request: AdminRequest, @Param("postId", new ParseUUIDPipe()) postId: string, @Param("targetId", new ParseUUIDPipe()) targetId: string, @Body() body: unknown) { return this.social.retryUnknownTarget(request.adminIdentity, postId, targetId, body); }
  @Post("posts/:id/cancel") @RequireAdminPermissions("social.publish") cancel(@Req() request: AdminRequest, @Param("id", new ParseUUIDPipe()) id: string) { return this.social.cancel(request.adminIdentity, id); }
  @Post("posts/:id/reschedule") @RequireAdminPermissions("social.publish") reschedule(@Req() request: AdminRequest, @Param("id", new ParseUUIDPipe()) id: string) { return this.social.reschedule(request.adminIdentity, id); }
}

@Controller("admin/marketing/instagram")
@UseGuards(AdminAuthGuard)
export class InstagramMarketingController {
  constructor(private readonly social: SocialService) {}

  @Get("insights")
  @RequireAdminPermissions("social.read")
  insights(@Req() request: AdminRequest, @Query("days") days?: string, @Query("includePosts") includePosts?: string) { return this.social.instagramMarketingInsights(request.adminIdentity, days, includePosts !== "false"); }
}

@Controller("admin/marketing/threads")
@UseGuards(AdminAuthGuard)
export class ThreadsMarketingController {
  constructor(private readonly social: SocialService) {}

  @Get("insights")
  @RequireAdminPermissions("marketing.read")
  insights(@Req() request: AdminRequest, @Query("days") days?: string, @Query("includePosts") includePosts?: string) { return this.social.threadsMarketingInsights(request.adminIdentity, days, includePosts !== "false"); }
}

@Controller("social/instagram")
export class InstagramOAuthCallbackController {
  private readonly logger = new Logger(InstagramOAuthCallbackController.name);

  constructor(private readonly social: SocialService) {}

  @Get("callback")
  async callback(@Query("state") state: string, @Query("code") code: string, @Query("error") oauthError: string, @Query("error_reason") errorReason: string, @Res() response: RedirectResponse) {
    let result: "success" | "error" = "error";
    let errorCode: string | undefined;
    if (!oauthError && !errorReason && state && code) {
      try { await this.social.completeInstagramOAuth(state, code.replace(/#_$/, "")); result = "success"; }
      catch (error) {
        errorCode = error instanceof MetaRequestError ? error.code : error instanceof HttpException ? `HTTP_${error.getStatus()}` : error instanceof Error ? error.name : "UNKNOWN";
        this.logger.warn(JSON.stringify({ event: "social.instagram.oauth.callback_failed", code: errorCode, ...(error instanceof MetaRequestError && error.diagnostics ? { meta: error.diagnostics } : {}) }));
      }
    } else if (oauthError || errorReason) {
      errorCode = "INSTAGRAM_OAUTH_DENIED";
      this.logger.warn(JSON.stringify({ event: "social.instagram.oauth.denied", code: errorCode }));
    } else {
      errorCode = "INSTAGRAM_CALLBACK_PARAMETERS_MISSING";
      this.logger.warn(JSON.stringify({ event: "social.instagram.oauth.callback_failed", code: errorCode }));
    }
    return response.redirect(302, await this.social.instagramOAuthReturnUrl(result, errorCode));
  }

  @Get("webhook")
  webhookHandshake(@Query() query: Record<string, string>, @Res() response: WebhookResponse) {
    const verifyToken = process.env.SOCIAL_INSTAGRAM_WEBHOOK_VERIFY_TOKEN?.trim();
    const challenge = query["hub.challenge"];
    if (!verifyToken || query["hub.mode"] !== "subscribe" || query["hub.verify_token"] !== verifyToken || !challenge) {
      return response.status(403).send("Forbidden");
    }
    return response.status(200).send(challenge);
  }

  @Post("webhook")
  webhookEvent(@Req() request: SocialWebhookRequest, @Res() response: WebhookResponse) {
    const appSecret = process.env.SOCIAL_INSTAGRAM_APP_SECRET || "";
    const signatureHeader = request.headers["x-hub-signature-256"];
    const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
    const rawBody = request.rawBody;
    if (!appSecret || !rawBody || !signature?.startsWith("sha256=")) return response.status(401).send("Unauthorized");
    const expected = Buffer.from(`sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`);
    const provided = Buffer.from(signature);
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return response.status(401).send("Unauthorized");
    // Cherylish currently consumes no Instagram webhook event fields.
    return response.status(200).send("EVENT_RECEIVED");
  }
}

// Meta redirects here without the Admin cookie: the callback is authenticated
// only by the short-lived, random, one-time state bound to the initiating admin.
@Controller("social/meta")
export class SocialOAuthCallbackController {
  private readonly logger = new Logger(SocialOAuthCallbackController.name);

  constructor(private readonly social: SocialService) {}

  @Get("callback")
  async callback(@Query("state") state: string, @Query("code") code: string, @Query("error") oauthError: string, @Res() response: RedirectResponse) {
    let result: "success" | "error" = "error";
    if (!oauthError && state && code) {
      try { await this.social.completeOAuth(state, code); result = "success"; }
      catch (error) {
        const code = error instanceof MetaRequestError ? error.code : error instanceof HttpException ? `HTTP_${error.getStatus()}` : error instanceof Error ? error.name : "UNKNOWN";
        this.logger.warn(JSON.stringify({ event: "social.oauth.callback_failed", code }));
        result = "error";
      }
    } else if (oauthError) {
      this.logger.warn(JSON.stringify({ event: "social.oauth.denied", code: "META_OAUTH_DENIED" }));
    }
    return response.redirect(302, await this.social.oauthReturnUrl(result));
  }
}

@Controller("social/threads")
export class ThreadsOAuthCallbackController {
  private readonly logger = new Logger(ThreadsOAuthCallbackController.name);

  constructor(private readonly social: SocialService, private readonly webhooks: ThreadsWebhookService) {}

  @Get("callback")
  async callback(@Query("state") state: string, @Query("code") code: string, @Query("error") oauthError: string, @Res() response: RedirectResponse) {
    let result: "success" | "error" = "error";
    let errorCode = "THREADS_OAUTH_CALLBACK_INVALID";
    if (!oauthError && state && code) {
      try { await this.social.completeThreadsOAuth(state, code); result = "success"; errorCode = ""; }
      catch (error) {
        const conflict = error instanceof HttpException && error.getStatus() === 409 ? error.message.toUpperCase() : "";
        const stateError = conflict.match(/THREADS_OAUTH_STATE_[A-Z_]+/)?.[0];
        errorCode = error instanceof MetaRequestError ? error.code
          : stateError || (conflict.includes("STATE") ? "THREADS_OAUTH_STATE_INVALID"
            : conflict.includes("ADMIN") ? "THREADS_OAUTH_ADMIN_INVALID"
              : error instanceof HttpException ? `HTTP_${error.getStatus()}` : error instanceof Error ? error.name : "UNKNOWN");
        if (!/^[A-Z0-9_:-]{1,80}$/.test(errorCode)) errorCode = "THREADS_OAUTH_FAILED";
        this.logger.warn(JSON.stringify({
          event: "social.threads.oauth.callback_failed",
          code: errorCode,
          ...(error instanceof MetaRequestError && error.diagnostics ? { provider: error.diagnostics } : {}),
        }));
      }
    } else if (oauthError) {
      errorCode = "THREADS_OAUTH_DENIED";
      this.logger.warn(JSON.stringify({ event: "social.threads.oauth.denied", code: errorCode }));
    }
    return response.redirect(302, await this.social.threadsOAuthReturnUrl(result, errorCode));
  }

  @Get("webhook")
  webhookHandshake(@Query() query: Record<string, string>, @Res() response: WebhookResponse) {
    const verifyToken = process.env.SOCIAL_THREADS_WEBHOOK_VERIFY_TOKEN?.trim();
    const challenge = query["hub.challenge"];
    if (!verifyToken) return response.status(503).send("Threads webhook is not configured");
    if (query["hub.mode"] !== "subscribe" || query["hub.verify_token"] !== verifyToken || !challenge) {
      return response.status(403).send("Forbidden");
    }
    return response.status(200).send(challenge);
  }

  @Post("webhook")
  async webhookEvent(@Req() request: SocialWebhookRequest, @Body() body: unknown, @Res() response: WebhookResponse) {
    const appSecret = process.env.SOCIAL_THREADS_APP_SECRET || "";
    const signatureHeader = request.headers["x-hub-signature-256"];
    const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
    const rawBody = request.rawBody;
    if (!appSecret) return response.status(503).send("Threads webhook is not configured");
    if (!rawBody || !signature?.startsWith("sha256=")) return response.status(401).send("Unauthorized");
    const expected = Buffer.from(`sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`);
    const provided = Buffer.from(signature);
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return response.status(401).send("Unauthorized");

    await this.webhooks.handle(body);
    return response.status(200).send("EVENT_RECEIVED");
  }
}
