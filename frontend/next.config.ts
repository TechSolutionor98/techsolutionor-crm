import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ['mongodb'],
  eslint: { ignoreDuringBuilds: true },
  outputFileTracingRoot: __dirname,
};

export default {
  ...nextConfig,
  webpack: (config) => {
    config.resolve.alias['@shared'] = path.resolve(__dirname, '../shared');
    return config;
  },
} as NextConfig;

