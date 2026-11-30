import { MetaRequestError } from "./social-meta.client.js";

export const threadsScopes = [
  "threads_basic",
  "threads_content_publish",
  "threads_delete",
  "threads_keyword_search",
  "threads_manage_insights",
  "threads_manage_mentions",
  "threads_manage_replies",
  "threads_profile_discovery",
  "threads_read_replies",
] as const;

export const threadsScope = {
  basic: "threads_basic",
  publish: "threads_content_publish",
  delete: "threads_delete",
  keywordSearch: "threads_keyword_search",
  insights: "threads_manage_insights",
  mentions: "threads_manage_mentions",
  manageReplies: "threads_manage_replies",
  profileDiscovery: "threads_profile_discovery",
  readReplies: "threads_read_replies",
} as const;

type ThreadsPost = {
  id: string;
  text?: string;
  media_type?: string;
  media_url?: string;
  permalink?: string;
  timestamp?: string;
  username?: string;
  has_replies?: boolean;
  is_reply?: boolean;
  is_reply_owned_by_me?: boolean;
  reply_audience?: string;
  root_post?: { id?: string };
  replied_to?: { id?: string };
  error?: { code?: number };
};

type ThreadsPage = { data?: ThreadsPost[]; paging?: { cursors?: { after?: string }; next?: string } };
type ThreadsInsightsResponse = { data?: Array<{ name?: string; period?: string; total_value?: { value?: number }; values?: Array<{ value?: number }>; link_total_values?: Array<{ value?: number; link_url?: string }> }> };

export function socialThreadsConfig() {
  const appId = process.env.SOCIAL_THREADS_APP_ID?.trim() || "";
  const appSecret = process.env.SOCIAL_THREADS_APP_SECRET || "";
  const redirectUri = process.env.SOCIAL_THREADS_REDIRECT_URI?.trim() || "";
  const returnUrl = process.env.SOCIAL_THREADS_ADMIN_RETURN_URL?.trim() || "";
  const allowedOrigins = new Set((process.env.SOCIAL_THREADS_ADMIN_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean));
  const missingVariables = [
    !appId && "SOCIAL_THREADS_APP_ID",
    !appSecret && "SOCIAL_THREADS_APP_SECRET",
    !redirectUri && "SOCIAL_THREADS_REDIRECT_URI",
    !returnUrl && "SOCIAL_THREADS_ADMIN_RETURN_URL",
    process.env.NODE_ENV === "production" && !allowedOrigins.size && "SOCIAL_THREADS_ADMIN_ORIGINS",
  ].filter((value): value is string => Boolean(value));
  const configured = missingVariables.length === 0;
  if (!configured) return { configured: false as const, appId, appSecret, redirectUri, returnUrl, allowedOrigins, missingVariables };
  const callback = new URL(redirectUri);
  const adminReturn = new URL(returnUrl);
  if (process.env.NODE_ENV === "production" && (callback.protocol !== "https:" || adminReturn.protocol !== "https:")) {
    throw new Error("Threads OAuth and admin return URLs must use HTTPS in production.");
  }
  if (allowedOrigins.size && !allowedOrigins.has(adminReturn.origin)) throw new Error("SOCIAL_THREADS_ADMIN_RETURN_URL origin is not in SOCIAL_THREADS_ADMIN_ORIGINS.");
  if (allowedOrigins.size && !allowedOrigins.has(callback.origin)) throw new Error("SOCIAL_THREADS_REDIRECT_URI origin is not in SOCIAL_THREADS_ADMIN_ORIGINS.");
  return { configured: true as const, appId, appSecret, redirectUri, returnUrl, allowedOrigins, missingVariables };
}

type ThreadsGraphError = { code?: number; error_subcode?: number; message?: string; type?: string; fbtrace_id?: string };
type ThreadsResponse = { access_token?: string; user_id?: string; expires_in?: number; id?: string; username?: string; name?: string; error?: ThreadsGraphError };

function parseThreadsResponse<T>(body: string): T {
  // The token endpoint returns `user_id` as an unquoted JSON integer. Threads
  // IDs exceed Number.MAX_SAFE_INTEGER, so preserve the digits before JSON.parse
  // rather than silently rounding them as a JavaScript number.
  const exactIds = body.replace(/(^|[{,]\s*)("(?:user_id|id)"\s*:\s*)(\d{16,})(?=\s*[,}])/g, (_match, prefix: string, key: string, value: string) => `${prefix}${key}"${value}"`);
  return JSON.parse(exactIds) as T;
}

export class SocialThreadsClient {
  private readonly config = socialThreadsConfig();
  private readonly base = "https://graph.threads.com/v1.0";

