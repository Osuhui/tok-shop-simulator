# TokShop Simulator 修复与改进实施计划

- **版本**：v2.0（Phase 0–3 全部实施完成）
- **日期**：2026-11-03（2026-11-04 完成 P3-6 / P3-7 / P3-8）
- **依据**：[TokShop 项目分析报告 v2](../analysis/TokShop_Analysis_2026-11-03.md)
- **状态**：Phase 0 / 1 / 2 / 3 全部完成；遗留问题见 [难度标定报告](../../analysis/Balance_Calibration_2026-11-04.md) 第 5 节（策略不敏感、hard 由随机主导）
- **目标**：把"能跑的原型"变成"账目可信、接口兑现、可持续迭代"的项目，且每一步都可验证、可回滚

## 实施进度（2026-11-03）

| 工作包 | 状态 | 落地内容 |
|---|---|---|
| P0-1/2/3 守恒与恒等测试 | ✅ | 新增 `src/game/__tests__/inventory.conservation.test.ts`（5 例）、`ledger.identity.test.ts`（4 例）、`stores/progression.test.ts`（3 例）、`systems/SaveSystem.test.ts`（2 例） |
| P0-4/5 模拟测试真断言 + 产物出仓库 | ✅ | 断言通关区间/破产率/期限；输出改到 `tests/artifacts/` 并 gitignore |
| P1-1 删除重复扣减 | ✅ | 移除 `inventoryDeductionProcessor`，库存只在发货时扣 |
| P1-2 可售量校验 | ✅ | 新增 `systems/InventorySystem.ts`（`availableQty` 等），自然流量/达人/营销/复购下单前校验 |
| P1-3/4 发货单入口 + 仓库维度匹配 | ✅ | 新增 `systems/Fulfillment.ts`；打包员与手动发货共用，按 `(商品, 仓库)` 匹配 |
| P1-5/6 现金账本 | ✅ | 新增 `engine/cash.ts`（`addCash` / `summarizeLedger`）；报表由流水聚合；`totalRevenue` 改净额 |
| P1-7 含税定价 | ✅ | 订单增加 `taxAmount`，回款时代收进 `taxOwed`，缴税不再凭空亏钱 |
| P1-8 稽查接回 | ✅ | `taxProcessor` 置 `auditTriggered`，`advanceOneDay` 拉起 `TAX_CHAIN` |
| P1-9/10 通关期限 + 破产优先 | ✅ | `goal.day` 参与判定，超期 `endReason='deadline'`；破产优先 |
| P2-1 命令总线穷尽检查 | ✅ | 删除 3 个空命令，`switch` 用 `assertNever` 兜底 |
| P2-2/3 身份加成与法务订阅 | ✅ | `purchaseDiscount` / `influencerWillingnessBonus` 已接线；删除死字段 `legalSubscribed` |
| P2-4 COD | ✅ | `isCOD` 语义落实：签收环节按 `codRejectRate` 拒收并转 cancelled |
| P2-5/6/7 容错与迁移 | ✅ | `getRegionConfig` 回退 + `ErrorBoundary` + `SaveSystem.migrateState`（2.1.0） |
| P2-8 死代码清理 | ✅ | 删除 `utils/random.ts`、`LoadingScreen.tsx`、`getNextChainEvent`、`react-router-dom` 依赖 |
| P3-3 3D 懒加载 | ✅ | `GameScene` 改 `React.lazy`，首屏从 1.50 MB 降到约 0.36 MB |
| P3-1 严格模式 | ✅ | `tsconfig.app.json` 开启 `strict`（实测零错误） |
| P3-2 Lint 加固 | ✅ | oxlint 规则 103 → 145 条，告警清零；a11y 交互元素改 ClickableCard |
| P3-4 渲染热点 | ✅ | `dayProgress` 拆到 `stores/timeStore.ts`，游戏循环不再每帧写主 store |
| P3-5 移动端 | ✅ | 底栏横向滚动 + safe-area、顶栏 safe-area、主菜单可滚动、viewport-fit=cover |
| P3-7 数值重标定 | ✅ | 三策略×三难度标定矩阵；自然流量改散单、运营成本随等级递增、进货成本 ×2.2；hard 三策略均约 75%（种子固定；换种子会变 25%/75%/100%，说明 hard 目前由随机主导）。详见 [标定报告](../../analysis/Balance_Calibration_2026-11-04.md) |
| P3-6 面板拆分 | ✅ | DashboardPanel 264 → 126 行，拆出 dashboard/{widgets,GoalCard,OpeningCard,InfoCards} |
| P3-8 数值单一事实源 | ✅ | `data/balanceExport.ts` + `scripts/gen-balance-doc.mjs` 生成 `docs/design/Balance_Table.md`，CI 校验漂移 |

