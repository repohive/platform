import type { NextConfig } from "next";

const apiInternalUrl = (process.env.API_INTERNAL_URL || "http://api:8000").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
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
