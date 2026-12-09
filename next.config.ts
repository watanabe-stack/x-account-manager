import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: { remotePatterns: [{ protocol: 'https', hostname: 'pbs.twimg.com' }] },
  // ロゴ画像のアップロード(最大1MB)を受け付ける
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  // PDFの日本語フォントと、表を自動で作るためのSQLをサーバーに同梱する
  outputFileTracingIncludes: {
    '/**': ['./db/schema.sql'],
    '/api/**': ['./assets/fonts/**', './db/schema.sql'],
    '/accounts/**': ['./assets/fonts/**', './db/schema.sql'],
  },
};

export default nextConfig;