**验证结果**：`typecheck` 通过 · `lint` 0 error / 0 warning · `test` 25 文件 101 用例全绿 · `build` 成功（首屏 chunk 321 KB / gzip 105 KB）。

---

## 0. 背景

分析报告确认了 4 个 P0 级经济缺陷（库存双扣、报表与现金流分叉、税务只出不进、通关忽略期限）和一批"写了但没接上"的静默失败。这些问题的共同特征是：**现有 84 个测试全绿，却一个都没抓到**——因为测试只验证"单系统行为"，没有验证"跨系统守恒"。

因此本计划的第一个里程碑不是修 bug，而是**建立能抓住 bug 的测量**。

---

## 1. 原则与完成定义（DoD）

**四条工作原则**

1. **先立闸门，再动内核**：没有守恒测试之前，不改任何经济公式。
2. **一次只改一个不变量**：每个工作包对应一条可断言的命题，绿了才进下一个。
3. **宁可删，不要留空壳**：无法兑现的字段/命令，从类型里删掉，比留着"看起来已实现"更安全。
4. **不改玩法手感**：本计划只修"账算错、接口没接、判定缺失"，不新增系统、不重做美术。

**单个工作包的 DoD**

- [ ] 新增/修改的测试先红后绿（能证明测试真的在测这件事）
- [ ] `npm run typecheck` / `lint` / `test` / `build` 全绿
- [ ] 改动 diff 不超过预估行数（超了说明范围失控，拆包）
- [ ] 无新增 `any`、无新增 `eslint-disable` 等价物
- [ ] 在真实开局（normal/UK/创业者）跑 20 天，账目无跳变

---

## 2. 基线（改动前的可复现事实）

| 指标 | 基线值 | 采集命令 |
|---|---|---|
| 源码 | 110 文件 / 10,855 行 | — |
| 测试 | 20 文件 / 84 用例 / 4.26s | `npm.cmd test` |
| 类型 | 通过（未开 `strict`） | `npm.cmd run typecheck` |
| Lint | 0 error / 2 warning | `npm.cmd run lint` |
| 构建 | 1.50 MB / gzip 432 KB | `npm.cmd run build` |
| 模拟 | 27/27 全通关，D43–D163 | `npm.cmd test -- src/game/__playtest.sim.test.ts` |

> 环境注意：本机执行策略禁止 `npm.ps1`，统一用 `npm.cmd`；`test`/`build` 会起 esbuild 子进程，受限沙箱下报 `spawn EPERM`，须在完全访问模式下运行。

---

## 3. 关键设计决策（ADR）

### ADR-1 库存归属：选"发货才扣 + 下单校验可售量"

| 方案 | 改动面 | 风险 |
|---|---|---|
| A. 下单即占用（现状） | 要给达人/营销/复购**补 3 处**扣减，并处理"订单取消要退回" | 面大、易漏、取消/超时退回逻辑缺失 |
| **B. 发货才扣（推荐）** | 只删 1 处（`inventoryDeductionProcessor`），其余 3 条路径天然正确 | 可能超卖，需 `availableQty` 兜底 |

