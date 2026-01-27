import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // Pin Turbopack root to the frontend folder to avoid parent lockfile warnings
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
