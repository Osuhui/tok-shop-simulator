# Round 28：P2 关系信任由经营行为累计 / 结局图鉴

> **状态**：有效｜**日期**：2026-12-28｜**配置**：P2 收尾（跨局收集 + 关系线补全）｜**验证**：407 项单测 + 17 项模拟 + 浏览器实玩｜**证据限制**：AI 自评与自动模拟，无真人样本

## 本轮改动

### 1. 关系信任不再只靠剧情选项

- 新增 `RelationshipSystem`（注册在 `storyDirectorProcessor` 之前，读当日结果后更新关系）：`relationProgress` 记里程碑，避免重复计分；只改 `relations / relationProgress / storyFlags / notifications`，不动现金与库存。
- 经营行为口径：
  - **供应商**：每 25 单已回款订单 +1（持续出单 = 持续进货）；
  - **平台**：每 20 单已回款订单 +1；当天有超时取消 −1；
  - **买家**：好评每 20 条 +1，差评每 5 条 −2（差评权重明显更高）；
  - **家人朋友（inner）**：健康分 ≥4 累计每 4 天 +1。
- 修复一个真实故事可达性问题：`inner_support`（内在支持）原本要求 `inner.trust > 30`，但游戏里没有任何途径给 `inner` 加信任（剧情选项也不给），该节点永远不可达；现在长期保持健康经营可在约 Day 124 把 inner 信任推到 31，解锁「内在支持」。
- 任一关系首次越过 30 时发一次 `info` 通知，告知已解锁的对应剧情（如「独家合作」「新规内测」「老客团购」「内在支持」），后续不重复提示。
- `State` 新增可选 `relationProgress`，`stateFactory` / `SaveSystem` 老档迁移 / `testFixtures` 均补齐默认值。

### 2. 结局图鉴（跨局收集）

- 新增 `EndingGallery`：3 身份 × 3 地区 = 9 个结局格，本地 `localStorage` 持久化（`tokshop.endings.v1`），容错损坏数据与存储异常。
- `StageReport` 通关时（`endReason === 'victory'`）自动记录当前身份 × 地区；中途预览、失败不记录。
- `AchievementPanel` 底部新增「🎬 结局图鉴 X/9」：已解锁格显示专属结局文案，未解锁格显示解锁条件（用哪个身份在哪个地区通关）。

## 验证

- `npm test`：**55 文件 / 407 项通过**（新增 `RelationshipSystem.test.ts` 6 项、`EndingGallery.test.ts` 3 项；`StageReport.test.tsx` 补通关记入图鉴断言）。
- `npm run test:sim`：**17 项通过**，标定仍为 `passive 100%@D48 | 75%@D171 | 0%`、`active 100%@D46 | 100%@D86 | 100%@D122`、`aggressive 100%@D44 | 100%@D76 | 100%@D134`（关系行为对三策略矩阵零扰动）。
- `lint` / `typecheck` / `build`：通过。
- 浏览器：开局推进后 `relationProgress` 正常写入（`inner_healthy_days: 1` 等）；成就页显示「结局图鉴 0/9」与 9 条解锁条件；写入 `student_SEA` 后重开面板计数变为 `1 / 9`。

## 已知缺口 / 下一轮

1. 跨区域/跨身份无头标定：SEA/US × 身份 × 难度全组合胜率尚未纳入自动矩阵（当前标定仍仅 UK/创业者）。
2. 3D 场景仍偏装饰，可让场景物体承担信息功能（如库存/待发货可视化）或提供低性能降级。
3. 剧情「每幕目标条」尚未独立展示（目前由区域章节 + 主线章节承担）。
