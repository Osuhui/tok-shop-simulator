// ============================================================
// 开店流程地图（P0-1）
// ------------------------------------------------------------
// 设计原则（docs/plans/Improvement_Plan_v2_2026-11-06.md 附录 A）：
// 1. 每步的"完成判定"必须能从现有 state **派生**，不允许写死"已读"；
// 2. 每步四个教学要素：为什么必须做 / 真实耗时 / 真实花费 / 常见坑；
// 3. 真实耗时与花费是"教学文案"，与游戏数值（gameValue）分开呈现，
//    因为游戏是沙盘（简化过的），照抄游戏值去开店会亏。
// 4. 顺序 = 真实链路：资质 → 货 → 上架 → 流量 → 履约 → 税 → 售后 → 回款 → 合规 → 复盘
// ============================================================
import type { CertId, GameState, ProductCategory, RegionId } from '../types';
import { getProduct } from '../data/products';
import { TAX_RULES } from '../data/taxRules';
import { getRequiredCertIds } from './OpeningSystem';

/** 流程分组：让 14 步看起来像 4 段流水线，而不是 14 个抽屉 */
export type FlowStage = 'entry' | 'product' | 'grow' | 'capital';

export const FLOW_STAGE_LABEL: Record<FlowStage, string> = {
  entry: '① 把店开起来（资质）',
  product: '② 有货可卖（选品 → 上架）',
  grow: '③ 卖出去并交付（流量 → 履约 → 售后）',
  capital: '④ 钱、税与复盘（能不能活下来）',
};

/** 流程派生只需要这些字段，便于 UI 传最小切片、测试构造状态 */
export type FlowState = Pick<
  GameState,
  | 'player'
  | 'certificates'
  | 'inventory'
  | 'orders'
  | 'tax'
  | 'reviews'
  | 'difficultyId'
  | 'mainCategory'
  | 'workflowFlags'
  | 'storyFlags'
>;

export type FlowStepId =
  | 'platform'
  | 'entity'
  | 'seller_verify'
  | 'receiving'
  | 'sourcing'
  | 'pricing'
  | 'listing'
  | 'traffic'
  | 'fulfillment'
  | 'tax'
  | 'after_sales'
  | 'funds'
  | 'product_compliance'
  | 'review';

export interface FlowStepDef {
  id: FlowStepId;
  /** 1..14，真实流程里的顺序 */
  index: number;
  stage: FlowStage;
  title: string;
  /** 为什么必须做（不做会怎样） */
  why: string;
  /** 真实世界的耗时（教学文案，不是游戏天数） */
  realDays: string;
  /** 真实世界的花费（教学文案） */
  realCost: string;
  /** 常见坑 */
  pitfall: string;
  /** 游戏内取值（P0-4：与真实区间对照，标注是否简化） */
  gameValue: string;
  /** 点"去做"跳转的面板；为空表示不需要跳转 */
  panel?: string;
  /** 本步涉及的证件，用于显示"办证"状态与未办提示 */
  certIds?: CertId[];
  /** 完成判定：必须能纯函数从 state 派生 */
  done: (state: FlowState) => boolean;
  /** 该步在当前存档是否适用（例如 SEA 站点不需要 VAT） */
  applicable?: (state: FlowState) => boolean;
  /** 不适用时的说明（展示在卡片上，避免玩家以为漏了什么） */
  notApplicableNote?: string;
}

/** 某证件是否 active */
function hasCert(state: FlowState, id: CertId): boolean {
  return state.certificates.some((c) => c.id === id && c.status === 'active');
}

/** 区域 × 类目 → 强制认证（与真实执法口径一致：电子类看 CE/FCC，美妆食品看 FDA） */
const PRODUCT_CERT_RULES: Record<RegionId, Partial<Record<ProductCategory, CertId[]>>> = {
  UK: { electronics: ['CE'], toys: ['CE'] },
  US: { electronics: ['FCC'], beauty: ['FDA'], snacks: ['FDA'] },
  SEA: {},
};

