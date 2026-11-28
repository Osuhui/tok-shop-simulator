// ============================================================
// 真实参数对照表（P0-4）
// ------------------------------------------------------------
// 目的：每一个"关键数字"都同时给出三件事，玩家才不会被沙盘误导：
//   1. 游戏值（本作怎么简化）
//   2. 行业区间（真实大概是多少）
//   3. 是否简化（⚠️ = 游戏明显乐观/缺失，别照着开店）
//
// 数据口径：2025–2026 年跨境小卖家的常见区间，来源为公开行业资料与卖家实践，
// 只用于"建立数量级直觉"，不是报价单。真实费用随平台、类目、国家、时效剧烈波动。
// ============================================================

export interface BenchmarkEntry {
  key: string;
  label: string;
  /** 游戏里怎么做的（写具体数字） */
  gameValue: string;
  /** 真实行业区间 */
  industryRange: string;
  /** 是否简化：true = 游戏值与真实差距大，玩家必须知道 */
  simplified: boolean;
  /** 差距说明 / 为什么简化 */
  note: string;
  category: 'platform' | 'cost' | 'certificate' | 'capital';
}

export const BENCHMARK_CATEGORY_LABEL: Record<BenchmarkEntry['category'], string> = {
  platform: '平台规则',
  cost: '成本结构',
  certificate: '资质与合规',
  capital: '资金与汇率',
};

