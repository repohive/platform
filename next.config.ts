import type { NextConfig } from "next";

const apiInternalUrl = (process.env.API_INTERNAL_URL || "http://api:8000").replace(/\/+$/, "");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data: https:; connect-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https:" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Middleware preserves canonical redirects and adds the admin robots header.
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      {
        source: "/((?!reference/uic/book/).*)",
        headers: SECURITY_HEADERS,
      },
    ];
  },
  async redirects() {
    // Core checkout and portal URLs use /billing relative to DASHBOARD_URL.
    // Keep query parameters (including checkout=success) on the workspace route.
    return [{ source: "/billing", destination: "/dashboard/billing", permanent: false }];
  },
  async rewrites() {
    return {
      // beforeFiles: the prerendered / page redirects to /dashboard, so the
      // admin root rewrite must run before filesystem routes.
      beforeFiles: [
      // The operator console is served at root paths on admin.* hosts:
      // / -> /admin and /<section> -> /admin/<section>. /login, /signup,
      // /api, /_next and the legacy /admin paths are left untouched.
      {
        source: "/",
        has: [{ type: "host", value: "admin\..+" }],
        destination: "/admin",
      },
      {
        source: "/:path((?!login$|login/|signup$|signup/|api/|_next/|admin$|admin/|icon\.svg$|apple-icon\.png$|opengraph-image\.png$|favicon\.ico$).+)",
        has: [{ type: "host", value: "admin\..+" }],
        destination: "/admin/:path",
      },
      ],
      afterFiles: [
      // Friendly alias: the Guided Setup Wizard lives at /dashboard/setup.
      {
        source: "/setup",
        destination: "/dashboard/setup",
      },
      {
        source: "/api/:path*",
        destination: `${apiInternalUrl}/api/:path*`,
      },
      ],
      fallback: [],
    };
  },
};

export default nextConfig;
