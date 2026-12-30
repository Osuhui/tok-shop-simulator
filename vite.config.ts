import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * 生成带完整构建产物清单的 sw.js：
 * Vite 的懒加载 chunk 文件名带哈希，必须在构建结束时注入，离线才能打开所有面板和 3D 场景。
 */
function serviceWorkerPlugin(): Plugin {
  return {
    name: 'tokshop-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const builtAssets = Object.keys(bundle)
        .filter((fileName) => /\.(js|css)$/.test(fileName))
        .sort()
        .map((fileName) => `./${fileName}`);
      const fingerprint = createHash('sha256').update(builtAssets.join('|')).digest('hex').slice(0, 10);
      const templatePath = fileURLToPath(new URL('./pwa/sw.template.js', import.meta.url));
      const source = readFileSync(templatePath, 'utf8')
        .replace('__CACHE_VERSION__', JSON.stringify(fingerprint))
        .replace('__BUILD_ASSETS__', JSON.stringify(builtAssets));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorkerPlugin()],
  base: './',
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  build: {
    // three 单独分包约 733 kB（gzip 约 190 kB），已按库拆分；放宽阈值避免每次构建都刷无意义告警
    chunkSizeWarningLimit: 800,
    target: 'esnext',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        teacher: fileURLToPath(new URL('./teacher.html', import.meta.url)),
      },
      output: {
        // 所有 JS 产物带固定构建代次后缀：静态资源按 immutable 缓存 1 年，
        // 一旦 CDN 缓存了坏文件，仅重建同名文件无法让老访客拿到新内容。
        // 下一代发布时递增这个后缀即可强制换新文件名（CSS 未受影响的保持默认）。
        entryFileNames: 'assets/[name]-[hash]-r38.js',
        chunkFileNames: 'assets/[name]-[hash]-r38.js',
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (!normalized.includes('/node_modules/')) return;
          if (normalized.includes('/node_modules/three/')) return 'three';
          if (normalized.includes('/node_modules/@react-three/')) return 'react-three';
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'react';
          }
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
  },
})
