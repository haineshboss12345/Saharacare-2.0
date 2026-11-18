import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  webpack(config) {
    // PDF.js ships its own webpack identifiers in the unminified ESM build.
    // Next's dev wrapper collides with them (Object.defineProperty on undefined).
    // Use the same pinned library's minified build; keep its matching local worker.
    config.resolve.alias = { ...config.resolve.alias, "pdfjs-dist$": require.resolve("pdfjs-dist/build/pdf.min.mjs") };
    return config;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // Keep cross-site navigation private without turning native same-origin
          // form POSTs into Origin: null (which breaks Server Action CSRF checks).
          { key: "Referrer-Policy", value: "same-origin" },
          // App Router links retain the original document's policy. Allow only
          // first-party microphone requests consistently, including login/home;
          // browser permission and the voice form's consent remain mandatory.
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
          // Allow the existing same-origin/blob PDF preview; block external framing.
          // Nonce-based script restrictions need a separate compatibility rollout.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'" },
        ],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default nextConfig;
