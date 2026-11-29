# P0 教学骨架 · 实施与验收记录

> **状态**：已完成（工程验收）｜**最后核对**：2026-11-29｜**未完成出口**：5 人真人可用性测试；自动测试通过不能替代该验收。

- **日期**：2026-11-07
- **依据**：[改进方案 v2（四视角）](Improvement_Plan_v2_2026-11-06.md) §4 P0、附录 A–D
- **对照评测**：[复评报告](../analysis/TokShop_Review_2026-11-06.md)
- **范围**：P0-1 ~ P0-5 全部；**未做** P1 及以后（见 §6）

---

## 0. 一句话

把"教学"从文案变成**产品结构**：流程地图（我在哪一步）、单位经济卡（这单赚不赚）、归因报告（为什么输），
并用闸门（typecheck / lint / test / build）把这三件事锁进 CI。

**P0 出口是 `npm run verify` 全绿 + 5 人可用性测试**；前半段已达成，后半段是人工活（§5 给了脚本）。

---

## 1. 交付清单

| ID | 交付 | 主要代码 | 玩家看到的位置 |
|---|---|---|---|
| P0-1 | 流程地图 14 步 | `src/game/systems/FlowMap.ts`、`src/components/panels/FlowMapPanel.tsx` | 看板顶部入口卡 / 底部导航「流程」/ HUD「第 N 步」提示条 |
| P0-2 | 单位经济卡 | `src/game/systems/UnitEconomics.ts`、`src/components/panels/UnitEconomicsPanel.tsx` | 底部导航「算账」/ 流程第 6 步 |
| P0-3 | 失败归因报告 | `src/game/systems/EndReport.ts`、`src/components/panels/EndReportPanel.tsx`、`StageReport.tsx` | 导航「复盘」入口（HUD 全完成后）/ 游戏结束页顶部 |
| P0-4 | 真实参数对照 + 免责 | `src/game/data/realBenchmarks.ts`、`benchmarkFlags.ts`、`sandboxDisclaimer.ts`、`panels/BenchmarkPanel.tsx` | 首启声明弹窗 / 看板「游戏值 vs 真实区间」/ 市场概况卡内联 ⚠️ 标记 |
| P0-5 | 闸门与内容契约 | `src/game/stateFactory.ts`、`src/game/engine/EffectBus.ts`、`src/game/data/storyNodes.ts`、`vitest*.config.ts`、`.github/workflows/verify.yml` | —（工程侧） |

---

## 2. 每个包的实现要点

### P0-1 流程地图（14 步）

- **状态派生**：`deriveFlow(state)` 是纯函数，14 步的完成判定全部来自
  `certificates / inventory / orders / tax / reviews / player.totalRevenue / storyFlags`，
  没有任何"已读"字段（附录 A 的硬要求）。
- **四个教学要素 + 游戏值**：每步都有 `why / realDays / realCost / pitfall / gameValue`，
  真实耗时与花费是教学文案，与游戏数值分开呈现。
- **站点差异**：税务步骤按 `TAX_RULES[region].rate` 判断是否适用（SEA 显示"本站点不适用"而不是假装完成）。
- **产品合规**：按"站点 × 在售商品类目"派生要求（UK 电子/玩具 → CE；US 电子 → FCC，美妆/食品 → FDA）。
- **单一事实源**：HUD 的"下一步"提示条不再自己写启发式，改为调用 `deriveFlow`，
  玩家在看板和流程地图里看到的永远是同一步。
- **首次进入**：新手引导 → 沙盘声明 → 自动打开一次流程地图（`localStorage: tokshop.flowIntroSeen` 记住，之后只从看板/导航进），
  三个浮层严格串行，不会同时糊在屏幕上。
- **埋点**：`flow_map_open` / `flow_step_view`（含 `stepId / day / durationMs`）。

### P0-2 单位经济卡

- **两个保本价**（关键设计决定）：
  - `breakEvenPrice`：**结算口径**（采购 + 尾程 / 1 − 佣金 − 退货），与财务流水同口径；
  - `realBreakEvenPrice`：**含 ≈ 头程与支付费**，比结算口径更高，是现实里的底线。
  - 这样既满足"与真实结算误差 < 10%"，又不会让玩家高估利润（卡面毛利用保守口径）。