  authorizationUrl(state: string) {
    if (!this.config.configured) throw new Error("SOCIAL_THREADS_NOT_CONFIGURED");
    const url = new URL("https://threads.com/oauth/authorize");
    url.searchParams.set("client_id", this.config.appId);
    url.searchParams.set("redirect_uri", this.config.redirectUri);
    url.searchParams.set("scope", threadsScopes.join(","));
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", state);
    return url.toString();
  }

  async completeOAuth(code: string) {
    if (!this.config.configured) throw new Error("SOCIAL_THREADS_NOT_CONFIGURED");
    const short = await this.oauthCall<ThreadsResponse>("SHORT_TOKEN", "https://graph.threads.com/oauth/access_token", "POST", {
      client_id: this.config.appId, client_secret: this.config.appSecret, code, grant_type: "authorization_code", redirect_uri: this.config.redirectUri,
    });
    if (!short.access_token || !short.user_id) throw new MetaRequestError("THREADS_OAUTH_RESPONSE_INVALID", false);
    const longUrl = new URL("https://graph.threads.com/access_token");
    longUrl.searchParams.set("grant_type", "th_exchange_token");
    longUrl.searchParams.set("client_secret", this.config.appSecret);
    longUrl.searchParams.set("access_token", short.access_token);
    const long = await this.oauthCall<ThreadsResponse>("LONG_TOKEN", longUrl, "GET");
    const token = long.access_token || short.access_token;
    const expiresIn = long.expires_in || short.expires_in || 3600;
    const profile = await this.oauthCall<ThreadsResponse>("PROFILE", `${this.base}/me?fields=id,username,name`, "GET", undefined, token);
    const tokenUserId = String(short.user_id);
    const profileUserId = typeof profile.id === "string" ? profile.id : "";
    if (!profileUserId || profileUserId !== tokenUserId) throw new MetaRequestError("THREADS_PROFILE_MISMATCH", false);
    const grantedScopes = await this.debugTokenScopes(token, profileUserId);
    if (!grantedScopes.includes(threadsScope.basic)) throw new MetaRequestError("THREADS_BASIC_PERMISSION_MISSING", false);
    const username = profile.username || "";
    return {
      userId: profileUserId,
      displayName: (username ? `@${username}` : profile.name || `Threads ${profileUserId}`).slice(0, 180),
      username: username || null,
      token,
      expiresAt: new Date(Date.now() + Number(expiresIn) * 1000),
      scopes: grantedScopes,
    };
  }

  private async debugTokenScopes(token: string, expectedUserId: string) {
    if (!this.config.configured) throw new MetaRequestError("THREADS_APP_CONFIG_MISSING", false);
    const debug = await this.oauthCall<{ data?: { user_id?: string; is_valid?: boolean; scopes?: string[]; granular_scopes?: Array<{ scope?: string }> } & ThreadsGraphError; error?: ThreadsGraphError }>(
      "DEBUG_TOKEN",
      "https://graph.threads.com/debug_token",
      "GET",
      { input_token: token },
      token,
    );
    if (!debug.data?.is_valid || debug.data.user_id !== expectedUserId) throw new MetaRequestError("THREADS_TOKEN_DEBUG_INVALID", false);
    const granted = new Set([...(debug.data.scopes || []), ...(debug.data.granular_scopes || []).map((item) => item.scope || "")]);
    return threadsScopes.filter((scope) => granted.has(scope));
  }

  private async oauthCall<T extends { error?: ThreadsGraphError }>(stage: "SHORT_TOKEN" | "LONG_TOKEN" | "PROFILE" | "DEBUG_TOKEN", target: string | URL, method: "GET" | "POST", parameters?: Record<string, string>, token?: string) {
    try {
      return await this.call<T>(target, method, parameters, token);
    } catch (error) {
      if (!(error instanceof MetaRequestError)) throw error;
      const providerCode = error.code.startsWith("THREADS_") ? error.code.slice("THREADS_".length) : error.code;
      throw new MetaRequestError(`THREADS_OAUTH_${stage}_${providerCode}`, error.retryable, error.unknownOutcome, error.reauthRequired, error.diagnostics);
    }
  }

  async refreshToken(token: string) {
    const url = new URL("https://graph.threads.com/refresh_access_token");
    url.searchParams.set("grant_type", "th_refresh_token");
    url.searchParams.set("access_token", token);
    const result = await this.call<ThreadsResponse>(url, "GET");
    if (!result.access_token) throw new MetaRequestError("THREADS_REFRESH_RESPONSE_INVALID", false, false, true);
    return { token: result.access_token, expiresAt: new Date(Date.now() + Number(result.expires_in || 0) * 1000) };
  }

