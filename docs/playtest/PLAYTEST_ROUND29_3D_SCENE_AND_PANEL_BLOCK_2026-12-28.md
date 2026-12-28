# Round 29：3D 场景真正可见 + 面板关闭不再拦截点击（Round 28 遗漏复查）

> **状态**：有效｜**日期**：2026-12-28｜**配置**：P0 推荐新手局（东南亚 · 辞职创业者 · 轻松）｜**验证**：407 项单测 + 18 项模拟 + 浏览器实玩｜**证据限制**：AI 自评与自动模拟，无真人样本

## 本轮发现的两个真实阻断问题

### 1. 3D 办公室从未被镜头对准（等于不可见）

- 旧实现只有 `<PerspectiveCamera position={[8, 10, 8]} />`，没有 `lookAt`，相机按默认朝向看向 `-Z`，办公室位于左下方几乎全部出画，只隐约露出一小块暗色地板；同时 R155+ 物理光照下 `ambient 0.4 / directional 0.8` 亮度严重不足。
- 修复（`src/components/scene/GameScene.tsx`）：
  - 用 `Canvas camera={{ position: [9, 8, 12], fov: 50 }}` + `CameraRig` 在挂载时 `camera.lookAt(0, 1.2, 0)`；
  - 加入 `OrbitControls`（目标 `[0, 1.2, 0]`、禁用平移、距离 6~26、限制俯仰角），让底部提示的「拖拽旋转 / 滚轮缩放」真正可用。
- 修复（`src/components/scene/Lighting.tsx`）：环境光 0.4→1.4、主光 0.8→2.8、补光 0.2→0.9、半球光 0.3→0.9。
- 验证：浏览器实测初始视角可见地板、后墙、电脑桌与显示器、打包台、三层货架；拖拽后镜头绕办公室中心旋转，货架上的库存箱正面可见；初始库存 100 件对应 3 个箱子（每 40 件 1 箱、最多 8 箱）。

### 2. 关闭任意面板后，透明面板残留在 DOM 中拦截整块区域点击

- `GameScreen` 用 `<AnimatePresence>` 包裹普通 `div`，其内部 `Panel` 是 `motion.div`（`exit={{ opacity: 0, y: 10 }}`）。关闭面板时 `AnimatePresence` 无法等到普通 `div` 的退出完成，面板停在 `opacity: 0` 但仍占满屏幕中部；之后点击 3D 场景（以及 panel 区域下的任何东西）全部被这层不可见元素吃掉。
- 表现：`activePanel` 已经是 `null`、页面文字也已消失，但 `elementsFromPoint` 仍命中面板里的 `H4/P`；货架、电脑、白板、打包台全部点不动。
- 修复（`src/components/screens/GameScreen.tsx`）：面板层改回条件渲染 `{activePanel && (...)}`，移除包普通 `div` 的 `AnimatePresence`；保留 Panel 自身的入场动画。
- 验证（浏览器）：打开货架上架面板 → 点 ✕ 关闭 → 面板 DOM 完全移除（正文长度 641→131、`elementsFromPoint` 命中 `CANVAS`）→ 再点电脑、白板、打包台都能正常打开对应面板。

### 3. 3D 场景物体入口补全

- 显示器 → `dashboard`；白板 → `flow`；货架 → `listing`（箱数反映库存）；打包台**整组**可点 → `logistics`（原先只有堆叠包裹可点，Cap 为 0 时提示「包裹=物流」但没有任何可点对象）。
- 货架箱子位置与每层 3 箱对齐，颜色轮换（蓝/绿/黄/粉）。

### 4. 区域 / 身份抽样标定纳入 `test:sim`

- `src/game/__playtest.sim.test.ts` 新增 10 组区域×身份抽样（SEA 创业者/学生/老手、US 创业者/老手、UK 老手/学生，含 easy/normal/hard），写入 `tests/artifacts/region_calibration.txt`，要求每组胜率 ≥75%。模拟用例总数 17→18。

## 验证

- `npm test`：**55 文件 / 407 项通过**（15.09s）。
- `npm run test:sim`：**2 文件 / 18 项通过**（59.54s，EXIT 0）；`tests/artifacts/calibration.txt` 维持基线：`passive 100%@D48 | 75%@D171 | 0%`、`active 100%@D46 | 100%@D86 | 100%@D122`、`aggressive 100%@D44 | 100%@D76 | 100%@D134`；hard 胜率 `passive 0% / active 100% / aggressive 100%`。
- `npm run lint` / `typecheck` / `build`：全部通过（index 497.70 kB / gzip 165.80 kB）。
- 浏览器（本机 5199，推荐新手局）：
  - 初始视角能看清办公室，货架 3 个库存箱（100 件）对应正确；
  - 手动拖拽（PointerEvent 序列）镜头旋转生效；
  - 点货架 → `listing`、点显示器 → `dashboard`、点白板 → `flow`、点打包台 → `logistics`；
  - 关闭面板后 DOM 清空、无透明遮挡，再次点击 3D 物体正常。

## 已知缺口 / 下一轮

1. 3D 场景没有低性能/WebGL 不可用时的降级提示（若浏览器禁用 WebGL，只显示背景色，需补 `fallback` 或提示文案）。
2. 场景只做了玩法入口与库存箱数量，还没有「待发货订单数」在 3D 场景中的显式可视化（目前是包裹堆叠，最多 5 个）。
3. 3D 场景点击热区未做移动端触控尺寸优化（货架/白板在窄屏上较小）。
