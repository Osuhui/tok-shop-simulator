# Round 27：P1 故事回访 / 区域章节 / 身份专属结局

> **状态**：有效｜**日期**：2026-12-28｜**配置**：P0 之后进入 P1（叙事与章节化，不改 UK 标定口径）｜**验证**：398 项单测 + 17 项模拟 + 浏览器实玩｜**证据限制**：AI 自评与自动模拟，无真人样本

## 本轮改动

### 1. 剧情选择 3~5 天后「回访」

- 新增 `StoryFollowUpSystem`（注册进 `DAY_PROCESSORS`，在 `storyEffectProcessor` 后）：从 `storyLog` 找到关键选择，在 3~5 天后弹一条 `info` 回访通知。
- 覆盖第一次危机（认罚/弃货/找服务商）、发展路线（扩张/稳健）、终局抉择（融资/独立）、独家合作、临时转单共 9 个选择。
- 回访内容全部现算：规则仍在生效、当期现金净变化、已分给投资人的利润（`investorShare` 流水汇总）、净资产从选择时到现在的变化；**不改任何经济数值**。
- 每次选择只回访一次（`storyFlags['followup_<id>_<选择日>']` 去重）。

### 2. 修复：day processor 写进状态的通知会被当日推进覆盖

- 浏览器复测时发现回访 `storyFlags` 已写入但通知消失：`advanceOneDay` 末尾用 `get().notifications` 覆盖了 `ctx.state.notifications`，所有 processor 内 `appendNotification` 的通知（回访、补贴到账等）都会丢失。
- 已在合并 `nextState` 时把 `ctx.state.notifications` 中未进入 store 的通知补回，再加回归用例「day processor 写入的通知不会被当日推进覆盖」。

### 3. 区域章节化（三个站点 = 三个经营课题）

- 新增 `regionChapters.ts`：`SEA 第一章 · 低价市场的选品与定价` / `UK 第二章 · 合规市场的利润经营` / `US 第三章 · 大市场的现金流与规模`，各带 lesson、3 条经营提示与终局章节结语。
- 开局设置页的地区选项改章节式描述；推荐局卡、自定义选角页与看板 `RegionCard` 都显示当前章节课题与提示。
- 新增 `getGoalForConfig(difficulty, region)`：**UK 保留原数值**（标定不变）；SEA（新手章节）normal `Lv.6 / $18,000`、hard `Lv.8 / $40,000`；US（大市场章节）normal `Lv.8 / $40,000`、hard `Lv.10 / $100,000`；easy 三区维持 `Lv.6 / $12,000`。
- `stateFactory` / `SaveSystem` 老档迁移 / `MainMenu` 预览统一走 `getGoalForConfig`。

### 4. 身份专属结局

- 新增 `endings.ts`：三个身份各有成功线与受挫线，三个地区各有章节成功/受挫落点；终局报告（`StageReport`）在评级卡下显示「🎬 身份结局 × 区域章节」；中途预览不给结局，避免剧透。

## 验证

- `npm test`：**53 文件 / 398 项通过**（新增 `StoryFollowUpSystem.test.ts` 4 项、`regionChapters.test.ts` 6 项、store 通知回归 1 项）。
- `npm run test:sim`：**17 项通过**，标定仍为 `passive 100%@D48 | 75%@D171 | 0%`、`active 100%@D46 | 100%@D86 | 100%@D122`、`aggressive 100%@D44 | 100%@D76 | 100%@D134`。
- `lint` / `typecheck` / `build`：通过。
- 浏览器：推荐局开局页显示「第一章 · 低价市场的选品与定价」与 lesson；自定义切美国+标准显示目标「规模经营：第 180 天前做到 Lv.8、净资产 $40,000」和第三章三条提示；注入 Day 1 危机选择后推进到 Day 5，通知中心出现「回访 · 第一次危机」并在正文读出净资产 `$10000.00 → $10102.60`。

## 已知缺口 / 下一轮（P2）

1. `relation` trust 仍主要来自剧情选项；拟让买家/平台信任由「按时发货、无超时、好评」等经营行为累计，供应商信任由稳定补货累计（需重跑标定）。
2. 跨区域/跨身份无头标定未补：本轮只按章节设定目标，未验证 SEA/US × 身份 × 难度全组合胜率。
3. 结局图鉴/成就页、3D 场景承担信息功能或降级仍未做。
4. 第 3 幕「每幕目标」目前由区域章节 + 主线章节承担，尚未做独立的剧情幕目标条。
