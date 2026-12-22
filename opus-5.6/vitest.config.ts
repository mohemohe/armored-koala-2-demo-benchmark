import { defineConfig } from 'vitest/config';

// 試験ファイル単位で並列に実行する
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], maxWorkers: 4, testTimeout: 30000 } });
