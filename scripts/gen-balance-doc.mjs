// ============================================================
// 从代码生成平衡数值表（docs/design/Balance_Table.md）
// 用法：npm run balance:doc
// ------------------------------------------------------------
// 数值只写在 src/game/data/**，文档由本脚本生成，避免手抄漂移。
// ============================================================
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const OUT_DIR = 'node_modules/.tmp';
const OUT_FILE = resolve(OUT_DIR, 'balance-export.mjs');

await build({
  entryPoints: ['src/game/data/balanceExport.ts'],
  outfile: OUT_FILE,
  bundle: true,
  format: 'esm',
  platform: 'node',
  logLevel: 'error',
});

const mod = await import(`file://${OUT_FILE}`);
const { GOALS, DIFFICULTIES, REGIONS, IDENTITIES, LOAN_PRODUCTS, EMPLOYEE_DEFS, MAX_SHOP_LEVEL, getUpgradeRequirement } = mod;

const lines = [];
const p = (s = '') => lines.push(s);

p('# 平衡数值表（自动生成）');
p();
p('> **状态**：有效（自动生成）｜**日期**：随生成提交｜**生成命令**：`npm run balance:doc`；源码数值变化后必须重新生成。');
p();
p('> ⚠️ 本文件由 `npm run balance:doc` 从 `src/game/data/**` 生成，**请勿手改**。');
p('> 改数值请改源码，然后重新生成；如需说明性文字，写到 `docs/design/Content_Design.md`。');
p();

p('## 经营目标（按难度）');
p();
p('| 难度 | 期限（天） | 店铺等级 | 净资产目标 | 说明 |');
p('|---|---|---|---|---|');
for (const [id, g] of Object.entries(GOALS)) {
  p(`| ${id} | ${g.day} | Lv.${g.shopLevel} | $${g.netWorth.toLocaleString()} | ${g.label} |`);
}
p();

p('## 难度系数');
p();
p(`开业所需证件（hard）：${DIFFICULTIES.hard.requiredBeforeOpening.join(' / ')}`);
p();
p('| 难度 | 开业封锁 | 开业所需证件 | 逾期宽限 | 初始资金倍率 | 罚息倍率 |');
p('|---|---|---|---|---|---|');
for (const [id, d] of Object.entries(DIFFICULTIES)) {
  const certs = d.requiredBeforeOpening.length ? d.requiredBeforeOpening.join(' / ') : '—';
  p(`| ${id} | ${d.blockOpening ? '是' : '否'} | ${certs} | ${d.gracePeriodDays} 天 | ×${d.startGoldMultiplier} | ×${d.penaltyMultiplier} |`);
}
p();

p('## 区域经济');
p();
p('| 区域 | 解锁（等级/营收） | 客单价 | 平台佣金 | 自然流量/日 | 账期+物流 | 退货率 | COD 拒收 | 最低运费 | 仓储费/件·天 |');
p('|---|---|---|---|---|---|---|---|---|---|');
for (const [id, r] of Object.entries(REGIONS)) {
  p(
    `| ${id} | Lv.${r.unlockRequirement.shopLevel} / $${r.unlockRequirement.totalRevenue.toLocaleString()} | ` +
      `$${r.customerPriceRange[0]}–$${r.customerPriceRange[1]} | ${(r.platformFeeRate * 100).toFixed(0)}% | ` +
      `${r.dailyOrganicTraffic} | ${r.paymentCycle}+${r.logisticsSpeed} 天 | ${(r.returnRate * 100).toFixed(1)}% | ` +
      `${(r.codRejectRate * 100).toFixed(1)}% | $${(r.minShippingCost ?? 5.99).toFixed(2)} | $${r.overseasStorageFee} |`,
  );
}
p();

p('## 身份');
p();
p('| 身份 | 起始资金 | 起始等级 | 自带资质 | 启动贷款 | 采购折扣 | 达人意愿加成 |');
p('|---|---|---|---|---|---|---|');
for (const [id, i] of Object.entries(IDENTITIES)) {
  const loan = i.loan ? `$${i.loan.amount}（${i.loan.dueInDays} 天还 $${i.loan.repay}）` : '—';
  p(
    `| ${id} | $${i.startGold} | Lv.${i.startShopLevel} | ${i.preownedCerts.join(' / ') || '—'} | ${loan} | ` +
      `${i.purchaseDiscount ? `×${i.purchaseDiscount}` : '—'} | ${i.influencerWillingnessBonus ?? '—'} |`,
  );
}
p();

p('## 贷款与员工');
p();
p('| 贷款 | 本金 | 还款 | 期限 | 门槛 |');
p('|---|---|---|---|---|');
for (const [id, l] of Object.entries(LOAN_PRODUCTS)) {
  p(`| ${id} | $${l.principal} | $${Math.round(l.principal * l.repayMultiplier)} | ${l.dueInDays} 天 | Lv.${l.minShopLevel} |`);
}
p();
p('| 员工 | 月薪 | 作用 |');
p('|---|---|---|');
for (const [id, e] of Object.entries(EMPLOYEE_DEFS)) {
  p(`| ${id} | $${e.salary} | ${e.desc} |`);
}
p();

p('## 店铺升级（当前最高 Lv.' + MAX_SHOP_LEVEL + '）');
p();
p('| 当前等级 | 本等级需新增营收 | 本等级需新增订单 | 升级金币 |');
p('|---|---|---|---|');
for (let lv = 1; lv < MAX_SHOP_LEVEL; lv++) {
  const r = getUpgradeRequirement(lv);
  p(`| Lv.${lv} | $${r.revenueRequired.toLocaleString()} | ${r.ordersRequired} | $${r.goldCost} |`);
}
p();
p('> 营收/订单进度按“本等级周期内新增量”计算（升级后基线重置为当前累计），防止挂机后一次性连点升级。');
p();

const out = 'docs/design/Balance_Table.md';
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, lines.join('\n') + '\n', 'utf8');
console.log(`✅ ${out}（${lines.length} 行）`);
