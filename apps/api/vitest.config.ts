import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    globalSetup: ['./tests/global-setup.ts'],
    hookTimeout: 180_000,
    maxWorkers: process.platform === 'win32' ? 1 : 2,
    isolate: process.platform !== 'win32',
  },
});
