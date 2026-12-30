// ============================================================
// TokShop Simulator — 核心类型定义
// ============================================================

/** 区域ID */
export type RegionId = 'SEA' | 'UK' | 'US';

/** 商品风险等级 */
export type RiskLevel = 'genuine' | 'whiteLabel' | 'counterfeit';

/** 订单状态 */
export type OrderStatus =
  | 'pending'
  | 'processing'
  | 'shipped'
  | 'inTransit'
  | 'delivered'
  | 'cancelled'
  | 'refunded';

/** 物流方式 */
export type ShippingType = 'self' | 'overseas';

/** 达人层级 */
export type InfluencerTier = 'nano' | 'micro' | 'mid' | 'macro' | 'mega';

/** 达人状态 */
export type InfluencerStatus = 'available' | 'negotiating' | 'contracted' | 'coolingDown' | 'poached';

/** 事件类型 */
export type EventType = 'risk' | 'opportunity' | 'neutral';

/** 效果目标 */
export type EffectTarget =
  | 'gold'
  | 'healthScore'
  | 'reputation'
  | 'inventory'
  | 'order'
  | 'unlock';

/** 关系方 ID */
export type RelationId = 'supplier' | 'platform' | 'buyers' | 'rivals' | 'inner';

/** 规则效果类型（剧情节点通过 rule 命令修改经济规则） */
export type RuleEffect =
  | { kind: 'supply_block'; days: number }
  | { kind: 'cost_mult'; key: 'sourcing' | 'shipping' | 'operating'; mult: number; days: number }
  | { kind: 'traffic_mult'; mult: number; days: number }
  | { kind: 'event_prob_mult'; chainId: string; mult: number; days: number }
  | { kind: 'audit_risk'; delta: number }
  | { kind: 'action_lock'; scope: 'affiliate' | 'marketing'; days: number };

/** 游戏指令:统一效果总线,支持状态修改与剧情/系统触发(由 EffectBus 分发) */
export type GameCommand =
  | { type: 'gold'; value: number; target?: string; description?: string }
  | { type: 'healthScore'; value: number; target?: string; description?: string }
  | { type: 'reputation'; value: number; target?: string; description?: string }
  | { type: 'inventory'; target: string; value: number; description?: string }
  | { type: 'grantCertificate'; certId: string; description?: string }
  | { type: 'applyCertificate'; certId: CertId; description?: string } // 剧情链"一键申请办证"：store 层经 applyCertificate 施加（扣费+进入办理中+防重）
  | { type: 'sendMessage'; from: string; title: string; body: string; description?: string }
  // 故事线新增指令（附录 C.2.2）
  | { type: 'loan'; principal: number; repayAmount: number; dueInDays: number; loanType?: 'payday' | 'bank'; description?: string }
  | { type: 'flag'; id: string; value?: boolean; description?: string }
  | { type: 'rule'; rule: RuleEffect; description?: string }
  | { type: 'pact'; pact: Omit<Pact, 'sinceDay'>; description?: string }
  | { type: 'relation'; target: RelationId; delta: number; tag?: string; description?: string };

/** 游戏速度 */
export type GameSpeed = 'pause' | '1x' | '2x' | '4x' | '8x';

/** 游戏阶段 */
export type GamePhase = 'menu' | 'playing' | 'event' | 'gameOver' | 'victory';

/** 仓库类型 */
export type WarehouseType = 'self' | 'overseas';

// ============================================================
// 玩家
// ============================================================

export interface PlayerState {
  gold: number;
  shopLevel: number;
  healthScore: number;
  reputation: number;
  currentRegion: RegionId;
  unlockedRegions: RegionId[];
  day: number;
  totalOrdersCompleted: number;
  totalRevenue: number;
  totalFines: number;
  /** 进入当前等级那一刻的累计营收基线（升级进度按“本等级新增”计算，防止挂机后连点升级） */
  levelStartRevenue: number;
  /** 进入当前等级那一刻的累计完成订单基线 */
  levelStartOrders: number;
}

// ============================================================
// 商品 & 库存
// ============================================================

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  cost: number;
  basePrice: number;
  volume: number;
  weight: number;
  riskLevel: RiskLevel;
  certifications: string[];
  /** 选品趋势：影响自然流量系数与达人匹配意愿 */
  trend?: 'rising' | 'peak' | 'declining' | 'dead';
  regionAvailability: RegionId[];
  tags: string[];
  modelPath?: string;
  description: string;
  /** 采购到货天数（按区域） */
  sourcingLeadTime: Record<RegionId, number>;
}