/** 按"库存里实际卖的商品类目"推导需要哪些认证；没有库存时退回到玩家选的主类目 */
export function getRequiredProductCerts(state: FlowState): CertId[] {
  const region = state.player.currentRegion;
  const rules = PRODUCT_CERT_RULES[region] ?? {};
  const categories = new Set<ProductCategory>();
  for (const item of state.inventory) {
    const product = getProduct(item.productId);
    if (product) categories.add(product.category);
  }
  if (categories.size === 0 && state.mainCategory) categories.add(state.mainCategory);

  const required = new Set<CertId>();
  for (const category of categories) {
    for (const certId of rules[category] ?? []) required.add(certId);
  }
  return [...required];
}

/** 该站点是否需要做流转税申报（游戏里 SEA 跨境小包税率为 0，视为无需申报） */
export function isTaxFilingRequired(region: RegionId): boolean {
  return TAX_RULES[region].rate > 0;
}

/** 14 步定义（顺序即真实流程顺序） */
export const FLOW_STEPS: FlowStepDef[] = [
  {
    id: 'platform',
    index: 1,
    stage: 'entry',
    title: '选平台 / 选站点',
    why: '站点决定客单价、佣金率、账期与合规门槛——同一款货在不同站点是两种完全不同的生意。',
    realDays: '1–3 天',
    realCost: '$0（店铺保证金另计）',
    pitfall: '类目选错要改店；站点与货源/物流不匹配，货到了却发不出去。',
    gameValue: '游戏里站点在开局选好，可去「店铺」切换已解锁站点',
    panel: 'shop',
    done: (state) => state.workflowFlags.platform_selected === true,
  },
  {
    id: 'entity',
    index: 2,
    stage: 'entry',
    title: '注册经营主体（营业执照）',
    why: '平台入驻、收款、海关备案、开票都挂在这个主体上；没有主体就无法合规收款与清关。',
    realDays: '3–10 个工作日',
    realCost: '¥300–1,500（个体户 / 有限公司不同）',
    pitfall: '经营范围没写「货物进出口」；没有对公账户，后面收款与退税全卡住。',
    gameValue: '游戏值：5 天 / $200（简化：真实要 3–10 个工作日，且需对公账户）',
    panel: 'compliance',
    certIds: ['BUSINESS_LICENSE'],
    applicable: (state) => getRequiredCertIds(state.difficultyId).includes('BUSINESS_LICENSE'),
    notApplicableNote: '轻松模式可先开业后补证，此步非必须',
    done: (state) => hasCert(state, 'BUSINESS_LICENSE'),
  },
  {
    id: 'seller_verify',
    index: 3,
    stage: 'entry',
    title: '平台入驻与实名审核',
    why: '过审前不能上架、不能收款；审核失败时店铺会被冻结，前期投入全部押在平台上。',
    realDays: '1–3 个工作日',
    realCost: '$0',
    pitfall: '身份证与执照信息不一致被驳回；店铺名/类目选错要重开。',
    gameValue: '游戏值：1 天 / $0（相对真实偏快）',
    panel: 'compliance',
    certIds: ['SELLER_VERIFY'],
    applicable: (state) => getRequiredCertIds(state.difficultyId).includes('SELLER_VERIFY'),
    notApplicableNote: '轻松模式可先开业后补证，此步非必须',
    done: (state) => hasCert(state, 'SELLER_VERIFY'),
  },
  {
    id: 'receiving',
    index: 4,
    stage: 'entry',
    title: '开通跨境收款账户',
    why: '平台只打款到持牌收款账户，钱要经过它才能回到国内——没有它，卖再多也拿不到钱。',
    realDays: '1–2 周（含 KYC 审核）',
    realCost: '提现费率 0.3–1% + 汇损（±3%）',
    pitfall: '主体与店铺不一致导致账户被冻结；只开了一个币种，收不了其他站点的钱。',
    gameValue: '游戏值：1 天 / $0 且无提现费（简化：真实有费率与汇损）',
    panel: 'compliance',
    certIds: ['RECEIVING_ACCOUNT'],
    applicable: (state) => getRequiredCertIds(state.difficultyId).includes('RECEIVING_ACCOUNT'),
    notApplicableNote: '轻松模式可先开业后补证，此步非必须',
    done: (state) => hasCert(state, 'RECEIVING_ACCOUNT'),
  },
  {
    id: 'sourcing',
    index: 5,
    stage: 'product',
    title: '选品与备货',
    why: '跨境没有「卖了再进货」的余地：账期和在途时间决定你能不能接单，断货会被平台降权。',
    realDays: '打样 3–7 天 + 大货 7–20 天',
    realCost: '样品费 + 货款（常见 30% 定金，MOQ 起订量压货）',
    pitfall: '只看采购价不看头程；没验货导致批量不良；断货被降权后再也起不来。',
    gameValue: '游戏里到货有在途天数，但无 MOQ 与验货环节（简化）',
    panel: 'sourcing',
    done: (state) => state.workflowFlags.sourcing_done === true,
  },
  {
    id: 'pricing',
    index: 6,
    stage: 'product',
    title: '成本核算与定价',
    why: '跨境毛利被佣金、头程、尾程、退货、汇损层层吃掉——拍脑袋定价必亏，且亏得悄无声息。',
    realDays: '当天',
    realCost: '$0（但决定生死）',
    pitfall: '只算采购价；忘了退货率与广告费；把「毛利」当成「净利」。',
    gameValue: '用「单位经济卡」算：售价 − 采购 − 佣金 − 运费 − 退货摊销 = 毛利',
    panel: 'unitEconomics',
    done: (state) => state.workflowFlags.pricing_reviewed === true,
  },
  {
    id: 'listing',
    index: 7,
    stage: 'product',
    title: '上架（标题 / 主图 / 类目）',
    why: '没有合规标题与正确类目就没有曝光；违规词还会被直接下架罚款。',
    realDays: '30 分钟–1 天',
    realCost: '$0',
    pitfall: '品牌词与绝对化用语（「最」「第一」）；图片侵权；类目错放导致限流。',
    gameValue: '游戏里会做违规词检测并罚款（简化：无主图与关键词权重）',
    panel: 'listing',
    done: (state) => state.workflowFlags.listing_created === true,
  },
  {
    id: 'traffic',
    index: 8,
    stage: 'grow',
    title: '获取流量（自然 / 达人 / 广告）',
    why: '跨境没有线下客流：流量要么买（广告）、要么借（达人）、要么慢慢攒（自然）。',
    realDays: '持续投入',
    realCost: '广告 ACOS 常见 15–40%；达人佣金 10–30% + 样品费',
    pitfall: '只看 GMV 不看 ACOS；达人佣金与样品成本没算进毛利，卖得越多亏得越多。',
    gameValue: '游戏里自然流量 + 达人带货 + 营销投流三路，ACOS 简化为活动花费',
    panel: 'talentHub',
    done: (state) => state.orders.length > 0,
  },
  {
    id: 'fulfillment',
    index: 9,
    stage: 'grow',
    title: '履约发货',
    why: '平台按发货时效考核：超时会取消订单、罚款、扣店铺分，直接影响后续流量。',
    realDays: '备货 1–3 天 + 头程/直邮 3–15 天',
    realCost: '头程 + 尾程 + 面单费',
    pitfall: '超时发货；面单信息错导致退回；丢件没有跟踪号无法申诉。',
    gameValue: '游戏里有发货时限与超时罚款（简化：无面单与丢件）',
    panel: 'logistics',
    done: (state) =>
      state.orders.some((o) => o.status === 'shipped' || o.status === 'inTransit' || o.status === 'delivered'),
  },
  {
    id: 'tax',
    index: 10,
    stage: 'grow',
    title: '清关与税务申报',
    why: '低报、不申报会扣货、罚款、封店；只有合规申报才能长期做下去。',
    realDays: 'VAT 注册 1–4 周；申报每月一次',
    realCost: '税金 + 代理记账费',
    pitfall: '把「双清包税」当合法；IOSS/递延没做，导致重复缴税。',
    gameValue: '游戏值：申报周期 30 天，逾期累积稽查风险（简化：无 IOSS/递延）',
    panel: 'tax',
    certIds: ['VAT'],
    applicable: (state) => isTaxFilingRequired(state.player.currentRegion),
    notApplicableNote: '你的站点走小包免税通道（游戏里税率为 0），但真实出口仍需报关与退税凭证。',
    done: (state) => !isTaxFilingRequired(state.player.currentRegion) || (state.tax.lastFilingDay ?? 0) > 0,
  },
  {
    id: 'after_sales',
    index: 11,
    stage: 'grow',
    title: '售后与评价',
    why: '退货率、差评率、纠纷率直接决定流量与账期；差评不处理会持续拉低转化。',
    realDays: '持续',
    realCost: '退货物流 + 仅退款损失',
    pitfall: '不理差评；退货当废品扔掉（其实可二次销售）；退款政策没写清楚引发纠纷。',
    gameValue: '游戏里差评可回复（提升声誉/复购），退货按固定比例摊销',
    panel: 'customerInteraction',
    applicable: (state) => state.reviews.length > 0,
    notApplicableNote: '暂时没有待处理评价；产生评价后可回来回复。',
    done: (state) => state.reviews.some((r) => Boolean(r.reply)),
  },
  {
    id: 'funds',
    index: 12,
    stage: 'capital',
    title: '资金回笼与结汇',
    why: '账面赚钱 ≠ 手里有钱：回款周期与押款是跨境最常见的死因，周转不上就断在最好的时候。',
    realDays: '账期 4–14 天 + 提现 1–3 天',
    realCost: '提现费 + 汇损（±3%）',
    pitfall: '没算平台保证金冻结；汇率波动吃掉利润；把账期当现金排采购。',
    gameValue: '游戏值：回款周期 SEA 4 天 / UK 5 天 / US 10 天（简化：无保证金、无汇损）',
    panel: 'finance',
    done: (state) => state.player.totalRevenue > 0,
  },
  {
    id: 'product_compliance',
    index: 13,
    stage: 'capital',
    title: '产品合规与知识产权',
    why: '缺认证会被扣货、下架、索赔；侵权可能直接封店并冻结货款。',
    realDays: '1–8 周',
    realCost: '$300–3,000（认证）/ 商标另计',
    pitfall: '认证范围不对（做了 CE 却卖到美国）；商标被抢注；外观专利侵权。',
    gameValue: '游戏里按站点×类目要求 CE / FCC / FDA（简化：缺 EPR、GPSR、UN38.3）',
    panel: 'compliance',
    applicable: (state) => getRequiredProductCerts(state).length > 0,
    notApplicableNote: '当前站点 × 类目没有额外强制认证；仍须遵守平台与知识产权规则。',
    done: (state) => getRequiredProductCerts(state).every((id) => hasCert(state, id)),
  },
  {
    id: 'review',
    index: 14,
    stage: 'capital',
    title: '复盘与迭代',
    why: '跨境是「选品—投放—履约—现金流」的循环，不复盘等于每一局都从零开始。',
    realDays: '15 分钟',
    realCost: '$0',
    pitfall: '只看结果不看归因（这单亏了到底是定价、退货，还是运费？）。',
    gameValue: '阅读归因报告至少 15 秒，或点击「我知道了，下次按建议改」后完成',
    panel: 'endReport',
    done: (state) => state.workflowFlags.report_reviewed === true,
  },
];