- **毛利拆解 6 行**：采购 / 头程≈ / 平台佣金 / 支付通道费≈ / 尾程运费 / 退货摊销，≈ 项明确标注。
- **试算器**：拖售价实时联动毛利、保本价、日平衡单量；可直接"按试算价上架"（写回 `sellingPrice`）。
- **埋点**：`unit_econ_open` / `unit_econ_price_change`。

### P0-3 失败归因报告

- **8 条数据触发规则**（附录 C 全覆盖）：现金流断裂、目标未达成、超时取消、罚款偏高、
  差评率异常、稽查风险、低于保本价、库存积压。
- 每条输出 **现象 → 直接原因 → 根本原因 → 2 条建议 + 数字证据**；
  证据全部现算（例如"待回款 $500（2 单）""差评 2 / 评价 5"），不允许写死文案。
- 一条规则都不触发时明确说"没有触发问题规则"，不硬编失败故事。
- 结算页（`StageReport`）把归因放在最上面，原画像/墓志铭降为情绪层，保留。
- **第 14 步「复盘」的完成判定**就是"打开过归因报告"，落在 `storyFlags.end_report_viewed`（复用字段，旧存档免迁移）。
- **埋点**：`end_report_view`（含 `reason / durationMs / clickedNext`，对应"停留 > 15s 或点建议"的验收口径）。

### P0-4 真实参数对照

- 17 组关键参数，四类（平台规则 / 成本结构 / 资质合规 / 资金汇率），
  每条给 **游戏值 / 行业区间 / 是否简化 / 差异说明**；其中 13 组标为"⚠️ 已简化"。
- **首启一次性声明**："这是沙盘，不是报价单"，可跳过、只弹一次（`localStorage: tokshop.sandboxDisclaimerSeen`），
  且等新手引导关闭后再弹，避免两个弹窗打架。
- **内联标记**：市场概况卡的回款周期/佣金/退货率旁直接挂 ⚠️/✓ 标记，点开进对照表。
- **性能取舍**：首屏只加载"是否简化"的轻量标记（`benchmarkFlags.ts`），
  完整区间文案放在按需加载的 `BenchmarkPanel` 里；两份数据一致性由测试守住。

### P0-5 闸门与内容契约

| 问题（复评报告 §2） | 处理 |
|---|---|
| typecheck 6 错 | 全修；`tsc --noEmit` 0 错 |
| lint 1 error + 13 warning | 0 error；warning 从 13 降到 2（均为既有 a11y/fast-refresh 提示） |
| `storyNodes` 用 `as never[]` 强转 | 效果类型改为 `GameCommand[]`，**20 个节点全部原样通过**；新增契约测试逐个 apply 一遍 |
| `CashKind` 动态字符串 `reply_cost_*` | 新增固定科目 `customerService`，并入账本聚合与报表；回归测试锁死 |
| `testFixtures` / `pickGameState` 漏字段 | 补齐；`createTestState` 显式写出可选字段，避免 zustand 浅合并污染 |
| 开局状态两处维护（store / sim 测试） | 抽出 `src/game/stateFactory.ts` 作为唯一实现，两边都从它取 |
| 测试 55–67 秒 | 单测 8s（`npm test`）、模拟 13s（`npm run test:sim`）；默认环境改为 `node`，需要 DOM 的用 `@vitest-environment jsdom` 声明 |
| sim 测试拖慢 CI | `verify.yml` 拆出独立 `sim` job，与主 job 并行 |

---

## 3. 验收证据（可复现）

```powershell
npm.cmd run verify          # typecheck → lint → test → build  全绿（约 24s）
npm.cmd run test:sim        # 三策略标定矩阵 + 完整试玩（约 11–13s）
```