export const BENCHMARKS: BenchmarkEntry[] = [
  // ===== 平台规则 =====
  {
    key: 'platform_fee',
    label: '平台佣金率',
    gameValue: 'SEA/UK 5%，US 12%',
    industryRange: '2%–15%（类目差异大，含支付/物流服务费）',
    simplified: false,
    note: '数量级基本对得上。真实合同里常有类目附加费与活动扣点。',
    category: 'platform',
  },
  {
    key: 'payment_cycle',
    label: '回款周期（账期）',
    gameValue: 'SEA 4 天 / UK 5 天 / US 10 天',
    industryRange: '7–30 天（新店常见 T+15 起，押款更久）',
    simplified: true,
    note: '游戏偏快。真实新店前几个月账期更长，这正是"账面赚钱却现金断裂"的主因。',
    category: 'platform',
  },
  {
    key: 'return_rate',
    label: '退货/退款率',
    gameValue: 'SEA 4% / UK 10% / US 8%',
    industryRange: '5%–20%（服饰鞋包更高）',
    simplified: false,
    note: '数量级接近，但游戏没有"逆向物流成本"与"仅退款"政策。',
    category: 'platform',
  },
  {
    key: 'traffic_acos',
    label: '广告 ACOS（花费/销售额）',
    gameValue: '营销按固定花费产生订单',
    industryRange: '15%–40%（新品期常见 40%+）',
    simplified: true,
    note: '游戏里广告效果是简化的。真实投放要先算 ACOS，再算保本 ACOS。',
    category: 'platform',
  },
  {
    key: 'deposit',
    label: '店铺保证金',
    gameValue: '无保证金',
    industryRange: '$100–2,000（按类目/站点，可退但会冻结）',
    simplified: true,
    note: '游戏里没有这笔冻结资金，玩家容易低估"开类目"的现金门槛。',
    category: 'platform',
  },

  // ===== 成本结构 =====
  {
    key: 'headway',
    label: '头程物流',
    gameValue: '未计入结算（仅单位经济卡按 $1.8–4.5/kg 估算）',
    industryRange: '$2–8/kg（海运便宜但慢，空运快但贵）',
    simplified: true,
    note: '游戏结算里没有这一项。真实头程常常吃掉 5–15% 的售价，务必自己加进成本。',
    category: 'cost',
  },
  {
    key: 'payment_fee',
    label: '支付通道费 / 提现费',
    gameValue: '未计入结算（仅按 0.8% 估算）',
    industryRange: '收单 1%–3%；提现 0.3%–1%',
    simplified: true,
    note: '游戏没有真实扣这笔钱。它随销售额线性增长，属于"看不见的毛利杀手"。',
    category: 'cost',
  },
  {
    key: 'last_mile',
    label: '尾程运费',
    gameValue: '按重量/体积计算，最低 $5.99/单',
    industryRange: '$2–8/单（小包）；海外仓发货另计',
    simplified: false,
    note: '游戏已计入结算，口径接近真实。低客单商品要特别注意最低运费。',
    category: 'cost',
  },
  {
    key: 'return_shipping',
    label: '退货运费与损耗',
    gameValue: '按退货率摊销售价，不额外计逆向物流',
    industryRange: '退货物流 $3–10/单 + 商品折旧',
    simplified: true,
    note: '真实退货是"退一单亏两单运费"，游戏里只摊销了售价比例。',
    category: 'cost',
  },

  // ===== 资质与合规 =====
  {
    key: 'business_license',
    label: '营业执照',
    gameValue: '$200 / 5 天',
    industryRange: '¥300–1,500 / 3–10 个工作日',
    simplified: true,
    note: '游戏按"天"结算，真实按"工作日"，且需要地址、对公账户等前置条件。',
    category: 'certificate',
  },
  {
    key: 'seller_verify',
    label: '卖家实名认证',
    gameValue: '$0 / 1 天',
    industryRange: '$0 / 1–3 个工作日（含人脸核验）',
    simplified: false,
    note: '基本对得上。真实会被驳回（信息不一致、店铺名违规）。',
    category: 'certificate',
  },
  {
    key: 'receiving_account',
    label: '跨境收款账户',
    gameValue: '$0 / 1 天（无提现费）',
    industryRange: '提现费率 0.3%–1% + 汇损 / 开通 1–2 周（含 KYC）',
    simplified: true,
    note: '游戏里开得又快又免费。真实 KYC 慢、有费率，还会因主体不一致被冻结。',
    category: 'certificate',
  },
  {
    key: 'customs_reg',
    label: '海关进出口备案',
    gameValue: '$100 / 3 天',
    industryRange: '$0–500 / 3–5 个工作日（需执照+对公）',
    simplified: true,
    note: '游戏简化了。真实备案是后续退税、正规清关的前提。',
    category: 'certificate',
  },
  {
    key: 'vat',
    label: 'VAT 增值税号（UK）',
    gameValue: '$150 / 5 天，税率 20%',
    industryRange: '注册通常免费 / 1–4 周；税率 20%',
    simplified: true,
    note: '游戏里注册要花钱且很快，真实是"免费但慢"。税率 20% 是准确的。',
    category: 'certificate',
  },
  {
    key: 'product_cert',
    label: '产品认证（CE/FCC/FDA）',
    gameValue: '$300–500 / 7–14 天',
    industryRange: '$300–3,000 / 1–8 周（按品类与实验室）',
    simplified: true,
    note: '游戏偏快偏便宜。认证周期经常是"卡住上架"的关键路径。',
    category: 'certificate',
  },

  // ===== 资金与汇率 =====
  {
    key: 'fx_loss',
    label: '汇损 / 汇率波动',
    gameValue: '未建模',
    industryRange: '±1%–3%（结汇时点不同差异很大）',
    simplified: true,
    note: '游戏里没有汇率。真实跨境利润薄时，汇损可以直接把毛利抹掉。',
    category: 'capital',
  },
  {
    key: 'fixed_cost',
    label: '固定运营成本',
    gameValue: '$10 + 店铺等级 × $15 / 天',
    industryRange: '随规模剧烈变化（人力是大头）',
    simplified: true,
    note: '游戏把人力折成了固定成本。真实请一个运营，月薪可能就是几十单的毛利。',
    category: 'capital',
  },
];

/** 按 key 取一条对照（UI 内联标注用） */
export function getBenchmark(key: string): BenchmarkEntry | undefined {
  return BENCHMARKS.find((b) => b.key === key);
}
