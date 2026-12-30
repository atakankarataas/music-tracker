import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The server image runs a self-contained build (server/web/Dockerfile).
  output: process.env.STANDALONE ? "standalone" : undefined,
  images: {
    // Every artwork URL points at Spotify's own CDN and is already delivered at
    // 300x300, which is larger than any slot in this UI but small enough that
    // the browser can scale it for free. Optimizing them here would make the
    // server download, resize and store a large archive of covers for almost
    // no saving.
    unoptimized: true,
    // Retained so that re-enabling optimization stays a one-line change.
    remotePatterns: [
      { protocol: "https", hostname: "i.scdn.co" },
      { protocol: "https", hostname: "mosaic.scdn.co" },
      { protocol: "https", hostname: "seeded-session-images.scdn.co" },
    ],
  },
};

export default nextConfig;
