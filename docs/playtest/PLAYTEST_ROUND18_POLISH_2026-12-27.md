# Round 18 · 把 Round 17 的建议做成机制（升级周期门槛 / 账目可见 / 事件取舍 / 中途存档）

> **配置**：标准 / 英国 / 创业者（Lv.2, $10k）；Day 1 起始，浏览器真实点击 + 模块注入状态校验 + 63 局无头模拟
> **试玩方式**：AI 自评（与 R11–R17 同口径，不能替代真人可用性测试）
> **可否对比**：可与 R16/R17 比测试与标定口径；不能与难度/身份不同的轮次比天数与净资产
> **状态**：✅ 已修复并验证（`npm test` 50 文件 / 367 项通过，`npm run test:sim` 17 项通过）

## 一、本轮目标

Round 17 在 Day1→66 深度试玩后留下四条建议（对照《Game Dev Story》《模拟城市》《星露谷物语》《Startup Company》）。本轮把其中**不改大流程、风险最低、收益最高**的部分落成机制，并补上跨轮次反复出现的「白天操作刷新丢进度」。

## 二、解决的问题与实现

### 2.1 P1 · 一天连升五级（升级门槛按「本等级周期内新增」计算）

**问题**：门槛原来是 `currentLevel × 3000` 的**累计**营收/订单。挂机到 Day 66 累计营收 $19,163.70 后，玩家可以 5 次点击把店铺从 Lv.2 连升到 Lv.7（花 $10,800），完全没有"这个等级是新打出来"的感觉，也违背经营节奏。

**修复**（对齐《Game Dev Story》"每级重新挣一轮"）：

| 项目 | 修改 |
|---|---|
| `types/index.ts` | `PlayerState` 新增 `levelStartRevenue` / `levelStartOrders`（升级基线），`INITIAL_PLAYER_STATE` 为 0 |
| `engine/formulas.ts` | `getLevelUpRequirement()` 的营收/订单要求改为**每等级新增** `3000 / 50`（与旧累计梯度的每级增量一致，稳态节奏不变）；升级金币公式不变 |
| `systems/ShopSystem.ts` | 新增 `getLevelProgress(player)`；`canUpgrade` 比较本等级新增量；`applyUpgrade` 升级时把基线重置为当前累计 |
| `systems/SaveSystem.ts` | `migrateState`：老存档缺基线时以当前累计作为基线（读旧档不能立刻连点升级，也不会覆盖已有基线） |
| `components/panels/ShopPanel.tsx` | 进度条改「本等级新增营收 / 本等级新增订单」，按钮禁用条件改用 `canUpgrade`，两处不再各写一套判断 |
| `components/panels/dashboard/GoalCard.tsx` | 「下次升级差」改成本等级新增口径并写明 |
| `scripts/gen-balance-doc.mjs` + `docs/design/Balance_Table.md` | 表头改「本等级需新增营收 / 订单」+ 口径说明，重新生成（70 行） |
| 升级反馈 | `featureGates.ts` 新增 `FEATURE_LEVEL_SHORT` / `unlocksAtLevel()`；`gameStore.upgradeShop` 返回并通知 **「已升级至 Lv.3！解锁：广告投放、市场调研」** |

**回归**：`formulas.test.ts` 改口径断言；`systems.test.ts` 新增「升级后基线重置、不能立刻再升」「挂机 800 单 / $50,000 也不能连点升级」。升级解锁清单与 Lv.2→3 一致（广告投放/市场调研）。

### 2.2 P1 · 净资产 / 负债看不见、贷款没有提醒

**问题**：目标看的是净资产，但看板只显示现金；目标卡折叠在"展开详情"里；有贷款时只有逾期才出现警告，到期前无任何提示（容易莫名其妙掉健康分）。

**修复**：

