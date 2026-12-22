import type { NextConfig } from "next";

const apiInternalUrl = (process.env.API_INTERNAL_URL || "http://api:8000").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Middleware preserves canonical redirects and adds the admin robots header.
  skipTrailingSlashRedirect: true,
  async redirects() {
    // Core checkout and portal URLs use /billing relative to DASHBOARD_URL.
    // Keep query parameters (including checkout=success) on the workspace route.
    return [{ source: "/billing", destination: "/dashboard/billing", permanent: false }];
  },
  async rewrites() {
    return [
      // Friendly alias: the Guided Setup Wizard lives at /dashboard/setup.
      {
        source: "/setup",
        destination: "/dashboard/setup",
      },
      {
        source: "/api/:path*",
        destination: `${apiInternalUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
