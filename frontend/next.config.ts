import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // Pin Turbopack root to the frontend folder to avoid parent lockfile warnings
  turbopack: {
    root: __dirname,
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: 'https://workflex-production.up.railway.app/api/:path*',
      },
    ];
  },
};

export default nextConfig;