export type ProductCategory =
  | 'electronics'
  | 'fashion'
  | 'beauty'
  | 'home'
  | 'toys'
  | 'snacks'
  | 'accessories'
  | 'sports'
  | 'pets';

export interface InventoryItem {
  productId: string;
  quantity: number;
  inboundQuantity: number;
  warehouseType: WarehouseType;
  storageFeePerDay?: number;
  /** 到货日期（游戏day） */
  arrivalDay?: number;
  /** 是否已上架（开张营业）：自然流量仅从已上架库存产生 */
  isListed?: boolean;
  /** 上架时使用的标题（用于展示） */
  listedTitle?: string;
  /** 售价（上架时设定，影响自然流量订单的成交价） */
  sellingPrice?: number;
  /** 实际采购单价（含身份/批量折扣）；旧存档缺省时按商品标准成本 */
  unitCost?: number;
}

// ============================================================
// 订单
// ============================================================

export interface Order {
  orderId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  shippingCost: number;
  platformFeeRate: number;
  status: OrderStatus;
  shippingType: ShippingType;
  region: RegionId;
  createdAt: number;
  deadline: number;
  influencerId?: string;
  influencerCommission?: number;
  promotionId?: string;
  isCOD: boolean;
  expectedPaymentDay: number;
  /** 是否已结算（回款+成本计入 P&L 后标记，避免每日重复计入） */
  paid?: boolean;
  /** 该订单代收的流转税（顾客支付，商家代缴，不计入营收） */
  taxAmount?: number;
}

// ============================================================
// 现金账本（所有金币变动的唯一记录，见 engine/cash.ts）
// ============================================================

export type CashKind =
  // 经营收入
  | 'orderRevenue'
  | 'otherRevenue'
  // 经营支出
  | 'refund'
  | 'platformFee'
  | 'influencerCommission'
  | 'shipping'
  | 'storage'
  | 'operating'
  | 'sourcing'
  | 'salary'
  | 'marketing'
  | 'fine'
  | 'certificate'
  | 'upgrade'
  | 'customerService'
  | 'eventExpense'
  | 'investorShare'
  | 'otherExpense'
  // 融资
  | 'loanIn'
  | 'loanRepay'
  | 'loanPenalty'
  // 税务（代收代缴）
  | 'taxCollected'
  | 'taxPaid';

export interface CashEntry {
  day: number;
  kind: CashKind;
  /** 正数进账、负数出账 */
  amount: number;
  label?: string;
}

// ============================================================
// 达人
// ============================================================

export interface Influencer {
  id: string;
  name: string;
  avatar: string;
  region: RegionId;
  followers: number;
  tier: InfluencerTier;
  categoryTags: string[];
  baseCommission: number;
  baseWillingness: number;
  minHealthRequired: number;
  bio: string;
  recentPerformance: number;
  baseOrderVolume: number;
  status: InfluencerStatus;
  cooldownRemaining: number;
}

// ============================================================
// 区域
// ============================================================

export interface RegionConfig {
  id: RegionId;
  name: string;
  nameCN: string;
  unlockRequirement: {
    shopLevel: number;
    totalRevenue: number;
  };
  customerPriceRange: [number, number];
  logisticsSpeed: number;
  paymentCycle: number;
  codRejectRate: number;
  returnRate: number;
  complianceDifficulty: number;
  hotCategories: string[];
  platformFeeRate: number;
  dailyOrganicTraffic: number;
  supportsCOD: boolean;
  requiresOverseasWarehouse: boolean;
  /** 跨境运费率（每kg / 每m³） */
  shippingRates: {
    perKg: number;
    perCubic: number;
  };
  /** 尾程运费最低收费（缺省 $5.99）；低客单价市场可设更低的起步价 */
  minShippingCost?: number;
  /** 海外仓仓储费 / 件 / 天 */
  overseasStorageFee: number;
}

// ============================================================
// 随机事件
// ============================================================

export interface GameEvent {
  id: string;
  title: string;
  description: string;
  type: EventType;
  triggerCondition: EventCondition;
  choices: EventChoice[];
  cooldownDays: number;
  chainId?: string;
  chainStage?: number;
}

/** 证件 ID(L0 开店前置 / L1 运营进阶) */
export type CertId =
  | 'SELLER_VERIFY' | 'BUSINESS_LICENSE' | 'RECEIVING_ACCOUNT' | 'CUSTOMS_REG'
  | 'CE' | 'FCC' | 'FDA' | 'VAT' | 'TRADEMARK' | 'BRAND_AUTH';

/** 证件状态 */
export interface Certificate {
  id: CertId;
  name: string;
  layer: 'L0' | 'L1';
  region?: RegionId;
  cost: number;
  leadTimeDays: number;
  status: 'none' | 'applying' | 'active' | 'expired';
  appliedDay?: number;
  grantedDay?: number;
  unlocks: string[];
}

