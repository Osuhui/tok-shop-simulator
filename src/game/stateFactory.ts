// ============================================================
// 开局状态工厂：generateInitialState 的唯一实现
// ------------------------------------------------------------
// 之前 gameStore 与 balance.sim.test.ts 各写了一份"开局状态"，
// 每新增一个 GameState 字段就得人肉改两处，漏一处即编译红/运行时缺字段。
// 现在两边都从这里取，新增字段只需改这一个文件（并由 GameState 类型强制补齐）。
// ============================================================
import type {
  CashEntry,
  Certificate,
  GameState,
  IdentityId,
  DifficultyId,
  Loan,
  ProductCategory,
  RegionId,
} from './types';
import { INITIAL_PLAYER_STATE, createInitialRelations } from './types';
import { IDENTITIES } from './data/identities';
import { DIFFICULTIES } from './data/difficulties';
import { getGoalForConfig } from './data/goals';
import { OPENING_CHAIN_ID } from './data/storyChains';
import { CERT_DEFINITION_MAP } from './data/certificates';
import { seasonForDay } from './data/seasonConfig';
import { INFLUENCERS } from './data/influencers';
import { createInitialTax } from './systems/TaxSystem';
import { createInitialCompetitors } from './systems/CompetitionSystem';
import { createInitialEmployees } from './systems/EmployeeSystem';
import { createInitialAchievements } from './systems/AchievementSystem';
import { createInitialMetricsHistory } from './systems/MetricsSystem';
import { getRequiredCertIds } from './systems/OpeningSystem';
import { getProduct } from './data/products';
import { getRegionConfig } from './data/regions';
import { suggestProfitableSellingPrice } from './systems/UnitEconomics';

export type NewGameOptions = {
  identityId?: IdentityId;
  difficultyId?: DifficultyId;
  region?: RegionId;
  mainCategory?: ProductCategory;
};

/**
 * 本局唯一 ID：不能用 Math.random()。
 * 无头标定会替换全局 Math.random 作为确定性随机源，stateFactory 里消耗一次随机数
 * 会让后续全部模拟序列偏移，破坏 calibration.txt 基线（Round 36 的教训）。
 */
let runIdCounter = 0;
function nextRunId(): string {
  runIdCounter += 1;
  return `run-${Date.now().toString(36)}-${runIdCounter.toString(36)}`;
}

export function generateInitialState(opts: NewGameOptions = {}): GameState {
  const identityId = opts.identityId ?? 'entrepreneur';
  const difficultyId = opts.difficultyId ?? 'normal';
  const identity = IDENTITIES[identityId];
  const difficulty = DIFFICULTIES[difficultyId];
  const region = opts.region ?? INITIAL_PLAYER_STATE.currentRegion;
  const goal = getGoalForConfig(difficultyId, region);

  const player = {
    ...INITIAL_PLAYER_STATE,
    gold: Math.round(identity.startGold * difficulty.startGoldMultiplier),
    shopLevel: identity.startShopLevel,
    reputation: identity.startReputation,
    currentRegion: region,
  };

  // 身份自带资质 -> 直接 active
  const certificates: Certificate[] = identity.preownedCerts.map((id) => {
    const def = CERT_DEFINITION_MAP[id];
    return {
      id: def.id,
      name: def.name,
      layer: def.layer,
      region: def.region,
      cost: def.cost,
      leadTimeDays: def.leadTimeDays,
      status: 'active' as const,
      unlocks: def.unlocks,
    };
  });

  // 身份启动贷款
  const loans: Loan[] = [];
  const startLedger: CashEntry[] = [];
  if (identity.loan) {
    loans.push({
      id: 'loan-init',
      type: 'payday',
      principal: identity.loan.amount,
      repayAmount: identity.loan.repay,
      dueDay: identity.loan.dueInDays,
      takenDay: 0,
    });
    player.gold += identity.loan.amount;
    startLedger.push({ day: 0, kind: 'loanIn', amount: identity.loan.amount, label: '身份启动贷款' });
  }

  // 初始库存开局即上架：自然流量生成本就受 isShopOpen 门控（FinanceSystem.generateOrganicOrders），
  // 店未开不来单、开了立刻来单——保证 normal/hard「办证开业」后绝不卡在「有货却无单」的死胡同。
  // 新采购到的货仍默认未上架（SourcingSystem），保留「上架开张」机制与教学。
  const initiallyListed = true;
  const initialStock: { productId: string; quantity: number; inboundQuantity: number; warehouseType: 'self'; isListed: boolean; sellingPrice?: number }[] = [
    { productId: 'prod_stanup_cup', quantity: 30, inboundQuantity: 0, warehouseType: 'self', isListed: initiallyListed },
    { productId: 'prod_novelty_snacks', quantity: 50, inboundQuantity: 0, warehouseType: 'self', isListed: initiallyListed },
    { productId: 'prod_resistance_bands', quantity: 20, inboundQuantity: 0, warehouseType: 'self', isListed: initiallyListed },
  ];
  // 首局默认价必须能赚钱：给初始库存写入「可盈利建议价」，避免新手什么都没调就先亏一轮。
  const inventory = initialStock.map((item) => {
    const product = getProduct(item.productId);
    if (!product) return item;
    const suggestion = suggestProfitableSellingPrice(product, region, player.healthScore);
    // 只有当地最低成交价可能跌破保本价时才锁定建议价（如东南亚）；
    // UK/US 的初始库存本来就在盈利区间，保留原有的价格浮动与需求口径，避免破坏既存标定。
    const floorPrice = getRegionConfig(region).customerPriceRange[0];
    if (!suggestion.viable || floorPrice >= suggestion.breakEvenPrice) return item;
    return { ...item, sellingPrice: suggestion.price };
  });

  return {
    player,
    inventory,
    orders: [],
    influencers: [...INFLUENCERS],
    gameSpeed: '1x',
    gamePhase: 'menu',
    activePanel: null,
    activeScene: 'office',
    todayRevenue: 0,
    todayExpenses: 0,
    todayOrdersCount: 0,
    notifications: [],
    certificates,
    eventCooldowns: {},
    competitors: createInitialCompetitors(region),
    competitionPressure: 1,
    employees: createInitialEmployees(),
    tax: createInitialTax(),
    campaigns: [],
    promotions: [],
    marketInsights: [],
    insightBuffs: [],
    loans,
    reviews: [],
    carrierId: 'rabbit',
    season: 0,
    hotCategories: seasonForDay(0).hotCategories,
    identityId,
    difficultyId,
    runId: nextRunId(),
    mainCategory: opts.mainCategory,
    goal,
    achievements: createInitialAchievements(),
    metricsHistory: createInitialMetricsHistory(),
    // 需开业证件的难度（normal/hard）开局先走"筹备开店"剧情链引导办证；easy 直接开业走身份链
    activeChainId: getRequiredCertIds(difficultyId).length > 0 ? OPENING_CHAIN_ID : IDENTITIES[identityId].storyChainId,
    netWorthHistory: [],
    onboardingRewardClaimed: false,
    cashLedger: startLedger,
    cashTotal: startLedger.reduce((sum, e) => sum + e.amount, 0),
    workflowFlags: { platform_selected: true },
    // 故事线字段（附录 C.2.1）
    storyFlags: {},
    storyLog: [],
    relations: createInitialRelations(),
    relationProgress: {},
    pact: undefined,
    activeRules: [],
    upcoming: undefined,
  };
}
