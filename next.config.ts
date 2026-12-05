import type { NextConfig } from "next";

const nextConfig: NextConfig = process.env.TRACKBLOCK_STATIC_PREVIEW === "1"
  ? { output: "export", trailingSlash: true }
  : { trailingSlash: false };

export default nextConfig;