export interface EventCondition {
  region?: RegionId;
  minDay?: number;
  maxDay?: number;
  minHealthScore?: number;
  maxHealthScore?: number;
  minShopLevel?: number;
  hasProductId?: string;
  minPendingOrders?: number;
  minAuditRisk?: number; // 稽查风险达到阈值才触发（税务稽查事件）
  identityId?: string; // 仅特定身份可见（身份专属剧情）
  openingCert?: CertId; // 筹备开店链：该证须是本难度开业要求且当前未申请/未持有才引导
  probability: number;
}

export interface EventChoice {
  id: string;
  text: string;
  successRate: number;
  cost?: number;
  successEffects: GameEffect[];
  failEffects: GameEffect[];
}

export type GameEffect = GameCommand;

// ============================================================
// 税务
// ============================================================
export interface TaxRule {
  region: RegionId;
  type: 'VAT' | 'SALES_TAX' | 'GST';
  rate: number;
  filingCycleDays: number;
}

export interface PlayerTaxState {
  taxOwed: number;
  lastFilingDay: number;
  vatRegistered: boolean;
  auditRisk: number; // 0..1 漏报累计稽查风险
  lastAuditDay: number;
  latePenalty?: number; // 逾期滞纳金累计（每逾期周期按欠税比例加收，申报缴清后清零）
  lastPenaltyDay?: number; // 已计滞纳金覆盖到的申报周期截止日，防止同日重复或每日复利
}

// ============================================================
// 竞争对手
// ============================================================
export type CompetitorTier = 'budget' | 'mid' | 'premium';

export interface Competitor {
  id: string;
  name: string;
  tier: CompetitorTier;
  mainCategory: ProductCategory;
  priceStrategy: 'low' | 'mid' | 'premium';
  marketShare: number; // 0..1
  aggressive: number;  // 0..1
  poachedInfluencerIds: string[];
}

// ============================================================
// 员工
// ============================================================
export type EmployeeRole = 'cs' | 'ops' | 'packer';

export interface Employee {
  id: string;
  role: EmployeeRole;
  name: string;
  salary: number;
  hiredDay: number;
}

// ============================================================
// 营销
// ============================================================
export type CampaignType = 'ads' | 'seo' | 'social' | 'platformEvent';

export interface MarketingCampaign {
  id: string;
  type: CampaignType;
  spend: number;
  startedDay: number;
  durationDays: number;
  monthly: boolean;
  endedDay?: number;
  generatedOrders?: number;
  generatedUnits?: number;
  generatedRevenue?: number;
}

// ============================================================
// 促销（Phase 2-2）
// ============================================================
export interface Promotion {
  id: string;
  productId: string;
  warehouseType: WarehouseType;
  discountPercent: number;  // 0-100，如 20 表示打 8 折
  startedDay: number;
  durationDays: number;
  costPerDay: number;       // 促销期间的平台费用/天
  generatedOrders?: number;
}

// ============================================================
// 选品研究（Phase 2-3）
// ============================================================
export interface MarketInsight {
  id: string;
  type: 'trend_forecast' | 'competitor_analysis' | 'customer_preference';
  discoveredDay: number;
  expiresDay: number;
  data: {
    upcomingHotCategories?: ProductCategory[];  // trend_forecast: 下一季热门品类
    competitorWeakness?: ProductCategory[];      // competitor_analysis: 竞品薄弱品类
    customerDemand?: Record<ProductCategory, number>; // customer_preference: 顾客需求强度
  };
}

export interface InsightBuff {
  id: string;
  type: 'sourcing_discount' | 'traffic_boost' | 'conversion_rate';
  value: number;  // 增益数值（折扣率/流量加成/转化率提升）
  startedDay: number;
  expiresDay: number;
  source: string; // 来源洞察 ID
}

// ============================================================
// 贷款
// ============================================================
export type LoanType = 'payday' | 'bank';

export interface Loan {
  id: string;
  type: LoanType;
  principal: number;
  repayAmount: number;
  dueDay: number;
  takenDay: number;
  healthPenalty?: number; // 该笔逾期贷款已扣健康分，达到上限后停止扣分
}

// ============================================================
// 物流承运商
// ============================================================
export type CarrierId = 'rabbit' | 'eagle' | 'whale';

export interface Carrier {
  id: CarrierId;
  name: string;
  speedDays: number;
  costMultiplier: number;
  reliability: number;
  regions: RegionId[];
}