| 验收项（来自方案） | 证据 |
|---|---|
| 14 步判定全部可从 state 派生 | `src/game/__tests__/flowMap.test.ts`（12 例，含"售价填 0 不算定价""SEA 不需要 VAT"） |
| 流程地图面板可用 | `src/components/__tests__/FlowMap.test.tsx`（6 例） |
| 玩家能答出"这单赚多少" | `src/game/__tests__/unitEconomics.test.ts`（11 例） |
| 保本价与真实结算误差 < 10% | 同上："结算口径保本价与真实结算误差 < 10%" |
| 每条归因可由数据反推 | `src/game/__tests__/endReport.test.ts`（10 例，含"数据健康时不硬编文案"） |
| 参数对照 100% 有游戏值/区间 | `src/game/__tests__/benchmarks.test.ts`（5 例） |
| 内容层写错类型编译期就能发现 | `src/game/__tests__/contentContract.test.ts` + `storyNodes.ts` 的 `GameCommand[]` |
| 账本科目封闭 | `contentContract.test.ts`："券成本记入 customerService 且能被报表聚合" |

---

## 4. 埋点（本地，不上第三方）

`src/utils/telemetry.ts`，落 `localStorage`（键 `tokshop.telemetry`，滚动保留 400 条）。

| 事件 | 字段 | 对应验收 |
|---|---|---|
| `flow_map_open` | done, total | 流程图完成率 |
| `flow_step_view` | stepId, day, durationMs | 每步停留时长（找"卡在第几步"） |
| `unit_econ_open` | skuId | 单位经济卡打开率 ≥ 60% |
| `unit_econ_price_change` | skuId, from, to | 玩家平均调价次数 |
| `end_report_view` | reason, durationMs, clickedNext | 阅读率（>15s 或点建议）≥ 50% |
| `quiz_answer` | questionId, correct, day | P1-5 预留 |

读取：`readTelemetry()`；导出：`exportTelemetryJson()`（可直接贴进反馈）。

---

## 5. 人工验收脚本（附录 D 的落地版）

| 任务 | 怎么跑 | 通过标准 | 不通过时改什么 |
|---|---|---|---|
| T1 不看攻略走完前 6 步 | 新开局（normal/UK），只允许看游戏内 UI | ≥4/5 人独立完成 | 改流程地图信息密度（先改"下一步该做"卡） |
| T2 回答"这单赚多少" | 让他用「算账」面板估算一个 SKU 的毛利 | 误差中位数 ≤ 15% | 改卡面公式透明度（先补"≈ 项"说明） |
| T3 说出上一局为什么输 | 玩到破产/到期，合上结算页后口述 | ≥3/5 能说出"直接原因 + 根本原因" | 改归因触发阈值与文案 |
| T4 说出"下一步该做什么" | 任意时刻提问，10 秒内回答 | ≥4/5 能指向流程地图或 HUD 提示 | 改 HUD 提示条文案 |

观察记录建议直接用 `exportTelemetryJson()` + 口述笔记，不必上第三方工具。

---

## 6. 已知缺口 / 未做（P1 范围）

1. **定价需求弹性未做**（P1-1）：涨价仍然不影响单量。复评报告 §4.1 的"教错"仍未消除——
   现在的缓解是：单位经济卡会把"售价低于保本价"直接标红，并在归因报告里单独列一条。
2. **成本补全未做**（P1-2）：头程与支付通道费只在卡面按系数估算（标 ≈），**结算里仍未扣**。
   因此卡面毛利（保守）与财务毛利（结算）会差一个 ≈ 项之和，UI 已显式说明差额。
3. **办证时长/费用仍偏乐观**（P1-3）：只在流程地图里用"真实耗时"对照提示，数值未改。
4. **资金链未做**（P1-4）：汇损、保证金、押款仍缺；归因报告已能识别"回款周期 > 周转"这一类死因。
5. **教学检验未做**（P1-5）：`quiz_answer` 埋点已预留，小测与"我的开店清单"导出未实现。
6. **首屏包体 410 KB（gzip 134 KB）**：新教学面板已按需加载，但流程/对照文案仍让包体涨了约 32 KB。
   P2-4 的「首屏 ≤ 320 KB」目标未变，需要在 P2 阶段对既有 19 个面板统一做按需加载。
7. **真人测试未跑**：§5 的脚本已就绪，需要 5 名真实用户（本记录只覆盖工程与逻辑验收）。
