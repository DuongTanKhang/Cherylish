import { MetaRequestError } from "./social-meta.client.js";

export const instagramScopes = ["instagram_business_basic", "instagram_business_content_publish"];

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

type InstagramReply<T> = T & { data?: Array<{ access_token?: string; user_id?: string | number; permissions?: string }>; error?: { code?: number; error_subcode?: number; message?: string; type?: string; fbtrace_id?: string }; error_message?: string; error_type?: string };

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
    url.searchParams.set("force_reauth", "true");
    url.searchParams.set("enable_fb_login", "false");
    return url.toString();
  }

  async completeOAuth(code: string) {
    if (!this.config.configured) throw new Error("SOCIAL_INSTAGRAM_NOT_CONFIGURED");
    const shortTokenReply = await this.call<{ access_token?: string; user_id?: string | number; expires_in?: number; permissions?: string }>("https://api.instagram.com/oauth/access_token", "POST", new URLSearchParams({
      client_id: this.config.appId,
      client_secret: this.config.appSecret,
      grant_type: "authorization_code",
      redirect_uri: this.config.redirectUri,
      code,
    }));
    const shortToken = shortTokenReply.access_token || shortTokenReply.data?.[0]?.access_token;
    const userIdValue = shortTokenReply.user_id || shortTokenReply.data?.[0]?.user_id;
    const userId = userIdValue === undefined ? "" : String(userIdValue);
    if (!shortToken || !userId) throw new MetaRequestError("INSTAGRAM_OAUTH_TOKEN_INVALID", false);

    const longTokenReply = await this.graphGet<{ access_token?: string; expires_in?: number }>("access_token", shortToken, {
      grant_type: "ig_exchange_token",
      client_secret: this.config.appSecret,
    });
    const token = longTokenReply.access_token;
    if (!token) throw new MetaRequestError("INSTAGRAM_OAUTH_LONG_TOKEN_INVALID", false);
    const profile = await this.graphGet<{ user_id?: string | number; id?: string | number; username?: string }>("me", token, { fields: "user_id,username" });
    const accountId = String(profile.user_id || profile.id || userId);
    const username = typeof profile.username === "string" ? profile.username : null;
    const grantedPermissions = (shortTokenReply.permissions || shortTokenReply.data?.[0]?.permissions)?.split(",").map((permission) => permission.trim()).filter(Boolean);
    const expiresAt = longTokenReply.expires_in ? new Date(Date.now() + Number(longTokenReply.expires_in) * 1000) : null;
    return {
      userId: accountId,
      displayName: username ? `@${username}`.slice(0, 180) : `Instagram ${accountId}`,
      token,
      expiresAt,
      scopes: grantedPermissions?.length ? grantedPermissions : instagramScopes,
      accounts: [{ userId: accountId, username, displayName: username ? `@${username}`.slice(0, 180) : `Instagram ${accountId}` }],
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

  async reconcile(input: { instagramId: string; token: string; containerId: string | null; mediaId: string | null }) {
    if (!input.containerId && !input.mediaId) return { decision: "UNRESOLVED" as const, remoteId: null, permalink: null, publishedAt: null, code: "REMOTE_ID_MISSING" };
    try {
      const accountReply = await this.graphGet<{ user_id?: string | number; id?: string | number }>("me", input.token, { fields: "user_id" });
      if (String(accountReply.user_id || accountReply.id) !== input.instagramId) return { decision: "UNRESOLVED" as const, remoteId: null, permalink: null, publishedAt: null, code: "INSTAGRAM_TARGET_MISMATCH" };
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

  private async call<T>(url: string | URL, method: "GET" | "POST" = "GET", parameters?: URLSearchParams, publishing = false): Promise<InstagramReply<T>> {
    try {
      const response = await fetch(url, { method, headers: { Accept: "application/json", ...(parameters ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) }, ...(parameters ? { body: parameters } : {}), cache: "no-store", signal: AbortSignal.timeout(30_000) });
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
