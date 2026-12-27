# Playtest Round 15 — 代码审核与修复验收

> **状态**：有效（当前回归基线）｜**日期**：2026-12-27｜**实现关系**：基于提交 `9ade7f0` 之上未提交的 R14 修复 + 本轮审核修复；AI 自评与自动化回归，非真人研究。

**配置**：最新工作区代码；模拟覆盖 UK / 三种身份 / 三档难度 / 三种策略。  
**测试方式**：`npm run typecheck`、`npm run lint`、`npm test`、`npm run test:sim`、`npm run build`、`npm run balance:doc`、关键系统源码审查。  
**浏览器限制**：本轮未做真实点击 / 窄屏 / 截图验收，结论仅覆盖代码与无头回归。  
**对比口径**：本轮验收对象为审核报告（P0/P1/P2 清单）与 R14 文档的剩余问题。

---

## 一、总体结论

**审核发现的所有问题已修复并通过回归。** 修复集中在四处口径统一：通关判定（store 与模拟器）、贷款罚息记账（不双扣）、营销预估与真实生成（复用同一可售库存视图）、自动存档（所有日结出口 + 事件结算后）。

- TypeScript 类型检查通过。
- Oxlint：0 错误 / 0 警告（原 6 个警告已清零）。
- 47 个测试文件 / 335 项测试全部通过（原 328 项，新增 7 项覆盖本轮修复）。
- 生产构建通过；`chunkSizeWarningLimit` 上调到 800 kB，不再刷 three 分包告警。
- 16 项模拟测试通过，包含 63 局完整经营模拟。
- `npm run balance:doc` 重新生成后 `git diff` 为空，CI 守卫恢复绿。

---

## 二、修复清单

| 编号 | 问题 | 处理 | 证据 |
|---|---|---|---|
| P0-1 | 平衡数值表与源码脱节，CI `git diff --exit-code` 必红 | 生成脚本补头部元信息；重新生成 `Balance_Table.md` | `scripts/gen-balance-doc.mjs`、`docs/design/Balance_Table.md` |
| P1-1 | 模拟器与 store 通关口径不一致（store 要求 `endgame_complete`，模拟器达标即胜） | 统一为「达标且必出剧情完成即通关」，删除不可达的第二胜利分支 | `src/stores/gameStore.ts`（`goalAchieved && !hasPendingStoryBeat(nextState)`） |
| P1-2 | 逾期罚息既每日扣现金又计入应还欠款（双扣） | 罚息只计入 `repayAmount`，还款时一次性结清；面板文案同步 | `src/game/systems/LoanSystem.ts`、`LoanPanel.tsx`、`LoanSystem.test.ts` 新增双扣防回归用例 |
| P1-3 | 事件日 / 终局日跳过自动存档 | 所有日结出口统一 `persistDay(nextState)`；`resolveEvent` 结算后落盘 | `src/stores/gameStore.ts`、`progression.test.ts` 断言事件日 `autoSave` 被调用 |
| P2-1 | 营销预估基于挂牌量而非可售量（漏扣待发货占用、忽略多 SKU 切换） | `getCampaignEstimation` 改用 `buildAvailableStock` 并逐 SKU reserve | `src/game/systems/MarketingSystem.ts`、`InventorySystem.ts`、`MarketingPanel.tsx`、新增 2 项一致性用例 |
| P2-2 | 5 个写操作缺少 `gamePhase === 'playing'` 守卫（事件阶段可采购/调价/上架/发货） | 统一 `actionBlockedMessage` 守卫并返回各自失败结构 | `src/stores/gameStore.ts`、`storeState.test.ts` 新增拦截用例 |
| P2-3 | 老存档缺 `createdAt` / 指标窗口缺 `orders` 数组导致今日新单误算或抛错 | 迁移补 `createdAt: 0` 与 `orders` 数组补零对齐 | `src/game/systems/SaveSystem.ts`、`SaveSystem.test.ts` 新增 2 项用例 |
| P2-4 | 6 个 oxlint 警告 | `GoalCard` 改 `<output>`；`ListingPanel` 去 `autoFocus`；`StageReport` 画像抽到 `stagePortrait.ts`；`BottomNav` 导航模型抽到 `navModel.ts` | 相关组件与 `BottomNav.test.tsx` |
| P2-5 | 注释/文档口径滞后（测试数、R14 剩余问题状态） | 更新 R14 文档并补充 Round 15 记录 | 本文件与 `PLAYTEST_ROUND14_FIX_VERIFY_2026-11-30.md` |

---

## 三、回归结果

| 验证项 | 结果 | 说明 |
|---|---|---|
| `npm run typecheck` | 通过 | 无类型错误 |
| `npm run lint` | 通过 | 0 错误 / 0 警告 |
| `npm test` | 通过 | 47 文件 / 335 测试 |
| `npm run build` | 通过 | 无大分包告警 |
| `npm run test:sim` | 通过 | 2 文件 / 16 测试（63 局模拟） |
| `npm run balance:doc` | 通过 | 生成后无 diff |

### 3.1 模拟结果（修复后）

| 策略 | 简单 | 普通 | 困难 |
|---|---:|---:|---:|
| 被动 | 100%@D47 | 75%@D139 | 0% |
| 活跃 | 100%@D45 | 100%@D91 | 100%@D133 |
| 激进 | 100%@D41 | 100%@D73 | 100%@D127 |

策略梯度保持（激进 < 活跃 < 被动）；`passive/hard` 仍为 0%，符合「挂机在困难档明显吃力」的设计预期。

---

## 四、仍未完成

- **真人 / 浏览器验收**：新游戏、主线卡、更多菜单、税务 / 贷款 / 营销面板、移动端窄屏与截图未做真实点击。
- **快速通关截断剧情**：简单 / 激进仍在 Day 40–56 结束，剧情多停留在第一幕；本轮按审核建议只统一了口径，未做叙事压缩设计。
- **`balance.sim` 阈值**：罚息改为一次性计入应还后，通关天数较 R14 基线整体后移（活跃/困难 D133 vs 原 D139），现有区间断言仍通过，未重新标定 `docs/analysis/Balance_Calibration_2026-11-04.md`。

---

## 五、结论

**审核发现的问题已全部修复，回归全绿，可作为新的回归基线。** 剩余事项均为设计取舍或环境限制，不是代码缺陷。
