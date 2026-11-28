import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * 模拟类测试独立配置（P0-5）
 * ------------------------------------------------------------
 * `*.sim.test.ts` 会跑整局经济（标定矩阵 + 完整试玩），整组 10–20 秒。
 * 拆到这里后：
 *  - 本地 `npm test` 只跑单测（~6s），改一行不用等；
 *  - `npm run test:sim` 或 CI 独立 job 才跑模拟。
 *
 * 注意：这里刻意不复用 mergeConfig(vitest.config)，
 * 因为 vite 的 mergeConfig 会把 include/exclude 数组**拼接**而不是覆盖，
 * 导致基线的 `exclude: ['**\/*.sim.test.ts']` 仍然生效、模拟测试被整体跳过。
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.sim.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    testTimeout: 60000,
    hookTimeout: 60000,
    setupFiles: ['./src/test/setup.ts'],
    // 模拟测试互相独立且吃 CPU，串行跑更稳（也便于看单条耗时）
    fileParallelism: false,
  },
});