// ============================================================
// 评价 / 复购 / 客户互动
// ============================================================
export type ReviewSentiment = 'positive' | 'neutral' | 'negative';

/** 回复选项类型 */
export type ReplyOptionType =
  | 'thank_you'       // 感谢（通用）
  | 'apologize'       // 道歉（差评专用）
  | 'offer_coupon'    // 提供优惠券（中差评专用，有成本）
  | 'invite_return';  // 邀请再次光临（好评专用）

/** 回复效果 */
export interface ReplyEffect {
  reputationDelta: number;
  conversionBoost: number; // 复购率提升（0-1）
  cost: number;            // 回复成本（如优惠券）
}

export interface Review {
  id: string;
  orderId: string;
  sentiment: ReviewSentiment;
  day: number;
  comment: string;
  /** 玩家回复 */
  reply?: string;
  /** 回复类型 */
  replyType?: ReplyOptionType;
  /** 回复日期 */
  repliedAt?: number;
  replySource?: 'player' | 'employee';
}

// ============================================================
// 身份 / 难度
// ============================================================
export type IdentityId = 'entrepreneur' | 'veteran' | 'student';
export type DifficultyId = 'easy' | 'normal' | 'hard';

export interface IdentityConfig {
  id: IdentityId;
  name: string;
  startGold: number;
  startShopLevel: number;
  startReputation: number;
  loan?: { amount: number; dueInDays: number; repay: number };
  purchaseDiscount?: number;
  influencerWillingnessBonus?: number;
  preownedCerts: CertId[];
  storyChainId: string;
}

export interface DifficultyConfig {
  id: DifficultyId;
  blockOpening: boolean;
  requiredBeforeOpening: CertId[];
  gracePeriodDays: number;
  startGoldMultiplier: number;
  penaltyMultiplier: number;
}

// ============================================================
// 通知
// ============================================================

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'danger';
  timestamp: number;
  /** 游戏天数；系统通知用于节流与展示，旧存档可能缺失 */
  day?: number;
  read: boolean;
}

// ============================================================
// 经营目标（按难度配置，用于看板进度与通关判定）
// ============================================================
export interface GameGoal {
  day: number;                 // 目标天数（在该天前达成等级+净资产即通关）
  shopLevel: number;           // 目标店铺等级
  netWorth: number;            // 目标净资产（现金+库存-待还贷款）
  label: string;               // 目标一句话描述
}

// ============================================================
// 成就系统
// ============================================================
export type AchievementCategory = 'business' | 'finance' | 'compliance' | 'growth' | 'social' | 'reputation';

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  icon: string;
  /** 纯函数判定：满足条件即解锁（只读 state，禁止改写经济字段） */
  condition: (state: GameState) => boolean;
}

export interface AchievementProgress {
  id: string;
  unlocked: boolean;
  unlockedDay?: number;
}

export interface MetricHistory {
  days?: number[];
  netWorth: number[];
  revenue: number[];
  expense: number[];
  orders: number[];
}

// ============================================================
// 故事线系统（附录 C.2）
// ============================================================

/** 剧情日志条目：记录玩家的每个重要选择 */
export interface StoryLogEntry {
  day: number;
  nodeId: string;
  choiceId: string;
  act: 1 | 2 | 3 | 4;
  snapshot: { netWorth: number; reputation: number; gold: number };
}

/** 关系状态：信任值 + 标签 */
export interface RelationState {
  trust: number;
  tags: string[];
}

/** 契约：融资/独家/出售等不可逆结果 */
export interface Pact {
  kind: 'investor' | 'partner' | 'exclusive' | 'sold';
  share?: number;
  sinceDay: number;
  note: string;
}

/** 激活中的规则效果（带过期天数） */
export type ActiveRule = RuleEffect & { untilDay: number };

/** 预告（foreshadowing）：提前告知玩家即将发生的事件 */
export interface StoryPreview {
  nodeId: string;
  title: string;
  hint: string;
  triggerDay: number;
}

// ============================================================
// 全局游戏状态
// ============================================================