export interface FlowStepProgress {
  step: FlowStepDef;
  done: boolean;
  /** 当前存档是否需要这一步 */
  applicable: boolean;
  /** 是否是"下一步该做的"（第一个未完成的适用步骤） */
  active: boolean;
}

export interface FlowSummary {
  steps: FlowStepProgress[];
  /** 已完成步数（不含不适用的步骤） */
  done: number;
  /** 适用总步数 */
  total: number;
  /** 没有可做的下一步（全部完成） */
  finished: boolean;
  /** 下一步该做的（finished 时为 null） */
  next: FlowStepProgress | null;
}

/** 派生整张流程图（纯函数） */
export function deriveFlow(state: FlowState): FlowSummary {
  let nextMarked = false;
  const steps: FlowStepProgress[] = FLOW_STEPS.map((step) => {
    const applicable = step.applicable ? step.applicable(state) : true;
    const done = applicable ? step.done(state) : true;
    const active = applicable && !done && !nextMarked;
    if (active) nextMarked = true;
    return { step, done, applicable, active };
  });

  const applicableSteps = steps.filter((s) => s.applicable);
  const done = applicableSteps.filter((s) => s.done).length;
  return {
    steps,
    done,
    total: applicableSteps.length,
    finished: done >= applicableSteps.length,
    next: steps.find((s) => s.active) ?? null,
  };
}