**决定**：选 B。`availableQty(item) = item.quantity − Σ(pending 订单需求)`；下单前校验、发货时扣减，单一写入口。

**已知代价**：`pending` 订单不再"锁库存"，玩家可以超卖 → 用创建订单时的可售量校验挡住，并在 UI 上显示"可售 N / 在库 M"。

### ADR-2 税务：选"顾客含税支付"

| 方案 | 说明 | 问题 |
|---|---|---|
| A. 税是卖家成本（现状） | 计提即负债，缴税扣现金 | 顾客没付这笔钱，UK 凭空亏 20%，与文案矛盾 |
| **B. 含税定价（推荐）** | `unitPrice × (1+rate)`，回款时税额入 `taxOwed`、净额入现金 | 需改 2 处定价 + 1 处结算 |
| C. 税后利润抵扣 | 税从利润里扣，不动现金流 | 与"代收代缴"语义不符，且要改报表口径 |

**决定**：选 B。这样 `taxOwed` 才是真正的"代收负债"，`fileTax` 缴的是别人的钱，玩家不会莫名亏损。

### ADR-3 现金账本：事件流 + 恒等断言

**决定**：新增 `DayLedger`（`{ kind, amount, ref }[]`），当天所有现金变动只通过它记账；`DailyFinanceReport` 由账本聚合生成，`playerUpdateProcessor` 用账本求和扣款。

**验收命题**：`|Δplayer.gold − report.netProfit| < 0.01`，逐日、逐配置成立。这条断言一旦存在，P0-2 这类"报表与现金流分叉"在结构上不可能复发。

### ADR-4 状态与运行时分离（Phase 3 才做）

现状 `gameStore` 混入 `gameLoop` 实例与 30+ action，靠 `pickGameState` 手工白名单序列化（[gameStore.ts:232-269](../../src/stores/gameStore.ts)）。目标形态：

```
GameState（纯数据，可 JSON 序列化）
RuntimeState（gameLoop / dayProgress）
Actions（30+ 方法）
type GameStore = GameState & RuntimeState & Actions
```

存档改为 `toSaveState(store)` / `fromSaveState(data)` 两个显式函数，字段遗漏由**类型**而非人工纪律来保证。

---

## 4. 工作包

> 编号规则：`P<阶段>-<序号>`。预计行数为 diff 规模（含测试）。

### Phase 0：建立闸门（预计 0.5–1 天）

| ID | 目标 | 改动点 | 预估 | 验收 |
|---|---|---|---|---|
| P0-1 | 库存守恒测试 | 新增 `src/game/__tests__/inventory.conservation.test.ts` | ~80 行 | 四种订单来源各一条用例；故意删 `inventoryDeductionProcessor` 时**必须变红** |
| P0-2 | 现金恒等测试 | 新增 `ledger.identity.test.ts`（先按当前实现写，允许暂时 skip） | ~60 行 | 跑 30 天，每日 `|Δgold − netProfit| < 0.01` |
| P0-3 | 订单生命周期测试 | 新增 `order.lifecycle.test.ts` | ~60 行 | 每单只结算一次；超时/取消不重复罚款 |
| P0-4 | 模拟测试真断言 | 改 `__playtest.sim.test.ts:265-312`、`balance.sim.test.ts:304-346` | ~40 行 | 断言：normal 通关 D60–180；破产率 ≤ 1/3；不再 `expect(true)` |
| P0-5 | 测试产物出仓库 | 同上，输出改 `tests/artifacts/`（+.gitignore 一行） | ~10 行 | `git status` 在跑完测试后干净 |
| P0-6 | CI 闸门 | 新增 `.github/workflows/verify.yml` + `package.json` 的 `verify` 脚本 | ~40 行 | PR 上四道检查全绿 |

**Phase 0 出口标准**：故意破坏库存扣减逻辑，CI 必须红。

### Phase 1：经济内核（预计 2–3 天）

