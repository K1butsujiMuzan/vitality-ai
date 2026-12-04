import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  async rewrites() {
    const base = (
      process.env.AUTH_API_URL || "http://vitality-ai.duckdns.org/api/auth"
    ).replace(/\/$/, "");
    return [
      "get-session",
      "sign-in/social",
      "sign-out",
      "callback/google",
      "callback/github",
      "verify-email",
    ].map((path) => ({
      source: `/api/auth/${path}`,
      destination: `${base}/${path}`,
    }));
  },
};
export default config;
