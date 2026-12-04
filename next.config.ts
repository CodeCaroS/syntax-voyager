import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Metadata here is static, so streaming it buys nothing. Treat every client
  // as "HTML limited" so <title>, description and Open Graph tags are always
  // in <head>, where search engines and link-preview scrapers look for them.
  htmlLimitedBots: /.*/,
};

export default nextConfig;