// ============================================================
// 新手 7 步主线：把 14 个真实步骤压成 7 个「玩家能记住的关卡」
// 详细 14 步仍保留给流程地图/教学参考，主线进度按 7 步展示。
// ============================================================
export interface StarterStepDef {
  id: string;
  index: number;
  title: string;
  desc: string;
  stepIds: FlowStepId[];
}

export const STARTER_STEPS: StarterStepDef[] = [
  { id: 'open_shop', index: 1, title: '拿到开店资格', desc: '选站点、办证、开店', stepIds: ['platform', 'entity', 'seller_verify', 'receiving'] },
  { id: 'stock', index: 2, title: '选品备货', desc: '挑一款算得清账的货', stepIds: ['sourcing'] },
  { id: 'pricing', index: 3, title: '算账定价', desc: '看保本价，把售价定在能赚钱的位置', stepIds: ['pricing'] },
  { id: 'listing', index: 4, title: '上架开张', desc: '写合规标题，让商品能被搜到', stepIds: ['listing'] },
  { id: 'first_orders', index: 5, title: '出单并发出', desc: '拿到流量，把第一单发出去', stepIds: ['traffic', 'fulfillment'] },
  { id: 'cash_after_sales', index: 6, title: '回款与售后', desc: '处理评价，等钱回到账上', stepIds: ['after_sales', 'funds'] },
  { id: 'compliance_review', index: 7, title: '合规与复盘', desc: '税务/认证补齐，回看这一局', stepIds: ['tax', 'product_compliance', 'review'] },
];

