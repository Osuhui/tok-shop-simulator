# Round 22：学生 / 东南亚整局试玩与终局重开修复

- 日期：2026-12-27
- 起点：`dfef318`（Round 21）
- 方式：用另一身份/地区（大学生创业 · 东南亚 · 标准）完整跑一局（Day 1→182），重点看分支剧情、终局收束与结算后重开
- 结论：分支与终局剧情都正常触发；发现并修复「终局结算点重新开始不生效」「结算页新一局丢配置」两个「说了没做」

## 一、这局怎么走完的（大学生 / 东南亚 / 标准）

- 日常动作用真实 store action（采购、发货、上架、达人、投流、升级、还贷），所有事件/剧情用真实弹窗按钮点击（含无法点中时的 store 兜底）。
- 关键剧情时间线：

| Day | 节点 | 选择 |
| --- | --- | --- |
| 2 | `open_student` 校园创业 | 拉同学入伙（+$800，利润分 10%） |
| 3 | `act1_first_crisis` 第一次危机 | 认罚止损 |
| 45 | `sup_short_ship` 供应短缺 | 换供应商 |
| 46 | `buy_defect` 差评危机 | 换货 |
| 54 | `inner_pressure` 内在压力 | 暂停 7 天投放/达人 |
| 106 | `act2_fork` 发展路线 | 扩张 |
| 162 | `act3_choice` 终局抉择 | 保持独立 |
| 163 | `act3_last_order` 终极订单 | 接单（80%） |
| 166 | `act3_season` 旺季决战 | 备货冲刺（−$1,000 / 流量 ×1.5 7 天） |
| 180 | `end_echo` 经营回顾 | 查看回顾 |
| 181 | `end_newgame_plus` 终局结算 | 完成结算 |
| 182 | 结算 | **deadline 失败**：D · 差距较大；Lv.9 / 净资产 $12,231；差评率 39%；核心原因「近 7 天日均亏损 $53」 |

- 分支覆盖：学生开场（合伙人契约 +10% 分成）、`inner_pressure` 暂停、`act3_choice` 保持独立、`act3_season` 备货冲刺、deadline 失败报告，均正常无报错。
- 结算页转折点显示人话：「第 3 天 · 第一次危机：认罚止损」「第 106 天 · 发展路线：扩张路线」「第 162 天 · 终局抉择：保持独立」——R21 的标签修复生效。

## 二、本轮发现并修复的问题

### 1. 终局结算选「重新开始」没有生效（说了没做）

- 现象：`end_newgame_plus` 的 `restart` 选项只写 `endgame_complete` flag，玩家点了仍停在原局走结算，和文案「重新开始」不符。
- 修复：
  - `src/stores/gameStore.ts` `resolveEvent`：识别 `end_newgame_plus` + `restart`，立即以本局身份/难度/地区调用 `initNewGame(...)` 开新一局（`gamePhase` 回到 `playing`、`activeEvent` 清空、`endReason` 清空）。
  - `src/game/data/storyNodes.ts`：选项文案改「按当前配置重新开始」，描述改为「查看终局报告，或按当前身份/难度/地区直接再来一局」，让承诺与行为一致。
  - `storyChoiceLabels.ts` 同步标签。
  - 新增回归：`progression.test.ts` 用 `student/SEA` 触发 `end_newgame_plus` 选 `restart`，断言回到 Day 1、同身份/难度/地区、无 `endReason`。
  - 浏览器实测：真实点击弹窗「按当前配置重新开始」→ 回到 Day 1 / Lv.1 / $3,500 / 学生/标准/东南亚，并显示「大学生创业」开场。

### 2. 结算页「新一局」静默变回默认配置

- 现象：`App.tsx` 的 `onRestart` 调 `initNewGame()` 不传参数，学生/东南亚玩家点「新一局」会被丢回默认的创业者/UK/标准。
- 修复：`App.tsx` 的 `onRestart` 读取当前局的 `identityId / difficultyId / currentRegion` 传给 `initNewGame`。

## 三、观察（未改，供后续考虑）

1. **学生 / 东南亚标准局明显更吃力**：到 D182 只有 Lv.9 / 净资产 $12,231（目标 $35,000），差评率 39% 长期把声誉压到 1–30；学生开局 $3.5k + 10% 分成与东南亚客单价较低叠加。可作为下一轮跨地区/身份标定的重点（当前无头标定只覆盖 UK/创业者）。
2. **第 3 幕节奏仍然两极**：快局仍可能 D76–D80 五天内连播 4 个节点；慢局则是 D162/163/166/180/181 贴着死线。是否把终局幕节点按进度分散（例如限定相邻节点至少隔 3–5 天），待下一轮决定。
3. 学生线 `evt_stu_classmate_partner` 里「自己来，不分股份」反复出现时没有变化，重复感偏强（可选做一次性/递减）。

## 四、回归与产物

- `npm test`：**51 文件 / 381 项通过**（新增 1 项终局重开回归）
- `npm run lint`、`npm run typecheck`、`npm run build`：通过（`index-IK45jcMp.js` 475.36 kB）
- `npm run balance:doc`：`✅ docs/design/Balance_Table.md（70 行）`
- `npm run test:sim`：17 项通过（本轮不涉数值改动）
