# 文档索引 / Docs

> **状态**：有效（唯一入口）｜**最后核对**：2026-11-30｜**维护规则**：新文档首部必须写状态、日期与取代关系；归档文档结论默认失效。

> 给"想做出海电商但不懂流程的人"做的模拟器——所以文档的第一职责是**让人能判断产品对不对**，不是留档。
> 索引只列**当前有效**的文档；被取代的进 [`archive/`](archive/README.md)。

## 30 秒入口

| 你想知道 | 读这份 |
|---|---|
| 项目现在什么水平、还差什么 | [项目分析报告（DeepSeek 第三方基线，2026-11-28）](analysis/TokShop_Analysis_2026-11-28.md) |
| 竞品、变现与上架渠道怎么选 | [三视角审核：竞品、经验、变现与渠道](analysis/Product_Competitor_Monetization_Review_2026-12-29.md) |
| 下一步做什么 | [改进方案 v2（四视角）](plans/Improvement_Plan_v2_2026-11-06.md) |
| 最近一次试玩发现了什么 | [Round 40 三幕幕间小剧场与地区开场](playtest/PLAYTEST_ROUND40_STORY_INTERLUDES_2027-01-01.md) |

---

## 分析 Analysis

| 文档 | 日期 | 状态 | 内容 |
|---|---|---|---|
| [项目分析报告](analysis/TokShop_Analysis_2026-11-28.md) | 2026-11-28 | ✅ 历史基线 | DeepSeek 第三方分析；2026-11-29 已逐项核对并修复口径/流程/归因，现实化仅进可选难度 |
| [叙事驱动经营游戏参考分析（8 款）](analysis/Narrative_Game_References_2027-01-01.md) | 2027-01-01 | ✅ 当前 | Recettear / Potionomics / Yes, Your Grace / VA-11 Hall-A / 火山的女儿 / 中国式家长 / 请出示文件 / 主播女孩重度依赖的叙事与经营结合方式，及对 TokShop Round 39 的取舍 |
| [三视角审核：竞品、经验、变现与上架渠道](analysis/Product_Competitor_Monetization_Review_2026-12-29.md) | 2026-12-29 | ✅ 当前 | 消费级模拟经营与教育沙盘竞品、采购价格锚点、B2B/个人/平台变现路径、Web/PWA/Steam/小游戏/原生 App 渠道判断与 90 天行动清单 |
| [复评报告：当"游戏"要承担"科普"](analysis/TokShop_Review_2026-11-06.md) | 2026-11-06 | ✅ 当前 | 14 步流程覆盖对照、3 处会教错的地方、教学层建议 |
| [UI 主题切换与外部设计平台评估](analysis/UI_Theme_And_Design_Tooling_2026-11-29.md) | 2026-11-29 | ✅ 当前 | 3 套内置主题建议、设计令牌改造范围、Tripo 类平台的适用边界与实施顺序 |
| [难度标定报告（首轮）](analysis/Balance_Calibration_2026-11-04.md) | 2026-11-04 | ✅ 当前 | 三策略 × 三难度矩阵、结构性调整与已知缺口 |

## 计划 Plans

| 文档 | 日期 | 状态 | 内容 |
|---|---|---|---|
| [改进方案 v2（玩家/策划/产品/研发）](plans/Improvement_Plan_v2_2026-11-06.md) | 2026-11-06 | ✅ 执行中 | 三根柱子（流程/算账/复盘）、P0–P2 工作包、指标、排期；附录 A–D 是 P0 的施工规格 |
| [P0 教学骨架 · 实施与验收记录](plans/P0_Implementation_2026-11-07.md) | 2026-11-07 | ✅ 已完成 | P0-1~P0-5 落地位置、闸门证据、埋点、5 人验收脚本、已知缺口 |
| [UI 渐进暴露方案](plans/UI_Progressive_Disclosure_2026-11-08.md) | 2026-11-08 | ✅ 已完成 | 导航与看板按阶段解锁（21 项分四档） |
| [产品路线图（长期）](plans/Product_Roadmap_2026-11-06.md) | 2026-11-06 | 🟡 参考 | P0–P6 十个月游戏化路线；**P5/P6 已后移**，当前以 v2 方案为准 |

## 设计 Design

