/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@thawline/content', '@thawline/shared'],
  poweredByHeader: false,
};
export default nextConfig;
