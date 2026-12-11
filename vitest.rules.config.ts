import { defineConfig } from 'vitest/config';

/** データベースの規則のテスト（npm run test:rules）。Firebase のエミュレーターの中で動かす */
export default defineConfig({
  test: {
    include: ['rules-test/**/*.test.ts'],
    testTimeout: 20_000,
    fileParallelism: false,
  },
});
