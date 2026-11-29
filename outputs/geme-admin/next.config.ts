import type { NextConfig } from "next";
import path from "node:path";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'" },
  ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
];

const nextConfig: NextConfig = {
  // Keep production builds isolated from a concurrently running Next dev server.
  // This also allows CI/local builds to use a dedicated output directory when needed.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async headers() { return [{ source: "/:path*", headers: securityHeaders }]; },
  async rewrites() {
    const apiBase = (process.env.GEME_API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:4000/api/v1").replace(/\/$/, "");
    return { beforeFiles: [
      // Google redirects to the public admin origin. Forward only this unauthenticated
      // OAuth callback to the internal API; normal admin APIs keep using the cookie proxy.
      { source: "/api/v1/integrations/gmail/callback", destination: `${apiBase}/integrations/gmail/callback` },
      { source: "/media/:id", destination: `${apiBase}/media/:id` },
    ] };
  },
  turbopack: {
    root: path.resolve(process.cwd(), ".."),
  },
};

export default nextConfig;