  async publish(input: { userId: string; token: string; caption: string; imageUrl: string | null; onContainerCreated?: (id: string) => Promise<void> }) {
    const container = await this.call<ThreadsResponse>(`${this.base}/${input.userId}/threads`, "POST", {
      media_type: input.imageUrl ? "IMAGE" : "TEXT",
      text: input.caption,
      ...(input.imageUrl ? { image_url: input.imageUrl } : {}),
    }, input.token, true);
    if (!container.id) throw new MetaRequestError("THREADS_CONTAINER_RESPONSE_INVALID", false);
    await input.onContainerCreated?.(container.id);
    await new Promise((resolve) => setTimeout(resolve, 30_000));
    const published = await this.call<ThreadsResponse>(`${this.base}/${input.userId}/threads_publish`, "POST", { creation_id: container.id }, input.token, true);
    if (!published.id) throw new MetaRequestError("THREADS_PUBLISH_RESPONSE_INVALID", false, true);
    return { containerId: container.id, mediaId: published.id };
  }

  async mediaPage(input: { token: string; after?: string | null }): Promise<{ items: ThreadsPost[]; nextCursor: string | null; hasMore: boolean }> {
    const page = await this.listPage("me/threads", input.token, input.after, {
      fields: "id,text,media_type,media_url,permalink,timestamp,username,has_replies,is_reply,reply_audience",
    });
    return page;
  }

  async mentionsPage(input: { token: string; after?: string | null }): Promise<{ items: ThreadsPost[]; nextCursor: string | null; hasMore: boolean }> {
    return this.listPage("me/mentions", input.token, input.after, {
      fields: "id,text,media_type,media_url,permalink,timestamp,username,has_replies,is_reply,reply_audience",
    });
  }

  async repliesPage(input: { mediaId: string; token: string; after?: string | null }) {
    return this.listPage(`${encodeURIComponent(input.mediaId)}/conversation`, input.token, input.after, {
      fields: "id,text,media_type,permalink,timestamp,username,has_replies,is_reply,is_reply_owned_by_me,root_post,replied_to",
      reverse: "false",
    });
  }

  async searchPosts(input: { query: string; token: string; after?: string | null }) {
    return this.listPage("keyword_search", input.token, input.after, {
      q: input.query,
      search_type: "TOP",
      fields: "id,text,media_type,media_url,permalink,timestamp,username,has_replies,is_reply",
    });
  }

  async discoverProfile(input: { username: string; token: string }) {
    const profile = await this.call<{ id?: string; username?: string; name?: string; threads_profile_picture_url?: string; biography?: string; error?: { code?: number } }>(`${this.base}/profile_lookup`, "GET", { username: input.username }, input.token);
    if (!profile.id) throw new MetaRequestError("THREADS_PROFILE_LOOKUP_EMPTY", false);
    const page = await this.listPage(`${encodeURIComponent(profile.id)}/threads`, input.token, null, {
      fields: "id,text,media_type,media_url,permalink,timestamp,username,has_replies,is_reply",
    });
    return { profile: { id: profile.id, username: profile.username || input.username, name: profile.name || null, pictureUrl: profile.threads_profile_picture_url || null, biography: profile.biography || null }, ...page };
  }

  async accountInsights(input: { token: string; metrics: string[]; since?: number; until?: number }) {
    const params: Record<string, string> = { metric: input.metrics.join(",") };
    if (input.since != null) params.since = String(input.since);
    if (input.until != null) params.until = String(input.until);
    return this.call<ThreadsInsightsResponse & { error?: { code?: number } }>(`${this.base}/me/threads_insights`, "GET", params, input.token);
  }

  async postInsights(input: { mediaId: string; token: string; metrics: string[] }) {
    return this.call<ThreadsInsightsResponse & { error?: { code?: number } }>(`${this.base}/${encodeURIComponent(input.mediaId)}/insights`, "GET", { metric: input.metrics.join(",") }, input.token);
  }

  async deleteMedia(mediaId: string, token: string) {
    return this.call<{ success?: boolean; error?: { code?: number } }>(`${this.base}/${encodeURIComponent(mediaId)}`, "DELETE", undefined, token);
  }

  async manageReply(input: { replyId: string; token: string; hidden: boolean }) {
    return this.call<{ success?: boolean; error?: { code?: number } }>(`${this.base}/${encodeURIComponent(input.replyId)}/manage_reply`, "POST", { hide: String(input.hidden) }, input.token);
  }

  async replyTo(input: { userId: string; token: string; mediaId: string; text: string }) {
    const container = await this.call<ThreadsResponse>(`${this.base}/${encodeURIComponent(input.userId)}/threads`, "POST", {
      media_type: "TEXT",
      text: input.text,
      reply_to_id: input.mediaId,
    }, input.token, true);
    if (!container.id) throw new MetaRequestError("THREADS_REPLY_CONTAINER_RESPONSE_INVALID", false);
    await new Promise((resolve) => setTimeout(resolve, 30_000));
    const published = await this.call<ThreadsResponse>(`${this.base}/${encodeURIComponent(input.userId)}/threads_publish`, "POST", { creation_id: container.id }, input.token, true);
    if (!published.id) throw new MetaRequestError("THREADS_REPLY_PUBLISH_RESPONSE_INVALID", false, true);
    return { containerId: container.id, mediaId: published.id };
  }

