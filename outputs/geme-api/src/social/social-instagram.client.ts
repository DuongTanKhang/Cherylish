import { MetaRequestError } from "./social-meta.client.js";

export const instagramScopes = ["instagram_basic", "instagram_content_publish"];
export const instagramDeleteScope = "instagram_manage_contents";
export const instagramCommentScope = "instagram_manage_comments";
export const instagramInsightsScope = "instagram_manage_insights";
export const instagramMessageScope = "instagram_manage_messages";

export function socialInstagramConfig() {
  const appId = process.env.SOCIAL_INSTAGRAM_APP_ID?.trim() || "";
  const appSecret = process.env.SOCIAL_INSTAGRAM_APP_SECRET || "";
  const configId = process.env.SOCIAL_INSTAGRAM_CONFIG_ID?.trim() || "";
  const redirectUri = process.env.SOCIAL_INSTAGRAM_REDIRECT_URI?.trim() || "";
  const graphVersion = process.env.SOCIAL_INSTAGRAM_GRAPH_API_VERSION?.trim() || "";
  const returnUrl = process.env.SOCIAL_INSTAGRAM_ADMIN_RETURN_URL?.trim() || "";
  const configured = Boolean(appId && appSecret && configId && redirectUri && /^v\d+\.0$/.test(graphVersion) && returnUrl);
  if (!configured) return { configured: false as const, appId, appSecret, configId, redirectUri, graphVersion, returnUrl };
  const callback = new URL(redirectUri);
  const adminReturn = new URL(returnUrl);
  if (process.env.NODE_ENV === "production" && (callback.protocol !== "https:" || adminReturn.protocol !== "https:")) throw new Error("Instagram OAuth and admin return URLs must use HTTPS in production.");
  const allowedOrigins = new Set((process.env.SOCIAL_INSTAGRAM_ADMIN_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean));
  if (process.env.NODE_ENV === "production" && !allowedOrigins.size) throw new Error("SOCIAL_INSTAGRAM_ADMIN_ORIGINS is required in production.");
  if (allowedOrigins.size && !allowedOrigins.has(adminReturn.origin)) throw new Error("SOCIAL_INSTAGRAM_ADMIN_RETURN_URL origin is not in SOCIAL_INSTAGRAM_ADMIN_ORIGINS.");
  return { configured: true as const, appId, appSecret, configId, redirectUri, graphVersion, returnUrl };
}

type InstagramReply<T> = T & { error?: { code?: number; error_subcode?: number; message?: string; type?: string; fbtrace_id?: string }; error_message?: string; error_type?: string };
type UnifiedAccount = { id: string; username?: string; accessToken?: string };
export type InstagramMedia = { id: string; caption?: string; media_type?: string; media_product_type?: string; media_url?: string; thumbnail_url?: string; permalink?: string; timestamp?: string; is_comment_enabled?: boolean; children?: { data?: Array<{ id: string; media_type?: string; media_url?: string; thumbnail_url?: string }> } };
export type InstagramComment = { id: string; text?: string; timestamp?: string; username?: string; hidden?: boolean; like_count?: number; replies?: { data?: Array<{ id: string; text?: string; timestamp?: string; username?: string }> } };
export type InstagramMessage = { id: string; created_time?: string; message?: string; from?: { id?: string; username?: string }; to?: { data?: Array<{ id?: string; username?: string }> } };
export type InstagramConversation = { id: string; updated_time?: string; participants?: { data?: Array<{ id?: string; username?: string }> } };
export type InstagramInsight = { name?: string; total_value?: { value?: number }; values?: Array<{ value?: number }> };

export class SocialInstagramClient {
  private readonly config = socialInstagramConfig();
  private graph(path: string) { return `https://graph.facebook.com/${this.config.graphVersion}/${path.replace(/^\//, "")}`; }

