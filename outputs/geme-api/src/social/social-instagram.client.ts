import { MetaRequestError } from "./social-meta.client.js";

const instagramScopes = ["instagram_business_basic", "instagram_business_content_publish"];

export function socialInstagramConfig() {
  const appId = process.env.SOCIAL_INSTAGRAM_APP_ID?.trim() || "";
  const appSecret = process.env.SOCIAL_INSTAGRAM_APP_SECRET || "";
  const redirectUri = process.env.SOCIAL_INSTAGRAM_REDIRECT_URI?.trim() || "";
  const graphVersion = process.env.SOCIAL_INSTAGRAM_GRAPH_API_VERSION?.trim() || "";
  const returnUrl = process.env.SOCIAL_INSTAGRAM_ADMIN_RETURN_URL?.trim() || "";
  const configured = Boolean(appId && appSecret && redirectUri && /^v\d+\.0$/.test(graphVersion) && returnUrl);
  if (!configured) return { configured: false as const, appId, appSecret, redirectUri, graphVersion, returnUrl };
  const callback = new URL(redirectUri);
  const adminReturn = new URL(returnUrl);
  if (process.env.NODE_ENV === "production" && (callback.protocol !== "https:" || adminReturn.protocol !== "https:")) throw new Error("Instagram OAuth and admin return URLs must use HTTPS in production.");
  const allowedOrigins = new Set((process.env.SOCIAL_INSTAGRAM_ADMIN_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean));
  if (process.env.NODE_ENV === "production" && !allowedOrigins.size) throw new Error("SOCIAL_INSTAGRAM_ADMIN_ORIGINS is required in production.");
  if (allowedOrigins.size && !allowedOrigins.has(adminReturn.origin)) throw new Error("SOCIAL_INSTAGRAM_ADMIN_RETURN_URL origin is not in SOCIAL_INSTAGRAM_ADMIN_ORIGINS.");
  return { configured: true as const, appId, appSecret, redirectUri, graphVersion, returnUrl };
}

type InstagramReply<T> = T & { error?: { code?: number; message?: string }; error_message?: string; error_type?: string };

export class SocialInstagramClient {
  private readonly config = socialInstagramConfig();
  private graph(path: string) { return `https://graph.instagram.com/${this.config.graphVersion}/${path.replace(/^\//, "")}`; }

