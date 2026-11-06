// ============================================================
// 核心游戏 Zustand Store
// ============================================================
import { create } from 'zustand';
import { useTimeStore } from './timeStore';
import type {
  GameState,
  MetricHistory,
  GameSpeed,
  RegionId,
  Notification,
  IdentityId,
  DifficultyId,
  ProductCategory,
  Certificate,
  CertId,
  Loan,
  LoanType,
  EmployeeRole,
  CampaignType,
  Promotion,
  CarrierId,
  GameCommand,
  CashEntry,
} from '../game/types';
import { INITIAL_PLAYER_STATE } from '../game/types';
import { GameLoop } from '../game/engine/GameLoop';
import { SourcingSystem, purchaseDiscount } from '../game/systems/SourcingSystem';
import { getActiveBuffMults, conductResearch as conductResearchFn } from '../game/systems/MarketResearchSystem';
import { replyToReview } from '../game/systems/CustomerInteractionSystem';
import { ListingSystem } from '../game/systems/ListingSystem';
import { AffiliateSystem } from '../game/systems/AffiliateSystem';
import { ship as shipFulfillment } from '../game/systems/Fulfillment';
import { calculateSellPrice } from '../game/engine/formulas';
import { RegionSystem } from '../game/systems/RegionSystem';
import { getRegionConfig } from '../game/data/regions';
import { applyUpgrade } from '../game/systems/ShopSystem';
import { createInitialTax } from '../game/systems/TaxSystem';
import { createInitialCompetitors } from '../game/systems/CompetitionSystem';
import { createInitialEmployees, hireEmployee as hireEmployeeFn } from '../game/systems/EmployeeSystem';
import { fileTax as fileTaxFn } from '../game/systems/TaxSystem';
import { startCertificateApplication } from '../game/systems/TaskSystem';
import { takeLoan as takeLoanFn, repayLoan as repayLoanFn } from '../game/systems/LoanSystem';
import { startCampaign as startCampaignFn } from '../game/systems/MarketingSystem';
import { selectCarrier as selectCarrierFn } from '../game/systems/CarriersSystem';
import { addCash, round2 } from '../game/engine/cash';
import { IDENTITIES } from '../game/data/identities';
import { DIFFICULTIES } from '../game/data/difficulties';
import { GOALS } from '../game/data/goals';
import { OPENING_CHAIN_ID } from '../game/data/storyChains';
import { ACHIEVEMENTS } from '../game/data/achievements';
import { seasonForDay } from '../game/data/seasonConfig';
import { CERT_DEFINITION_MAP } from '../game/data/certificates';
import { SaveSystem } from '../game/systems/SaveSystem';
import { createInitialAchievements } from '../game/systems/AchievementSystem';
import { createInitialMetricsHistory } from '../game/systems/MetricsSystem';
import { audioManager } from '../utils/audio';
import { getProduct } from '../game/data/products';
import { getInfluencer, INFLUENCERS as INFLUENCERS_DATA } from '../game/data/influencers';
import { EVENTS } from '../game/data/events';
import { tryTriggerEvent, driveChainEvent, resolveEventChoice } from '../game/engine/EventEngine';
import { pickStoryNode, recordStoryChoice } from '../game/engine/StoryDirector';
import { ALL_STORY_NODES } from '../game/data/storyNodes';
import { applyCommands } from '../game/engine/EffectBus';
import { runDay } from '../game/engine/DayProcessor';
import { nextCooldownDay } from '../game/engine/StoryEngine';
import { isShopOpen, getRequiredCertIds, getMissingCerts } from '../game/systems/OpeningSystem';
import { fxBus } from '../game/fxBus';
import type { GameEvent } from '../game/types';

interface GameStore extends GameState {
  // 时间
  gameLoop: GameLoop;

  // Actions
  initNewGame: (opts?: NewGameOptions) => void;
  tick: (deltaMs: number) => void;
  setGameSpeed: (speed: GameSpeed) => void;
  skipToNextDay: () => void;

  // 选品
  purchaseProduct: (productId: string, quantity: number, warehouseType: 'self' | 'overseas') => { success: boolean; error?: string };
  setActivePanel: (panelId: string | null) => void;
  setActiveScene: (scene: string) => void;

  // 上架 & 合规
  checkAndListProduct: (productId: string, title: string) => { passed: boolean; violations: string[]; penaltyLevel: string };
  updateSellingPrice: (productId: string, warehouseType: 'self' | 'overseas', newPrice: number) => void;

  // 达人合作
  initiateAffiliate: (influencerId: string, productId: string, commission: number) => { success: boolean; message: string; ordersCount: number };

  // 物流
  shipOrder: (orderId: string) => { success: boolean; error?: string; shippingCost: number };

  // 区域
  unlockRegion: (regionId: RegionId) => { success: boolean; message: string };
  switchRegion: (regionId: RegionId) => { success: boolean; message: string };

  // 店铺升级
  upgradeShop: () => void;

  // 税务
  fileTax: () => { success: boolean; message: string };

  // 贷款现金流
  takeLoan: (type: LoanType) => { success: boolean; message: string };
  repayLoan: (loanId: string) => { success: boolean; message: string };

  // 员工
  hireEmployee: (role: EmployeeRole) => { success: boolean; message: string };

  // 证件 / 开业
  applyCertificate: (certId: CertId) => { success: boolean; message: string };
  applyAllOpeningCerts: () => void;