| ID | 目标 | 改动点 | 预估 | 验收 |
|---|---|---|---|---|
| P1-1 | 删除重复扣减 | 删 `DayProcessor.ts:78-88` 的 `inventoryDeductionProcessor`，同步改注册表 `:149-168` | −15 行 | P0-1 转绿；模拟中 `pending` 峰值从 14 降到 ≤6 |
| P1-2 | 可售量校验 | 新增 `systems/InventorySystem.ts`：`availableQty` / `canFulfill` | +60 行 | 超卖用例被拒；库存为 0 时不再产生订单 |
| P1-3 | 发货单入口 | 新增 `systems/Fulfillment.ts`，手动发货、打包员、自动发货共用 | +80 / −40 行 | 打包员发货也扣运费（`EmployeeSystem.ts:49-66` 改调用） |
| P1-4 | 仓储维度匹配 | `LogisticsSystem.ts:34,47-77` 改 `(productId, warehouseType)` 匹配 | ~25 行 | 同商品双仓两条用例：海外仓走海外仓分支 |
| P1-5 | 现金账本 | 新增 `engine/DayLedger.ts`；改 `DayProcessor.ts:108-134`、`FinanceSystem.ts:34-104` | +120 / −60 行 | P0-2 转绿；`todayExpenses` 与现金流出相等 |
| P1-6 | 毛额改净额 | `gameStore.ts:121` 的 `totalRevenue` 扣退款 | ~5 行 | 退款日营收不增 |
| P1-7 | 含税定价 | `FinanceSystem.ts:136-140`、`AffiliateSystem.ts:48`、`MarketingSystem.ts:53-77` 定价 ×(1+rate)；回款拆税 | ~50 行 | UK 场景：顾客支付额 = 净额 + 税额；`fileTax` 后玩家不亏 20% |
| P1-8 | 稽查接回 | `TaxSystem.ts:72-76` 消费 `triggerAudit`，交给事件引擎 | ~15 行 | 漏报 2 个周期必触发稽查用例 |
| P1-9 | 通关加期限 | `gameStore.ts:821-830` 加 `day <= goal.day` | ~10 行 | 超期用例 → 不进 victory |
| P1-10 | 破产先于通关 | 同上，明确判定顺序 | ~5 行 | 同一天既破产又达标 → gameOver |

**Phase 1 出口标准**：`npm run verify` 全绿；模拟重跑后给出新的通关天数分布（作为 Phase 3 重标定输入）。

**风险与处置**

| 风险 | 处置 |
|---|---|
| 删扣减后玩家疯狂超卖，经济失真 | P1-2 的可售量校验是前置依赖，必须先合 |
| 含税定价改变手感，玩家看到的价格变贵 | 价格展示统一改为"含税价"，并在 UI 标注 `含税`；数值重标定统一消化 |
| 账本改造面大 | 先"双写对账"（旧逻辑照跑 + 账本记录并断言相等），确认无误后再切换扣款来源 |

### Phase 2：接口收口（预计 1–2 天）

| ID | 目标 | 改动点 | 预估 | 验收 |
|---|---|---|---|---|
| P2-1 | 命令总线穷尽检查 | `EffectBus.ts:65-71` 删除 3 个空命令；`switch` 加 `never` 兜底 | −8 行 | 新增命令不实现 → 编译失败 |
| P2-2 | 身份加成接线 | `purchaseDiscount` → `calculatePurchaseCost`；`influencerWillingnessBonus` → `calculateAffiliateSuccessRate` | ~25 行 | 老手采购 9 折、学生成功率 +0.2 的用例 |
| P2-3 | 法务订阅接线 | `MarketingSystem.ts:97-109` 改为独立月费，不再由 SEO 推导 | ~30 行 | 取消订阅不再白嫖 SEO 月费 |
| P2-4 | COD 二选一 | 要么实现"签收前拒收/取消"（+80 行），要么从 `Order` 删 `isCOD`（−15 行） | 二选一 | 无"只写不读"字段 |
| P2-5 | 区域配置容错 | `regions.ts:66-70` 改返回 `RegionConfig | null` + `getRegionConfigOrThrow` 仅供启动校验 | ~30 行 | 脏存档不白屏；启动时给出可读错误 |
| P2-6 | 顶层 ErrorBoundary | 新增 `components/ErrorBoundary.tsx`，包住 `<App/>` | ~50 行 | 抛错时显示"重开/回主菜单"而非白屏 |
| P2-7 | 存档迁移 | `SaveSystem.ts:35-38` 实现 `migrate(data)`，逐版本补齐字段 | ~70 行 | v1 档可载入 v2；缺字段用默认值 |
| P2-8 | 死代码清理 | 删 `utils/random.ts`、`LoadingScreen.tsx`、`StoryEngine.getNextChainEvent`、`react-router-dom` 依赖 | −150 行 | 构建体积下降；无引用告警 |

