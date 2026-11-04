# 文档索引 / Docs Index

> 本项目所有**需求分析、规格、计划、设计文档**统一归档于此。
> **新增文档请归入对应类别,并更新本索引。**

## 分析 Analysis
- [TokShop 项目分析报告](analysis/TokShop_Analysis_Report.html) — 2026-07-20 — 现状评估 / 问题诊断 / 改进方案 / 实施路线图(基于 46 个源文件审查)
- [TokShop 项目分析报告 v2](analysis/TokShop_Analysis_2026-11-03.md) — 2026-11-03 — 架构 / 数据一致性缺陷 / 平衡实测 / 测试与工程化 / 改进路线图(基于 110 个源文件 + 构建与单测实跑)
- [难度标定报告（首轮）](analysis/Balance_Calibration_2026-11-04.md) — 2026-11-04 — 三策略 × 三难度的无头标定矩阵、结构性调整与已知缺口

## 规格 Specs
- [游戏设计文档 GDD](specs/TokShop_Simulator_GDD.html)
- [游戏规格 Game Spec](specs/TokShop_Game_Spec.html)
- [核心数据库 Core Database](specs/TokShop_Core_Database.json)

## 计划 Plans
- [执行计划 Execution Plan](plans/Execution_Plan.md) — 架构优先的 Sprint 路线图(Sprint 0 架构骨架 + S1–S4 内容填充)
- [修复与改进实施计划](plans/Repair_Plan_2026-11-03.md) — 2026-11-03 — 基于 v2 分析的 P0 经济缺陷修复、接口收口与工程化实施包(含 ADR / 验收 / 里程碑)

## 设计 Design
- [全流程内容设计 Content Design](design/Content_Design.md) — 办证(L0 开店 / L1 运营)/ 税务 / 竞争 / 员工等系统细节与故事化落地
- [平衡数值表 Balance Table](design/Balance_Table.md) — **自动生成**，由 `npm run balance:doc` 从 `src/game/data/**` 产出，勿手改

## 试玩 Playtest
- [试玩心得与迭代记录](playtest/PLAYTEST_REPORT.md) — v2.0.0 玩家评测 + 开发侧优化迭代记录（落地进度 / 本会话变更 / 决策复盘）
- [项目复盘 2026-08-14](retrospective/tokshop-retro-2026-08-14.html) — 本会话 5 提交工作复盘 + 项目整体状态

## 目录约定
| 目录 | 用途 |
|---|---|
| `analysis/` | 需求与现状分析 |
| `specs/` | 规格、设计文档、数据库 |
| `plans/` | 执行 / 迭代计划 |
| `design/` | 详细功能设计(内容 / 系统) |
| `playtest/` | 试玩评测与开发侧迭代记录 |
| `retrospective/` | 项目复盘 |