export interface StarterStepProgress {
  def: StarterStepDef;
  done: boolean;
  active: boolean;
  panel?: string;
  /** 该关卡里实际未完成的下一个详细步骤 */
  nextStep?: FlowStepDef;
}

export interface StarterFlowSummary {
  steps: StarterStepProgress[];
  done: number;
  total: number;
  next: StarterStepProgress | null;
  finished: boolean;
}

export function deriveStarterFlow(state: FlowState): StarterFlowSummary {
  const detailed = deriveFlow(state);
  const byId = new Map(detailed.steps.map((item) => [item.step.id, item]));
  let activeMarked = false;
  const steps: StarterStepProgress[] = STARTER_STEPS.map((def) => {
    const members = def.stepIds.map((id) => byId.get(id)).filter((x): x is FlowStepProgress => Boolean(x));
    const applicable = members.filter((m) => m.applicable);
    const pending = applicable.filter((m) => !m.done);
    const done = pending.length === 0;
    const active = !done && !activeMarked;
    if (active) activeMarked = true;
    const nextStep = pending[0]?.step;
    return {
      def,
      done,
      active,
      panel: nextStep?.panel ?? pending[0]?.step.panel,
      nextStep,
    };
  });
  const done = steps.filter((s) => s.done).length;
  return {
    steps,
    done,
    total: steps.length,
    finished: done >= steps.length,
    next: steps.find((s) => s.active) ?? null,
  };
}

/** 只取"下一步该做什么"，供 HUD 提示条复用（避免多处各写一套启发式） */
export function getNextFlowStep(state: FlowState): FlowStepProgress | null {
  return deriveFlow(state).next;
}

/** 完成度（0..1），用于进度条 */
export function flowCompletion(summary: FlowSummary): number {
  return summary.total === 0 ? 1 : summary.done / summary.total;
}
