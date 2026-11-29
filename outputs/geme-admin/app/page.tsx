import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminShell from "./admin-shell";
import { resolveAdminPermissions } from "./admin-permissions";

export const dynamic = "force-dynamic";

type HomeProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function loginUrlForOAuthReturn(searchParams: Record<string, string | string[] | undefined>) {
  const query = new URLSearchParams();
  for (const name of ["socialInstagram", "socialMeta", "socialFacebook", "socialThreads"] as const) {
    const value = searchParams[name];
    if (typeof value === "string" && (value === "success" || value === "error")) query.set(name, value);
  }
  const errorCode = searchParams.socialInstagramError;
  if (typeof errorCode === "string" && /^[A-Z0-9_]{1,80}$/.test(errorCode)) query.set("socialInstagramError", errorCode);
  const threadsErrorCode = searchParams.socialThreadsError;
  if (typeof threadsErrorCode === "string" && /^[A-Z0-9_:-]{1,80}$/.test(threadsErrorCode)) query.set("socialThreadsError", threadsErrorCode);
  if (!query.size) return "/login";
  query.set("view", "social");
  const returnTo = `/?${query.toString()}`;
  return `/login?returnTo=${encodeURIComponent(returnTo)}`;
}

export default async function Home({ searchParams }: HomeProps) {
  const loginUrl = loginUrlForOAuthReturn(await searchParams);
  const token = (await cookies()).get("geme_admin_session")?.value;
  if (!token) redirect(loginUrl);

  const apiBase = (process.env.GEME_API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:4000/api/v1").replace(/\/+$/, "");
  let initialPermissions: string[] | undefined;
  let initialRole: string | undefined;
  let initialAdminId: string | undefined;
  try {
    const response = await fetch(`${apiBase}/admin/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 401 || response.status === 403) redirect(loginUrl);
    if (response.ok) {
      const identity: unknown = await response.json();
      if (identity && typeof identity === "object") {
        if ("id" in identity && typeof identity.id === "string") initialAdminId = identity.id;
        if ("role" in identity && typeof identity.role === "string") initialRole = identity.role;
        initialPermissions = resolveAdminPermissions(identity);
      }
    }
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error && String((error as { digest?: unknown }).digest).startsWith("NEXT_REDIRECT")) throw error;
    // Keep the authenticated shell available during a short API outage; its
    // requests remain protected server-side and show the existing offline state.
  }

  return <AdminShell initialPermissions={initialPermissions} initialRole={initialRole} initialAdminId={initialAdminId} />;
}