  // 营销
  startCampaign: (type: CampaignType, spend: number) => { success: boolean; message: string };

  // 促销（Phase 2-2）
  startPromotion: (productId: string, warehouseType: 'self' | 'overseas', discountPercent: number, durationDays: number) => { success: boolean; message: string };
  stopPromotion: (promotionId: string) => void;

  // 选品研究（Phase 2-3）
  conductResearch: (type: 'trend_forecast' | 'competitor_analysis' | 'customer_preference') => { success: boolean; message: string };

  // 客户互动（Phase 2-4）
  replyReview: (reviewId: string, replyType: import('../game/types').ReplyOptionType) => { success: boolean; message: string };

  // 物流承运商
  selectCarrier: (carrierId: CarrierId) => void;

  // 存档
  saveGame: (slot: number, name?: string) => Promise<boolean>;
  loadGame: (slot: number) => Promise<boolean>;
  deleteSave: (slot: number) => Promise<boolean>;

  // 通知
  addNotification: (title: string, message: string, type: Notification['type']) => void;
  markNotificationRead: (id: string) => void;

  // 事件
  activeEvent: GameEvent | null;
  resolveEvent: (choiceId: string) => void;
  dismissEvent: () => void;
}

type NewGameOptions = {
  identityId?: IdentityId;
  difficultyId?: DifficultyId;
  region?: RegionId;
  mainCategory?: ProductCategory;
};

function generateInitialState(opts: NewGameOptions = {}): GameState {
  const identityId = opts.identityId ?? 'entrepreneur';
  const difficultyId = opts.difficultyId ?? 'normal';
  const identity = IDENTITIES[identityId];
  const difficulty = DIFFICULTIES[difficultyId];
  const region = opts.region ?? INITIAL_PLAYER_STATE.currentRegion;
  const goal = GOALS[difficultyId];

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

  return {
    player,
    inventory: [
      { productId: 'prod_stanup_cup', quantity: 30, inboundQuantity: 0, warehouseType: 'self', isListed: initiallyListed },
      { productId: 'prod_novelty_snacks', quantity: 50, inboundQuantity: 0, warehouseType: 'self', isListed: initiallyListed },
      { productId: 'prod_resistance_bands', quantity: 20, inboundQuantity: 0, warehouseType: 'self', isListed: initiallyListed },
    ],
    orders: [],
    influencers: [...INFLUENCERS_DATA],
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
    // 故事线字段（附录 C.2.1）
    storyFlags: {},
    storyLog: [],
    relations: {
      supplier: { trust: 0, tags: [] },
      platform: { trust: 0, tags: [] },
      buyers: { trust: 0, tags: [] },
      rivals: { trust: 0, tags: [] },
      inner: { trust: 0, tags: [] },
    },
    pact: undefined,
    activeRules: [],
    upcoming: undefined,
  };
}

/** 从 store 摘出纯数据字段：store 混有 action 函数，整体序列化（IndexedDB）/参与每日结算会携带函数。
 *  - 存档与 runDay 入参都走这里，避免函数混入状态（曾导致 autosave 持续 DataCloneError 静默失败） */
function pickGameState(store: GameState): GameState {
  return {
    player: store.player,
    inventory: store.inventory,
    orders: store.orders,
    influencers: store.influencers,
    notifications: store.notifications,
    gameSpeed: store.gameSpeed,
    gamePhase: store.gamePhase,
    activePanel: store.activePanel,
    activeScene: store.activeScene,
    todayRevenue: store.todayRevenue,
    todayExpenses: store.todayExpenses,
    todayOrdersCount: store.todayOrdersCount,
    eventCooldowns: store.eventCooldowns,
    certificates: store.certificates,
    competitors: store.competitors,
    competitionPressure: store.competitionPressure,
    employees: store.employees,
    tax: store.tax,
    campaigns: store.campaigns,
    loans: store.loans,
    reviews: store.reviews,
    carrierId: store.carrierId,
    season: store.season,
    hotCategories: store.hotCategories,
    identityId: store.identityId,
    difficultyId: store.difficultyId,
    mainCategory: store.mainCategory,
    goal: store.goal,
    activeChainId: store.activeChainId,
    netWorthHistory: store.netWorthHistory,
    onboardingRewardClaimed: store.onboardingRewardClaimed,
    achievements: store.achievements,
    metricsHistory: store.metricsHistory ?? createInitialMetricsHistory(),
    cashLedger: store.cashLedger ?? [],
    cashTotal: store.cashTotal ?? 0,
    // 故事线字段
    storyFlags: store.storyFlags ?? {},
    storyLog: store.storyLog ?? [],
    relations: store.relations ?? {
      supplier: { trust: 0, tags: [] },
      platform: { trust: 0, tags: [] },
      buyers: { trust: 0, tags: [] },
      rivals: { trust: 0, tags: [] },
      inner: { trust: 0, tags: [] },
    },
    pact: store.pact,
    activeRules: store.activeRules ?? [],
    upcoming: store.upcoming,
  };
}