| 文档 | 状态 | 内容 |
|---|---|---|
| [全流程内容设计](design/Content_Design.md) | ✅ 参考 | 办证（L0/L1）、税务、竞争、员工等系统细节 |
| [平衡数值表](design/Balance_Table.md) | 🔄 自动生成 | 由 `npm run balance:doc` 从 `src/game/data/**` 生成，**勿手改** |

## 试玩 Playtest

| 文档 | 日期 | 说明 |
|---|---|---|
| [试玩索引与轮次时间线](playtest/README.md) | — | 12 轮试玩的时间线、配置、三个"读前必看"的坑 |
| [Round 11 深度试玩](playtest/PLAYTEST_ROUND11_DEEP_2026-11-18.md) | 2026-11-18 | 标准/US 全弧线诊断 |
| [Round 12 修复验收](playtest/PLAYTEST_ROUND12_DEEP_2026-11-28.md) | 2026-11-28 | 验收 R11 修复 + 剩余结构性问题 |
| [Round 13 全弧线深度试玩](playtest/PLAYTEST_ROUND13_DEEP_2026-11-29.md) | 2026-11-29 | 双档全弧线：正常经营通关 + 税务/贷款/营销压力测试 |
| [Round 14 经营修复验收](playtest/PLAYTEST_ROUND14_FIX_VERIFY_2026-11-30.md) | 2026-11-30 | R13 修复验收；318 项测试、63 局模拟与剩余边界问题 |
| [Round 15 代码审核与修复验收](playtest/PLAYTEST_ROUND15_AUDIT_FIX_2026-12-27.md) | 2026-12-27 | 审核问题全部修复；335 项测试、0 lint 警告、balance:doc 无 diff |
| [Round 16 故事线闭合与剧情落地](playtest/PLAYTEST_ROUND16_STORY_ARC_2026-12-27.md) | 2026-12-27 | 完整故事线 11 节点/局；剧情选择全部落地；通关终局评价；348 项测试 + 桌面/窄屏浏览器试玩 |
| [Round 17 深度试玩与建议](playtest/PLAYTEST_ROUND17_DEEP_PLAY_2026-12-27.md) | 2026-12-27 | Day1→66 真实点击试玩；随机事件 15 处「说了没做/双重扣费」全部落地或改写；356 项测试 + 模拟 17 项；参照开罗/模拟城市/星露谷/Startup Company 的升级仪式、账目可见、故事融入、选项取舍四条建议 |
| [Round 18 打磨：升级周期 / 账目可见 / 事件取舍](playtest/PLAYTEST_ROUND18_POLISH_2026-12-27.md) | 2026-12-27 | 升级门槛改本等级新增、解锁清单、净资产/负债常显、贷款到期提醒、财务流水、事件取舍、关闭落盘；367 项测试 + 模拟 17 项（passive/normal 100%@D167） |
| [Round 19 收官建议：声誉回暖 / 30 天账本 / 营销可停](playtest/PLAYTEST_ROUND19_FINAL_POLISH_2026-12-27.md) | 2026-12-27 | 无差评日声誉 +1（上限 50）、账本 30 天、营销可停止；374 项测试 + 模拟 17 项（passive/normal 100%@D171） |
| [Round 20 深度试玩：R18/R19 机制整局走查](playtest/PLAYTEST_ROUND20_DEEP_PLAY_2026-12-27.md) | 2026-12-27 | 浏览器实玩 Day 1→26；财务流水同日同科目合并；375 项测试 + 模拟 17 项 |
| [Round 21：健康分归零关店 / 面板自动暂停 / Day 60+ 故事线](playtest/PLAYTEST_ROUND21_MIDGAME_STORY_2026-12-27.md) | 2026-12-27 | 健康分归零直接关店、面板打开自动暂停、事件取舍与终局标签修复；实玩 Day 1→80 通关；380 项测试 + 模拟 17 项 |
| [Round 22：学生/东南亚整局试玩与终局重开修复](playtest/PLAYTEST_ROUND22_STUDENT_SEA_RESTART_2026-12-27.md) | 2026-12-27 | 学生/东南亚 Day 1→182 试玩；终局「重新开始」真重开、「新一局」保留配置；381 项测试 + 模拟 17 项 |
| [Round 23：第 3 幕收束节奏拉开](playtest/PLAYTEST_ROUND23_ACT3_PACING_2026-12-27.md) | 2026-12-27 | 收束节点在 35%~60% 窗口隔天推进；等待日不叠随机事件；标定恢复 passive/normal 75% |
| [Round 24：东南亚 COD / 选品价签 / 单位经济卡口径](playtest/PLAYTEST_ROUND24_SEA_COD_PRICE_2026-12-27.md) | 2026-12-27 | 单位经济补 COD 拒收与保本价；选品页当地建议价+低于保本价警告；采购总价对齐折扣；384 测试 |
| [Round 25：东南亚最低运费，让新手低价品能赚](playtest/PLAYTEST_ROUND25_SEA_MIN_SHIPPING_2026-12-27.md) | 2026-12-27 | SEA 最低运费 $2，低价品按建议价可赚；Balance_Table 增最低运费列；385 测试 |
| [Round 26：P0 首局剪枝](playtest/PLAYTEST_ROUND26_P0_ONBOARDING_2026-12-28.md) | 2026-12-28 | 推荐新手局（SEA·创业者·轻松）+ 可盈利建议价 + 新手 7 步主线 + 通知降噪；387 测试 + 17 项模拟；难度标定不变 |
| [Round 27：P1 故事回访 / 区域章节 / 身份结局](playtest/PLAYTEST_ROUND27_P1_STORY_CHAPTERS_2026-12-28.md) | 2026-12-28 | 剧情选择 3~5 天后回访 + 修复 processor 通知覆盖 + 三地区变三章节/独立目标 + 身份×区域专属结局；398 测试 + 17 项模拟 |
| [Round 28：P2 关系信任由经营行为累计 / 结局图鉴](playtest/PLAYTEST_ROUND28_P2_RELATION_GALLERY_2026-12-28.md) | 2026-12-28 | 关系信任由出单/履约/好评差评/健康经营累计；修复 inner_support 不可达；结局图鉴 3×3 本地持久化；407 测试 + 17 项模拟 |
| [Round 29：3D 场景可见 / 面板关闭不拦截点击](playtest/PLAYTEST_ROUND29_3D_SCENE_AND_PANEL_BLOCK_2026-12-28.md) | 2026-12-28 | 修复 3D 相机未对准 + 灯光过暗；OrbitControls 拖拽旋转/缩放；修复关闭面板后透明层拦截全部点击；打包台可点进物流；新增区域/身份抽样标定；407 测试 + 18 项模拟 |
| [Round 30：存档备份 / 持久化 / 诊断导出](playtest/PLAYTEST_ROUND30_SAVE_BACKUP_TELEMETRY_2026-12-29.md) | 2026-12-29 | 修复 relationProgress 存档遗漏；存档导出/导入 JSON；申请持久化存储；新增关键漏斗埋点与本地诊断导出；416 测试 + 18 项模拟 |
| [Round 31：P1 首屏瘦身与 3D 降级](playtest/PLAYTEST_ROUND31_LAZY_PANELS_WEBGL_FALLBACK_2026-12-29.md) | 2026-12-29 | 21 个二级面板 lazy 按需加载（index gzip -20KB）；WebGL 不可用/异常时 2D 快捷入口降级；417 测试 + 18 项模拟 |
| [Round 32：身份规则 / 净资产口径 / 存档快照](playtest/PLAYTEST_ROUND32_IDENTITY_RULES_NETWORTH_2026-12-29.md) | 2026-12-29 | 身份规则从配置派生并展示启动贷款；看板改用共享 computeNetWorth 修正口径；pickGameState 抽到 StateSnapshot；420 测试 + 18 项模拟 |
| [Round 33：PWA 离线可玩 / 品牌去标识化](playtest/PLAYTEST_ROUND33_PWA_BRAND_SAFETY_2026-12-29.md) | 2026-12-29 | manifest/图标/安装按钮/隐私说明；构建期生成完整预缓存 sw.js（38 条），断网可进游戏；竞品名去真实品牌并加测试；424 测试 + 18 项模拟 |
| [Round 34：成绩单导出 / 教师汇总本地版](playtest/PLAYTEST_ROUND34_STUDENT_REPORT_TEACHER_AGGREGATION_2026-12-29.md) | 2026-12-29 | 结算页导出成绩单 JSON；新增 `/teacher.html` 本地汇总（校验、统计、筛选、CSV），不加载 three；SW 预缓存教师页；430 测试 + 18 项模拟 |
| [Round 35：每日经营小票](playtest/PLAYTEST_ROUND35_DAILY_RECEIPT_2026-12-29.md) | 2026-12-29 | DayReceipt 纯函数 + 看板今日/昨日小票卡片 + HUD 收/支/净小票条；只读账本不改数值；436 测试 + 18 项模拟 |
| [Round 36：最佳纪录 + 重玩词条](playtest/PLAYTEST_ROUND36_BEST_RECORD_REPLAY_2026-12-30.md) | 2026-12-30 | 新增 RunHistory 跨局最佳（按身份×难度×地区、runId 幂等）、结算页 RunComparisonCard、开局设置本机最佳；449 测试 + 18 项模拟 |
| [Round 37：课堂讲评提纲](playtest/PLAYTEST_ROUND37_TEACHING_BRIEF_2026-12-30.md) | 2026-12-30 | 教师页新增讲评提纲（高频问题 top3 + 根因 + 课堂提问/练习 + 下一步），支持复制与 .md 下载；兼容旧 id；修复 runId 标定偏移；457 测试 + 18 项模拟 |
| [Round 38：终局回顾完整故事线](playtest/PLAYTEST_ROUND38_STORY_RECAP_2026-12-30.md) | 2026-12-30 | 新增 StoryRecap 纯函数与结算页折叠故事线（按幕分组展示全部剧情选择、过滤结算流程节点）；463 测试 + 18 项模拟 |
| [Round 39：故事驱动序章 + 阿哲 6 步引导](playtest/PLAYTEST_ROUND39_STORY_PROLOGUE_TUTORIAL_2027-01-01.md) | 2027-01-01 | 新增序章视觉小说与角色立绘、动作驱动的 6 步新手引导（算账→接单→发货→回款→补货→上架）、主线剧情节点改用视觉小说舞台；471 测试 + 18 项模拟 |
| [Round 40：三幕幕间小剧场与地区开场](playtest/PLAYTEST_ROUND40_STORY_INTERLUDES_2027-01-01.md) | 2027-01-01 | 新增每幕开头的阿哲/兰姐日常对话（5~6 句 + 选择）、阿哲与兰姐贯穿三幕的个人线、三地区序章专属简报；479 测试 + 18 项模拟 |

