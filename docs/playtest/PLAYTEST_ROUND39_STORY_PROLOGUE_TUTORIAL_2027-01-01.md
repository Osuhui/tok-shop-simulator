# Round 39：故事驱动序章 + 阿哲 6 步引导

状态：已完成  
日期：2027-01-01  
被谁取代：—

## 本轮目标

回应两条玩家反馈：
1. “点进游戏就玩不下去了，没有教程引导”；
2. “太干巴，想要 galgame 那样有一条明确故事线、跟着主人公一起成长”。

采用 **叙事表现层与数值层解耦** 的做法：不动任何经营数值、成功率、标定参数，只新增故事数据、视觉小说表现组件、由真实经营动作派生的引导。

## 实施内容

### 1. 序章视觉小说（首屏）
- 新增 `src/game/data/storyCharacters.ts`：3 位角色小满 / 阿哲 / 兰姐（配色、标签、SVG 立绘映射）。
- 新增 `src/game/data/storyPrologue.ts`：按身份（辞职创业者/外贸老手/学生）生成开场独白 + 旁白 + 阿哲登场 + 3 个选择分支 + 根据选择变化的阿哲回复；标题带区域与难度。
- 新增 `src/components/story/CharacterPortrait.tsx`：纯 SVG 纸片立绘，不引外部素材。
- 新增 `src/components/story/StoryPrologue.tsx`：视觉小说舞台（打字机 18ms、空格/点击继续、跳过序章、选项回复）。
- `GameScreen.tsx` 以序章替代原 `OnboardingModal`/`SandboxDisclaimer` 首启弹窗；用 `uiStore.prologueRunId` 对 `runId` 做到“每局只看一次”，且只在开局前 3 天播（旧存档不强行插播）。

### 2. 阿哲 6 步引导（动作驱动）
- 新增 `src/game/systems/Tutorial.ts`：`deriveTutorial(state)` 从真实数据派生 6 步：
  `price（确认售价）→ order（等第一单）→ ship（发货）→ payment（等回款）→ restock（补货）→ list（上架）`；
  完成条件分别取自 `workflowFlags.pricing_reviewed`、待发订单、`workflowFlags.shipped`、流水 `orderRevenue`、`sourcing_done`、`listing_created`。
- 新增 `TutorialCard.tsx`（看板顶部，原主线卡位置）：进度 6 格、当前标题、阿哲台词、为什么、按钮、步骤路径；6 步完成后变「新手引导完成」。
- 新增 `TutorialInlineTip.tsx`：在算账、选品、上架、物流面板顶部出现对应提示条。
- HUD `NowDoBanner` 增加「阿哲 · 下一步」条：步骤有面板就跳转，排队/回款步骤自动拨快到 8x，让第一次回款不至于干等 30 秒以上。
- 旧 `OnboardingModal` 组件与测试保留，但不再由 `GameScreen` 挂载。

### 3. 主线剧情舞台化
- 新增 `src/components/story/StoryEventView.tsx`：主线剧情节点改为全屏视觉小说舞台（立绘、说话人、旁白、选项、风险提示、忽略选项），随机事件仍保留轻量 `EventDialog`，避免打断日常经营节奏。
- `EventDialog.tsx` 在存在 `storyNode` 时渲染 `StoryEventView`。
- 保留全部原有剧情选择、状态变化与失败后果，只改表现层。

### 4. 文案与细节
- 推荐新手局入口说明改为「算账 → 接单 → 发货 → 回款 → 补货 → 上架」；
- 回款步骤文案明确“通常要等 7 天，途中来新订单先去物流发货”；
- 回款/首单步骤自动切 8x；
- 修复序章可点击文字用 `<p onClick>` 的 a11y 警告（改 `<button type="button">`）。

## 竞品参考

同期完成《叙事驱动经营游戏参考分析（8 款）》：`docs/analysis/Narrative_Game_References_2027-01-01.md`，覆盖 Recettear、Potionomics、Yes, Your Grace、VA-11 Hall-A、火山的女儿、中国式家长、请出示文件、主播女孩重度依赖；核心结论“前 3 分钟回答我是谁/为什么开店/先点哪”“故事落在经营动作上”“角色是持续反馈载体”。

## 验证

| 项目 | 结果 |
|---|---|
| `npm.cmd run typecheck` | 通过 |
| `npm.cmd run lint` | 通过；剩 1 条 a11y warning（`CharacterPortrait.tsx` 用 `<svg role="img">`，oxlint 建议用 `<img>`；不影响运行） |
| `npm.cmd test -- --run` | **71 文件 / 471 项全部通过** |
| `npm.cmd run build` | 通过；新主包 `main-6Nssv0fL-r38.js` |
| `npm.cmd run test:sim` | **2 文件 / 18 项通过（含标定门槛）** |

### 浏览器实玩（`browser_exec`，764×429，推荐新手局 东南亚·辞职创业者·轻松）
1. 主菜单「按推荐配置开局」→ 首屏出现序章/看板；
2. 跳过序章后看板顶部显示「阿哲的提示 1/6 · 把售价定下来」，选品→确认定价→一键上架；
3. 等第一单→去物流「打包发货」→提示变为「等回款到账」；
4. Day 3 自动触发主线「第 1 幕 · 创业起步」视觉小说舞台（阿哲立绘、旁白、三个选项、风险提示可点），选择后回到经营；
5. Day 6 随机事件弹窗选择「保持现有策略」后继续推进；
6. 实测中因连续“跳过一天”未及时处理新订单，健康分降到 3.2——这是正常规则后果，也说明回款等待期间的新订单仍需玩家处理（HUD 紧急条会提示“XX 个订单可发货”）。

## 已知问题与下一步

- **未做真人二次试玩**：无法确认“点进游戏玩不下去”是否被完全解决，需要 1-2 位新玩家盲测序章跳过率、首单完成时间。
- **回款 7 天等待仍偏长**：目前靠 8x 加速缓解；后续可考虑在等待期插入一个轻量“今日小票/在途应收”讲解或让阿哲在等待中主动抛一个非阻塞小提示。
- `CharacterPortrait.tsx` 仍有 1 条 a11y warning，可在后续改为内联 data-URI `<img>` 或以项目约定抑制。
- 已有存档（Day > 3）不会补播序章；未验证新教程 5/6 步（补货、上架）在真实玩家操作下的完成率。