1. **看板常显净资产**（`DashboardPanel.tsx`）：`📊 净资产 $8,535.00（现金 + 货值 + 在途应收 − 负债）`，有目标时同行显示「目标：Day 180 · Lv.8 · $35,000（净资产完成 24%）」。—— 开局 $10,000 现金 / 净资产 $8,535（$3,200 初始贷款）一眼能算清。
2. **负债常显 + 到期提示**（同一文件）：有贷款时显示 `🏦 负债：共 N 笔、应还 $X；最近一笔 XXX 将于 Day D 到期（N 天后，应还 $Y）`；剩 0–3 天时变红并提示逾期罚息/掉健康分，带「打开贷款面板」按钮。
3. **到期前通知**（`LoanSystem.ts` 新增 `loanDueReminderProcessor`，注册进 `DAY_PROCESSORS` 紧跟 `loanProcessor`）：`dueDay - day == 3` 发 `info`、`== 1` 发 `warning`（文案含应还金额、当前现金、宽限天数），其余日子不重复；到期/逾期不提醒（逾期由现有健康分/罚息面板负责）。
4. **财务面板近期流水**（`FinancePanel.tsx`）：新增「🧾 近期流水（最近 12 笔，账本保留近 3 天）」，科目中文化（订单回款/采购/店铺升级/贷款到账/还贷/缴税…）、按时间倒序、收入绿色/支出红色；`glossary.finance` 同步补"近期流水"。

**回归**：`LoanSystem.test.ts` 2 项（3 天/1 天各一次、中间与到期不提醒）；`DashboardPanel.test.tsx` 2 项（有/无负债）；`FinancePanel.test.tsx` 2 项（有流水/空态）。

### 2.3 P1 · 随机事件「A 恒优于 B」

用脚本遍历 `events.ts` 全部选项的 gold/reputation 期望，列出「无风险（成功率 1.0）且金/声誉都严格≥另一选项」的组合，修掉两处真正缺取舍的：

| 事件 | 选项 | 改前 | 改后 |
|---|---|---|---|
| `evt_platform_feature` 平台首页推荐 | `prepare_stock` | 100% 成功：付 $200 拿 $1200 + 声誉 15（恒优于 B 的 $300 + 5） | **70% 接住**：付 $200 拿 $1200 + 声誉 15；**30% 没接住**：加班费打水漂、声誉仅 +2；文案写明概率 |
| `evt_currency_boost` 汇率利好 | `cash_out` vs `wait_normal` | A 无脑 +$1050，B 只 +$200 | A **落袋为安** 立刻 +$1000；B **赌继续涨** 65% +$1200 / 35% 无额外收益（文案写明） |

（其余 9 组支配性组合属于教学引导或本来就该有的明确优劣：税务/周报选做、假货认罚、差评退款、借高利贷 vs 砍单等，保留原样。）

**回归**：`eventPromises.test.ts` 新增 2 项（概率与文案必须一致）。

### 2.4 P1.5 · 白天操作刷新丢进度

**问题**：自动存档只在日结/事件结算时写。玩家刚上架/定价/采购，刷新或关标签页会丢当天进度（Round 17 试玩：刷新后从 Day 4 继续）。

**修复**：`gameStore.ts` 导出 `flushAutoSave()`（仅 `playing`/`event` 阶段落盘，菜单/终局不写）；`App.tsx` 监听 `pagehide` 与 `visibilitychange → hidden` 触发。浏览器实测：未推进日结直接调用 → IDB 出现 `tokshop-save-slot-0`（Day 1）。

## 三、验证

