import { MetaRequestError } from "./social-meta.client.js";

const scopes = ["threads_basic", "threads_content_publish"];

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

type ThreadsResponse = { access_token?: string; user_id?: string; expires_in?: number; id?: string; username?: string; name?: string; error?: { code?: number } };

export class SocialThreadsClient {
  private readonly config = socialThreadsConfig();
  private readonly base = "https://graph.threads.com/v1.0";

  authorizationUrl(state: string) {
    if (!this.config.configured) throw new Error("SOCIAL_THREADS_NOT_CONFIGURED");
    const url = new URL("https://threads.com/oauth/authorize");
    url.searchParams.set("client_id", this.config.appId);
    url.searchParams.set("redirect_uri", this.config.redirectUri);
    url.searchParams.set("scope", scopes.join(","));
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", state);
    return url.toString();
  }

  async completeOAuth(code: string) {
    if (!this.config.configured) throw new Error("SOCIAL_THREADS_NOT_CONFIGURED");
    const short = await this.call<ThreadsResponse>("https://graph.threads.com/oauth/access_token", "POST", {
      client_id: this.config.appId, client_secret: this.config.appSecret, code, grant_type: "authorization_code", redirect_uri: this.config.redirectUri,
    });
    if (!short.access_token || !short.user_id) throw new MetaRequestError("THREADS_OAUTH_RESPONSE_INVALID", false);
    const longUrl = new URL("https://graph.threads.com/access_token");
    longUrl.searchParams.set("grant_type", "th_exchange_token");
    longUrl.searchParams.set("client_secret", this.config.appSecret);
    longUrl.searchParams.set("access_token", short.access_token);
    const long = await this.call<ThreadsResponse>(longUrl, "GET");
    const token = long.access_token || short.access_token;
    const expiresIn = long.expires_in || short.expires_in || 3600;
    const profile = await this.call<ThreadsResponse>(`${this.base}/me?fields=id,username,name`, "GET", undefined, token);
    if (!profile.id || profile.id !== short.user_id) throw new MetaRequestError("THREADS_PROFILE_MISMATCH", false);
    const username = profile.username || "";
    return {
      userId: profile.id,
      displayName: (username ? `@${username}` : profile.name || `Threads ${profile.id}`).slice(0, 180),
      username: username || null,
      token,
      expiresAt: new Date(Date.now() + Number(expiresIn) * 1000),
      scopes,
    };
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

  private async call<T extends ThreadsResponse>(target: string | URL, method: "GET" | "POST", parameters?: Record<string, string>, token?: string, publishing = false): Promise<T> {
    const url = new URL(target);
    const body = method === "POST" ? new URLSearchParams({ ...(parameters || {}), ...(token ? { access_token: token } : {}) }) : undefined;
    if (method === "GET") {
      for (const [key, value] of Object.entries(parameters || {})) url.searchParams.set(key, value);
      if (token) url.searchParams.set("access_token", token);
    }
    try {
      const response = await fetch(url, {
        method,
        headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
        ...(body ? { body } : {}), cache: "no-store", signal: AbortSignal.timeout(40_000),
      });
      const result = await response.json().catch(() => ({})) as T;
      if (!response.ok || result.error) {
        const code = typeof result.error?.code === "number" ? `THREADS_GRAPH_${result.error.code}` : `THREADS_HTTP_${response.status}`;
        const reauth = result.error?.code === 190 || response.status === 401;
        throw new MetaRequestError(code, response.status === 429 || response.status >= 500, publishing && response.status >= 500, reauth);
      }
      return result;
    } catch (error) {
      if (error instanceof MetaRequestError) throw error;
      const name = error instanceof Error ? error.name : "";
      throw new MetaRequestError(name === "TimeoutError" || name === "AbortError" ? "THREADS_REQUEST_TIMEOUT" : "THREADS_NETWORK_UNAVAILABLE", false, publishing);
    }
  }
}
