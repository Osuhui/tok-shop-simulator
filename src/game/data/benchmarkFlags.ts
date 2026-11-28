// ============================================================
// 参数对照的"轻量标记"（P0-4）
// ------------------------------------------------------------
// 首屏（看板的市场概况卡）只需要知道"这一项是否被简化过"，
// 不需要整张对照表的文案。把两者拆开，首屏包就不会把 8KB 的教学文案一起拖进来。
//
// 一致性由 `src/game/__tests__/benchmarks.test.ts` 守住：
// 这里的 key 必须与 BENCHMARKS 完全对应，漏一项测试就会红。
// ============================================================

export interface BenchmarkFlag {
  /** true = 游戏值与真实差距大，玩家必须知道 */
  simplified: boolean;
  /** 一句话提示（悬停显示，不写长文） */
  hint: string;
}

export const BENCHMARK_FLAGS: Record<string, BenchmarkFlag> = {
  platform_fee: { simplified: false, hint: '佣金率数量级接近真实（2%–15%）' },
  payment_cycle: { simplified: true, hint: '真实账期常见 7–30 天，比游戏更久' },
  return_rate: { simplified: false, hint: '退货率数量级接近真实（5%–20%）' },
  traffic_acos: { simplified: true, hint: '真实要看 ACOS，15%–40% 很常见' },
  deposit: { simplified: true, hint: '真实要冻结店铺保证金，游戏里没有' },
  headway: { simplified: true, hint: '真实头程 $2–8/kg，游戏结算里没扣' },
  payment_fee: { simplified: true, hint: '真实收单/提现要扣 0.3%–3%' },
  last_mile: { simplified: false, hint: '尾程运费口径接近真实' },
  return_shipping: { simplified: true, hint: '真实退货还要付逆向物流费' },
  business_license: { simplified: true, hint: '真实按工作日算，3–10 天' },
  seller_verify: { simplified: false, hint: '实名审核时长接近真实' },
  receiving_account: { simplified: true, hint: '真实开通要 1–2 周且有费率' },
  customs_reg: { simplified: true, hint: '真实需执照+对公账户，3–5 个工作日' },
  vat: { simplified: true, hint: '真实注册免费但慢，1–4 周' },
  product_cert: { simplified: true, hint: '真实认证 $300–3,000、1–8 周' },
  fx_loss: { simplified: true, hint: '真实结汇有 ±1%–3% 汇损，游戏未建模' },
  fixed_cost: { simplified: true, hint: '真实人力成本是大头，游戏折成了固定值' },
};