| 项 | 命令/方法 | 结果 |
|---|---|---|
| 类型检查 | `npm run typecheck` | 通过 |
| Lint | `npm run lint` | 0 警告（途中 `no-array-index-key` 已改为复合 key） |
| 单测 | `npm test` | **50 文件 / 367 项通过**（+11：升级基线 2、迁移 2、贷款提醒 2、看板 2、财务 2、事件取舍 2 → 其中替换旧断言） |
| 模拟 | `npm run test:sim` | **17 项通过** |
| 平衡文档 | `npm run balance:doc` | 重新生成 70 行；表头与口径说明已更新 |
| 构建 | `npm run build` | 通过（`index-BKFu6m_1.js` 471.45 kB gzip 155.83、`three-Ctlg22e7.js` 733.44 kB） |
| 浏览器 · 净资产/负债 | 开局看板 | `📊 净资产 $8535.00（现金 + 货值 + 在途应收 − 负债）` + `目标：Day 180 · Lv.8 · $35,000（净资产完成 24%）`；有初始贷款显示 `🏦 负债：共 1 笔、应还 $3200.00；最近一笔 loan-init 将于 Day 90 到期（89 天后…）` + 「打开贷款面板」 |
| 浏览器 · 借新贷 | 贷款面板点极速贷 | 现金 $10,000→$15,000，待还负债 $3,200→$9,700（2 笔） |
| 浏览器 · 店铺升级 | 模块注入 `totalRevenue=50000, levelStart=50000` | 面板显示 `本等级新增营收 $0.00 / $3,000.00`、`本等级新增订单 0 / 50`；`upgradeShop()` 返回 `成功:false 升级条件尚未满足…`；补足本等级新增后返回 `已升级至 Lv.3！解锁：广告投放、市场调研`，基线重置为 53000 |
| 浏览器 · 财务流水 | 注入 3 条 `cashLedger` | 显示 `Day 10 店铺升级 · 升级 Lv.3 −$600.00 / Day 10 订单回款 +$320.00 / Day 9 采购 · Stan-Up −$500.00` |
| 浏览器 · 中途存档 | 调用 `flushAutoSave()` | IDB 出现 `tokshop-save-slot-0`（`player.day=1`） |

### 标定矩阵（`tests/artifacts/calibration.txt`，UK / 创业者，每格 4 局固定种子）

| 策略 | easy(150天) | normal(180天) | hard(240天) |
|---|---|---|---|
| passive | 100%@D48 | 100%@D167 | 0% |
| active | 100%@D47 | 100%@D79 | 100%@D138 |
| aggressive | 100%@D44 | 100%@D80 | 100%@D123 |

与 R17 的差异：因每级必须重新挣一轮 + 两个事件选项加了失败概率，passive/normal 由 75%@D138 变成 100%@D167，easy 各策略 100%，hard 仍 passive 0% / active·aggressive 100%；满足 `non-hard ≥ 75%`、`hard active/aggressive ≥ 75%`、`hard passive ≤ 50%` 断言。

## 四、还没做的建议（留待确认）

1. **主线章节自动推进 + 通关绑定核心剧情**：查代码发现主线进度本来就由真实动作驱动（`FlowMap` 按 `workflowFlags` 推导，点「继续主线」只是帮你打开下一步面板），所以 R17 里 8/12 是因为当时没做定价/上架那几步，不是"要再点一次才推进"。是否把"通关"额外绑定 12 步主线全部完成属于改通关口径的大改，本轮未动。
2. **完整的长期现金流水**：`cashLedger` 出于状态体积只保留近 3 天（400 条封顶），财务面板只展示最近 12 笔；要"整局可查流水"需新增长期账本字段与迁移，未动。
3. **声誉回暖通道**：目前声誉只能靠回复差评/事件回升，低声誉时没有每日自动恢复；属改标定曲线，留待下一轮。
4. **营销投放对订单数不敏感**：仍为「待复查」（仅 3/5 天探针，未定位根因）。

## 五、改动文件清单

- 机制：`src/game/types/index.ts`、`src/game/engine/formulas.ts`、`src/game/systems/ShopSystem.ts`、`src/game/systems/SaveSystem.ts`、`src/game/systems/LoanSystem.ts`、`src/game/engine/DayProcessor.ts`、`src/game/systems/featureGates.ts`、`src/game/data/events.ts`、`src/game/data/glossary.ts`、`src/stores/gameStore.ts`、`src/App.tsx`
- UI：`src/components/panels/DashboardPanel.tsx`、`FinancePanel.tsx`、`ShopPanel.tsx`、`dashboard/GoalCard.tsx`
- 测试：`formulas.test.ts`、`systems.test.ts`、`LoanSystem.test.ts`、`SaveSystem.test.ts`、`eventPromises.test.ts`、`DashboardPanel.test.tsx`、`FinancePanel.test.tsx`
- 文档：`scripts/gen-balance-doc.mjs`、`docs/design/Balance_Table.md`、本报告、`docs/playtest/README.md`、`docs/README.md`、`README.md`