export const useGameStore = create<GameStore>((set, get) => ({
  ...generateInitialState(),
  gameLoop: new GameLoop('1x'),

  // === 初始化 ===
  initNewGame: (opts) => {
    const state = generateInitialState(opts);
    state.gamePhase = 'playing';
    state.gameSpeed = '1x';
    const identity = IDENTITIES[(opts?.identityId ?? 'entrepreneur') as IdentityId];
    const region = getRegionConfig(state.player.currentRegion);
    state.notifications = [{
      id: 'welcome',
      title: `欢迎，${identity.name}！`,
      message: `你以「${identity.name}」的身份从${region.name}市场起步。初始资金 $${state.player.gold.toLocaleString()}，仓库中有一些初始库存。${
        getRequiredCertIds(state.difficultyId).length > 0
          ? '当前难度需要先到「办证」办齐开业证件，开业后才能上架接单！'
          : '打开"选品"采购商品，在"上架"中编辑标题，等待订单后去"物流"发货！'
      }`,
      type: 'info',
      timestamp: Date.now(),
      read: false,
    }];
    set({
      ...state,
      gameLoop: new GameLoop('1x'),
      activePanel: 'dashboard',
      activeScene: 'office',
    });
  },

  // === 时间推进 ===
  tick: (deltaMs: number) => {
    const store = get();
    if (store.gamePhase !== 'playing') return;

    const newDays = store.gameLoop.tick(deltaMs);
    useTimeStore.getState().setDayProgress(store.gameLoop.getDayProgress());

    if (newDays <= 0) return;

    // 推进多天
    for (let d = 0; d < newDays; d++) {
      advanceOneDay(get, set);
    }
  },

  setGameSpeed: (speed: GameSpeed) => {
    const store = get();
    store.gameLoop.setSpeed(speed);
    set({ gameSpeed: speed });
  },

  // === 快进一日 ===
  skipToNextDay: () => {
    const store = get();
    if (store.gamePhase !== 'playing') return; // 事件/破产/胜利/菜单期间禁用
    advanceOneDay(get, set);
    // 重置循环计时，避免上一帧累计的 elapsed 在下一帧立刻再推一天
    get().gameLoop.setSpeed(get().gameSpeed);
    useTimeStore.getState().setDayProgress(0);
  },

  // === 采购 ===
  purchaseProduct: (productId: string, quantity: number, warehouseType: 'self' | 'overseas') => {
    const store = get();
    const product = getProduct(productId);
    if (!product) return { success: false, error: '商品不存在' };
    // 等级解锁：Lv5 才能使用海外仓
    if (warehouseType === 'overseas' && store.player.shopLevel < 5) {
      return { success: false, error: '店铺等级不足（需要 Lv.5 才能使用海外仓）' };
    }

    const result = SourcingSystem.purchase(
      product,
      quantity,
      store.player.gold,
      warehouseType,
      store.player.currentRegion,
      store.player.day,
      purchaseDiscount(store) * getActiveBuffMults(store).sourcingCostMult,
    );

    if (!result.success) return { success: false, error: result.error };

    // 添加库存 (在途)
    const existingIdx = store.inventory.findIndex(
      i => i.productId === productId && i.warehouseType === warehouseType
    );
    const item = result.inventoryItem!; // success 即保证存在
    const inventory = [...store.inventory];
    if (existingIdx >= 0) {
      inventory[existingIdx] = {
        ...inventory[existingIdx],
        inboundQuantity: inventory[existingIdx].inboundQuantity + quantity,
        // 保留最早到货日：重复采购不得把已有在途批次一并推迟（否则天天买=永远不到货）
        arrivalDay: Math.min(
          inventory[existingIdx].arrivalDay ?? Infinity,
          item.arrivalDay ?? Infinity,
        ),
      };
    } else {
      inventory.push(item);
    }

    // 扣款（记账：采购成本在购买当日入账）
    const next = addCash({ ...store, inventory }, -result.cost, 'sourcing', {
      day: store.player.day,
      label: `${product.name}×${quantity}`,
    });
    set({ player: next.player, inventory: next.inventory, cashLedger: next.cashLedger });
    get().addNotification('采购成功', `已采购 ${quantity} 件 ${product.name}，预计 Day ${item.arrivalDay} 到货`, 'success');
    return { success: true };
  },

  // === UI ===
  setActivePanel: (panelId: string | null) => set({ activePanel: panelId }),
  setActiveScene: (scene: string) => set({ activeScene: scene }),

  // === 上架 ===
  checkAndListProduct: (productId: string, title: string) => {
    const store = get();
    const product = getProduct(productId);
    if (!product) return { passed: false, violations: [], penaltyLevel: 'none' };
    // 开业封锁：未办齐开业证件不可上架
    if (!isShopOpen(store)) {
      return { passed: false, violations: ['未开业：请先在「办证」中办齐全部开业证件'], penaltyLevel: 'none' };
    }

    const result = ListingSystem.checkCompliance(title, product, store.player.currentRegion);

    if (!result.passed) {
      const fined = result.penaltyGold > 0
        ? addCash(store, -result.penaltyGold, 'fine', { label: '合规罚款' })
        : store;
      const player = {
        ...fined.player,
        healthScore: Math.max(0, Math.min(5, fined.player.healthScore + result.penaltyHealthScore)),
        totalFines: round2(fined.player.totalFines + result.penaltyGold),
      };
      set({ player, cashLedger: fined.cashLedger });
      get().addNotification(
        '合规检测失败',
        `发现 ${result.violations.length} 个违规词，处罚等级: ${result.penaltyLevel}`,
        result.penaltyLevel === 'heavy' ? 'danger' : 'warning'
      );
    } else {
      // 合规通过：标记为已上架（开张营业），自然流量仅从已上架库存产生
      const sellingPrice = calculateSellPrice(product, store.player.currentRegion, store.player.healthScore);
      const inventory = store.inventory.map(i =>
        i.productId === productId ? { ...i, isListed: true, listedTitle: title, sellingPrice } : i,
      );
      set({ inventory });
      get().addNotification('上架成功', `商品 "${title}" 已上架（售价 $${sellingPrice}），开始接收自然流量订单`, 'success');
    }

    return {
      passed: result.passed,
      violations: result.violations,
      penaltyLevel: result.penaltyLevel,
    };
  },

  // === 调价 ===
  updateSellingPrice: (productId: string, warehouseType: 'self' | 'overseas', newPrice: number) => {
    const store = get();
    const inventory = store.inventory.map(i =>
      i.productId === productId && i.warehouseType === warehouseType
        ? { ...i, sellingPrice: newPrice }
        : i
    );
    set({ inventory });
    const product = getProduct(productId);
    const productName = product?.name ?? productId;
    get().addNotification('调价成功', `${productName} 售价已调整为 $${newPrice.toFixed(2)}`, 'success');
  },

  // === 达人合作 ===
  initiateAffiliate: (influencerId: string, productId: string, commission: number) => {
    const store = get();
    const influencer = getInfluencer(influencerId);
    const product = getProduct(productId);
    if (!influencer || !product) return { success: false, message: '达人或商品不存在', ordersCount: 0 };
    if (influencer.status === 'poached') return { success: false, message: `${influencer.name} 已被竞争对手挖角，无法合作`, ordersCount: 0 };
    // 等级解锁：Lv2 才能使用达人合作
    if (store.player.shopLevel < 2) return { success: false, message: '店铺等级不足（需要 Lv.2）', ordersCount: 0 };
    // 开业封锁：未开业的店铺不能承接达人合作（达人自带流量但店铺需先能履约）
    if (!isShopOpen(store)) return { success: false, message: '店铺尚未开业，暂不能发起达人合作', ordersCount: 0 };

    const result = AffiliateSystem.initiateCooperation(influencer, product, commission, store);

    if (result.success) {
      // 添加订单
      const orders = [...store.orders, ...result.ordersGenerated];
      // 达人进入冷却
      const influencers = store.influencers.map(inf =>
        inf.id === influencerId
          ? { ...inf, status: 'coolingDown' as const, cooldownRemaining: 14 }
          : inf
      );
      set({ orders, influencers });
      get().addNotification('达人合作成功', result.message, 'success');
      fxBus.emit('order', `📋 +${result.ordersGenerated.length} 新订单`);
    } else {
      const influencers = store.influencers.map(inf =>
        inf.id === influencerId
          ? { ...inf, status: 'coolingDown' as const, cooldownRemaining: 14 }
          : inf
      );
      set({ influencers });
      get().addNotification('达人合作失败', result.message, 'warning');
    }

    return { success: result.success, message: result.message, ordersCount: result.ordersGenerated.length };
  },

  // === 发货 ===
  shipOrder: (orderId: string) => {
    const store = get();
    // 履约唯一入口：扣库存 + 扣运费 + 改状态（打包员自动发货走同一条路径）
    const res = shipFulfillment(store, orderId, store.player.day);
    if (!res.success) return { success: false, error: res.error, shippingCost: 0 };

    set({
      orders: res.state.orders,
      inventory: res.state.inventory,
      player: res.state.player,
      cashLedger: res.state.cashLedger,
    });
    get().addNotification('发货成功', `订单 ${orderId} 已发货，运费 $${res.shippingCost.toFixed(2)}`, 'success');
    fxBus.emit('ship', `📦 ${orderId} 已发出`);

    return { success: true, shippingCost: res.shippingCost };
  },

  // === 区域 ===
  // 事件 / 破产等非 playing 阶段下，禁止任何状态变更（修复 BUG#6：事件暂停期间误操作）
  unlockRegion: (regionId: RegionId) => {
    if (get().gamePhase !== 'playing') return { success: false, message: '当前不可操作' };
    const store = get();
    const result = RegionSystem.unlock(store.player, regionId);
    if (result.success) {
      const player = {
        ...store.player,
        unlockedRegions: [...store.player.unlockedRegions, regionId],
      };
      set({ player });
      get().addNotification('区域解锁', result.message, 'success');
    }
    return result;
  },

  switchRegion: (regionId: RegionId) => {
    if (get().gamePhase !== 'playing') return { success: false, message: '当前不可操作' };
    const store = get();
    const result = RegionSystem.switchRegion(store.player, regionId);
    if (result.success) {
      const player = { ...store.player, currentRegion: regionId };
      set({ player });
      get().addNotification('区域切换', result.message, 'info');
    }
    return result;
  },

  // === 店铺升级 ===
  upgradeShop: () => {
    const store = get();
    if (store.gamePhase !== 'playing') return; // BUG#6：事件/破产期间禁止操作
    const newState = applyUpgrade(store);
    if (newState === store) return; // 条件不满足，无变化
    set(newState);
    fxBus.emit('levelup', `⬆️ 升级至 Lv.${newState.player.shopLevel}！`);
    get().addNotification('店铺升级', `恭喜！店铺已升级至 Lv.${newState.player.shopLevel}`, 'success');
  },

  // === 税务 ===
  fileTax: () => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: '当前不可操作' };
    if (store.tax.taxOwed <= 0) return { success: false, message: '当前没有应缴税款' };
    const paid = Math.round(store.tax.taxOwed * 100) / 100;
    const next = fileTaxFn(store, store.player.day);
    set({ tax: next.tax, player: next.player, cashLedger: next.cashLedger });
    get().addNotification('税务申报', `已完成申报并缴纳 $${paid.toFixed(2)}，稽查风险已清零`, 'info');
    return { success: true, message: `已缴税 $${paid.toFixed(2)}` };
  },

  // === 贷款现金流 ===
  takeLoan: (type) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: '当前不可操作' };
    const { state: next, error } = takeLoanFn(store, type, store.player.day);
    if (error) return { success: false, message: error };
    const amount = Math.round((next.player.gold - store.player.gold) * 100) / 100;
    set({ loans: next.loans, player: next.player, cashLedger: next.cashLedger });
    get().addNotification('贷款到账', `成功借款 $${amount.toLocaleString()}`, 'success');
    return { success: true, message: `借款 $${amount}` };
  },
  repayLoan: (loanId) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: '当前不可操作' };
    const { state: next, error } = repayLoanFn(store, loanId);
    if (error) return { success: false, message: error };
    const amount = Math.round((store.player.gold - next.player.gold) * 100) / 100;
    set({ loans: next.loans, player: next.player, cashLedger: next.cashLedger });
    get().addNotification('贷款还款', `已偿还 $${amount.toLocaleString()}`, 'success');
    return { success: true, message: `还款 $${amount}` };
  },

  // === 员工 ===
  hireEmployee: (role) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: '当前不可操作' };
    // 等级解锁：Lv4 才能雇佣员工
    if (store.player.shopLevel < 4) return { success: false, message: '店铺等级不足（需要 Lv.4）' };
    const { state: next, error } = hireEmployeeFn(store, role, store.player.day);
    if (error) return { success: false, message: error };
    const cost = Math.round((store.player.gold - next.player.gold) * 100) / 100;
    set({ employees: next.employees, player: next.player, cashLedger: next.cashLedger });
    get().addNotification('招募员工', `已招募员工，支付首月薪资 $${cost}`, 'success');
    return { success: true, message: `招募成功，支出 $${cost}` };
  },

  // === 证件 / 开业 ===
  applyCertificate: (certId) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: '当前不可操作' };
    const { state: next, error } = startCertificateApplication(store, certId);
    if (error) return { success: false, message: error };
    const def = CERT_DEFINITION_MAP[certId];
    const cost = Math.round((store.player.gold - next.player.gold) * 100) / 100;
    set({ certificates: next.certificates, player: next.player, cashLedger: next.cashLedger });
    get().addNotification(
      '证件申请',
      `已提交「${def.name}」申请，预计 Day ${next.certificates.find((c) => c.id === certId)?.grantedDay} 下发${cost > 0 ? `，办理费 $${cost}` : ''}`,
      'success',
    );
    return { success: true, message: `已申请 ${def.name}` };
  },

  /** 一键申请全部开业所需证件（新手向导用：免去逐张点击） */
  applyAllOpeningCerts: () => {
    const store = get();
    if (store.gamePhase !== 'playing') return;
    getMissingCerts(store).forEach((certId) => get().applyCertificate(certId));
  },

  // === 营销 ===
  startCampaign: (type, spend) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: '当前不可操作' };
    // 等级解锁：Lv3 才能使用营销活动
    if (store.player.shopLevel < 3) return { success: false, message: '店铺等级不足（需要 Lv.3）' };
    const { state: next, error } = startCampaignFn(store, type, spend, store.player.day);
    if (error) return { success: false, message: error };
    set({ campaigns: next.campaigns, player: next.player, cashLedger: next.cashLedger });
    get().addNotification('营销活动', `已启动${type === 'ads' ? '投流广告' : type === 'social' ? '社媒推广' : 'SEO 优化'}，投入 $${spend}`, 'success');
    return { success: true, message: `已投入 $${spend}` };
  },

  // === 促销（Phase 2-2）===
  startPromotion: (productId, warehouseType, discountPercent, durationDays) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: '当前不可操作' };
    // 等级解锁：Lv2 才能使用促销功能
    if (store.player.shopLevel < 2) return { success: false, message: '店铺等级不足（需要 Lv.2）' };
    // 验证折扣范围
    if (discountPercent < 5 || discountPercent > 50) return { success: false, message: '折扣必须在 5%-50% 之间' };
    // 验证持续时间
    if (durationDays < 1 || durationDays > 14) return { success: false, message: '持续时间必须在 1-14 天之间' };
    // 检查是否已有该商品的活跃促销
    const existingPromo = store.promotions.find(
      p => p.productId === productId &&
           p.warehouseType === warehouseType &&
           store.player.day >= p.startedDay &&
           store.player.day < p.startedDay + p.durationDays
    );
    if (existingPromo) return { success: false, message: '该商品已有活跃促销' };

    // 计算每日费用（基于折扣力度和商品价值）
    const product = getProduct(productId);
    const inventoryItem = store.inventory.find(i => i.productId === productId && i.warehouseType === warehouseType);
    if (!product || !inventoryItem) return { success: false, message: '商品或库存不存在' };

    const basePrice = inventoryItem.sellingPrice ?? product.basePrice;
    const costPerDay = Math.round(basePrice * (discountPercent / 100) * 0.5); // 平台收取折扣金额的 50% 作为推广费

    const promotion: Promotion = {
      id: `promo-${Date.now()}`,
      productId,
      warehouseType,
      discountPercent,
      startedDay: store.player.day,
      durationDays,
      costPerDay,
    };

    set({ promotions: [...store.promotions, promotion] });
    const productName = product.name ?? productId;
    get().addNotification('促销启动', `${productName} 已开启 ${discountPercent}% 折扣促销，持续 ${durationDays} 天`, 'success');
    return { success: true, message: `促销已启动，每日费用 $${costPerDay}` };
  },

  stopPromotion: (promotionId) => {
    const store = get();
    const promotion = store.promotions.find(p => p.id === promotionId);
    if (!promotion) return;

    set({ promotions: store.promotions.filter(p => p.id !== promotionId) });
    const product = getProduct(promotion.productId);
    const productName = product?.name ?? promotion.productId;
    get().addNotification('促销终止', `${productName} 的促销已提前终止`, 'info');
  },

  // === 选品研究（Phase 2-3）===
  conductResearch: (type) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: '当前不可操作' };
    // 等级解锁：Lv3 才能使用选品研究
    if (store.player.shopLevel < 3) return { success: false, message: '店铺等级不足（需要 Lv.3）' };

    const { state: nextState, result } = conductResearchFn(store, type);

    if (result.success) {
      set({
        player: nextState.player,
        cashLedger: nextState.cashLedger,
        marketInsights: nextState.marketInsights,
        insightBuffs: nextState.insightBuffs,
      });
      get().addNotification('市场研究', result.message, 'success');
    } else {
      get().addNotification('市场研究', result.message, 'warning');
    }

    return result;
  },

  // === 客户互动（Phase 2-4）===
  replyReview: (reviewId, replyType) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: '当前不可操作' };

    const result = replyToReview(store, reviewId, replyType);

    if (result.success) {
      set({
        player: result.state.player,
        reviews: result.state.reviews,
        cashLedger: result.state.cashLedger,
      });
      get().addNotification('客户互动', '回复成功', 'success');
    } else {
      get().addNotification('客户互动', result.error ?? '回复失败', 'warning');
    }

    return { success: result.success, message: result.error ?? '回复成功' };
  },

  // === 物流承运商 ===
  selectCarrier: (carrierId) => {
    if (get().gamePhase !== 'playing') return;
    const { state: next, error } = selectCarrierFn(get(), carrierId);
    if (error) {
      get().addNotification('承运商切换', error, 'warning');
      return;
    }
    set({ carrierId: next.carrierId });
    const name = carrierId === 'rabbit' ? '兔子速运' : carrierId === 'eagle' ? '鹰速' : '鲸运';
    get().addNotification('承运商切换', `已切换至 ${name}`, 'info');
  },

  // === 存档 ===
  saveGame: async (slot: number, name?: string) => {
    const state = pickGameState(get());
    const ok = await SaveSystem.save(slot, state, name);
    if (ok) get().addNotification('存档成功', `已保存到槽位 ${slot}`, 'success');
    return ok;
  },

  loadGame: async (slot: number) => {
    const data = await SaveSystem.load(slot);
    if (!data) return false;

    set({
      ...data.state,
      gameLoop: new GameLoop(data.state.gameSpeed),
      gamePhase: 'playing',
    });
    useTimeStore.getState().setDayProgress(0);
    return true;
  },

  deleteSave: async (slot: number) => {
    return SaveSystem.delete(slot);
  },

  // === 通知 ===
  addNotification: (title: string, message: string, type: Notification['type']) => {
    const notification: Notification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      message,
      type,
      timestamp: Date.now(),
      read: false,
    };
    if (type === 'danger') audioManager.playSfx('error');
    else if (type === 'warning') audioManager.playSfx('warning');
    else if (type === 'success') audioManager.playSfx('success');
    set(state => ({
      notifications: [notification, ...state.notifications].slice(0, 50), // 最多保留50条
    }));
  },

  markNotificationRead: (id: string) => {
    set(state => ({
      notifications: state.notifications.map(n =>
        n.id === id ? { ...n, read: true } : n
      ),
    }));
  },

  // === 事件 ===
  activeEvent: null,

  resolveEvent: (choiceId: string) => {
    const store = get();
    if (!store.activeEvent) return;
    const choice = store.activeEvent.choices.find(c => c.id === choiceId);
    if (!choice) return;

    // 选择成本（记入事件支出）
    if (choice.cost && choice.cost > 0) {
      const paid = addCash(store, -choice.cost, 'eventExpense', {
        day: store.player.day,
        label: store.activeEvent.title,
      });
      set({ player: paid.player, cashLedger: paid.cashLedger });
    }

    // 判定 + 经 EffectBus 施加效果
    const { success, effects } = resolveEventChoice(choice);
    let newState = applyCommands(get(), effects);

    // 反馈特效：金币增减浮动提示
    const goldCmd = effects.find(e => e.type === 'gold');
    if (goldCmd && goldCmd.type === 'gold') {
      const v = goldCmd.value;
      fxBus.emit(v > 0 ? 'gold' : 'bad', `${v > 0 ? '💰' : '💸'} ${v > 0 ? '+' : '-'}$${Math.abs(Math.round(v)).toLocaleString()}`);
    }

    // 剧情节点：记录选择到 storyLog（附录 C.2.1）
    const isStoryNode = ALL_STORY_NODES.some((n) => n.id === store.activeEvent!.id);
    if (isStoryNode) {
      const entry = recordStoryChoice(newState, store.activeEvent.id, choiceId);
      newState = { ...newState, storyLog: [...(newState.storyLog ?? []), entry] };
    }

    set({
      ...newState,
      activeEvent: null,
      gamePhase: 'playing',
    });

    // 剧情链"一键申请办证"命令：复用 applyCertificate（扣费 + 进入办理中 + 防重），不进 EffectBus 纯函数
    effects
      .filter((e): e is Extract<GameCommand, { type: 'applyCertificate' }> => e.type === 'applyCertificate')
      .forEach((e) => get().applyCertificate(e.certId));

    const outcomeText = success ? '成功！' : '失败...';
    get().addNotification(
      `${store.activeEvent.title} — ${outcomeText}`,
      effects.map(e => e.description).join('，'),
      success ? 'success' : 'warning'
    );
  },

  dismissEvent: () => {
    const store = get();
    if (store.activeEvent) {
      set({
        activeEvent: null,
        gamePhase: 'playing',
      });
    }
  },
}));

