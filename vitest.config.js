import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.js'],
    // Test files share one in-memory database, so run them one at a time.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 120000, // first run downloads a MongoDB binary
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
      JWT_EXPIRES_IN: '1h',
      UPLOAD_DIR: 'tests/.uploads', // deleted after each test file (tests/setup.js)
      API_PUBLIC_URL: 'http://api.test',
    },
  },
});