  authorizationUrl(state: string) {
    if (!this.config.configured) throw new Error("SOCIAL_INSTAGRAM_NOT_CONFIGURED");
    const url = new URL("https://www.instagram.com/oauth/authorize");
    url.searchParams.set("client_id", this.config.appId);
    url.searchParams.set("redirect_uri", this.config.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", instagramScopes.join(","));
    url.searchParams.set("state", state);
    url.searchParams.set("enable_fb_login", "false");
    return url.toString();
  }

  async completeOAuth(code: string) {
    if (!this.config.configured) throw new Error("SOCIAL_INSTAGRAM_NOT_CONFIGURED");
    const form = new FormData();
    form.set("client_id", this.config.appId);
    form.set("client_secret", this.config.appSecret);
    form.set("grant_type", "authorization_code");
    form.set("redirect_uri", this.config.redirectUri);
    form.set("code", code);
    const shortReply = await this.call<{ access_token?: string; user_id?: string; permissions?: string | string[]; data?: Array<{ access_token?: string; user_id?: string; permissions?: string | string[] }> }>("https://api.instagram.com/oauth/access_token", "POST", form);
    const short = Array.isArray(shortReply.data) ? shortReply.data[0] || {} : shortReply;
    if (!short.access_token || !short.user_id) throw new MetaRequestError("INSTAGRAM_OAUTH_RESPONSE_INVALID", false);
    const longUrl = new URL("https://graph.instagram.com/access_token");
    longUrl.searchParams.set("grant_type", "ig_exchange_token");
    longUrl.searchParams.set("client_secret", this.config.appSecret);
    longUrl.searchParams.set("access_token", short.access_token);
    const long = await this.call<{ access_token?: string; expires_in?: number }>(longUrl);
    if (!long.access_token) throw new MetaRequestError("INSTAGRAM_LONG_TOKEN_INVALID", false);
    const profileReply = await this.graphGet<{ user_id?: string; id?: string; username?: string; name?: string; data?: Array<{ user_id?: string; id?: string; username?: string; name?: string }> }>("me", long.access_token, { fields: "user_id,id,username,name" });
    const profile = Array.isArray(profileReply.data) ? profileReply.data[0] || {} : profileReply;
    const userId = profile.user_id || profile.id || short.user_id;
    if (userId !== short.user_id) throw new MetaRequestError("INSTAGRAM_PROFILE_MISMATCH", false);
    const shortScopes = Array.isArray(short.permissions) ? short.permissions : typeof short.permissions === "string" ? short.permissions.split(",") : instagramScopes;
    const granted = shortScopes.filter((scope) => instagramScopes.includes(scope));
    if (!granted.length) granted.push(...instagramScopes);
    return {
      userId,
      username: profile.username || null,
      displayName: (profile.username ? `@${profile.username}` : profile.name || `Instagram ${userId}`).slice(0, 180),
      token: long.access_token,
      expiresAt: long.expires_in ? new Date(Date.now() + Number(long.expires_in) * 1000) : new Date(Date.now() + 60 * 24 * 60 * 60_000),
      scopes: granted,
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

  async refreshToken(token: string) {
    const url = new URL("https://graph.instagram.com/refresh_access_token");
    url.searchParams.set("grant_type", "ig_refresh_token");
    url.searchParams.set("access_token", token);
    const result = await this.call<{ access_token?: string; expires_in?: number }>(url);
    if (!result.access_token) throw new MetaRequestError("INSTAGRAM_REFRESH_RESPONSE_INVALID", false, false, true);
    return { token: result.access_token, expiresAt: result.expires_in ? new Date(Date.now() + Number(result.expires_in) * 1000) : new Date(Date.now() + 60 * 24 * 60 * 60_000) };
  }

  async reconcile(input: { instagramId: string; token: string; containerId: string | null; mediaId: string | null }) {
    if (!input.containerId && !input.mediaId) return { decision: "UNRESOLVED" as const, remoteId: null, permalink: null, publishedAt: null, code: "REMOTE_ID_MISSING" };
    try {
      const accountReply = await this.graphGet<{ user_id?: string; id?: string; data?: Array<{ user_id?: string; id?: string }> }>("me", input.token, { fields: "user_id,id" });
      const account = Array.isArray(accountReply.data) ? accountReply.data[0] || {} : accountReply;
      if ((account.user_id || account.id) !== input.instagramId) return { decision: "UNRESOLVED" as const, remoteId: null, permalink: null, publishedAt: null, code: "INSTAGRAM_TARGET_MISMATCH" };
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

  async adminReturnUrl(outcome: "success" | "error") {
    const config = socialInstagramConfig();
    if (!config.configured) return "/";
    const url = new URL(config.returnUrl);
    url.searchParams.set("socialInstagram", outcome);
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

  private async call<T>(url: string | URL, method: "GET" | "POST" = "GET", parameters?: Record<string, string> | URLSearchParams | FormData, publishing = false): Promise<T> {
    try {
      const body = parameters instanceof URLSearchParams || parameters instanceof FormData ? parameters : parameters ? new URLSearchParams(parameters) : undefined;
      const response = await fetch(url, { method, headers: { Accept: "application/json", ...(body && !(body instanceof FormData) ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) }, ...(body ? { body } : {}), cache: "no-store", signal: AbortSignal.timeout(30_000) });
      const result = await response.json().catch(() => ({})) as InstagramReply<T>;
      if (!response.ok || result.error || result.error_message) {
        const code = typeof result.error?.code === "number" ? `INSTAGRAM_GRAPH_${result.error.code}` : `INSTAGRAM_HTTP_${response.status}`;
        const reauthRequired = result.error?.code === 190;
        const unknownOutcome = publishing && response.status >= 500;
        throw new MetaRequestError(code, response.status === 429 || (response.status >= 500 && !publishing), unknownOutcome, reauthRequired);
      }
      return result;
    } catch (error) {
      if (error instanceof MetaRequestError) throw error;
      const name = error instanceof Error ? error.name : "";
      throw new MetaRequestError(name === "TimeoutError" || name === "AbortError" ? "INSTAGRAM_REQUEST_TIMEOUT" : "INSTAGRAM_NETWORK_UNAVAILABLE", false, publishing);
    }
  }
}