  authorizationUrl(state: string) {
    if (!this.config.configured) throw new Error("SOCIAL_INSTAGRAM_NOT_CONFIGURED");
    const url = new URL("https://www.facebook.com/dialog/oauth");
    url.searchParams.set("client_id", this.config.appId);
    url.searchParams.set("config_id", this.config.configId);
    url.searchParams.set("redirect_uri", this.config.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", state);
    url.searchParams.set("display", "popup");
    url.searchParams.set("override_default_response_type", "true");
    url.searchParams.set("prompt", "login");
    return url.toString();
  }

  async completeOAuth(code: string) {
    if (!this.config.configured) throw new Error("SOCIAL_INSTAGRAM_NOT_CONFIGURED");
    const tokenUrl = new URL(this.graph("oauth/access_token"));
    tokenUrl.searchParams.set("client_id", this.config.appId);
    tokenUrl.searchParams.set("client_secret", this.config.appSecret);
    // Facebook Login for Business validates the code against the exact URI
    // used by the authorization dialog. Keep it byte-for-byte identical.
    tokenUrl.searchParams.set("redirect_uri", this.config.redirectUri);
    tokenUrl.searchParams.set("code", code);
    const tokenReply = await this.call<{ access_token?: string; token_type?: string; expires_in?: number }>(tokenUrl);
    if (!tokenReply.access_token) throw new MetaRequestError("INSTAGRAM_OAUTH_TOKEN_INVALID", false);

    // Business Login configurations can return either a Business Integration
    // System User token (client_business_id) or a Facebook User token (id).
    // Meta restricts client_business_id to System User tokens, so a Facebook
    // User token must fall back to reading only its regular User id.
    let business: { id?: string; client_business_id?: string };
    try {
      business = await this.graphGet<{ id?: string; client_business_id?: string }>("me", tokenReply.access_token, { fields: "id,client_business_id" });
    } catch (error) {
      const systemUserFieldOnly = error instanceof MetaRequestError
        && error.code === "INSTAGRAM_GRAPH_190"
        && error.diagnostics?.message?.includes("client_business_id field can only be accessed using a Business Integration System User access token");
      if (!systemUserFieldOnly) throw error;
      business = await this.graphGet<{ id?: string }>("me", tokenReply.access_token, { fields: "id" });
    }
    const businessId = business.client_business_id || business.id;
    if (!businessId) throw new MetaRequestError("INSTAGRAM_OAUTH_IDENTITY_MISSING", false);
    let accounts: UnifiedAccount[];
    if (business.client_business_id) {
      const assigned = await this.graphGet<{ data?: UnifiedAccount[] }>("me/assigned_instagram_accounts", tokenReply.access_token, { fields: "id,username" });
      accounts = (assigned.data || []).filter((account) => typeof account.id === "string" && account.id.length > 0);
    } else {
      // Facebook User tokens do not provide client_business_id and cannot pick
      // business assets in the Login Configuration. Resolve the user's Pages,
      // then use each Page's linked Instagram professional account and Page
      // token for the normal Instagram Graph operations.
      const pages = await this.graphGet<{ data?: Array<{ id?: string; access_token?: string; instagram_business_account?: { id?: string; username?: string } | null }> }>("me/accounts", tokenReply.access_token, {
        fields: "id,access_token,instagram_business_account{id,username}",
      });
      accounts = (pages.data || []).flatMap((page) => {
        const instagram = page.instagram_business_account;
        return instagram?.id && page.access_token
          ? [{ id: instagram.id, username: instagram.username, accessToken: page.access_token }]
          : [];
      });
    }
    if (!accounts.length) throw new MetaRequestError("INSTAGRAM_ACCOUNTS_NOT_ASSIGNED", false);
    const expiresAt = tokenReply.expires_in ? new Date(Date.now() + Number(tokenReply.expires_in) * 1000) : null;
    // Do not turn a failed permission inspection into an apparently valid token
    // with zero granted scopes. The Admin would then show every feature as
    // ungranted and hide the actual Meta error needed to repair the connection.
    const grantedPermissions = await this.graphGet<{ data?: Array<{ permission?: string; status?: string }> }>("me/permissions", tokenReply.access_token);
    const grantedScopes = (grantedPermissions.data || [])
      .filter((permission) => permission.status === "granted" && (permission.permission?.startsWith("instagram_") || ["pages_show_list", "pages_read_engagement"].includes(permission.permission || "")))
      .map((permission) => permission.permission!);
    return {
      businessId,
      displayName: `Instagram ${business.client_business_id ? "Business" : "Facebook user"} ${businessId}`.slice(0, 180),
      identityType: business.client_business_id ? "business" as const : "facebook-user" as const,
      token: tokenReply.access_token,
      expiresAt,
      scopes: [...new Set(grantedScopes)],
      accounts: accounts.map((account) => ({
        userId: account.id,
        username: account.username || null,
        accessToken: account.accessToken || null,
        displayName: (account.username ? `@${account.username}` : `Instagram ${account.id}`).slice(0, 180),
      })),
    };
  }

  async publish(input: { instagramId: string; token: string; caption: string; imageUrl: string; onContainerCreated?: (containerId: string) => Promise<void> }) {
    const container = await this.graphPost<{ id?: string }>(`${input.instagramId}/media`, input.token, { image_url: input.imageUrl, caption: input.caption });
    if (!container.id) throw new MetaRequestError("INSTAGRAM_CONTAINER_RESPONSE_INVALID", false);
    await input.onContainerCreated?.(container.id);
    let finished = false;
    for (let attempt = 0; attempt < 20; attempt++) {
      const status = await this.graphGet<{ id?: string; status_code?: string }>(container.id, input.token, { fields: "id,status_code" });
      if (status.status_code === "FINISHED") { finished = true; break; }
      if (status.status_code === "ERROR" || status.status_code === "EXPIRED") throw new MetaRequestError("INSTAGRAM_CONTAINER_NOT_READY", false);
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    if (!finished) throw new MetaRequestError("INSTAGRAM_CONTAINER_PROCESSING", true);
    const published = await this.graphPost<{ id?: string }>(`${input.instagramId}/media_publish`, input.token, { creation_id: container.id }, true);
    if (!published.id) throw new MetaRequestError("INSTAGRAM_PUBLISH_RESPONSE_INVALID", false, true);
    return { containerId: container.id, mediaId: published.id };
  }

  async permalink(mediaId: string, token: string) {
    const result = await this.graphGet<{ permalink?: string }>(mediaId, token, { fields: "permalink" });
    return result.permalink || null;
  }

  async mediaPage(input: { instagramId: string; token: string; after?: string | null }) {
    const result = await this.graphGet<{ data?: InstagramMedia[]; paging?: { cursors?: { after?: string }; next?: string } }>(`${encodeURIComponent(input.instagramId)}/media`, input.token, {
      fields: "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,is_comment_enabled,children{id,media_type,media_url,thumbnail_url}",
      limit: "25",
      ...(input.after ? { after: input.after } : {}),
    });
    const nextCursor = result.paging?.cursors?.after || null;
    return { items: (result.data || []).filter((media) => typeof media.id === "string" && media.id.length > 0), nextCursor, hasMore: Boolean(result.paging?.next && nextCursor && nextCursor !== (input.after || null)) };
  }

  async accountInsights(input: { instagramId: string; token: string; since: Date; until: Date }) {
    return this.graphGet<{ data?: InstagramInsight[] }>(`${encodeURIComponent(input.instagramId)}/insights`, input.token, {
      metric: "accounts_engaged,comments,likes,profile_links_taps,reach,replies,reposts,saves,shares,total_interactions,views",
      period: "day",
      metric_type: "total_value",
      since: String(Math.floor(input.since.getTime() / 1000)),
      until: String(Math.floor(input.until.getTime() / 1000)),
    });
  }

  async accountMetric(input: { instagramId: string; token: string; metric: string; since: Date; until: Date }) {
    return this.graphGet<{ data?: InstagramInsight[] }>(`${encodeURIComponent(input.instagramId)}/insights`, input.token, {
      metric: input.metric,
      period: "day",
      metric_type: "total_value",
      since: String(Math.floor(input.since.getTime() / 1000)),
      until: String(Math.floor(input.until.getTime() / 1000)),
    });
  }

  async mediaInsights(input: { mediaId: string; token: string; metrics: string[] }) {
    return this.graphGet<{ data?: InstagramInsight[] }>(`${encodeURIComponent(input.mediaId)}/insights`, input.token, { metric: input.metrics.join(",") });
  }

  async deleteMedia(mediaId: string, token: string) {
    const url = new URL(this.graph(encodeURIComponent(mediaId)));
    url.searchParams.set("access_token", token);
    return this.call<{ success?: boolean; deleted_id?: string }>(url, "DELETE", undefined, true);
  }

  async updateComments(mediaId: string, token: string, enabled: boolean) {
    return this.graphPost<{ success?: boolean }>(encodeURIComponent(mediaId), token, { comment_enabled: String(enabled) });
  }

  async commentsPage(mediaId: string, token: string, after?: string | null) {
    const result = await this.graphGet<{ data?: InstagramComment[]; paging?: { cursors?: { after?: string }; next?: string } }>(`${encodeURIComponent(mediaId)}/comments`, token, {
      fields: "id,text,timestamp,username,hidden,like_count,replies{id,text,timestamp,username}",
      limit: "50",
      ...(after ? { after } : {}),
    });
    const nextCursor = result.paging?.cursors?.after || null;
    return { items: (result.data || []).filter((comment) => typeof comment.id === "string" && comment.id.length > 0), nextCursor, hasMore: Boolean(result.paging?.next && nextCursor && nextCursor !== (after || null)) };
  }

  async replyToComment(commentId: string, token: string, message: string) {
    return this.graphPost<{ id?: string }>(`${encodeURIComponent(commentId)}/replies`, token, { message });
  }

  async setCommentHidden(commentId: string, token: string, hidden: boolean) {
    return this.graphPost<{ success?: boolean }>(encodeURIComponent(commentId), token, { hide: String(hidden) });
  }

  async deleteComment(commentId: string, token: string) {
    const url = new URL(this.graph(encodeURIComponent(commentId)));
    url.searchParams.set("access_token", token);
    return this.call<{ success?: boolean }>(url, "DELETE");
  }

  async conversationsPage(instagramId: string, token: string, after?: string | null) {
    const result = await this.graphGet<{ data?: InstagramConversation[]; paging?: { cursors?: { after?: string }; next?: string } }>(`${encodeURIComponent(instagramId)}/conversations`, token, {
      platform: "instagram",
      fields: "id,updated_time",
      limit: "25",
      ...(after ? { after } : {}),
    });
    const nextCursor = result.paging?.cursors?.after || null;
    return { items: (result.data || []).filter((conversation) => typeof conversation.id === "string" && conversation.id.length > 0), nextCursor, hasMore: Boolean(result.paging?.next && nextCursor && nextCursor !== (after || null)) };
  }

  async conversationMessages(conversationId: string, token: string) {
    return this.graphGet<{ id?: string; updated_time?: string; messages?: { data?: InstagramMessage[] } }>(encodeURIComponent(conversationId), token, {
      fields: "id,updated_time,messages.limit(20){id,created_time,from,to,message}",
    });
  }

  async sendDirectMessage(instagramId: string, token: string, recipientId: string, message: string) {
    const url = new URL(this.graph(`${encodeURIComponent(instagramId)}/messages`));
    url.searchParams.set("access_token", token);
    return this.call<{ recipient_id?: string; message_id?: string }>(url, "POST", JSON.stringify({ recipient: { id: recipientId }, message: { text: message } }));
  }

  async reconcile(input: { instagramId: string; token: string; containerId: string | null; mediaId: string | null }) {
    if (!input.containerId && !input.mediaId) return { decision: "UNRESOLVED" as const, remoteId: null, permalink: null, publishedAt: null, code: "REMOTE_ID_MISSING" };
    try {
      const accountReply = await this.graphGet<{ data?: UnifiedAccount[] }>("me/assigned_instagram_accounts", input.token, { fields: "id,username" });
      if (!(accountReply.data || []).some((account) => account.id === input.instagramId)) return { decision: "UNRESOLVED" as const, remoteId: null, permalink: null, publishedAt: null, code: "INSTAGRAM_TARGET_MISMATCH" };
      if (input.mediaId) {
        const media = await this.graphGet<{ id?: string; permalink?: string; timestamp?: string }>(input.mediaId, input.token, { fields: "id,permalink,timestamp" });
        if (media.id === input.mediaId) return { decision: "CONFIRMED_PUBLISHED" as const, remoteId: media.id, permalink: media.permalink || null, publishedAt: media.timestamp && Number.isFinite(Date.parse(media.timestamp)) ? new Date(media.timestamp) : null, code: "INSTAGRAM_MEDIA_CONFIRMED" };
        return { decision: "UNRESOLVED" as const, remoteId: media.id || input.mediaId, permalink: null, publishedAt: null, code: "INSTAGRAM_TARGET_MISMATCH" };
      }
      const status = await this.graphGet<{ id?: string; status_code?: string }>(input.containerId!, input.token, { fields: "id,status_code" });
      if (status.id !== input.containerId) return { decision: "UNRESOLVED" as const, remoteId: status.id || null, permalink: null, publishedAt: null, code: "INSTAGRAM_CONTAINER_MISMATCH" };
      if (status.status_code === "PUBLISHED") return { decision: "CONFIRMED_PUBLISHED" as const, remoteId: status.id, permalink: null, publishedAt: null, code: "INSTAGRAM_CONTAINER_PUBLISHED" };
      if (["FINISHED", "ERROR", "EXPIRED"].includes(status.status_code || "")) return { decision: "CONFIRMED_NOT_PUBLISHED" as const, remoteId: status.id, permalink: null, publishedAt: null, code: `INSTAGRAM_CONTAINER_${status.status_code}` };
      return { decision: "UNRESOLVED" as const, remoteId: status.id, permalink: null, publishedAt: null, code: "INSTAGRAM_CONTAINER_STATUS_UNRESOLVED" };
    } catch (error) {
      return { decision: "UNRESOLVED" as const, remoteId: input.mediaId || input.containerId, permalink: null, publishedAt: null, code: error instanceof MetaRequestError ? error.code : "INSTAGRAM_VERIFY_FAILED" };
    }
  }

  async adminReturnUrl(outcome: "success" | "error", errorCode?: string) {
    const config = socialInstagramConfig();
    if (!config.configured) return "/";
    const url = new URL(config.returnUrl);
    url.searchParams.set("socialInstagram", outcome);
    if (outcome === "error" && errorCode && /^[A-Z0-9_]{1,80}$/.test(errorCode)) url.searchParams.set("socialInstagramError", errorCode);
    return url.toString();
  }

  private async graphGet<T>(path: string, token: string, parameters: Record<string, string> = {}) {
    const url = new URL(this.graph(path));
    url.searchParams.set("access_token", token);
    for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, value);
    return this.call<T>(url);
  }

  private async graphPost<T>(path: string, token: string, parameters: Record<string, string>, publishing = false) {
    const url = new URL(this.graph(path));
    const body = new URLSearchParams({ ...parameters, access_token: token });
    return this.call<T>(url, "POST", body, publishing);
  }

  private async call<T>(url: string | URL, method: "GET" | "POST" | "DELETE" = "GET", parameters?: URLSearchParams | string, publishing = false): Promise<T> {
    try {
      const response = await fetch(url, { method, headers: { Accept: "application/json", ...(parameters ? { "Content-Type": typeof parameters === "string" ? "application/json" : "application/x-www-form-urlencoded" } : {}) }, ...(parameters ? { body: parameters } : {}), cache: "no-store", signal: AbortSignal.timeout(30_000) });
      const result = await response.json().catch(() => ({})) as InstagramReply<T>;
      if (!response.ok || result.error || result.error_message) {
        const code = typeof result.error?.code === "number" ? `INSTAGRAM_GRAPH_${result.error.code}` : `INSTAGRAM_HTTP_${response.status}`;
        const reauthRequired = result.error?.code === 190;
        const unknownOutcome = publishing && response.status >= 500;
        const rawMessage = result.error?.message || result.error_message;
        const message = typeof rawMessage === "string"
          ? rawMessage.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/(access_token|client_secret|code)=([^&\s]+)/gi, "$1=[redacted]").slice(0, 300)
          : undefined;
        const requestPath = url instanceof URL ? url.pathname : new URL(url).pathname;
        throw new MetaRequestError(code, response.status === 429 || (response.status >= 500 && !publishing), unknownOutcome, reauthRequired, {
          ...(message ? { message } : {}),
          ...(typeof result.error?.error_subcode === "number" ? { subcode: result.error.error_subcode } : {}),
          ...(typeof result.error?.type === "string" ? { type: result.error.type.slice(0, 80) } : {}),
          requestPath,
          ...(typeof result.error?.fbtrace_id === "string" ? { fbtraceId: result.error.fbtrace_id.slice(0, 100) } : {}),
        });
      }
      return result;
    } catch (error) {
      if (error instanceof MetaRequestError) throw error;
      const name = error instanceof Error ? error.name : "";
      throw new MetaRequestError(name === "TimeoutError" || name === "AbortError" ? "INSTAGRAM_REQUEST_TIMEOUT" : "INSTAGRAM_NETWORK_UNAVAILABLE", false, publishing);
    }
  }
}
