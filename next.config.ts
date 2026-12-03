import type { NextConfig } from "next";

const CSP = [
  "default-src 'self'",
  // 'unsafe-inline' and 'unsafe-eval' keep the Next.js dev overlay and
  // hydration working; tighten with nonces before a real production launch.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "",
].join("; ");

const nextConfig: NextConfig = {
  // Hide the floating dev route indicator (the "N" badge) in development.
  devIndicators: false,
  // Docker Desktop already holds port 3000 on the IPv6 side, so the app is
  // opened at http://127.0.0.1:3000. Next only trusts "localhost" by default
  // and otherwise refuses its own dev assets (HMR, chunks), which leaves the
  // page stuck on the loading splash.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  reactStrictMode: false,
  async headers() {
    return [
      {
        // Security headers on every response.
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
          { key: "Content-Security-Policy", value: CSP },
        ],
      },
      {
        // Authenticated API responses carry slips, ledger and financial data:
        // they must never be cached by a browser or an intermediary.
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
      },
    ];
  },
};

export default nextConfig;
