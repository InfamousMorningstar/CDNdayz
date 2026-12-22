/** @type {import('next').NextConfig} */
const securityHeaders = [
  // Nobody gets to put the site in an iframe, mainly because of /admin.
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
];

const nextConfig = {
  reactStrictMode: true,
  // Steam puts their ID in the query string.
  logging: { incomingRequests: { ignore: [/\/api\/steam\/return/] } },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/api/steam/:path*', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
    ];
  },
  // Old links people might still have saved.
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
