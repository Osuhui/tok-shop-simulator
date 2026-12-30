# TokShop Simulator · 跨境小店模拟器

一款以"跨境电商从 0 开店"为主题的模拟经营游戏：选品采购 → 办证开业 → 上架 → 自然流量/达人带货 → 发货履约 → 回款缴税 → 升级扩张。

- **技术栈**：React 19 · TypeScript · Vite 6 · Zustand · Three.js (react-three-fiber) · Tailwind 3 · Capacitor 8
- **玩法规模**：3 区域（SEA / UK / US）× 3 身份 × 3 难度；18 个业务系统；17 个经营面板；1,000+ 行剧情事件
- **平台**：Web/PWA 优先（支持安装到桌面与离线缓存），预留 Capacitor 移动端封装
- **教师端（本地版）**：学生结算页可导出成绩单 JSON；`/teacher.html` 离线汇总班级通关率、净资产、共性问题并导出 CSV，不上传服务器

## 快速开始

```powershell
npm install
npm run dev        # http://localhost:5173
```

> Windows 提示：如果 `npm` 被 PowerShell 执行策略拦住（`npm.ps1 无法加载`），请改用 `npm.cmd run dev`。

## 验证

```powershell
npm run typecheck  # tsc --noEmit
npm run lint       # oxlint
npm test           # vitest（含无头经济模拟）
npm run build      # 生产构建
```

四个命令都可以在 CI 里串成一条 `verify`。测试分两类：

- **单元/守恒测试**：`src/game/**/*.test.ts`，包含库存守恒、现金账本恒等式、订单生命周期等不变量；
- **平衡模拟**：`src/game/__playtest.sim.test.ts`、`src/game/balance.sim.test.ts`，无头跑完整局并断言通关区间，产物输出到 `tests/artifacts/`（已 gitignore）。

## 架构

```
UI (components/)
   ↓ 只读 state + 调用 action
Store (stores/gameStore.ts)
   ↓ 每天推进：pickGameState → runDay → set
DayProcessor 管道 (game/engine/DayProcessor.ts)
   ↓ 18 个纯函数依次处理：到货 / 状态 / 超时 / 结算 / 自然流量 / 竞争 / 税务 / 评价 / 员工 / 营销 / 贷款 / 证件 …
Systems (game/systems/)  ← 纯函数，入参 state → 出参 state
Data (game/data/)        ← 声明式内容：商品 / 达人 / 事件 / 证件 / 难度 / 目标
```

三条约定（改动请遵守）：

1. **现金只走一个入口**：任何金币变动都必须经过 `engine/cash.ts` 的 `addCash()`，报表由流水聚合而来，因此"报表"和"真实现金"不会分叉。
2. **库存只在发货时扣**：`systems/Fulfillment.ts` 是唯一的发货入口（手动发货、打包员自动发货共用），可售量由 `systems/InventorySystem.ts` 统一计算。
3. **新增玩法 = 一个 processor + 一份数据**：在 `DAY_PROCESSORS` 注册表里 push 一个纯函数即可，不要改 `advanceOneDay`。

## 目录

| 路径 | 说明 |
|---|---|
| `src/game/engine/` | 游戏循环、每日处理器、效果总线、公式、现金账本 |
| `src/game/systems/` | 18 个业务系统（纯函数） |
| `src/game/data/` | 内容数据（商品 / 达人 / 事件 / 证件 / 区域 / 难度 / 目标） |
| `src/stores/` | Zustand store（游戏状态 + UI 状态） |
| `src/components/` | screens / hud / panels / ui / scene / fx |
| `docs/` | 规格、设计、计划、试玩报告、分析报告（见 `docs/README.md`） |

## 存档

- 游戏进度：IndexedDB（`idb-keyval`，槽位 0 为每日自动存档），读档时自动迁移旧版本字段；
- 设置项：localStorage（音量、音效开关等）。

## 文档

- [文档索引](docs/README.md)
- [项目分析报告（2026-11-03）](docs/analysis/TokShop_Analysis_2026-11-03.md)
- [修复与改进实施计划](docs/plans/Repair_Plan_2026-11-03.md)

## 已知限制

- 难度只做过无头标定（见[标定报告](docs/analysis/Balance_Calibration_2026-11-04.md)与 [Round 16 报告](docs/playtest/PLAYTEST_ROUND16_STORY_ARC_2026-12-27.md)）：hard 挂机 0%、主动 100%（每格 4 局固定种子），easy/normal 各策略均可通关（Round 19 加声誉回暖与 30 天账本后，passive/normal 为 75%@D171（Round 21 健康分归零即关店口径后））；仍需真人数据复核；
- 营销投放：广告每天 1 单、投放额每 +$100 该单件数 +1，社媒隔日生效，SEO 订阅让自然流量 +20%；低客单价商品投流 ROI 容易为负（面板有预估与 ROI 提示）；店铺未开业前不能投流；
- Capacitor 只有配置，未生成 `android/`、`ios/` 原生工程；
- PWA 需要在线打开一次完成 Service Worker 预缓存后才可离线；仍无账号、云存档、服务端教师端与付费闭环；
- 3D 场景为示意性办公室，不含经营可视化。
