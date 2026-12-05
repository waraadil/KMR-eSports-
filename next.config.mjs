/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  experimental: {
    // Data must never be stale: slot counts, wallet balances, results and
    // admin actions change server-side at any time. Disable the client-side
    // router cache so every navigation re-fetches fresh RSC payloads instead
    // of replaying a minutes-old prefetch.
    staleTimes: {
      dynamic: 0,
      static: 0,
    },
  },
};

// C10: safe security headers (not CSP — needs a verified nonce/allowlist pass).
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // C10 CSP (Next needs unsafe-inline/eval without a nonce pipeline; Razorpay allowlisted).
  { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout.razorpay.com https://sdk.cashfree.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://*.razorpay.com https://sdk.cashfree.com https://api.cashfree.com https://payments.cashfree.com; frame-src 'self' https://checkout.razorpay.com https://api.razorpay.com https://sdk.cashfree.com https://api.cashfree.com https://payments.cashfree.com; base-uri 'self'; frame-ancestors 'none'; form-action 'self' https://checkout.razorpay.com" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self \"https://checkout.razorpay.com\")" },
  ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfigWithHeaders = {
  ...nextConfig,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfigWithHeaders;
