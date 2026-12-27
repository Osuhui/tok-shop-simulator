# Round 19 · 收官建议落地：声誉回暖、30 天账本、营销可停

> **配置**：标准 / 英国 / 创业者（Lv.2, $10k）；无头标定 63 局 + 单测/模拟回归
> **试玩方式**：AI 自评（与 R11–R18 同口径，不能替代真人可用性测试）
> **状态**：✅ 已完成并验证（`npm test` 51 文件 / 374 项通过，`npm run test:sim` 17 项通过）

## 一、本轮处理的 Round 18 遗留项

### 1.1 声誉回暖通道（原「待确认」项）

**问题**：被差评或事件打到低声誉后，除了慢慢接好评/回复差评，没有任何恢复路径；R17–R18 标定未通关明细里多次出现 `声誉1`。

**实现**（`src/game/systems/ReputationSystem.ts`）：

- 新增常量 `REPUTATION_RECOVERY_CAP = 50`、`REPUTATION_RECOVERY_PER_DAY = 1`。
- `reputationProcessorFn`：**当天没有新差评**且当前声誉 `< 50` 时，每日 `+1`；达到 50 即停（避免自动涨满）。当天有新差评时只结算差评扣分。
- 看板健康分警告区补充提示行「当天没有新差评时，声誉每天自动回暖 1 分（最高回到 50）」。

**回归**：新增 `src/game/systems/ReputationSystem.test.ts`（3 项）：低于 50 每天 +1、50/70 不变、有当天差评时 30→27（不回暖）。

### 1.2 账本保留期 3 天 → 30 天（长期流水）

**问题**：R18 的财务流水只能回看近 3 天（`LEDGER_KEEP_DAYS = 3`，400 条封顶），一周前的采购/回款都看不到。

**实现**：

- `src/game/engine/cash.ts`：`LEDGER_KEEP_DAYS` 提为 **30**（导出），`LEDGER_MAX_ENTRIES` 400 → **800** 防存档膨胀。
- `FinancePanel`：流水区改「最近 30 笔，账本保留近 `{LEDGER_KEEP_DAYS}` 天」（文案由常量生成，不再手写数字）。
- 未改 `addCash` 记账语义/恒等式；`cashTotal` 仍做全周期对账，保留期只影响可回看流水。

**回归**：`ledger.identity.test.ts` 追加「30 天内流水保留、超窗旧条目裁掉」；`FinancePanel.test.tsx` 流水用例继续通过。

### 1.3 营销活动可中途停止（并澄清「对单量不敏感」）

- **核查结论**：R17 记录的「营销对订单数不敏感」**不是缺陷**——`makeCampaignOrder` 的设计就是「每天 1 单，每 $100 投放该单件数 +1」（`getCampaignEstimation` 与实际共用同一口径，R18/R17 测试已锁 3 单/9 件），面板也写明「广告每天 1 单，投放额每增加 $100 该订单多 1 件」。此前 README 把它挂成「待复查」属于误标，本轮在报告中关闭。
- **补的缺口**：活动一旦启动无法叫停（尤其 SEO 每月自动续费）。新增：
  - `MarketingSystem.cancelCampaign(state, campaignId)`：从 `campaigns` 移除进行中活动，**已投费用不退**，失败/已结束返回错误。
  - `gameStore.cancelCampaign(id)`：phase 守卫 + 返回 `已停止活动：已投费用不退，明日起不再产生订单/扣费`。
  - `MarketingPanel`：进行中活动右侧加「停止」按钮，点击后 toast 提示。
- **回归**：`MarketingSystem.test.ts` 2 项（停止后次日无投放订单、不退款；不存在/已结束报错）；`MarketingPanel.test.tsx` 1 项（点「停止」后列表清空并显示提示）。

### 1.4 不采纳：把「通关」绑定 12 步主线 UI

- 核查 `FlowMap`：主线进度本来就由 `workflowFlags` 等**真实动作**自动推导，点「继续主线」只是打开当前步骤对应面板；并不存在"必须再点一次才推进"的问题。
- 若把 `workflowFlags` 也加进胜利判定，无头模拟（不点 UI）会全部判负，标定体系失真且会把"教玩家点面板"变成硬门槛。故维持「目标达标 + 核心剧情节点无必出未结算」的通关口径，R18 已实现的核心剧情收束（11 节点/局）继续承担故事线闭环。

## 二、验证

| 项 | 结果 |
|---|---|
| `npm run typecheck` | 通过 |
| `npm run lint` | 0 警告 |
| `npm test` | **51 文件 / 374 项通过**（+7：声誉 3、账本窗口 1、营销取消 2、面板停止 1） |
| `npm run test:sim` | **17 项通过** |
| `npm run build` | 通过（`index-DGSIhKku.js` 472.47 kB gzip 156.17） |
| `npm run balance:doc` | 无额外 diff |
| 标定矩阵 | passive `easy 100%@D48 / normal 100%@D171 / hard 0%`；active `100%@D47 / 100%@D80 / 100%@D138`；aggressive `100%@D44 / 100%@D75 / 100%@D134` |

与 R18 对比：声誉回暖让 passive/hard 的失败局声誉回升（13/17/46），但 hard 仍 0%（营收/订单门槛卡住）；passive/normal 维持 100%（D167→D171，噪声区间）。

## 三、四轮打磨汇总（R16 → R19）

| 轮次 | 主题 | 关键结果 |
|---|---|---|
| R16 | 故事线闭环 + 剧情落地 + 前期节奏量化 | 11 节点/局、故事选项全生效；Day2–16 无空窗 |
| R17 | Day1–66 深度试玩 | 事件 15 处「说了没做/双扣」修复；4 条改进建议 |
| R18 | 建议落地（不改大流程部分） | 升级本等级周期门槛+解锁清单、净资产/负债常显、贷款到期提醒、财务流水、2 个事件取舍、关闭落盘 |
| R19 | 剩余建议 | 声誉每日回暖通道、账本 30 天、营销可停止（并关闭误标的「单量不敏感」） |

对照收尾标准：**无明显问题**（单测 374 / 模拟 17 全绿、lint 0、build 通过）；**好玩、简单易上手、有教学意义**（单位经济卡、14 步流程、解锁反馈、账目透明、负债/到期提醒）；**故事线完整并融入游戏**（11 节点强制推进 + 选择真实影响经营 + 终局评价与剧情回顾）。

## 四、改动文件清单（R19）

- `src/game/systems/ReputationSystem.ts`、`src/game/engine/cash.ts`、`src/game/systems/MarketingSystem.ts`、`src/stores/gameStore.ts`
- `src/components/panels/FinancePanel.tsx`、`src/components/panels/MarketingPanel.tsx`、`src/components/panels/DashboardPanel.tsx`
- 测试：新增 `src/game/systems/ReputationSystem.test.ts`；更新 `MarketingSystem.test.ts`、`MarketingPanel.test.tsx`、`ledger.identity.test.ts`
- 文档：本报告、`docs/playtest/README.md`、`docs/README.md`、`README.md`
