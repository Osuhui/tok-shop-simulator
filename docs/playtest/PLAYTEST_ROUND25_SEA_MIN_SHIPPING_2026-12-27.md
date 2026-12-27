# Round 25：东南亚区域最低运费，让新手低价品真的能赚

- 日期：2026-12-27
- 起点：`3a57f0e`（Round 24）
- 触发：R24 修正 COD 口径后发现：SEA 有 $5.99 全局最低运费 + 15% COD 拒收，导致**所有 SEA 商品在当地建议售价下都低于保本价**——新手默认市场反而闭眼卖就亏，和「简单易上手」冲突。

## 改动

- `src/game/data/regions.ts`：SEA 新增 `minShippingCost: 2`（低客单价市场尾程起步价 $2）；UK/US 不设，继续沿用 $5.99。
- `src/game/types/index.ts`：`RegionConfig` 增可选字段 `minShippingCost?: number`。
- `src/game/engine/formulas.ts`：`calculateShippingCost` 的最低保底改为 `region.minShippingCost ?? 5.99`（UK 计算值不变，不影响既有标定）。
- `scripts/gen-balance-doc.mjs`：区域经济表新增「最低运费」列 → `npm run balance:doc` 重新生成（70 行）。
- 回归（共 **385 项**）：
  - `unitEconomics.test.ts` 新增：SEA 水杯 / 捏捏乐 / 爆炸糖 / 奶茶套装在当地建议价下 `settledGrossProfit > 0`；仍贵过客单价的 Dy-Soon 保持为负；UK 捏捏乐运费仍是 $5.99。
  - `SourcingPanel.test.tsx` 的 SEA 价签测试改为验证：Dy-Soon 仍标「低于保本价」，水杯不再倒亏。

## 东南亚单品经济（当地建议价，健康分 5）

| 商品 | 当地建议价 | 含 COD 保本价 | 结算口径单件贡献 | 结论 |
|---|---|---|---|---|
| Stan-Up 水杯 | $16.50 | $14.30 | +$3.06 | ✅ 能赚 |
| SquishPop 捏捏乐 | $10.89 | $7.10 | +$3.12 | ✅ 能赚 |
| CrunchBoom 爆炸糖 | $5.50 | $5.07 | +$0.45 | ✅ 薄利 |
| BobaMagic 奶茶套装 | $16.50 | $12.16 | +$4.16 | ✅ 能赚 |
| NeoShade 墨镜 | $16.50 | $14.32 | +$1.96 | ✅ 能赚 |
| Dy-Soon 美发棒 | $16.50 | $133.61 | −$88.24 | ❌ 标红警告 |
| jPhone 18 | $16.50 | $433.73 | −$319.24 | ❌ 标红警告 |

- 浏览器实测 SEA 选品页：15 个在售商品中 5 个可赚、10 个标「⚠️低于保本价」（改前 15 个全部标红）。新手按建议价卖手机壳/水杯/捏捏乐可以跑通，想卖高成本电子品会被红字挡住。

## 验证

- `npm test`：**51 文件 / 385 项通过**
- `npm run lint`、`npm run typecheck`、`npm run build`：通过（`index-DTjhqLbm.js` 476.21 kB）
- `npm run balance:doc`：`✅ docs/design/Balance_Table.md（70 行）`
- `npm run test:sim`：17 项通过（UK 最小运费不变，标定结果不受影响）