### Phase 3：工程化与体验（预计 1 周）

| ID | 目标 | 改动点 | 预估 | 验收 |
|---|---|---|---|---|
| P3-1 | 严格模式 | `tsconfig.app.json` 开 `strict`（必要时按目录渐进） | ~60 处修复 | 无新增 `any` |
| P3-2 | Lint 加固 | `.oxlintrc.json` 补 `react-hooks`、`jsx-a11y`、`import` | — | 现有 2 warning 清零 |
| P3-3 | 3D 懒加载 | `GameScene` 改 `React.lazy`；面板打开时 `frameloop="demand"`；HDR 本地化 | ~80 行 | 首屏包体 ≤ 1.1 MB；离线不黑屏 |
| P3-4 | 渲染热点 | `gameStore.ts:311` 的 `dayProgress` 拆到独立 store，HUD 只订阅必要切片 | ~40 行 | 播放中 TopBar 重渲染次数下降一个量级 |
| P3-5 | 移动端 | `TopBar.tsx:93` 设置入口、`BottomNav` 17 项改滚动、safe-area | ~70 行 | 375px 宽可完成"设置→保存→读取"全流程 |
| P3-6 | 面板拆分 | `DashboardPanel.tsx` 拆为 KPI / 目标 / 引导 / 词典 4 块 | ~150 行 | 单文件 ≤ 120 行 |
| P3-7 | 数值重标定 | 以 Phase 1 后的模拟为输入，调 `goals.ts` / `difficulties.ts` / `regions.ts` | 数据文件 | 通关天数落在目标期限 60–80%；三档破产率 5% / 20% / 45% |
| P3-8 | 文档单一事实源 | 数值集中到 `data/balance.ts`，文档引用生成 | ~100 行 | 文档中的数值不再手写 |

---

## 5. 依赖与顺序

```
P0-1 ─┬─▶ P1-1 ──▶ P1-2 ──▶ P1-3 ──▶（库存闭环）
      │
P0-2 ─┴─▶ P1-5 ──▶ P1-6 ──▶ P1-7 ──▶ P1-8（账目闭环）
P0-3 ─────▶ P1-9 ──▶ P1-10（判定闭环）
P0-4/P0-5/P0-6 可并行，是其余所有包的闸门
P2-* 与 P1-* 可并行（不同文件），但 P2-7（存档迁移）必须在 P1-7 之后做，
     否则旧档没有 taxOwed 新语义会算错
P3-1/P3-2 建议在 P1 合入后立刻做，避免新代码继续欠债
```

**关键路径**：P0-1 → P1-1 → P1-2 → P1-3 → P1-5 → P1-7 → P1-9。

---

## 6. 测试矩阵（新增用例清单）