// ============================================================
// 内部：每日推进逻辑
// ============================================================
function advanceOneDay(
  get: () => GameStore,
  set: (partial: Partial<GameStore>) => void,
) {
  const store = get();
  const day = store.player.day + 1;

  // 通过可插拔的 DayProcessor 注册表推进一整天（纯函数聚合，便于扩展维护）
  // 入参必须是纯数据状态：store 混有 action 函数，直接传入会让函数随 nextState 流入自动存档导致序列化失败
  const ctx = runDay(pickGameState(store), day);
  const player = ctx.state.player;

  // 升级音效（店铺等级较昨日提升）
  if (player.shopLevel > store.player.shopLevel) {
    audioManager.playSfx('levelUp');
    get().addNotification(
      `🏬 店铺升级至 Lv.${player.shopLevel}`,
      '小店规模更上一层楼，自然流量与接单能力随之提升，继续向通关目标迈进！',
      'success',
    );
  }

  // 回款特效：当日有营收结算时浮动提示
  if (ctx.todayRevenue > 0) {
    fxBus.emit('gold', `💰 +$${Math.round(ctx.todayRevenue).toLocaleString()}`);
    audioManager.playSfx('coin');
  }

  // 净资产快照（同时用于通关判定与看板趋势推演）
  const invValue = ctx.state.inventory.reduce(
    (sum, it) => {
      // 使用库存售价（可变现价值），而非成本价
      const product = getProduct(it.productId);
      const sellingPrice = it.sellingPrice ?? product?.basePrice ?? 0;
      return sum + sellingPrice * it.quantity;
    },
    0,
  );
  const debt = ctx.state.loans.reduce((sum, l) => sum + l.repayAmount, 0);
  const netWorth = Math.round((player.gold + invValue - debt) * 100) / 100;
  const history = [...(store.netWorthHistory ?? []), netWorth].slice(-7);

  // 破产检查（优先于通关：同一天既破产又达标也判破产）
  if (player.gold <= -500) {
    set({ player, gamePhase: 'gameOver', endReason: 'bankrupt' });
    return;
  }

  // 期限检查：超过经营目标期限仍未达成 → 结束（goal.day 不再只是看板装饰）
  if (ctx.state.goal && player.day > ctx.state.goal.day) {
    fxBus.emit('bad', '⌛ 超期');
    set({ player, gamePhase: 'gameOver', endReason: 'deadline' });
    return;
  }

  // 通关检查：期限内达成店铺等级 + 净资产目标即胜利
  if (ctx.state.goal) {
    if (player.shopLevel >= ctx.state.goal.shopLevel && netWorth >= ctx.state.goal.netWorth) {
      fxBus.emit('victory', '🏆 通关达成！');
      audioManager.playSfx('victory');
      set({ player });
      // 延迟切换胜利画面，让 FxLayer 有时间渲染庆祝特效
      setTimeout(() => set({ gamePhase: 'victory' }), 200);
      return;
    }
  }

  // 合并当日自然流量新订单
  const orders = [...ctx.state.orders, ...ctx.newOrders];

  // 经营指标历史（按日滚动，供数据看板可视化；纯观测，不影响经济）
  const prevMetrics = ctx.state.metricsHistory ?? createInitialMetricsHistory();
  const metricsHistory: MetricHistory = {
    netWorth: [...prevMetrics.netWorth, netWorth].slice(-30),
    revenue: [...prevMetrics.revenue, ctx.todayRevenue].slice(-30),
    expense: [...prevMetrics.expense, ctx.todayExpenses].slice(-30),
    orders: [...prevMetrics.orders, ctx.todayOrdersCount].slice(-30),
  };

  // 事件检查（新一天结束后、存档前）：暂停并展示事件
  let nextState: GameState = {
    ...ctx.state,
    orders,
    todayRevenue: ctx.todayRevenue,
    todayExpenses: ctx.todayExpenses,
    todayOrdersCount: ctx.todayOrdersCount,
    netWorthHistory: history,
    metricsHistory,
  };
  // 开业状态：决定当前驱动哪条剧情链 + 检测"本帧刚开业"以便庆祝 / 切回身份链
  const needsOpening = getRequiredCertIds(nextState.difficultyId).length > 0;
  const wasOpen = isShopOpen(pickGameState(store));
  const nowOpen = isShopOpen(nextState);
  let chainId: string | undefined = nextState.activeChainId;
  if (needsOpening && !nowOpen) {
    chainId = OPENING_CHAIN_ID; // 未开业：优先引导筹备开店链
  } else if (needsOpening && nowOpen && chainId === OPENING_CHAIN_ID) {
    chainId = IDENTITIES[nextState.identityId ?? 'entrepreneur'].storyChainId; // 刚开业：切回身份专属链
  }

  // 刚达成开业：自动上架初始库存 + 庆祝通知（仅在状态切换那一刻）
  // P0-1 修复：normal/hard 初始库存 isListed=false，玩家若不开架则永远无自然订单，
  // 在"开业"这一刻把已在仓库存货（inboundQuantity===0）自动上架，堵住默认路径死胡同；
  // 后续新采购到的货到仓时仍默认未上架（需主动上架，保留仪式感）。
  if (needsOpening && nowOpen && !wasOpen) {
    const autoListed = nextState.inventory.map((it) => {
      if (it.inboundQuantity === 0 && !it.isListed) {
        const product = getProduct(it.productId);
        const sellingPrice = product ? calculateSellPrice(product, nextState.player.currentRegion, nextState.player.healthScore) : undefined;
        return { ...it, isListed: true, sellingPrice };
      }
      return it;
    });
    nextState = { ...nextState, inventory: autoListed };
    get().addNotification(
      '🎉 开业大吉！',
      '你的跨境小店已通过合规审核正式开业，初始商品已自动上架，自然流量与达人合作已开放。',
      'success',
    );
  }

  // 成就解锁通知（纯观测，不改动经济状态）
  const prevAch = pickGameState(store).achievements ?? [];
  const nextAch = nextState.achievements ?? [];
  for (const a of nextAch) {
    if (!a.unlocked) continue;
    const before = prevAch.find((p) => p.id === a.id);
    if (before && before.unlocked) continue;
    const def = ACHIEVEMENTS.find((d) => d.id === a.id);
    if (def) get().addNotification(`🏆 成就解锁：${def.name}`, def.description, 'success');
  }

  // 税务稽查：风险达阈值时把"税务剧情链"拉起来（旧实现把 triggerAudit 直接丢掉，
  // 而 TAX_CHAIN 上的事件又不在随机池里，导致这条链永远不可能播放）
  if (ctx.auditTriggered && store.activeEvent === null) {
    const auditEvent = driveChainEvent(nextState, 'TAX_CHAIN', EVENTS);
    if (auditEvent) {
      const eventCooldowns = { ...nextState.eventCooldowns };
      const expiry = nextCooldownDay(nextState, auditEvent);
      if (expiry !== undefined) eventCooldowns[auditEvent.id] = expiry;
      audioManager.playSfx('warning');
      set({ ...nextState, activeEvent: auditEvent, gamePhase: 'event', eventCooldowns });
      return;
    }
  }

  // 故事线节点优先（附录 C.6 分帧规则）：若当日有剧情节点，跳过随机事件判定
  const storyNode = pickStoryNode(nextState);
  if (storyNode && store.activeEvent === null) {
    const eventCooldowns = { ...nextState.eventCooldowns };
    const expiry = nextCooldownDay(nextState, storyNode);
    if (expiry !== undefined) eventCooldowns[storyNode.id] = expiry;
    audioManager.playSfx('event');
    set({ ...nextState, activeEvent: storyNode, gamePhase: 'event', eventCooldowns });
    return;
  }

  // 随机非链事件（剧情链事件仅由下方按顺序驱动，避免乱序触发）
  // 若当日已触发故事线节点，跳过随机事件（分帧）
  if (!storyNode) {
    const randomPool = EVENTS.filter((e) => !e.chainId);
    const triggeredEvent = tryTriggerEvent(nextState, randomPool);
    if (triggeredEvent && store.activeEvent === null) {
      // 写入冷却到期日（基于触发当天的 day），修复 BUG#2：事件可冷却后再次触发
      const eventCooldowns = { ...nextState.eventCooldowns };
      const expiry = nextCooldownDay(nextState, triggeredEvent);
      if (expiry !== undefined) eventCooldowns[triggeredEvent.id] = expiry;
      audioManager.playSfx('event');
      set({ ...nextState, activeEvent: triggeredEvent, gamePhase: 'event', eventCooldowns, activeChainId: chainId });
      return;
    }
  }

  // 剧情链按序推进：取当前链（筹备开店链 / 身份链）的下一个可用事件，stage 升序、可重复触发
  const chainEvent = driveChainEvent(nextState, chainId, EVENTS);
  if (chainEvent && store.activeEvent === null) {
    const eventCooldowns = { ...nextState.eventCooldowns };
    const expiry = nextCooldownDay(nextState, chainEvent);
    if (expiry !== undefined) eventCooldowns[chainEvent.id] = expiry;
    audioManager.playSfx('event');
    set({ ...nextState, activeEvent: chainEvent, gamePhase: 'event', eventCooldowns, activeChainId: chainId });
    return;
  }

  // 新手引导完成奖励：完成 4 步（有货 / 有单 / 发过货 / 升到 Lv.2）且未发奖时一次性 +$500
  if (
    !nextState.onboardingRewardClaimed &&
    nextState.inventory.some((i) => i.quantity > 0) &&
    nextState.orders.some((o) => o.status !== 'pending') &&
    nextState.player.shopLevel >= 2
  ) {
    nextState = {
      ...addCash(nextState, 500, 'otherRevenue', { day, label: '新手引导奖励' }),
      onboardingRewardClaimed: true,
    };
    fxBus.emit('gold', '🎁 新手引导完成 +$500');
  }

  // 自动存档
  SaveSystem.autoSave(nextState).catch(() => {});
  set(nextState);
}
