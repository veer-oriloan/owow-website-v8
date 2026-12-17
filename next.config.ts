import type { NextConfig } from "next";

/**
 * GitHub Pages preview: `NEXT_PUBLIC_BASE_PATH=/owow-website next build` writes a static copy of the site
 * to `out/`, served from https://<user>.github.io/owow-website/. Without the variable nothing changes.
 */
const pagesBase = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  // partial pre-rendering needs a server, so the static Pages export turns it off
  cacheComponents: !pagesBase,
  partialPrefetching: !pagesBase,
  ...(pagesBase ? { output: "export" as const, basePath: pagesBase, trailingSlash: true } : {}),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