  async reconcile(input: { mediaId: string | null; token: string }) {
    if (!input.mediaId) return { decision: "UNRESOLVED" as const, remoteId: null, permalink: null, publishedAt: null, code: "REMOTE_ID_MISSING" };
    try {
      const media = await this.call<ThreadsResponse & { permalink?: string; timestamp?: string }>(`${this.base}/${encodeURIComponent(input.mediaId)}?fields=id,permalink,timestamp`, "GET", undefined, input.token);
      if (media.id !== input.mediaId) return { decision: "UNRESOLVED" as const, remoteId: media.id || null, permalink: null, publishedAt: null, code: "THREADS_TARGET_MISMATCH" };
      return { decision: "CONFIRMED_PUBLISHED" as const, remoteId: media.id, permalink: media.permalink || null, publishedAt: media.timestamp && Number.isFinite(Date.parse(media.timestamp)) ? new Date(media.timestamp) : null, code: "THREADS_POST_CONFIRMED" };
    } catch (error) {
      return { decision: "UNRESOLVED" as const, remoteId: input.mediaId, permalink: null, publishedAt: null, code: error instanceof MetaRequestError ? error.code : "THREADS_VERIFY_FAILED" };
    }
  }

  async adminReturnUrl(outcome: "success" | "error", errorCode?: string) {
    if (!this.config.configured) return "/";
    const url = new URL(this.config.returnUrl);
    url.searchParams.set("socialThreads", outcome);
    if (outcome === "error" && errorCode && /^[A-Z0-9_:-]{1,80}$/.test(errorCode)) url.searchParams.set("socialThreadsError", errorCode);
    return url.toString();
  }

  private async listPage(path: string, token: string, after: string | null | undefined, parameters: Record<string, string>) {
    const page = await this.call<ThreadsPage & { error?: { code?: number } }>(`${this.base}/${path}`, "GET", {
      ...parameters,
      limit: "25",
      ...(after ? { after } : {}),
    }, token);
    const items = Array.isArray(page.data) ? page.data : [];
    const nextCursor = page.paging?.cursors?.after || null;
    return { items, nextCursor, hasMore: Boolean(nextCursor || page.paging?.next) };
  }

  private async call<T extends { error?: ThreadsGraphError }>(target: string | URL, method: "GET" | "POST" | "DELETE", parameters?: Record<string, string>, token?: string, publishing = false): Promise<T> {
    const url = new URL(target);
    const body = method === "POST" ? new URLSearchParams({ ...(parameters || {}), ...(token ? { access_token: token } : {}) }) : undefined;
    if (method !== "POST") {
      for (const [key, value] of Object.entries(parameters || {})) url.searchParams.set(key, value);
      if (token) url.searchParams.set("access_token", token);
    }
    try {
      const response = await fetch(url, {
        method,
        headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
        ...(body ? { body } : {}), cache: "no-store", signal: AbortSignal.timeout(40_000),
      });
      const bodyText = await response.text();
      let result: T;
      try { result = parseThreadsResponse<T>(bodyText); }
      catch { result = {} as T; }
      if (!response.ok || result.error) {
        const code = typeof result.error?.code === "number" ? `THREADS_GRAPH_${result.error.code}` : `THREADS_HTTP_${response.status}`;
        const reauth = result.error?.code === 190 || response.status === 401;
        const providerMessage = typeof result.error?.message === "string" ? result.error.message.slice(0, 240) : undefined;
        const diagnostics = {
          ...(providerMessage ? { message: providerMessage } : {}),
          ...(typeof result.error?.error_subcode === "number" ? { subcode: result.error.error_subcode } : {}),
          ...(typeof result.error?.type === "string" ? { type: result.error.type } : {}),
          requestPath: `${url.host}${url.pathname}`,
          ...(typeof result.error?.fbtrace_id === "string" ? { fbtraceId: result.error.fbtrace_id } : {}),
        };
        throw new MetaRequestError(code, response.status === 429 || response.status >= 500, publishing && response.status >= 500, reauth, diagnostics);
      }
      return result;
    } catch (error) {
      if (error instanceof MetaRequestError) throw error;
      const name = error instanceof Error ? error.name : "";
      throw new MetaRequestError(name === "TimeoutError" || name === "AbortError" ? "THREADS_REQUEST_TIMEOUT" : "THREADS_NETWORK_UNAVAILABLE", false, publishing);
    }
  }
}
