# Round 34：学生成绩单导出 + 教师汇总本地版

> **配置**：推荐新手局（东南亚 · 辞职创业者 · 轻松）｜**方式**：单元测试 + 生产构建 + 浏览器实机（含 dev 真 UI 导出）｜**可与 Round 33 对比**：是（未改经济数值与标定）

## 本轮解决什么

按《三视角审核》90 天计划里的“最小教师端”目标，在**不加后端、不收集个人信息**的前提下，先打通“学生交作业 → 教师看全班”的最小闭环：

1. **学生成绩单（JSON）**
   - 新增 `src/shared/studentReport.ts`：`tokshop.student-report.v1` 结构与解析/校验、班级汇聚、CSV 生成（纯函数，无游戏引擎依赖）。
   - 新增 `src/game/systems/StudentReport.ts`：从终局 `GameState` 现算成绩单，包含身份/区域/难度、结果与评级、关键指标、归因摘要、关键抉择；**不含账号、设备信息、完整存档**。
   - 结算页 `StageReport` 新增「📄 导出成绩单」面板：昵称/班级码均可留空，默认“匿名学生”，并提示不要填真实姓名；下载文件名 `tokshop-report-day<N>-<时间>.json`。
2. **教师汇总页（纯本地，`/teacher.html`）**
   - 新增 `teacher.html` + `src/teacher/*`，作为 Vite 第二入口；页面不加载 3D/three（仅 react + teacher + shared 约 65 KB gzip）。
   - 支持拖拽/多选导入成绩单 JSON，拒绝错误版本/损坏文件/超过 1 MB 的文件，按「班级码+姓名+导出时间」跳过完全重复文件。
   - 展示：导入份数、通关率、平均净资产、平均经营天数、评级分布、最常见归因问题（可直接用于课堂讲评）。
   - 明细表支持按姓名/班级/区域搜索与通关结果筛选；单条移除；一键导出带 BOM 的班级 CSV（Excel 可直接打开）。
   - 页面声明：不联网、不写浏览器存储，刷新/关闭即清空；所有处理在浏览器内存完成。
3. **PWA 与隐私同步**
   - Service Worker 预缓存清单加入 `teacher.html` 与教师页资源；导航离线回退按页面（`teacher.html` / `privacy.html` / 游戏主页）分别命中，断网也能打开教师页。
   - 菜单页底部新增「教师汇总（本地）」入口；`privacy.html` 补成绩单导出与教师本地汇总说明。
   - `README.md` 增加教师端本地版说明。

## 顺带修复 / 构建调整

- `vite.config.ts` 改为多入口（`index.html` + `teacher.html`），并把 `manualChunks` 从对象改为按路径函数，避免 React 被并进 `react-three` chunk 导致教师页也被迫预加载 three（约 733 kB）与 react-three。

## 验证

- `npm run typecheck`、`npm run lint` 通过（0 告警）。
- `npm test`：**62 文件 / 430 项通过**（新增成绩单生成、解析校验、汇总、CSV 转义等 10 项）。
- `npm run build` 通过；教师入口 `teacher-*.js` 13.50 kB（gzip 4.75），`teacher.html` 仅预加载 `studentReport` + `react`，不引用 `three` / `react-three`。
- `npm run test:sim`：**2 文件 / 18 项通过**，`calibration.txt` 仍为 `passive 100%@D48 | 75%@D171 | 0%` 基线。
- 生产预览浏览器验证：
  - 预缓存 42 条，包含 `/teacher.html`、`teacher-*.js`、`teacher-*.css`；
  - 断网后打开 `/teacher.html` 正常显示标题与导入按钮；
  - 导入 3 份有效 + 1 份错误版本：显示“已导入 3 份成绩单，1 个文件有误”，统计为 3 份 / 通关率 33% / 平均净资产 $8,267 / 平均 113.0 天；错误文件明确提示版本不匹配；
  - 搜索“小明”命中 1 行；筛选“未通关”命中 2 行；导出 CSV 4 行（表头 + 3 条），含班级码、结果、评级、净资产、主要问题、关键抉择等列。
- dev 环境真实 UI 导出验证：从 `StageReport` 打开「导出成绩单」，填写“测试同学 / SEA-TEST”后点击下载，捕获 Blob 解析为 `tokshop.student-report.v1`，昵称/班级码/天数/结果/净资产/评级均正确。

## 已知限制 / 下一步

- 教师汇总仍是**本地文件收集**，不是账号+云同步的班级后台；学生文件需教师手动收齐（适合试点班与机房场景）。
- 无服务端鉴权、云存档、付费与机构管理；正式 B2B 版仍需要薄后端（班级码/学生进度/教师看板/LTI/SCORM 等）。
- 仍未进行真人课堂试用；下一步应找 1 个试点班（30–50 人）验证导出—汇总—讲评流程与教师付费意愿。