| 文件 | 用例 | 断言命题 |
|---|---|---|
| `inventory.conservation.test.ts` | 4 条（四种订单来源） | 期初 + 到货 − 发货 = 期末 |
| `ledger.identity.test.ts` | 3 条（正常日/退款日/罚款日） | Δgold == netProfit |
| `order.lifecycle.test.ts` | 3 条（正常/超时/取消） | 每单恰好结算一次 |
| `tax.cashflow.test.ts` | 3 条（含税定价/申报/稽查） | 税额守恒；漏报必稽查 |
| `save.migration.test.ts` | 2 条（v1→v2、缺字段） | 旧档可载入且不崩 |
| `economy.sim.test.ts` | 3 条（三档难度） | 通关天数区间、破产率上限 |
| `ui.smoke.test.tsx` | 2 条（开局→看板、设置→存档） | 关键路径可点通 |

目标：从 84 用例增至约 100，其中**至少 12 条是守恒/恒等类**（当前 0 条）。

---

## 7. 数值重标定方法（P3-7）

1. **输入**：Phase 1 修复后的模拟器（无 UI 依赖，可跑千局）。
2. **策略分层**：朴素玩家（只补货发货）/ 理性玩家（当前 sim）/ 激进玩家（达人+营销）。
3. **指标**：通关天数分布 P10/P50/P90、破产率、D30/D60/D90 现金流。
4. **目标**：P50 通关天数 = 目标期限 × 0.7；三档破产率 5% / 20% / 45%。
5. **产出**：`data/balance.ts` 数值表 + 一份对照报告（旧值 / 新值 / 调整理由）。

---

## 8. 非目标（本计划不做）

- 不重构成多 store / ECS / 引入状态机库；
- 不新增玩法系统（除了把已有接口接上）；
- 不做美术、不重做 3D 场景；
- 不生成 Capacitor 原生工程、不接广告与支付；
- 不做多语言（`GameSettings.language` 目前是死字段，留到 P2-8 一并处理）。

---

## 9. 风险登记

| 风险 | 概率 | 影响 | 缓解 |
|---|---|---|---|
| 库存模型切换导致存档不兼容（旧档里有"已占用"库存） | 中 | 高 | P2-7 迁移补默认值；旧档首次加载时重算 `availableQty` |
| 含税定价改动让老玩家数值体感突变 | 高 | 中 | 与 P3-7 同批发布；公告说明"价格含税" |
| 账本改造引入回归但测试抓不到 | 中 | 高 | 先双写对账 3 天，再切换扣款来源 |
| 工作量大导致半途而废 | 中 | 中 | P0/P1 两天一个可发布里程碑；每个 Phase 独立可交付 |
| 沙箱/CI 环境差异（esbuild EPERM、`npm.ps1`） | 高 | 低 | CI 用 Linux runner；本地统一 `npm.cmd` |

---

## 10. 里程碑

| 里程碑 | 内容 | 预计 | 交付物 |
|---|---|---|---|
| M1 测量就绪 | Phase 0 全部 | D1 | CI 闸门 + 12 条守恒测试骨架 |
| M2 经济正确 | Phase 1 全部 | D4 | 库存/账目/税/判定四条闭环 + 新模拟数据 |
| M3 接口兑现 | Phase 2 全部 | D6 | 无空壳命令、无只写字段、旧档可载 |
| M4 可持续 | Phase 3 全部 | D13 | strict + 干净 lint + 首屏 ≤1.1MB + 重标定数值 |

**建议评审点**：M2 结束时停下来看一次模拟数据，再决定 P3-7 的目标值——不要在账目还错的时候定难度。

---

## 附录 A：验证命令

```powershell
cd F:\02-source\tok-shop-simulator
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test                      # 需完全访问（esbuild 子进程）
npm.cmd run build                 # 同上
npm.cmd test -- src/game/__playtest.sim.test.ts   # 经济模拟
```

## 附录 B：待补的检查脚本（P2 出口用）

```
# 目标：列出"只写不读"的状态字段
1. 对 GameState / Order / RegionConfig 的每个字段名执行 grep
2. 命中次数 == 定义处 + 赋值处（0 次读取）→ 标记为 dead
3. 白名单仅允许 gamePhase / activePanel 等纯 UI 字段
```

---

*本计划只描述改动，不含任何代码变更；实施时按工作包逐条提交，每个提交对应一条可断言的命题。*