> ⚠️ 全部试玩为 **AI 自评**，无真人样本；不同轮次配置不同，数字不可横比。

## 规格 Specs

| 文档 | 状态 | 说明 |
|---|---|---|
| [GDD](specs/TokShop_Simulator_GDD.html) | 🟡 部分过时 | 2026-07 立项设计（含"娱乐性 + 硬核科普"的原始定位） |
| [Game Spec](specs/TokShop_Game_Spec.html) | 🟡 部分过时 | 系统与文件规划，后续实现已偏离 |
| [Core Database](specs/TokShop_Core_Database.json) | 🟡 占位 | 早期数据骨架 |

## 归档 Archive

[`archive/`](archive/README.md)：20 份被取代或已完成的文档（旧分析、已完成计划、11 份旧试玩）。归档文档的结论**默认失效**，引用前确认当前版本。

---

## 目录与命名规矩

| 目录 | 放什么 |
|---|---|
| `analysis/` | 现状分析、评测、标定（**结论类**，会过期） |
| `plans/` | 方案、路线图、实施记录（**决策类**） |
| `design/` | 系统与内容设计、数值表 |
| `playtest/` | 试玩与回归记录（**证据类**，只增不改） |
| `specs/` | 原始规格（尽量冻结，不再维护） |
| `archive/` | 上述四类的历史版本 |

1. **命名**：`<类型>_<YYYY-MM-DD>_<主题>.md`；试玩用 `PLAYTEST_ROUND<N>_<主题>_<日期>.md`，汇总类加 `SUMMARY` 且不占轮次号。
2. **状态头**：新文档首部写三行——`状态（有效 / 已完成 / 已取代）/ 日期 / 被谁取代`。
3. **归档**：被取代或完成即 `git mv` 进 `archive/` 对应子目录，并在 `archive/README.md` 与本文更新一行。
4. **不动规格**：`specs/` 只标记过时，不追着改——要改就写新设计文档。

---

## 与新会话的交接

新会话接手时按这个顺序读：**本文件 → 分析报告 → 改进方案 v2 → P0 实施记录**。
三份读完，就知道项目为什么长这样、现在停在哪、下一步该干什么。
