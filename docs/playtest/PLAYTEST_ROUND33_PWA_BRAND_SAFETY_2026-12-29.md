# Round 33：PWA 离线可玩 + 品牌去标识化 + 最小隐私说明

> **配置**：推荐新手局（东南亚 · 辞职创业者 · 轻松，$12,100 开局）｜**方式**：构建产物 + 生产预览浏览器自动验证（非真人）｜**可与 Round 32 对比**：是（未改经济与数值）

## 本轮解决什么

按《三视角审核：竞品、经验、变现与渠道》的优先级，先做商业化前的 P0 门面：让产品可以“零安装、离线打开、敢发给学校试用”，同时去掉真实平台商标风险。

1. **PWA 安装与离线缓存**
   - 新增 `public/manifest.webmanifest`：`start_url/scope` 用相对路径 `./`，适配根路径与 `/shop/` 子路径部署；`display: standalone`、深色主题、192/512 + maskable 图标。
   - 新增品牌图标（`public/icons/*.png`，深墨底 + 青色购物袋 + 上升曲线）与同风格 `favicon.svg`。
   - 构建期生成 `sw.js`（`pwa/sw.template.js` + `vite.config.ts` 插件）：把 Vite 全部 hashed JS/CSS（含 21 个懒加载面板、GameScene、three/react-three）写入预缓存清单，并按资源指纹生成 cache 版本；离线时导航回退到 `index.html`，静态资源缓存优先。
   - `src/main.tsx` 仅在**生产环境 + 安全上下文**注册 Service Worker；开发环境不注册，避免旧缓存干扰调试。
   - 菜单页新增 `PwaInstallButton`：仅在浏览器触发 `beforeinstallprompt` 时显示「📲 安装到桌面」。
2. **品牌去标识化**
   - `CompetitionSystem.ts` 的「速卖通优选」改为虚构名「远航优选」；新增 `brandSafety.test.ts` 锁住 5 个竞品名与三区域生成结果不含真实平台品牌。
3. **最小隐私说明**
   - 新增 `public/privacy.html`，如实说明：存档在 IndexedDB、设置在 localStorage、无账号/无后端/无第三方统计与广告 SDK、诊断导出由用户主动操作；菜单页底部增加「隐私说明」链接与“数据仅保存在本机浏览器”提示。

## 验证

- `npm run typecheck`、`npm run lint` 通过。
- `npm test`：**61 文件 / 424 项通过**（较 Round 32 新增 `PwaInstallButton` 2 项 + 品牌安全 2 项）。
- `npm run build` 通过；`dist/sw.js` 3.93 kB，预缓存 38 个条目（含全部懒加载 chunk）。
- `npm run test:sim`：**2 文件 / 18 项通过**，`tests/artifacts/calibration.txt` 仍为 `passive 100%@D48 | 75%@D171 | 0%` 基线（经济系统未改）。
- 生产预览（`vite preview`，4173）浏览器验证：
  - `manifest` 可读、3 个 manifest 图标均 200、`privacy.html` 200；
  - Service Worker 激活，scope `/`，cache 版本 `tokshop-shell-c7b80cb9a9`，缓存 38 条，包含 `SourcingPanel` / `GameScene` / `three-` / 图标 / 隐私页；
  - 菜单页出现 `beforeinstallprompt` 对应的「安装到桌面」按钮；
  - CDP 断网后刷新：菜单正常显示；点「按推荐配置开局」可进入 Day 1 游戏界面，GameScene 正常加载（canvas 或降级入口）；
  - 浏览器标题问题：无头环境 `document.title` 出现前缀 `🐴`，生产 `index.html` 实际 title 无该字符，属浏览器工具侧表现，不影响产物。

## 已知限制 / 下一步

- 离线只保证“已成功安装/加载过一次”的设备；首次打开仍需要联网。
- 仍无账号、云存档、教师端、付费与真实埋点；这些属于 P1/P0 商业验证阶段。
- 本次只做了产品/工程侧的 PWA 门面，**真人可用性测试尚未执行**。
