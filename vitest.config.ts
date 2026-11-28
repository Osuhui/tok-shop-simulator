import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  test: {
    // 默认 node 环境：绝大多数测试是纯游戏逻辑，起 jsdom 只是白花钱。
    // 需要 DOM 的组件测试在文件头用 `// @vitest-environment jsdom` 单独声明。
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // 模拟类测试（*.sim.test.ts）拆到 vitest.sim.config.ts / npm run test:sim：
    // 它们要跑整局经济，占据绝大部分测试时间，不该阻塞本地每次改动。
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.sim.test.ts'],
    // 无头经济模拟要跑几十局，默认 5s 不够；CI 机器更慢，留足余量
    testTimeout: 30000,
    hookTimeout: 30000,
    setupFiles: ['./src/test/setup.ts'],
  },
});
