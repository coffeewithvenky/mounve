import { defineConfig } from 'vitest/config';
import { TEST_WORKERS } from './vitest.databases';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    globalSetup: ['./vitest.global-setup.ts'],
    setupFiles: ['./vitest.setup.ts'],
    hookTimeout: 20000,
    testTimeout: 20000,
    // Each worker has its own database, so files can run side by side.
    maxWorkers: TEST_WORKERS,
    minWorkers: 1,
  },
});
