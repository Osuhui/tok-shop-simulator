# TokShop Simulator 项目分析报告

- **分析对象**：`F:\02-source\tok-shop-simulator`
- **分析日期**：2026-11-03
- **代码快照**：`main` @ `4cb442d`（工作树有 4 个未提交改动）
- **分析方式**：全量源码阅读 + 构建/类型/静态检查/单测实跑 + 无头经济模拟复跑
- **阅读提示**：本报告是**修复前**的快照，用于定位问题；修复后的验证数据见 [5.1 修复后回访](#51-修复后回访2026-11-03-晚)

---

## 0. 摘要

**一句话结论**：这是一个**完成度出乎意料地高**的跨境电商模拟经营游戏原型——架构分层、内容体量、无头平衡模拟这三件事做得比多数同类个人项目更专业；但它当前最大的风险不是"功能不够"，而是**经济系统的数据一致性（库存与账目）和"做了但没接上"的半成品接口**，这些缺陷会随着内容继续堆叠而成倍放大。

| 维度 | 实测结果 |
|---|---|
| 源码规模 | 110 个 TS/TSX 文件，10,855 行（非测试 9,357 行 / 测试 1,498 行） |
| 技术栈 | React 19 + Vite 6 + TypeScript 6 + Zustand 4 + Three.js(r3f) + Tailwind 3 + Capacitor 8 |
| 类型检查 | ✅ `tsc --noEmit` 通过（但**未开启 `strict`**） |
| 静态检查 | ⚠️ oxlint 0 error / 2 warning（115 文件，仅 2 条规则） |
| 单元测试 | ✅ 20 个文件 / 84 个用例全部通过（4.26s） |
| 生产构建 | ✅ 成功；产物 **1.50 MB（gzip 432 KB）**，three.js 独占 733 KB 且未做懒加载 |
| 无头模拟 | ✅ 9 种"身份×难度"组合 × 3 局：**27/27 全部通关**，最快 D43，最慢 D163 |
| 文档 | 8 份（GDD / 规格 / 内容设计 / 计划 / 试玩 / 复盘 / 旧分析），但**与代码存在多处漂移** |
| 仓库卫生 | 已入库文件干净；**根目录残留 7 个一次性产物**、README 仍是 Vite 模板、无 CI / LICENSE |

**五条核心判断**

1. **架构骨架是真实资产**：`UI → Store → DayProcessor 管道 → Systems 纯函数 → Data` 这条链路清晰、可测、可扩展，新增一个玩法确实只需要"一个 processor + 一份数据"。
2. **`gameStore.ts` 是唯一的结构性债务**：934 行、"上帝 Action 层"、把 game loop 实例塞进 store、手工白名单 `pickGameState`——它同时承担了编排、规则、副作用和持久化职责。
3. **经济系统存在一致性缺陷（P0）**：自然流量订单的库存被**扣两次**（已实证）、报表支出与实际现金流口径不一致、税务只出不进、打包员发货免费。这些缺陷不会被现有测试发现，因为测试只覆盖"单系统行为"，没有覆盖"跨系统守恒"。
4. **大量"半成品接口"在静默失败**：`EffectBus` 有 3 种命令是空实现、`isCOD` / `purchaseDiscount` / `influencerWillingnessBonus` / `legalSubscribed` 等字段只写不读、`goal.day` 从不参与判定。类型系统给了"已实现"的错觉，实际是"写进去没人管"。
5. **数值与可玩性**：所有难度在"理性活跃玩家"策略下都能通关，且比目标期限早 2–5 倍；`goal.day` 又不参与判定，导致**难度曲线实际失效**——所谓 hard 只是"多花 30 天"。

---

## 1. 项目概览

### 1.1 产品形态

以"跨境电商（TikTok Shop 类）从 0 开店"为主题的**模拟经营 / 资源管理**游戏：

- 三个市场（SEA / UK / US），客单价、账期、退货率、合规难度递增；
- 三种身份（辞职创业者 / 电商老手 / 大学生），三种难度（easy / normal / hard）；
- 核心循环：**选品采购 → 办证开业 → 上架 → 自然流量/达人带货 → 发货履约 → 回款 → 缴税/还款 → 升级**；
- 18 个业务系统（选品、上架合规、达人、物流、税务、竞争、员工、营销、贷款、证件、成就、评价复购……）；
- 表现层为 Three.js 3D 办公室 + HTML HUD + 17 个业务面板；
- 通过 Capacitor 预留移动端封装（**仅有配置，无 `android/` `ios/` 工程**）。

### 1.2 目录与职责

```
src/
├── game/
│   ├── types/index.ts        535 行  全局状态与领域类型（事实上的单一数据契约）
│   ├── engine/               引擎层：GameLoop / DayProcessor / EffectBus / EventEngine / formulas
│   ├── systems/              18 个业务系统，每个导出纯函数 + 可选 DayProcessor
│   └── data/                 16 个内容文件 2,249 行：商品/达人/事件/证件/黑名单/难度/目标…
├── stores/                   gameStore(934) + uiStore(65)
├── components/               35 个组件 3,372 行：screens / hud / panels(20) / ui / scene / fx
├── hooks/ utils/ styles/     渲染循环、音频、格式化、存储
└── *.test.ts(x)              20 个测试文件 1,498 行
```

规模分布很健康：**数据层 21%、组件层 31%、引擎+系统+类型 48%**，业务逻辑没有被 UI 吞掉。

---

## 2. 技术栈与工程现状（实测）

| 项 | 现状 | 评价 |
|---|---|---|
| 运行时 | Vite 6.4 / ESM / `base: './'`（兼容 Capacitor file://） | ✅ 合理 |
| 语言 | TS 6.0，`noUnusedLocals`/`noUnusedParameters` 开启，**`strict` 未开** | ⚠️ 严格性不足 |
| 状态 | Zustand 4，单主 store + 单 UI store | ⚠️ 见 §4 |
| 3D | three 0.185 + @react-three/fiber 9 + drei 10 | ⚠️ 体积与性能见 §8 |
| 样式 | Tailwind 3 + 少量自定义 CSS（glass/glow 等） | ✅ |
| 打包 | 手写 `manualChunks`（three / react-three / react） | ⚠️ 出现 `Generated an empty chunk: "react"` |
| Lint | oxlint，仅 `rules-of-hooks` + `only-export-components` | ⚠️ 形同鸡肋 |
| 测试 | Vitest 4 + jsdom + Testing Library；**实际没有组件测试**，全是逻辑/模拟测试 | ⚠️ |
| 移动端 | Capacitor 8 依赖齐全，`capacitor.config.ts` 还配了 SplashScreen/StatusBar | ❌ 两个插件未安装、原生工程未生成，配置无效 |
| 依赖冗余 | `react-router-dom` 全仓库 0 引用 | ❌ 可删 |
| CI / 发布 | 无 `.github/`、无 LICENSE、无 CHANGELOG | ❌ |

> 环境提示：本机 PowerShell 执行策略禁止 `npm.ps1`，需用 `npm.cmd`；`npm test` / `npm run build` 在受限沙箱下会因 esbuild 子进程 `spawn EPERM` 失败，须在完全权限下运行。这不是项目缺陷，但会影响协作与 CI 复现。

---

## 3. 架构剖析

### 3.1 分层与数据流

```
                 ┌──────────────────────────────────────────────┐
   React UI ────▶│  zustand gameStore (934 行)                  │
 (panels/hud)    │  · 30+ actions（采购/上架/发货/办证/贷款…）  │
                 │  · advanceOneDay()：一天的总编排             │
                 └───────┬──────────────────────┬───────────────┘
                         │ pickGameState(纯数据) │ set()
                         ▼                      ▼
            ┌────────────────────────┐   ┌──────────────────────┐
            │ runDay(state, day)     │   │ SaveSystem(IndexedDB)│
            │ 18 个 DayProcessor     │   │ 每日自动存档 slot 0  │
            │ reduce 成 DayContext   │   └──────────────────────┘
            └───────────┬────────────┘
                        ▼
     arrivals → orderStatus → overdue → finance → settle → organic
     → inventoryDeduct → influencerCooldown → playerUpdate → competition
     → tax → reputation → employee → marketing → sourcingTrend → loan
     → certificates → achievements
```

一天推进的**顺序即规则**，这是本项目最聪明也最脆弱的设计：顺序被硬编码在 `DayProcessor.ts:149-168`，任何插入都会悄悄改变经济结果。

### 3.2 三个真正值得保留的设计

1. **可插拔 DayProcessor 注册表**（`engine/DayProcessor.ts`）
   每个系统签名统一为 `(ctx, day) => ctx`，18 个处理器顺序 reduce。新增玩法 = push 一个函数，核心推进逻辑零改动。这条约定已被 18 个处理器验证，是项目最可复用的资产。

2. **EffectBus 命令总线**（`engine/EffectBus.ts`）
   事件/剧情链的产出统一为 `GameCommand` 判别联合，由 `applyCommand` 纯函数施加。好处是"剧情能真改状态"且可单测——`EffectBus.test.ts` 7 个用例覆盖。

3. **数据驱动内容 + 纯函数系统**
   `data/events.ts` 1,022 行、`products.ts` 311 行、`influencers.ts` 255 行，全部是声明式数据；系统层（`ShopSystem`、`LoanSystem`、`TaxSystem`…）全是"入参 state → 出参 state"的纯函数，可测试性极好（`testFixtures.ts` 一行构造最小状态）。

### 3.3 结构性债务：单 store 的"上帝"化

`gameStore.ts` 同时承担了 6 种职责：

| 职责 | 位置 | 问题 |
|---|---|---|
| 初始状态构造 | `generateInitialState` :137-228 | 与 `balance.sim.test.ts:34-105` **完全重复实现**，已出现漂移风险 |
| 动作编排 | 30+ actions :277-771 | 每个 action 都在做"校验+扣钱+改状态+发通知"四件事 |
| 每日结算编排 | `advanceOneDay` :777-934 | 157 行，混入破产/通关/剧情链/成就/存档/音效 |
| 序列化 | `pickGameState` :232-269 | 手工白名单 31 个字段——**新增字段忘了加就会被自动存档静默丢弃** |
| 引擎实例 | `gameLoop: new GameLoop()` :273 | 类实例混入可序列化状态，被迫用白名单补救 |
| 副作用 | `fxBus.emit` / `audioManager.playSfx` / `setTimeout` :792-827 | 纯逻辑里混 UI 反馈，难以在无头环境复用 |

其中 `pickGameState` 是"设计债的收据"：注释直言"曾导致 autosave 持续 DataCloneError 静默失败"（:230-231）。正确方向是把**纯逻辑状态**与**运行时对象**从类型上分开（见 §7 路线图）。

### 3.4 扩展点现状（"接上了" vs "只是写了"）

| 扩展点 | 状态 |
|---|---|
| DayProcessor 注册 | ✅ 16 个系统真实接入 |
| EffectBus 的 `gold`/`healthScore`/`reputation`/`inventory`/`grantCertificate`/`sendMessage` | ✅ 生效 |
| EffectBus 的 `startStoryChain` / `unlockTask` / `influencerRelation` | ❌ **空实现直接 return state**（`EffectBus.ts:66-70`），且全仓库无任何事件使用——死接口 |
| `Order.isCOD` | ❌ 只写不读：C2C 货到付款在 3 处被赋值，业务层从不消费 |
| `IdentityConfig.purchaseDiscount` / `influencerWillingnessBonus` | ❌ 声明 + 配置，**0 引用**（老手 9 折、学生达人加成均未生效） |
| `GameState.legalSubscribed` | ❌ 只写（`MarketingSystem.ts:108` 且被错绑到 SEO 活动），全仓库无读取 |
| `RegionConfig.hotCategories` | ❌ 0 引用（季节系统另有一套 `seasonConfig.hotCategories`） |
| `GameGoal.day` | ⚠️ 只用于看板显示 "Day X / Y"，**不参与通关判定** |
| `StoryEngine.getNextChainEvent` | ❌ 死代码（`EventEngine.driveChainEvent` 已重写一份） |
| `components/screens/LoadingScreen.tsx` | ❌ 全仓库未被引用；`uiStore.sceneLoaded` 只写不读 |
| `utils/random.ts` | ❌ 整个模块 0 引用 |
| `react-router-dom` | ❌ 依赖 0 引用 |

**这类问题的代价**：类型系统与配置表给读者"功能已存在"的错觉。新人（或下一个 AI 会话）会基于 `purchaseDiscount` 写攻略、调平衡，而它根本不生效。

---

## 4. 缺陷清单

严重度：**P0 = 破坏经济正确性 / 数据损坏**，**P1 = 功能不兑现或会崩**，**P2 = 体验与工程质量**。

### P0-1 自然流量订单的库存被扣减两次（已实证）

| 证据 | 说明 |
|---|---|
| `DayProcessor.ts:69-88` | `organicProcessor` 生成订单 → `inventoryDeductionProcessor` 立刻按订单件数扣库存 |
| `gameStore.ts:469-491` → `LogisticsSystem.ts:34-44,72-77` | 玩家发货时 `shipOrder` **再次**校验并扣同一批库存 |

**实测探针**（临时用例，已删除）：初始 100 件、`runDay` 生成 10 张共 21 件的订单后库存 79；再对其中一张 3 件订单 `shipOrder`，成功且库存降到 76。**同样 3 件货被扣了两次。**

后果：玩家实际可售库存只有账面的一半，订单容易发不出 → 超时罚款 → 健康分/声誉下滑。无头模拟里 `pending` 长期堆到 7~14 张，与这一缺陷吻合。

### P0-2 报表口径与真实现金流不一致

`FinanceSystem.dailySettle` 把 `sourcingCost`、`shippingCosts` 计入 `report.expenses`，但 `playerUpdateProcessor`（`DayProcessor.ts:108-134`）扣金币时**只扣** `platformFees / influencerCommissions / operatingCost / storageFees / overduePenalty`：

- 采购成本在**下单时**已扣（`gameStore.ts:355`），运费在**发货时**已扣（`gameStore.ts:489`）→ 报表里再记一次；
- 结果：`todayExpenses`（看板"今日支出/今日利润"）系统性虚高，`netProfit` 不可信；
- `totalRevenue` 累加的是**含退款的毛回款**（:121），退款只减现金不减累计营收。

### P0-3 税务只出不进，且稽查触发被吞

- `accrueTax`（`TaxSystem.ts:21-32`）按订单金额计提 VAT/SalesTax，但**订单金额里从未包含税金**，顾客没付这笔钱 → 缴税是纯亏损（UK 20%）。文案自称"商家代收代缴"（:20），实现是"商家自掏"。
- `checkAudit` 返回 `{ state, triggerAudit }`，但 `taxProcessor`（:72-76）**解构时丢掉了 `triggerAudit`**，稽查只能靠随机事件池的 `minAuditRisk` 碰运气。

### P0-4 通关判定不检查目标天数

`advanceOneDay` 的通关条件只有 `shopLevel >= goal.shopLevel && netWorth >= goal.netWorth`（`gameStore.ts:821-830`），`goal.day`（easy/normal 365、hard 280）**从不参与**。看板却显示 "Day 131 / 365" 形成"还有期限"的暗示。后果：D500 达成也算通关，"限时挑战"这一难度设计不存在。

### P1-1 库存模型三条路径不一致

| 订单来源 | 创建时扣库存 | 发货时扣库存 |
|---|---|---|
| 自然流量（`organicProcessor`） | ✅ 扣 | ✅ 再扣（= 双扣） |
| 达人带货（`AffiliateSystem`） | ❌ 不扣 | ✅ 扣 |
| 营销活动（`MarketingSystem.ts:53-77`） | ❌ 不扣 | ✅ 扣 |
| 好评复购（`ReputationSystem.ts:56-72`） | ❌ 不扣 | ✅ 扣 |

同一份库存被四种语义对待，`isListed`/`warehouseType` 的判定也各写各的。

### P1-2 海外仓分支形同虚设

`LogisticsSystem.shipOrder` 用 `inventory.find(i => i.productId === order.productId)` **忽略 `warehouseType`**（:34）。当同一商品同时有自发货与海外仓两条库存时，永远命中数组靠前的那条；两条分支的运费计算还完全相同（注释写"运费更低"，代码无差别）。

### P1-3 打包员自动发货不产生运费

`EmployeeSystem.ts:49-66` 的 `autoShip` 复用 `LogisticsSystem.shipOrder` 扣库存、写 `shippingCost`，但**从不扣玩家金币**（手动发货在 `gameStore.ts:489` 扣）。雇一个 $150 的打包员 = 永久免运费。

### P1-4 脏数据/旧档可让整页崩溃

- `getRegionConfig` 对未知区域**直接 throw**（`regions.ts:66-70`），而引擎路径大量直接调用（`FinanceSystem.ts:40`、`formulas.ts:91,107,122` 等）；旧存档/手改档 ⇒ 每日推进在 rAF 循环里反复抛错，界面卡死。
- 全应用**无 ErrorBoundary**。
- `SaveSystem.load` 对版本不一致**只 `console.warn`**（:35-38），没有迁移，"未来在此处理"是注释不是代码；`CURRENT_VERSION` 已是 2.0.0。

### P1-5 存档与副作用

- 每日 `SaveSystem.autoSave` 无条件覆盖 slot 0，无提示、无保留最近 N 份；
- 达人合作失败也强制 14 天冷却（`gameStore.ts:451-456`），与"失败代价"设计需要核对；
- 事件结算后 `setTimeout(..., 200)` 切胜利画面（:827），组件卸载时无清理。

### P2 体验与工程（摘录）

| 问题 | 位置 |
|---|---|
| 每帧 `set({dayProgress})`，TopBar 同时订阅 player → 播放中 60fps 重渲染整条 HUD | `gameStore.ts:311` / `TopBar.tsx:12-14` |
| 移动端设置入口 `hidden sm:block`，而设置只能由它打开 → 窄屏打不开设置 | `TopBar.tsx:93` |
| 底栏 17 项挤一行，无换行/滚动/safe-area | `BottomNav.tsx:15-33,57` |
| 财务面板"每日运营成本"公式写反：`10 + 2*level` vs 真实 `max(4, 12-level)` | `FinancePanel.tsx:85` / `formulas.ts:130` |
| 通知列表每行显示"当前天数"而非该条通知的时间 | `GameScreen.tsx:144` |
| 渲染期 `useGameStore.getState()` 取数且不订阅 → 徽标/债务不刷新；还带 `as any` | `DashboardPanel.tsx:78`、`BottomNav.tsx:43`、`CarrierPanel.tsx:20-21` |
| 同商品两条库存却用 `productId` 当 key → 重复 key | `ListingPanel.tsx:86`、`LogisticsPanel.tsx:59` |
| 事件结束强制 `setGameSpeed('1x')`，覆盖玩家 8x 设置 | `EventDialog.tsx:16,21` |
| `AnimatePresence` 直接子节点是普通 div，Panel 的退出动画不生效 | `GameScreen.tsx:110-118` |
| Modal 无 `role="dialog"`/`aria-modal`/焦点管理；div+onClick 不可键盘操作 | `Modal.tsx:30`、`DashboardPanel.tsx:20` 等 |
| 3D 场景常驻 60fps + 阴影 + `dpr=[1,2]`，HDR 环境贴图来自 CDN（离线/Capacitor 黑屏） | `GameScene.tsx:13,17` |
| `GameScreen.tsx:65-69` 的 `initNewGame` 分支永不成立（App 只在 playing 挂载），oxlint 已告警 | — |

---

## 5. 数值与平衡（无头模拟复跑结果）

复跑 `src/game/__playtest.sim.test.ts`（UK 区，每配置 3 局，"理性活跃玩家"策略：办证→发货→补货→上架→达人→升级→还款→报税）：

| 配置 | 结果 | 通关天数 | 目标天数 | 末局等级 | 净资产 |
|---|---|---|---|---|---|
| entrepreneur / easy | 3/3 victory | D42 / D43 / D43 | 365 | Lv6 | ≈$14.4k（目标 12k） |
| entrepreneur / normal | 3/3 victory | D65 / D79 / D101 | 365 | Lv10 | ≈$37.1k（目标 35k） |
| entrepreneur / hard | 3/3 victory | D119 / D127 / D132 | 280 | Lv10 | ≈$76.8k（目标 75k） |
| veteran / easy–hard | 9/9 victory | D43 → D163 | — | Lv6–Lv10 | — |
| student / easy–hard | 9/9 victory | D42 → D154 | — | Lv6–Lv10 | — |

**读数**

1. **27/27 全通关，0 次破产、0 次超时**。对"理性玩家"而言三档难度都是"必赢"，只是快慢差 3–4 倍。
2. 通关日比目标期限早 **2.7–8.5 倍**；再叠加"目标天数不参与判定"（P0-4），hard 与 easy 的实际差别只剩"多按 100 天快进"。
3. 升级曲线存在"净资产塌陷"：`balance.sim.test.ts` 输出的轨迹显示 Lv8 前后净资产回落到 $800–1,600，说明**扩张期现金流为负**，只是没有破产压力所以不痛。
4. 模拟本身的策略偏优（自动补货、按库存挑达人、D30 雇客服），因此结论应表述为"**上限过高**"，而非"普通玩家一定轻松通关"——这两者需要真实玩家数据才能区分。

> ⚠️ 上表是**修复前**的基线（库存双扣仍在、报表口径混乱）。修复后的数据见下方 5.1。

---

## 5.1 修复后回访（2026-11-03 晚）

按 [修复与改进实施计划](../plans/Repair_Plan_2026-11-03.md) 完成 Phase 0–2 后的实测结果：

| 指标 | 修复前 | 修复后 |
|---|---|---|
| 测试 | 20 文件 / 84 用例（模拟测试全是 `expect(true)`） | **25 文件 / 101 用例**，含 12 条守恒/恒等断言与 2 条 UI 冒烟 |
| 类型检查 | 通过（未开 strict） | 通过 |
| Lint | 0 error / 2 warning | **0 error / 0 warning** |
| 首屏产物 | 1.50 MB（gzip 432 KB，three 直出） | **≈0.36 MB（gzip ≈112 KB）**，3D 场景懒加载 |
| 库存 | 自然流量订单扣两次 | 只在发货时扣一次；四种订单来源统一 |
| 报表 | 与现金分叉 | `Δgold == netProfit + 融资 + 代收代缴`，逐日断言 |
| 税务 | 纯亏损 | 顾客含税支付，缴的是代收的钱 |
| 通关 | 忽略期限 | `goal.day` 生效，超期 `endReason='deadline'` |

**修复后的平衡基线**（同一模拟策略，UK 区，每档 3 局）：

| 配置 | 通关天数（修复前 → 修复后） | 目标期限（原 → 现） |
|---|---|---|
| entrepreneur / easy | D42–43 → **D40–42** | 365 → **150** |
| entrepreneur / normal | D65–101 → **D50–63** | 365 → **180** |
| entrepreneur / hard | D119–132 → **D93–126** | 280 → **240** |
| veteran / normal | D91–115 → **D52–74** | 365 → 180 |
| student / normal | D86–105 → **D66–87** | 365 → 180 |

结论：**经济修复让通关快了约 40%**（不再双扣库存、不再凭空交税）。因此做了首轮难度标定（P3-7）：保持"等级 + 净资产"目标不变，把期限按模拟基准的 2.4–3.6 倍收紧到 150/180/240 天——机器人仍有 2–3 倍余量，真人玩家则真正感受到时间压力。27/27 仍在期限内通关，说明新期限没有把游戏变得不可完成；后续应按真人试玩数据复核。

> 注：上表为"仅修复 P0、尚未重标定"时的中间态。2026-11-04 已按三策略矩阵重标定（hard 目标 $90k、运营成本随等级递增、自然流量改为散单），最新数据见[难度标定报告](../../analysis/Balance_Calibration_2026-11-04.md)。

> 需要强调：以上结论是在**库存双扣（P0-1）仍然存在**的前提下得出的。修好 P0-1 会让经济更宽松，难度会进一步下降——所以数值重标定必须与 P0 修复**同批**做。

---

## 6. 测试与质量保障

### 6.1 现状

- 20 个测试文件 / 84 个用例 / 4.26s，覆盖：税务、贷款、员工、营销、承运商、竞争、店铺升级、订单发货、证件、成就、事件引擎、EffectBus、公式、结算、集成、模拟。
- 优点：**纯函数设计让单测极低成本**；`testFixtures.ts` 提供最小状态；平衡模拟可复现。
- 缺点（按影响排序）：
  1. **模拟测试无断言**：`__playtest.sim.test.ts:305,311` 与 `balance.sim.test.ts:314` 全是 `expect(true).toBe(true)`——它们只打印、不判定。回归保护为零，参数改坏了测试照样绿。
  2. **测试有副作用**：模拟测试直接 `writeFileSync('sim_report.txt')` / `sim_diag.txt` 到**项目根目录**（`__playtest.sim.test.ts:217,304`），这就是根目录那 6 个 `sim_*` 文件的来源；非 hermetic，并行/CI 会互相踩。
  3. **没有"守恒"类测试**：正是 P0-1/P0-2/P0-3 逃逸的原因。缺少的不变量例如：
     - 任意一天：`期初库存 + 到货 - 发货 - 订单占用 = 期末库存`；
     - 任意一天：`Δ金币 = 回款 - 平台费 - 佣金 - 运营 - 仓储 - 罚款 - 采购 - 运费`（与报表逐项对账）；
     - 通关判定必须同时满足等级、净资产、天数。
  4. **0 个组件测试**：`@testing-library/react` 已装但未用；`GameScreen` 的 17 分支、面板渲染、Modal 交互均无覆盖。
  5. **无 CI**：没有任何自动化闸门，`typecheck`/`lint`/`test` 全靠自觉。

### 6.2 静态检查

`oxlint` 只有 2 条规则，等于"能发现 hooks 顺序错误"。`strict` 未开意味着 `null` 检查、隐式 `any`、`noUncheckedIndexedAccess` 全部关闭——`CarrierPanel.tsx:20`、`TaxPanel.tsx:30`、`Office.tsx:14` 的 `any` 就是这么活下来的。

---

## 7. 性能与包体

| 产物 | 原始 | gzip |
|---|---|---|
| `three` | 733.66 KB | 189.83 KB |
| `@react-three/fiber`+`drei` | 411.57 KB | 131.71 KB |
| `index`（业务逻辑+UI） | 319.95 KB | 103.37 KB |
| CSS | 35.07 KB | 7.07 KB |
| **合计** | **≈1.50 MB** | **≈432 KB** |

问题与机会：

1. **首屏即加载全部 3D**：`GameScene` 在 `GameScreen` 顶层无条件渲染，`three` 无法按需。Capacitor 移动端首启成本高。
2. **无懒加载/无 `manualChunks` 之外的切分**：菜单页其实不需要 three；`React.lazy` + 路由级拆分可省掉 400 KB 以上的首屏。
3. **常驻渲染循环**：`GameScene` 的 `frameloop` 永远是 `always`，叠加每帧 `dayProgress` 写入 → 低端机 CPU/GPU 双热。面板打开时可切 `demand`。
4. `manualChunks` 产生空 `react` chunk 警告——`react` 被 react-dom 静态引入，单独分块无意义。

---

## 8. 文档与仓库卫生

| 项 | 结论 |
|---|---|
| 文档体系 | 8 份 + 索引，分层（specs / analysis / plans / design / playtest / retrospective）清晰，`Content_Design.md` 质量最高（难度表与代码逐字段一致） |
| 漂移 | 身份数值（`Content_Design:290-297` 5000/1500/800 vs `identities.ts` 7000/5000/3500）、UK 流量与账期、hard 目标（$65k vs $75k）、`CertificateSystem.ts` 实际在 `TaskSystem.ts`、`Game_Spec` 只列 9 个面板（现实 17 个）与 1x/2x/4x（已 8x） |
| 状态过期 | `PLAYABILITY_REPORT` 把 P1 全标"暂缓"，但 `4cb442d` 已交付术语词典与 Tooltip；`Execution_Plan` 仍写"Vitest 0 测试"（现 84） |
| 版本控制 | 20 次提交（2026-08-14 → 08-18），Conventional Commits + 中文动机正文，规范良好；但首个提交一次性入库 116 文件，**真正的架构建构不在历史里** |
| 工作树 | 4 个文件未提交（上一轮工作未入库） |
| 卫生 | `.gitignore` 覆盖到位（`sim_*`、`*.log`、`dist`、`.playtest`、`.claude`），**入库文件干净**；但根目录仍堆着 7 个一次性产物、`dist/` 是 8/19 的陈旧构建、`.playtest/run.mjs` 硬编码 `F:\` 与 `C:\Program Files` |
| 外壳 | `README.md` 仍是 Vite 模板原文（32 行），无运行/验证/架构说明；无 LICENSE |

---

## 9. 评分卡

| 维度 | 分数 | 依据 |
|---|---|---|
| 架构设计 | ★★★★☆ | 分层真实、注册式扩展点、纯函数系统；扣分在单 store 编排 |
| 代码可读性 | ★★★★☆ | 命名与中文注释质量高，文件普遍 <200 行；扣分在 `advanceOneDay`/`gameStore` |
| 数据一致性 | ★★☆☆☆ | 库存双扣、报表口径混乱、税务只出不进 |
| 类型安全 | ★★★☆☆ | 类型定义完整、判别联合用得好；但 `strict` 关闭、`as any` 存行 |
| 测试有效性 | ★★★☆☆ | 84 用例、结构清晰；但模拟测试无断言、无守恒测试、无组件测试 |
| 工程化 | ★★☆☆☆ | 无 CI、无 strict、lint 形同虚设、无许可证、README 未写 |
| 性能 | ★★★☆☆ | 包体可控但 3D 无懒加载；60fps 重渲染 |
| 内容与完成度 | ★★★★★ | 18 系统 + 1,022 行事件 + 17 面板，对一个原型而言极完整 |
| **综合** | **★★★☆☆（3.4/5）** | "优秀的原型、脆弱的工程" |

---

## 10. 改进路线图

### 阶段一：止血（1–2 天，只做 P0）

1. **统一库存归属**：决定"下单即占用 or 发货才扣"。建议保留"下单占用"（更真实），删除 `inventoryDeductionProcessor`，改为在 `shipOrder` 内扣减，并在订单上记 `reservedQty`；或反之删除 `shipOrder` 的扣减。
   - 验收：新增守恒测试（库存 + 在途 + 已占用 = 常量）。
2. **重写财务口径**：`DailyFinanceReport` 只记录**当日真实现金变动**（采购、运费、税、罚款都算当日），`netProfit` 与 `Δgold` 必须相等。
   - 验收：`Δgold == report.netProfit` 断言通过（允许 0.01 浮点误差）。
3. **税务二选一**：要么把税计入订单价格（顾客支付），要么明确"税是卖家成本"并改文案与数值；顺便把 `triggerAudit` 接回去。
4. **通关判定加入 `goal.day`**：`day <= goal.day && level >= ... && netWorth >= ...`，超期给"失败/降档"。

### 阶段二：清账（3–5 天，P1 + 死接口）

5. `EffectBus` 三个空命令：实现或从 `GameCommand` 中删除；`isCOD`、`purchaseDiscount`、`influencerWillingnessBonus`、`legalSubscribed`、`hotCategories` 逐一"接上或删掉"。
6. `getRegionConfig` 改为返回 `null`/`DEFAULT_REGION` + 在边界处兜底；加顶层 `ErrorBoundary`；`SaveSystem` 加真实迁移（v2 → v2.x 字段补齐）。
7. 打包员发货走同一条扣费路径；海外仓按 `(productId, warehouseType)` 匹配。
8. 修移动端设置入口、财务面板公式、通知时间戳、重复 key、`getState()` 取数。

### 阶段三：加固（1–2 周，工程化）

9. 打开 `strict`（可分模块渐进）；oxlint 补 `react-hooks`、`jsx-a11y`、`import` 规则；加 `prettier` 或 `oxfmt`。
10. 模拟测试改为**真断言**（通关天数区间、破产率上限），输出改到 `os.tmpdir()` 或 `tests/artifacts/`；补 3 条守恒测试 + 2 个关键组件测试。
11. 加 GitHub Actions：`npm ci && npm run typecheck && npm run lint && npm test && npm run build`。
12. 3D 懒加载 + 面板打开时 `frameloop="demand"`；HDR 本地化；补 README（如何跑、如何验证、架构图）。
13. 数值重标定：在 P0 修复后重跑模拟，把"理性玩家通关天数"压到目标期限的 60–80%，并给出 easy/normal/hard 的失败率目标（如 5% / 20% / 45%）。

---

## 附录 A：证据索引

| 结论 | 文件:行 |
|---|---|
| 库存双扣主链 | `engine/DayProcessor.ts:69-88`、`stores/gameStore.ts:469-491`、`systems/LogisticsSystem.ts:34-44,72-77` |
| 报表/现金流不一致 | `systems/FinanceSystem.ts:60-103`、`engine/DayProcessor.ts:108-134` |
| 税务只出不进 / 稽查被吞 | `systems/TaxSystem.ts:21-32,72-76` |
| 通关忽略天数 | `stores/gameStore.ts:821-830`、`game/data/goals.ts:6-25` |
| EffectBus 空实现 | `engine/EffectBus.ts:65-71` |
| 打包员免费发货 | `systems/EmployeeSystem.ts:49-66` |
| 海外仓匹配忽略仓库类型 | `systems/LogisticsSystem.ts:34,47-64` |
| 无 strict | `tsconfig.app.json:2-24` |
| 模拟测试无断言/写文件 | `game/__playtest.sim.test.ts:217,304-305`、`game/balance.sim.test.ts:314` |
| 单 store 上帝化 | `stores/gameStore.ts:232-269,777-934` |

## 附录 B：复现命令

```powershell
cd F:\02-source\tok-shop-simulator
npm.cmd run typecheck      # ✅ 通过
npm.cmd run lint           # ⚠️ 0 error / 2 warning
npm.cmd test               # ✅ 20 files / 84 tests（需完全权限，esbuild 子进程）
npm.cmd run build          # ✅ 1.50 MB / gzip 432 KB（需完全权限）
# 平衡模拟（会写 sim_report.txt 到项目根目录）
npm.cmd test -- src/game/__playtest.sim.test.ts
```

---

*本报告只读分析，未修改任何源码；分析过程中生成的临时探针文件已删除。*
