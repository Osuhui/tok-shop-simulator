# Round 23：第 3 幕收束节奏拉开

- 日期：2026-12-27
- 起点：`51b4362`（Round 22）
- 触发：R21/R22 两次试玩都观察到第 3 幕 4 个节点（终局抉择 → 终极订单 → 旺季决战 → 经营回顾 → 终局结算）在最后几天连播：快局 D76–D80、慢局贴着死线 D162–D181
- 结论：给收束节点之间加最小间隔（隔一天），并补回归

## 改动

- `src/game/engine/StoryDirector.ts`：
  - 新增 `CLOSING_MIN_GAP_DAYS = 2` 与 `isClosingBeatSpaced()`：`act3_last_order`、`act3_season` 两个收束节点必须距离上一个剧情节点至少 2 天（即中间空出一天）。
  - **只在目标日 35%~60% 的「中后期提前达标」窗口生效**：超早期速通不拖节奏（同时避免改动标定前段 RNG 序列），超过 60% 不再插空档，避免把临近死线的慢热玩家挤出通关窗口。实测第一版无窗口限制时 passive/normal 从 75% 掉到 50%；加上窗口后恢复 75%@D171。
  - `pickStoryNode` 在返回 `findRequiredStoryNode` 前检查间隔；间隔未到时返回 `null`；新增 `isWaitingForClosingBeat()`，store 与模拟器在「等间隔」的日子不再叠加随机/链事件，避免节奏调整变成额外扣血。
  - `hasPendingStoryBeat` 仍为 `true`，因此通关判定会继续等它，不会绕过必出剧情提前结算。
  - 终局节点（`end_echo` / `end_newgame_plus`）不设间隔。
- `src/game/engine/StoryDirector.test.ts`：
  - 更新第 3 幕顺序用例：终局抉择后次日不再立刻弹「终极订单」，隔一天后触发；旺季节点同理。
  - 更新提前达标用例：在间隔空档断言 `pickStoryNode` 为 `null`（但必出剧情仍待完成），随后按顺序补齐。

## 效果

- 快局第 3 幕由「D76→D77→D78→D79→D80」变为隔天推进（约 D76→D78→D80→D81→D82），不再五天连播。
- 慢局仍是终局抉择 D162、终极订单约 D164、旺季按进度阈值触发；终局回顾/结算不额外延迟，不改变死线判定。

## 验证

- `npm test`：51 文件 / 381 项通过
- `npm run lint`、`npm run typecheck`：通过
- `npm run test:sim`：**17 项通过**；标定矩阵 `passive 100%@D48 | 75%@D171 | 0%`、`active 100%@D46 | 100%@D86 | 100%@D122`、`aggressive 100%@D44 | 100%@D76 | 100%@D134`；passive/hard 0%
