/* TokShop Simulator PWA service worker template (build-time injected by vite.config.ts). */
const CACHE_PREFIX = 'tokshop-shell-';
const CACHE_VERSION = __CACHE_VERSION__;
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;
const SCOPE = new URL('./', self.location.href).href;
const INDEX_URL = `${SCOPE}index.html`;
const BUILD_ASSETS = __BUILD_ASSETS__;

const CORE_ASSETS = [
  SCOPE,
  INDEX_URL,
  ...BUILD_ASSETS.map((asset) => new URL(asset, SCOPE).href),
  `${SCOPE}manifest.webmanifest`,
  `${SCOPE}privacy.html`,
  `${SCOPE}teacher.html`,
  `${SCOPE}icons/icon-192.png`,
  `${SCOPE}icons/icon-512.png`,
  `${SCOPE}icons/icon-maskable-512.png`,
  `${SCOPE}icons/apple-touch-icon.png`,
  `${SCOPE}icons/favicon-32.png`,
  `${SCOPE}favicon.svg`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return;

  // 页面导航：网络优先，离线回退到对应的已预缓存 HTML（教师页/隐私页/游戏主页）。
  if (request.mode === 'navigate') {
    const fallbackUrl = url.pathname.endsWith('/teacher.html')
      ? `${SCOPE}teacher.html`
      : url.pathname.endsWith('/privacy.html')
        ? `${SCOPE}privacy.html`
        : INDEX_URL;
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(fallbackUrl, copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match(fallbackUrl, { ignoreSearch: true })) ||
            (await cache.match(SCOPE, { ignoreSearch: true })) ||
            Response.error()
          );
        }),
    );
    return;
  }

  // 预缓存的构建产物与图标：缓存优先，未命中再走网络并补缓存。
  const cacheableDestinations = new Set(['script', 'style', 'image', 'font', 'manifest']);
  const isAsset = url.pathname.includes('/assets/') || cacheableDestinations.has(request.destination);
  if (!isAsset) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    }),
  );
});
