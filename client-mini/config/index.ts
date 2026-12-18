import path from 'node:path';
import { defineConfig } from '@tarojs/cli';

const baseUrl = process.env.MTRIP_API_URL || 'http://127.0.0.1:8081';
if (!/^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(baseUrl)) {
  throw new Error('Use HTTPS for remote MTRIP_API_URL');
}

export default defineConfig({
  projectName: 'mtrip',
  designWidth: 375,
  deviceRatio: { 375: 2 },
  sourceRoot: 'src',
  outputRoot: 'dist',
  framework: 'react',
  compiler: 'vite',
  plugins: ['@tarojs/plugin-platform-weapp'],
  alias: {
    '@': path.resolve(__dirname, '../src'),
    '@shared': path.resolve(__dirname, '../../client-shared'),
  },
  defineConstants: {
    MINI_API_URL: JSON.stringify(baseUrl.replace(/\/$/, '')),
    MINI_CLIENT_ID: JSON.stringify(process.env.MTRIP_CLIENT_ID || ''),
    MINI_CLIENT_KEY: JSON.stringify(process.env.MTRIP_CLIENT_KEY || ''),
  },
  copy: {
    patterns: [
      { from: 'src/assets', to: 'dist/assets' },
      { from: 'src/generated/images', to: 'dist/images' },
    ],
    options: {},
  },
  mini: { postcss: { pxtransform: { enable: true } } },
});
