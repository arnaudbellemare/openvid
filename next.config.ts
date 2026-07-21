import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n.ts');

const nextConfig: NextConfig = {
  // This repository may live below a home directory containing unrelated
  // lockfiles. Pinning the root prevents Turbopack from scanning the entire
  // home directory and makes local/dev production builds deterministic.
  turbopack: {
    root: process.cwd(),
  },
  // The native companion is a local runtime binary selected after startup.
  // It is not a deployable Next asset and must not make NFT trace the project.
  outputFileTracingExcludes: {
    "/api/native-capture": ["**/*"],
    "/api/remotion/render": ["**/*"],
  },
  // Remotion's renderer spawns a headless browser and its bundler runs esbuild.
  // Both must stay external Node packages rather than being bundled by Turbopack.
  serverExternalPackages: ["@remotion/renderer", "@remotion/bundler"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
      { protocol: 'https', hostname: 'pixabay.com', pathname: '/**' },
      { protocol: 'https', hostname: 'cdn.pixabay.com', pathname: '/**' },
      { protocol: 'https', hostname: 'images.pexels.com', pathname: '/**' },
      // Auth providers avatars
      { protocol: 'https', hostname: 'api.dicebear.com', pathname: '/**' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com', pathname: '/**' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com', pathname: '/**' },
      { protocol: 'https', hostname: 'static-cdn.jtvnw.net', pathname: '/**' },
    ],
  },
  headers: async () => [{
    source: "/(.*)",
    headers: [
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "Cross-Origin-Embedder-Policy", value: "unsafe-none" },
    ],
  }]
};

export default withNextIntl(nextConfig);
