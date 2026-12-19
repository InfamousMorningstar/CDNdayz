/** @type {import('next').NextConfig} */
const securityHeaders = [
  // Nobody may frame the site (clickjacking on /admin in particular).
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
];

const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  // Old alias URLs. Served from config so they are permanent (308) and never
  // invoke a function.
  async redirects() {
    return [
      { source: '/faq', destination: '/rules', permanent: true },
      { source: '/map', destination: '/maps', permanent: true },
      { source: '/status', destination: '/servers', permanent: true },
      { source: '/wipes', destination: '/wipe-info', permanent: true },
    ];
  },
};

export default nextConfig;
