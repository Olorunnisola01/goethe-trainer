import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Every route is prerendered, so build a plain static site (out/) and serve it
  // with Firebase Hosting directly. The old frameworks deploy uploaded only the
  // HTML, never the page-data (.txt) files the client router fetches, so every
  // in-app link fell back to a full page reload: Firebase Auth restarted on each
  // click and the sign-in state flickered on every page.
  output: 'export',

  images: {
    // No image server in a static export (next/image is not used anyway)
    unoptimized: true,
    // Allow Firebase Auth profile photos from googleapis
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
    ],
  },
  reactStrictMode: true,

  // Silence the workspace-root lockfile warning when building locally
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