export interface GameState {
  player: PlayerState;
  inventory: InventoryItem[];
  orders: Order[];
  influencers: Influencer[];
  notifications: Notification[];
  gameSpeed: GameSpeed;
  gamePhase: GamePhase;
  /** 结束原因（破产 / 健康分归零关店 / 超过目标期限 / 通关），仅 gameOver 或 victory 时有意义 */
  endReason?: 'bankrupt' | 'deadline' | 'victory' | 'healthZero';
  activePanel: string | null;
  activeScene: string;
  todayRevenue: number;
  todayExpenses: number;
  todayOrdersCount: number;
  eventCooldowns: Record<string, number>;   // eventId -> 可再次触发（冷却到期）的游戏 day
  certificates: Certificate[];               // 已办理 / 办理中的证件
  competitors: Competitor[];                 // 竞争对手 AI
  competitionPressure: number;                 // 自然流量受竞品压制系数(0..1)
  employees: Employee[];                    // 员工
  tax: PlayerTaxState;                      // 税务状态
  campaigns: MarketingCampaign[];           // 营销活动
  promotions: Promotion[];                  // 促销活动（Phase 2-2）
  marketInsights: MarketInsight[];          // 市场研究结果（Phase 2-3）
  insightBuffs: InsightBuff[];              // 洞察增益效果（Phase 2-3）
  loans: Loan[];                            // 贷款
  reviews: Review[];                        // 评价 / 复购
  carrierId: CarrierId;                     // 当前物流承运商
  onboardingRewardClaimed?: boolean;          // 新手引导完成奖励（$500）是否已发放（可选，缺省视为未发）
  lastInventoryWarning?: number;              // 上次库存预警的游戏天数（用于节流，每5天最多一次）
  season: number;                           // 当前季节索引（由天数推导）
  hotCategories: ProductCategory[];         // 当季热门品类（趋势 / 季节驱动）
  identityId?: IdentityId;
  difficultyId?: DifficultyId;
  /** 本局唯一 ID：用于跨局最佳纪录幂等去重，不进经济计算 */
  runId?: string;
  mainCategory?: ProductCategory;
  goal?: GameGoal;                        // 当前档位的经营目标（用于进度展示与通关判定）
  activeChainId?: string;                 // 玩家当前身份绑定的剧情链（用于按序推进）
  netWorthHistory?: number[];             // 近 7 日净资产快照（用于看板"预计剩余天数"推算）
  achievements: AchievementProgress[];    // 成就解锁进度（纯观测，每日由 achievementProcessor 评估）
  metricsHistory?: MetricHistory;        // 经营指标历史（净资产/营收/支出/订单，按日滚动，供数据看板可视化）
  cashLedger: CashEntry[];               // 近几日的现金流水（报表与对账的唯一来源）
  cashTotal: number;                     // 历史累计现金变动（与流水并行，用于全周期对账）
  // 教学流程：只记录玩家明确完成的动作，避免自动上架/初始库存冒充玩家操作
  workflowFlags: Record<string, boolean>;
  // 故事线字段（附录 C.2.1）
  storyFlags: Record<string, boolean>;   // 剧情标记：世界观事实
  storyLog: StoryLogEntry[];             // 剧情日志：结局回顾的唯一来源
  /** 经营行为累计的关系信任进度（里程碑计数，见 RelationshipSystem） */
  relationProgress?: Record<string, number>;
  relations: Record<RelationId, RelationState>;  // 关系账本：5 方 × (信任值 + 标签)
  pact?: Pact;                           // 契约：融资/独家/出售等不可逆结果
  activeRules: ActiveRule[];             // 激活中的规则效果（每日清理过期项）
  upcoming?: StoryPreview;               // 预告：即将发生的剧情节点
}

// ============================================================
// 存档
// ============================================================

export interface SaveData {
  version: string;
  timestamp: number;
  slotName: string;
  state: GameState;
}

// ============================================================
// 初始状态常量
// ============================================================

export const INITIAL_PLAYER_STATE: PlayerState = {
  gold: 2000,
  shopLevel: 1,
  healthScore: 5.0,
  reputation: 50,
  currentRegion: 'SEA',
  unlockedRegions: ['SEA'],
  day: 1,
  totalOrdersCompleted: 0,
  totalRevenue: 0,
  totalFines: 0,
  levelStartRevenue: 0,
  levelStartOrders: 0,
};

/** 关系账本初始值（5 方 × trust=0 / 空标签）——开局、存档补全、测试夹具共用一份定义 */
export function createInitialRelations(): Record<RelationId, RelationState> {
  return {
    supplier: { trust: 0, tags: [] },
    platform: { trust: 0, tags: [] },
    buyers: { trust: 0, tags: [] },
    rivals: { trust: 0, tags: [] },
    inner: { trust: 0, tags: [] },
  };
}

export const SPEED_LABELS: Record<GameSpeed, string> = {
  pause: '⏸️ 暂停',
  '1x': '▶️ 1x',
  '2x': '⏩ 2x',
  '4x': '⏩⏩ 4x',
  '8x': '🚀 8x',
};

export const SPEED_DAY_DURATION_MS: Record<Exclude<GameSpeed, 'pause'>, number> = {
  '1x': 30_000,
  '2x': 15_000,
  '4x': 7_500,
  '8x': 3_750,
};
