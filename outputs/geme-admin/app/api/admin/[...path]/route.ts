import { NextRequest, NextResponse } from "next/server";
import { buildAdminApiTarget } from "../../../../lib/social-proxy.mjs";

export const dynamic = "force-dynamic";

const ADMIN_COOKIE = "geme_admin_session";
const SESSION_SECONDS = 8 * 60 * 60;
type RouteContext = { params: Promise<{ path: string[] }> };

function apiBaseUrl() {
  const value = process.env.GEME_API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:4000/api/v1";
  return value.replace(/\/+$/, "");
}

function hasSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("host");
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",", 1)[0]?.trim();
  const protocol = forwardedProto === "https" || forwardedProto === "http"
    ? forwardedProto
    : request.nextUrl.protocol.replace(/:$/, "");
  if (!host || (protocol !== "http" && protocol !== "https")) return false;
  try {
    return new URL(origin).origin === `${protocol}://${host}`;
  } catch {
    return false;
  }
}

function jsonError(message: string, status: number, details: { errorCode?: string; requestId?: string } = {}) {
  return NextResponse.json({ message, ...details }, { status, headers: { "Cache-Control": "no-store" } });
}

function isPublicSocialEndpoint(path: string[]) {
  return path[0] === "social"
    && ((["meta", "instagram", "threads"].includes(path[1]) && path[2] === "callback" && path.length === 3)
      || (["instagram", "threads"].includes(path[1]) && path[2] === "webhook" && path.length === 3));
}

function isSocialOAuthCallback(path: string[]) {
  return path[0] === "social"
    && ["meta", "instagram", "threads"].includes(path[1])
    && path[2] === "callback"
    && path.length === 3;
}

async function login(request: NextRequest) {
  if (!hasSameOrigin(request)) return jsonError("Yêu cầu không hợp lệ.", 403);
  let body: { email?: unknown; password?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return jsonError("Thông tin đăng nhập không hợp lệ.", 400);
  }
  try {
    const upstream = await fetch(`${apiBaseUrl()}/admin/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email: body.email, password: body.password }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const result = await upstream.json().catch(() => ({})) as { accessToken?: string; expiresIn?: number; admin?: unknown; message?: string };
    if (!upstream.ok || !result.accessToken) {
      return jsonError(typeof result.message === "string" ? result.message : "Không đăng nhập được. Vui lòng thử lại.", upstream.status >= 500 ? 502 : upstream.status);
    }
    const response = NextResponse.json({ admin: result.admin }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(ADMIN_COOKIE, result.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      // OAuth providers return through a top-level cross-site GET navigation.
      // Lax keeps the Admin session available on that callback return.
      sameSite: "lax",
      path: "/",
      maxAge: Math.min(SESSION_SECONDS, Math.max(60, Number(result.expiresIn) || SESSION_SECONDS)),
    });
    return response;
  } catch {
    return jsonError("Không kết nối được máy chủ đăng nhập GEME.", 502);
  }
}

async function logout(request: NextRequest) {
  if (!hasSameOrigin(request)) return jsonError("Yêu cầu không hợp lệ.", 403);
  const response = NextResponse.json({ loggedOut: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

async function proxy(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  if (!path?.length) return jsonError("Không tìm thấy API quản trị.", 404);

  if (path.join("/") === "auth/login" && request.method === "POST") return login(request);
  if (path.join("/") === "auth/logout" && request.method === "POST") return logout(request);
  const isPublicCallbackOrWebhook = isPublicSocialEndpoint(path);
  if (!isPublicCallbackOrWebhook && !["GET", "HEAD", "OPTIONS"].includes(request.method) && !hasSameOrigin(request)) return jsonError("Yêu cầu không hợp lệ.", 403);

  const token = request.cookies.get(ADMIN_COOKIE)?.value;
  if (!token && !isPublicCallbackOrWebhook) return jsonError("Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.", 401);

  const targetUrl = buildAdminApiTarget(apiBaseUrl(), path, request.nextUrl.search);
  const routePath = path.join("/");
  const headers = new Headers({ Accept: request.headers.get("accept") || "application/json" });
  if (token) headers.set("Authorization", `Bearer ${token}`);
  for (const name of ["content-type", "accept-language", "last-event-id", "idempotency-key", "x-hub-signature-256"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  try {
    const hasBody = !["GET", "HEAD"].includes(request.method);
    // Receipt creation can run a serializable transaction with a 60s DB timeout.
    // Let it finish and return its real result instead of aborting at the proxy's
    // generic 30s timeout while the database transaction is still in progress.
    const timeoutMs = ["social/instagram/callback", "social/threads/callback"].includes(routePath)
      ? 120_000
      : request.method === "POST" && routePath === "inventory/receipts" ? 75_000 : 30_000;
    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      cache: "no-store",
      // The OAuth callback's API response redirects the browser back to Admin.
      // Following it here makes the server fetch the Admin page and return its
      // login HTML as the callback response instead of letting the browser
      // complete the redirect with its Admin session cookie.
      redirect: isSocialOAuthCallback(path) ? "manual" : "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const responseHeaders = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["content-type", "content-disposition", "retry-after", "etag", "last-modified", "location"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch (error) {
    const requestId = crypto.randomUUID();
    const errorName = error instanceof Error ? error.name : "API_PROXY_ERROR";
    const cause = error && typeof error === "object" && "cause" in error ? (error as { cause?: unknown }).cause : undefined;
    const causeName = cause instanceof Error ? cause.name : undefined;
    const causeCode = cause && typeof cause === "object" && "code" in cause && typeof (cause as { code?: unknown }).code === "string"
      ? (cause as { code: string }).code.slice(0, 80)
      : undefined;
    const timedOut = errorName === "TimeoutError" || errorName === "AbortError" || causeName === "TimeoutError" || causeCode === "UND_ERR_CONNECT_TIMEOUT";
    const errorCode = timedOut ? "API_TIMEOUT" : "API_UNAVAILABLE";
    console.error(JSON.stringify({ event: "admin_api_proxy_failed", requestId, method: request.method, path: routePath, errorCode, errorName, ...(causeName ? { causeName } : {}), ...(causeCode ? { causeCode } : {}) }));
    return jsonError(
      timedOut ? "API phản hồi quá thời gian. Vui lòng chờ một chút rồi thử lại." : "Không kết nối được API GEME. Vui lòng thử lại.",
      timedOut ? 504 : 502,
      { errorCode, requestId },
    );
  }
}

export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;
export const DELETE = proxy;
export const OPTIONS = proxy;
