# 试玩报告索引

> 本目录只保留**当前有效**的试玩报告；历史轮次已移到 [`../archive/playtest/`](../archive/playtest/)。
> 全部报告都是 **AI 自评**（Qoder AI Agent 执行 + 自评），**没有真人样本**——结论只能当"回归清单"，不能当"用户研究"。

## 当前有效

| 报告 | 日期 | 配置 | 天数 | 一句话 |
|---|---|---|---|---|
| [Round 11 深度试玩](PLAYTEST_ROUND11_DEEP_2026-11-18.md) | 2026-11-18 | 标准 / US / 创业者（Lv.2, $10k） | 62 | 系统级诊断：核心循环、现金流、事件、库存、员工、评价 |
| [Round 12 修复验收](PLAYTEST_ROUND12_DEEP_2026-11-28.md) | 2026-11-28 | 同上 | 93 | 验收 R11 的修复；剩余问题见下文 |

**R12 的结论**：R11 的主要问题基本修复，"修复验收通过"；但仍有四条结构性问题——

1. 通知被"发货成功"淹没（50 条里 36 条），重要警告被挤掉；
2. US 前期约 20 天现金空窗（开局无收入但持续支出）；
3. 客服吞吐 < 评价流入，差评积压；
4. 批量回款平台期（账期集中到账导致节奏顿挫）。

另有跨 5–6 轮反复出现、始终未解决的：**前期无事可做 / 升级节奏（前期太慢、后期太密）**、**健康分归零"直接关店"与实现不符**、**结束报告不按结果分级**。

## 历史轮次（已归档）

| 轮次 | 日期 | 配置 | 备注 |
|---|---|---|---|
| [Round 3](../archive/playtest/PLAYTEST_ROUND3_2026-11-06.md) | 11-06 | 轻松 / SEA | UI 重构验证 |
| [Round 4](../archive/playtest/PLAYTEST_ROUND4_PACING_2026-11-06.md) | 11-06 | 轻松 / SEA | 节奏诊断（等待过长） |
| [Round 5](../archive/playtest/PLAYTEST_ROUND5_2026-11-08.md) | 11-08 | 标准 / UK / 大学生 | 32 天破产 |
| [Round 6](../archive/playtest/PLAYTEST_ROUND6_EASY_2026-11-08.md) | 11-08 | 轻松 / SEA | 62 天，修正 R5 结论 |
| [Round 7](../archive/playtest/PLAYTEST_ROUND7_FIX_VERIFY_2026-11-08.md) | 11-08 | 标准 / UK | 修复验证，56 天 |
| [Round 8（汇总）](../archive/playtest/PLAYTEST_ROUND8_SUMMARY_2026-11-08.md) | 11-08 | — | **不是独立试玩**，是 R4–R7 的汇总 |
| [Round 9](../archive/playtest/PLAYTEST_ROUND9_UI_VERIFY_2026-11-08.md) | 11-08 | 轻松 / SEA | 渐进暴露 + Day1–31 经济 |
| [Round 10](../archive/playtest/PLAYTEST_ROUND10_UPGRADE_VERIFY_2026-11-09.md) | 11-09 | 轻松 / SEA | 升级提示与灰按钮 |
| [Round 1–2（初版）](../archive/playtest/PLAYTEST_REPORT_2026-11-06.md) | 11-06 | 轻松 / SEA | 首次全流程 + 深评 |
| [DEEP 深评](../archive/playtest/DEEP_PLAYTEST_REPORT_2026-11-06.md) | 11-06 | 轻松 / SEA | 面板过载、反馈缺失 |
| [v2.0.0 评测](../archive/playtest/PLAYTEST_REPORT.md) | 2026-08 | 标准 / UK | 旧版基线 |
| [可玩性报告](../archive/playtest/PLAYABILITY_REPORT_2026-08-17.md) | 2026-08-17 | — | "能通关 ≠ 想玩"的早期结论 |

## 读这些报告时的三个坑

1. **配置不可直比**：R5/R7 是标准/UK/大学生 $3,500，R11/R12 是标准/US/创业者 $10,000；天数与净资产不能横比。
2. **同一结论在不同轮次可能相反**：例如 R11 记净资产 ~$52k"已超目标"，R12 自认口径错误改为 $16,608.67（不含应收），R11 的"已达标"结论随之作废。
3. **有"虚拟轮次"**：R8 是汇总被编了号，R9 还拿它当基准；引用时先确认原始数据出自哪一轮。

## 新增试玩报告的约定

- 命名：`PLAYTEST_ROUND<N>_<主题>_<YYYY-MM-DD>.md`；汇总类加 `SUMMARY` 且**不占用轮次号**。
- 开头必须写清：配置（身份/难度/区域/起始资金）、天数、试玩方式（AI 自评 / 真人）、是否可与其他轮次对比。
- 结论只写"本轮验证了什么、还差什么"，不复述规则。
