import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: { remotePatterns: [{ protocol: 'https', hostname: 'pbs.twimg.com' }] },
  // ロゴ画像のアップロード(最大1MB)を受け付ける
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  // PDFの日本語フォントをサーバーに同梱する
  outputFileTracingIncludes: { '/api/**': ['./assets/fonts/**'], '/accounts/**': ['./assets/fonts/**'] },
};

export default nextConfig;
