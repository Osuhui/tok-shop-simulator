# Round 30：产品 / 策划 / 架构三视角复盘后的 P0 优化（存档备份、持久化申请、本地诊断导出）

> **状态**：有效｜**日期**：2026-12-29｜**配置**：P0 推荐新手局（东南亚 · 辞职创业者 · 轻松）｜**验证**：416 项单测 + 18 项模拟 + 浏览器实玩｜**证据限制**：AI 自评与自动模拟，无真人样本

## 背景

三视角复盘（产品 / 游戏策划 / 架构师）结论：

- 纯前端单页对“玩法内容扩展”是友好的，对“运营型/社交型/商业化扩展”才不友好；
- 当前最优先不是继续堆系统，而是补 **存档可靠性、真人验证闭环、中期策略分叉**；
- 本批只做 P0（不破坏既有玩法与难度标定）。

## P0 事项

### P0-1 修复 `relationProgress` 存档遗漏

- 根因：`gameStore.ts` 的 `pickGameState()` 手工维护字段清单，漏了 `relationProgress`；
- 后果：读档后关系系统里程碑进度（供应商/平台已回款单数、买家好评差评组数、家人朋友连续健康天数）归零；
- 修复：`pickGameState` 补 `relationProgress: store.relationProgress ?? {}`，并导出为可测试函数；
- 同时明确 `endReason` 不持久化（读档统一 `gamePhase: 'playing'`）；
- 新增守卫测试：`pickGameState` 不能漏掉初始状态里除 `endReason` 之外的任何字段。

### P0-2 存档导出 / 导入 + 浏览器持久化申请

- `SaveSystem.ts` 新增：
  - `requestPersistentStorage()`：申请 `navigator.storage.persist()`，不支持时静默返回 false；
  - `exportSaveText(slot)`：导出带版本的存档 JSON；
  - `importSaveText(slot, text)`：兼容完整 `SaveData` 和裸 `GameState`，导入前走 `migrateState`，JSON 非法/非存档数据会被拒绝且不破坏已有槽位。
- `SaveLoadPanel.tsx`：每个槽位增加「导出」「导入」按钮；自动存档可导出；导入覆盖目标槽位并有明确提示文案。
- 存档面板顶部写明：纯本机存档清理浏览器数据会丢失，建议定期导出 JSON 备份。
- 新增 `src/utils/download.ts`（Blob 下载 + 时间戳文件名），无法下载时安全返回 false。

### P0-3 本地诊断数据与关键漏斗埋点

- `telemetry.ts` 新增事件：`run_start` / `day_7` / `first_payment` / `game_end` / `save_export` / `save_import`；
- `gameStore.ts`：开局记 `run_start`（身份/难度/区域）；首笔回款记 `first_payment`（每局一次）；Day 7 记 `day_7`；破产/健康归零/通关/超期分别记 `game_end`（带 reason/level/netWorth）；
- `telemetry.ts` 新增 `buildTelemetryReport()`：输出 `{exportedAt, eventCount, counts, events}`；
- `GameScreen` 设置页新增「📋 反馈与诊断 → 导出本地诊断数据」，写出 `tokshop-diagnostics-<时间戳>.json`。

## 验证

- `npm test`：**57 文件 / 416 项通过**（15.62s）。新增 `SaveBackup.test.ts`（7 项）、`telemetry.test.ts`（2 项）。
- `npm run test:sim`：**2 文件 / 18 项通过**（57.60s）；标定维持基线：`passive 100%@D48 | 75%@D171 | 0%`、`active 100%@D46 | 100%@D86 | 100%@D122`、`aggressive 100%@D44 | 100%@D76 | 100%@D134`。
- `typecheck` / `lint` / `build`：全部通过（index 502.29 kB / gzip 167.56 kB）。
- 浏览器实玩（本机 5199，推荐新手局）：
  - 存档面板出现「导出 / 导入」按钮与备份提示；
  - 槽位 1 保存成功 → 导出成功（得到约 13KB JSON）；
  - 通过文件选择把导出的 JSON 导入槽位 2 → 提示「已导入到槽位 2（Day 1）」，槽位 2 出现在列表中；
  - 设置页点「导出本地诊断数据」→ 提示「已导出诊断数据文件」。

## 下一批（P1，未做）

1. 玩法：每个身份一个专属核心规则；每局 3 个有代价的战略选择 + 3–5 天回访反馈；
2. 新手前 7 天单局教学关（选品 → 上架 → 首单 → 发货 → 回款 → 读懂第一笔利润）；
3. 每日摘要与异常高亮（今天赚/亏在哪、断货/超时/贷款到期）；
4. 工程：`gameStore` 渐进拆分、WebGL 不可用 fallback、移动端热区、Playwright 关键路径回归；
5. 产品：组织 5–8 人真人试玩，用导出的诊断数据复盘前 10 分钟流失点。
