# Round 24：东南亚 COD / 选品价签 / 单位经济卡的口径修正

- 日期：2026-12-27
- 起点：`90d21ac`（Round 23）
- 触发：复核学生/东南亚整局试玩时，判断「学生·东南亚偏难」到底是不是数值问题。先跑了一遍事件承诺审计（无新增「说了没做」），再算东南亚单品经济，发现是**教学口径算错**，不是单纯难度问题。

## 一、发现的问题

1. **单位经济卡没有算 SEA 的 COD 拒收率（15%）**
   - 游戏结算里 `FinanceSystem.dailySettle` 会让 `region.supportsCOD === true` 的订单按 `codRejectRate` 拒收：拒收单收不到货款、还要赔掉货和运费。
   - `calculateBreakEvenPrice` / `computeUnitEconomics` 之前完全没算这一项，SEA 的保本价被明显低估：例如 Stan-Up 杯（采购 $7.7、含最小运费 $5.99）旧保本价约 $15.04，实际含 15% 拒收后是 **$17.70**；按当地建议价 $15 卖，实际每件期望亏 $2.09，旧面板却接近「保本」。
2. **选品页把 `product.basePrice` 当作建议售价展示**
   - SEA 客单价 5–15，实际默认定价被压到 $15（玩具 $9.9），但卡片仍显示 `建议售价 $35.00` 之类的原价，既误导又与实际结算价不符。
   - 也没有提示「当地建议价低于保本价」——学生/新手照建议价进货就是每件倒亏。
3. **选品页采购总价没算身份折扣/剧情采购规则**
   - 老兵采购 9 折、剧情采购规则在 `purchaseProduct` 真正扣款时生效，但面板 `calculateTotal` 手写批量折扣，显示总价与实扣不一致，还可能误禁用确认按钮。
4. **开局设置把 SEA 写成「新手友好」**
   - SEA 是低客单价 + 15% 货到付款拒收市场；「新手友好」会让新玩家以为闭眼卖都能赚。改为「GST 免税 · 低客单价」。

## 二、修复

- `src/game/systems/UnitEconomics.ts`
  - `UnitCostKey` 增加 `codReject`。
  - `calculateBreakEvenPrice`：COD 市场把保本价分母再乘 `1 - codRejectRate`（非 COD 的 UK/US 不受影响）。
  - `computeUnitEconomics`：COD 市场新增「COD 拒收损耗 15%」成本行（按成交口径期望损耗，已进结算）。
- `src/components/panels/UnitEconomicsPanel.tsx`
  - 无现价 SKU 的默认试算价改用区域 `calculateSellPrice`（不再用 `basePrice`）。
  - 成本说明里按区域列出「COD 拒收 15%」。
- `src/components/panels/SourcingPanel.tsx`
  - 卡片改为「当地建议售价」=`calculateSellPrice(product, region, healthScore)`；与含 COD 的保本价比较，低于保本价标 `⚠️低于保本价`。
  - 采购总价改用 `calculatePurchaseCost(product, qty, purchaseDiscount(state))`，与真实扣款同口径。
- `src/components/screens/MainMenu.tsx`
  - SEA 文案改为「GST 免税 · 低客单价」。
- 回归（+3 项，共 **384 项**）：
  - `unitEconomics.test.ts`：SEA 保本价随 COD 拒收抬高（与无 COD 比值 = 1/(1−15%)）；`codReject` 行金额正确；保本价处结算贡献 ≈ 0；UK 不出现该行。
  - `SourcingPanel.test.tsx`：SEA 卡片展示当地建议价并标出低于保本价；老兵采购总价按 9 折显示且不等于原价。

## 三、验证

- `npm test`：**51 文件 / 384 项通过**
- `npm run lint`、`npm run typecheck`、`npm run build`：通过（`index-VVkIBtV7.js` 476.17 kB）
- `npm run balance:doc`：`✅ docs/design/Balance_Table.md（70 行）`
- 浏览器实测（SEA/学生）：
  - 选品面板出现「当地建议售价 $16.50 · ⚠️低于保本价」，SEA 在售 15 个商品全部被正确标红。
  - 单位经济卡（Stan-Up 杯 ×20，售价 $15）：新增「COD 拒收损耗 15% −$2.05」，保本价 $17.70、真实保本价 ≈$19.50，单件期望贡献 −$2.09——与手算一致。

## 四、观察（未改，留待下轮）

- 因为 SEA 有 $5.99 最小运费 + 15% COD 拒收，**所有 SEA 商品在「当地建议售价」下都低于保本价**（夹具玩具 $10.89 vs $12.30、水杯 $16.50 vs $17.70；零食因上限 $10 < 保本价 $10.28 甚至没有任何合法盈利价）。
- 当前把它当作教学信号（选品卡红字 + 单位经济卡给出保本价，逼玩家自己把价格拉到保本线上），并已把「新手友好」文案改掉；如果下一轮实测发现新手仍然总在 SEA 亏钱，可考虑下调 SEA COD 拒收率或最小运费，再做一轮标定。
