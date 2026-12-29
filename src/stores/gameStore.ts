// ============================================================
// 核心游戏 Zustand Store
// ============================================================
import { create } from 'zustand';
import { useTimeStore } from './timeStore';
import type {
  GameState,
  GameSpeed,
  RegionId,
  Notification,
  IdentityId,
  DifficultyId,
  CertId,
  LoanType,
  EmployeeRole,
  CampaignType,
  Promotion,
  CarrierId,
  GameCommand,
} from '../game/types';
import { createInitialRelations } from '../game/types';
import { GameLoop } from '../game/engine/GameLoop';
import { SourcingSystem, purchaseDiscount } from '../game/systems/SourcingSystem';
import { getActiveBuffMults, conductResearch as conductResearchFn } from '../game/systems/MarketResearchSystem';
import { replyToReview } from '../game/systems/CustomerInteractionSystem';
import { ListingSystem } from '../game/systems/ListingSystem';
import { AffiliateSystem } from '../game/systems/AffiliateSystem';
import { ship as shipFulfillment } from '../game/systems/Fulfillment';
import {
  BANKRUPTCY_THRESHOLD,
  getSellingPriceRange,
  isValidSellingPrice,
} from '../game/engine/formulas';
import { RegionSystem } from '../game/systems/RegionSystem';
import { suggestProfitableSellingPrice } from '../game/systems/UnitEconomics';
import { getRegionConfig } from '../game/data/regions';
import { applyUpgrade } from '../game/systems/ShopSystem';
import { analyzeStock } from '../game/systems/StockAlert';
import { appendNotification } from '../game/systems/NotificationSystem';
import { FEATURE_LEVEL, levelRequiredMessage, unlocksAtLevel } from '../game/systems/featureGates';
import { hireEmployee as hireEmployeeFn } from '../game/systems/EmployeeSystem';
import { fileTax as fileTaxFn } from '../game/systems/TaxSystem';
import { startCertificateApplication } from '../game/systems/TaskSystem';
import {
  DAILY_LOAN_HEALTH_PENALTY,
  MAX_LOAN_HEALTH_PENALTY,
  getLoanOverdueDays,
  getOverdueLoans,
  takeLoan as takeLoanFn,
  repayLoan as repayLoanFn,
} from '../game/systems/LoanSystem';
import { startCampaign as startCampaignFn, cancelCampaign as cancelCampaignFn } from '../game/systems/MarketingSystem';
import { selectCarrier as selectCarrierFn } from '../game/systems/CarriersSystem';
import { addCash, ledgerForDay, round2, summarizeLedger } from '../game/engine/cash';
import { applySaleProceeds } from '../game/systems/FinanceSystem';
import { IDENTITIES } from '../game/data/identities';
import { OPENING_CHAIN_ID } from '../game/data/storyChains';
import { ACHIEVEMENTS } from '../game/data/achievements';
import { CERT_DEFINITION_MAP } from '../game/data/certificates';
import { SaveSystem } from '../game/systems/SaveSystem';
import { createInitialMetricsHistory, refreshDailyMetrics } from '../game/systems/MetricsSystem';
import { audioManager } from '../utils/audio';
import { getProduct } from '../game/data/products';
import { getInfluencer } from '../game/data/influencers';
import { EVENTS } from '../game/data/events';
import { tryTriggerEvent, driveChainEvent, resolveEventChoice } from '../game/engine/EventEngine';
import {
  pickStoryNode,
  isWaitingForClosingBeat,
  recordStoryChoice,
  hasPendingStoryBeat,
  isRequiredStoryNode,
  pickTerminalStoryNode,
  isRuleActive,
} from '../game/engine/StoryDirector';
import { ALL_STORY_NODES } from '../game/data/storyNodes';
import { applyCommands } from '../game/engine/EffectBus';
import { runDay } from '../game/engine/DayProcessor';
import { computeNetWorth } from '../game/engine/valuation';
import { nextCooldownDay } from '../game/engine/StoryEngine';
import { isShopOpen, getRequiredCertIds, getMissingCerts } from '../game/systems/OpeningSystem';
import { generateInitialState, type NewGameOptions } from '../game/stateFactory';
import { fxBus } from '../game/fxBus';
import { track } from '../utils/telemetry';
import type { GameEvent, GamePhase } from '../game/types';

/**
 * 事件/结算期间禁止操作的统一提示。
 * 含糊的"当前不可操作"会让人以为按钮坏了——玩家不知道是先有事件没处理，
 * 还是游戏已经结束（Round 11 §6.5）。
 */
export function actionBlockedMessage(phase: GamePhase): string {
  if (phase === 'event') return '事件处理中，请先完成当前事件';
  if (phase === 'gameOver') return '本局已结束，请查看结算报告';
  if (phase === 'victory') return '本局目标已达成，请查看结算报告';
  return '当前不可操作';
}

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
  updateSellingPrice: (productId: string, warehouseType: 'self' | 'overseas', newPrice: number) => { success: boolean; error?: string };

  // 达人合作
  initiateAffiliate: (influencerId: string, productId: string, commission: number) => { success: boolean; message: string; ordersCount: number };

  // 物流
  shipOrder: (orderId: string) => { success: boolean; error?: string; shippingCost: number };

  // 区域
  unlockRegion: (regionId: RegionId) => { success: boolean; message: string };
  switchRegion: (regionId: RegionId) => { success: boolean; message: string };

  // 店铺升级
  upgradeShop: () => { success: boolean; message: string };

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
  cancelCampaign: (campaignId: string) => { success: boolean; message: string };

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
  addNotification: (title: string, message: string, type: Notification['type'], day?: number) => void;
  markNotificationRead: (id: string) => void;

  /** 教学层：停留至少 15 秒或确认建议后，标记复盘完成。 */
  markEndReportReviewed: () => void;

  // 事件
  activeEvent: GameEvent | null;
  resolveEvent: (choiceId: string) => void;
  dismissEvent: () => void;
}

// 开局状态构造的唯一实现在 game/stateFactory.ts；此处不再重复维护一份，
// 避免"新增 GameState 字段只改了 store、忘了改测试/存档"的漏同步问题。

/** 从 store 摘出纯数据字段：store 混有 action 函数，整体序列化（IndexedDB）/参与每日结算会携带函数。
 *  - 存档与 runDay 入参都走这里，避免函数混入状态（曾导致 autosave 持续 DataCloneError 静默失败） */
export function pickGameState(store: GameState): GameState {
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
    promotions: store.promotions ?? [],
    marketInsights: store.marketInsights ?? [],
    insightBuffs: store.insightBuffs ?? [],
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
    lastInventoryWarning: store.lastInventoryWarning,
    achievements: store.achievements,
    metricsHistory: store.metricsHistory ?? createInitialMetricsHistory(),
    cashLedger: store.cashLedger ?? [],
    cashTotal: store.cashTotal ?? 0,
    workflowFlags: store.workflowFlags ?? {},
    // 故事线字段
    storyFlags: store.storyFlags ?? {},
    storyLog: store.storyLog ?? [],
    relations: store.relations ?? createInitialRelations(),
    relationProgress: store.relationProgress ?? {},
    pact: store.pact,
    // endReason 不持久化：读档统一回到 playing，避免把已结束对局恢复成无法操作的状态
    activeRules: store.activeRules ?? [],
    upcoming: store.upcoming,
  };
}

/** 每局只记一次“首笔回款”埋点（不写入存档，避免污染 GameState） */
let trackedFirstPayment = false;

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
    trackedFirstPayment = false;
    state.notifications = [{
      id: 'welcome',
      title: `欢迎，${identity.name}！`,
      message: `你以「${identity.name}」的身份从${region.name}市场起步。初始资金 $${state.player.gold.toLocaleString()}，仓库中有一些初始库存。首批订单享受加速回款，最多等待 7 天；之后按区域正常账期。${
        getRequiredCertIds(state.difficultyId).length > 0
          ? '当前难度需要先到「办证」办齐开业证件，开业后才能上架接单！'
          : '打开"选品"采购商品，在"上架"中编辑标题，等待订单后去"物流"发货！'
      }`,
      type: 'info',
      timestamp: Date.now(),
      day: 0,
      read: false,
    }];
    set({
      ...state,
      gameLoop: new GameLoop('1x'),
      activePanel: 'dashboard',
      activeScene: 'office',
      activeEvent: null,
      endReason: undefined,
    });
    track('run_start', 0, {
      identityId: state.identityId ?? 'entrepreneur',
      difficultyId: state.difficultyId ?? 'easy',
      region: state.player.currentRegion,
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
    if (store.gamePhase !== 'playing') return { success: false, error: actionBlockedMessage(store.gamePhase) };
    const product = getProduct(productId);
    if (!product) return { success: false, error: '商品不存在' };
    if (isRuleActive(store, 'supply_block')) {
      return { success: false, error: '供应链封锁中，暂时无法采购或补货' };
    }
    // 等级解锁：门槛与底部导航共用 FEATURE_LEVEL
    if (warehouseType === 'overseas' && store.player.shopLevel < FEATURE_LEVEL.overseasWarehouse) {
      return { success: false, error: levelRequiredMessage(FEATURE_LEVEL.overseasWarehouse, '才能使用海外仓') };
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
      const existing = inventory[existingIdx];
      const existingUnits = existing.quantity + existing.inboundQuantity;
      const existingUnitCost = existing.unitCost ?? product.cost;
      const totalUnits = existingUnits + quantity;
      inventory[existingIdx] = {
        ...existing,
        inboundQuantity: existing.inboundQuantity + quantity,
        unitCost: round2((existingUnits * existingUnitCost + result.cost) / totalUnits),
        // 保留最早到货日：重复采购不得把已有在途批次一并推迟（否则天天买=永远不到货）
        arrivalDay: Math.min(
          existing.arrivalDay ?? Infinity,
          item.arrivalDay ?? Infinity,
        ),
      };
    } else {
      inventory.push(item);
    }

    // 扣款（记账：采购成本在购买当日入账）
    const next = addCash(
      {
        ...store,
        inventory,
        workflowFlags: { ...store.workflowFlags, sourcing_done: true },
      },
      -result.cost,
      'sourcing',
      { day: store.player.day, label: `${product.name}×${quantity}` },
    );
    set({
      player: next.player,
      inventory: next.inventory,
      cashLedger: next.cashLedger,
      cashTotal: next.cashTotal,
      workflowFlags: next.workflowFlags,
    });
    set(refreshDailyMetrics(get()));
    get().addNotification('采购成功', `已采购 ${quantity} 件 ${product.name}，预计 Day ${item.arrivalDay} 到货`, 'success');
    return { success: true };
  },

  // === UI ===
  setActivePanel: (panelId: string | null) => set({ activePanel: panelId }),
  setActiveScene: (scene: string) => set({ activeScene: scene }),

  // === 上架 ===
  checkAndListProduct: (productId: string, title: string) => {
    const store = get();
    if (store.gamePhase !== 'playing') {
      return { passed: false, violations: [actionBlockedMessage(store.gamePhase)], penaltyLevel: 'none' };
    }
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
      set({ player, cashLedger: fined.cashLedger, cashTotal: fined.cashTotal });
      set(refreshDailyMetrics(get()));
      get().addNotification(
        '合规检测失败',
        `发现 ${result.violations.length} 个违规词，处罚等级: ${result.penaltyLevel}`,
        result.penaltyLevel === 'heavy' ? 'danger' : 'warning'
      );
    } else {
      // 合规通过：用「可盈利建议价」默认上架（保本价×1.2 与市场参考价取高者），新手首单不先亏
      const suggestion = suggestProfitableSellingPrice(product, store.player.currentRegion, store.player.healthScore);
      const sellingPrice = suggestion.price;
      const inventory = store.inventory.map(i =>
        i.productId === productId ? { ...i, isListed: true, listedTitle: title, sellingPrice } : i,
      );
      set({
        inventory,
        workflowFlags: { ...store.workflowFlags, listing_created: true },
      });
      get().addNotification(
        '上架成功',
        suggestion.viable
          ? `商品 "${title}" 已上架（建议售价 $${sellingPrice}，保本 $${suggestion.breakEvenPrice}），开始接收自然流量订单`
          : `商品 "${title}" 已上架，但本区最高可售价 $${sellingPrice} 仍低于保本 $${suggestion.breakEvenPrice}——建议换品或重新核算。`,
        suggestion.viable ? 'success' : 'warning',
      );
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
    if (store.gamePhase !== 'playing') return { success: false, error: actionBlockedMessage(store.gamePhase) };
    const product = getProduct(productId);
    const item = store.inventory.find((i) => i.productId === productId && i.warehouseType === warehouseType);
    if (!product || !item) {
      return { success: false, error: '商品或库存不存在' };
    }
    if (!isValidSellingPrice(product, store.player.currentRegion, newPrice)) {
      const range = getSellingPriceRange(product, store.player.currentRegion);
      const error = `售价必须在 $${range.min.toFixed(2)} 到 $${range.max.toFixed(2)} 之间`;
      get().addNotification('调价失败', error, 'warning');
      return { success: false, error };
    }

    const sellingPrice = round2(newPrice);
    const inventory = store.inventory.map(i =>
      i.productId === productId && i.warehouseType === warehouseType
        ? { ...i, sellingPrice }
        : i
    );
    const changed = item.sellingPrice !== sellingPrice;
    set({
      inventory,
      workflowFlags: { ...store.workflowFlags, pricing_reviewed: true },
    });
    get().addNotification(
      changed ? '调价成功' : '定价已确认',
      changed
        ? `${product.name} 售价已调整为 $${sellingPrice.toFixed(2)}`
        : `${product.name} 的售价 $${sellingPrice.toFixed(2)} 已完成成本核对`,
      'success',
    );
    return { success: true };
  },

  // === 达人合作 ===
  initiateAffiliate: (influencerId: string, productId: string, commission: number) => {
    const store = get();
    if (store.gamePhase !== 'playing') {
      return { success: false, message: actionBlockedMessage(store.gamePhase), ordersCount: 0 };
    }
    const influencer = getInfluencer(influencerId);
    const product = getProduct(productId);
    if (!influencer || !product) return { success: false, message: '达人或商品不存在', ordersCount: 0 };
    if (isRuleActive(store, 'action_lock', 'affiliate')) {
      return { success: false, message: '达人合作被剧情锁定，暂时无法发起', ordersCount: 0 };
    }
    if (influencer.status === 'poached') return { success: false, message: `${influencer.name} 已被竞争对手挖角，无法合作`, ordersCount: 0 };
    // 等级解锁：Lv2 才能使用达人合作
    if (store.player.shopLevel < FEATURE_LEVEL.affiliate) return { success: false, message: levelRequiredMessage(FEATURE_LEVEL.affiliate), ordersCount: 0 };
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
      set(refreshDailyMetrics(get()));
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
    if (store.gamePhase !== 'playing') {
      return { success: false, error: actionBlockedMessage(store.gamePhase), shippingCost: 0 };
    }
    // 履约唯一入口：扣库存 + 扣运费 + 改状态（打包员自动发货走同一条路径）
    const res = shipFulfillment(store, orderId, store.player.day);
    if (!res.success) return { success: false, error: res.error, shippingCost: 0 };

    set({
      orders: res.state.orders,
      inventory: res.state.inventory,
      player: res.state.player,
      cashLedger: res.state.cashLedger,
      cashTotal: res.state.cashTotal,
    });
    set(refreshDailyMetrics(get()));
    fxBus.emit('ship', `📦 ${orderId} 已发出`);

    return { success: true, shippingCost: res.shippingCost };
  },

  // === 区域 ===
  // 事件 / 破产等非 playing 阶段下，禁止任何状态变更（修复 BUG#6：事件暂停期间误操作）
  unlockRegion: (regionId: RegionId) => {
    if (get().gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(get().gamePhase) };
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
    if (get().gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(get().gamePhase) };
    const store = get();
    const result = RegionSystem.switchRegion(store.player, regionId);
    if (result.success) {
      const player = { ...store.player, currentRegion: regionId };
      set({
        player,
        workflowFlags: { ...store.workflowFlags, platform_selected: true },
      });
      get().addNotification('区域切换', result.message, 'info');
    }
    return result;
  },

  // === 店铺升级 ===
  upgradeShop: () => {
    const store = get();
    // BUG#6：事件/破产期间禁止操作。旧实现直接 return void，玩家点了毫无反应
    // 也没有提示，只能自己猜（Round 11 §6.5）。
    if (store.gamePhase !== 'playing') {
      return { success: false, message: actionBlockedMessage(store.gamePhase) };
    }
    const newState = applyUpgrade(store);
    if (newState === store) {
      return { success: false, message: '升级条件尚未满足（营收 / 订单数 / 升级费用需同时达标）' };
    }
    set(newState);
    set(refreshDailyMetrics(get()));
    fxBus.emit('levelup', `⬆️ 升级至 Lv.${newState.player.shopLevel}！`);
    const unlocked = unlocksAtLevel(newState.player.shopLevel);
    const unlockText = unlocked.length > 0 ? `！解锁：${unlocked.join('、')}` : '';
    get().addNotification('店铺升级', `恭喜！店铺已升级至 Lv.${newState.player.shopLevel}${unlockText}`, 'success');
    return { success: true, message: `已升级至 Lv.${newState.player.shopLevel}${unlockText}` };
  },

  // === 税务 ===
  fileTax: () => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(store.gamePhase) };
    if (store.tax.taxOwed <= 0) return { success: false, message: '当前没有应缴税款' };
    const paid = Math.round(store.tax.taxOwed * 100) / 100;
    // 缴税前校验现金：旧实现允许直接把金币扣成负数并在日结时破产，玩家还没有任何提示
    if (store.player.gold < paid) {
      return {
        success: false,
        message: `现金不足：需缴 $${paid.toFixed(2)}，当前只有 $${store.player.gold.toFixed(2)}。先回款或贷款周转，逾期会按周期加收滞纳金。`,
      };
    }
    const next = fileTaxFn(store, store.player.day);
    set({ tax: next.tax, player: next.player, cashLedger: next.cashLedger, cashTotal: next.cashTotal });
    set(refreshDailyMetrics(get()));
    get().addNotification('税务申报', `已完成申报并缴纳 $${paid.toFixed(2)}，稽查风险已清零`, 'info');
    return { success: true, message: `已缴税 $${paid.toFixed(2)}` };
  },

  // === 贷款现金流 ===
  takeLoan: (type) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(store.gamePhase) };
    const { state: next, error } = takeLoanFn(store, type, store.player.day);
    if (error) return { success: false, message: error };
    const amount = Math.round((next.player.gold - store.player.gold) * 100) / 100;
    set({ loans: next.loans, player: next.player, cashLedger: next.cashLedger, cashTotal: next.cashTotal });
    set(refreshDailyMetrics(get()));
    get().addNotification('贷款到账', `成功借款 $${amount.toLocaleString()}`, 'success');
    return { success: true, message: `借款 $${amount}` };
  },
  repayLoan: (loanId) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(store.gamePhase) };
    const { state: next, error } = repayLoanFn(store, loanId);
    if (error) return { success: false, message: error };
    const amount = Math.round((store.player.gold - next.player.gold) * 100) / 100;
    set({ loans: next.loans, player: next.player, cashLedger: next.cashLedger, cashTotal: next.cashTotal });
    set(refreshDailyMetrics(get()));
    get().addNotification('贷款还款', `已偿还 $${amount.toLocaleString()}`, 'success');
    return { success: true, message: `还款 $${amount}` };
  },

  // === 员工 ===
  hireEmployee: (role) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(store.gamePhase) };
    // 等级解锁：Lv4 才能雇佣员工
    if (store.player.shopLevel < FEATURE_LEVEL.hire) return { success: false, message: levelRequiredMessage(FEATURE_LEVEL.hire) };
    const { state: next, error } = hireEmployeeFn(store, role, store.player.day);
    if (error) return { success: false, message: error };
    const cost = Math.round((store.player.gold - next.player.gold) * 100) / 100;
    set({ employees: next.employees, player: next.player, cashLedger: next.cashLedger, cashTotal: next.cashTotal });
    set(refreshDailyMetrics(get()));
    get().addNotification('招募员工', `已招募员工，支付首月薪资 $${cost}`, 'success');
    return { success: true, message: `招募成功，支出 $${cost}` };
  },

  // === 证件 / 开业 ===
  applyCertificate: (certId) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(store.gamePhase) };
    const { state: next, error } = startCertificateApplication(store, certId);
    if (error) return { success: false, message: error };
    const def = CERT_DEFINITION_MAP[certId];
    const cost = Math.round((store.player.gold - next.player.gold) * 100) / 100;
    set({ certificates: next.certificates, player: next.player, cashLedger: next.cashLedger, cashTotal: next.cashTotal });
    set(refreshDailyMetrics(get()));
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
    if (store.gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(store.gamePhase) };
    // 等级解锁：门槛与底部导航共用 FEATURE_LEVEL
    if (store.player.shopLevel < FEATURE_LEVEL.campaign) return { success: false, message: levelRequiredMessage(FEATURE_LEVEL.campaign) };
    const { state: next, error } = startCampaignFn(store, type, spend, store.player.day);
    if (error) return { success: false, message: error };
    set({ campaigns: next.campaigns, player: next.player, cashLedger: next.cashLedger, cashTotal: next.cashTotal });
    set(refreshDailyMetrics(get()));
    get().addNotification('营销活动', `已启动${type === 'ads' ? '投流广告' : type === 'social' ? '社媒推广' : 'SEO 优化'}，投入 $${spend}；明日起生效`, 'success');
    return { success: true, message: `已投入 $${spend}，明日起生效` };
  },

  cancelCampaign: (campaignId) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(store.gamePhase) };
    const { state: next, error } = cancelCampaignFn(store, campaignId);
    if (error) return { success: false, message: error };
    set({ campaigns: next.campaigns });
    return { success: true, message: '已停止活动：已投费用不退，明日起不再产生订单/扣费' };
  },

  // === 促销（Phase 2-2）===
  startPromotion: (productId, warehouseType, discountPercent, durationDays) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(store.gamePhase) };
    // 等级解锁：门槛与底部导航共用 FEATURE_LEVEL
    if (store.player.shopLevel < FEATURE_LEVEL.promotion) return { success: false, message: levelRequiredMessage(FEATURE_LEVEL.promotion) };
    // 验证折扣范围
    if (discountPercent < 5 || discountPercent > 50) return { success: false, message: '折扣必须在 5%-50% 之间' };
    // 验证持续时间
    if (durationDays < 1 || durationDays > 14) return { success: false, message: '持续时间必须在 1-14 天之间' };
    // 检查是否已有该商品的活跃促销
    const existingPromo = store.promotions.find(
      p => p.productId === productId &&
           p.warehouseType === warehouseType &&
           store.player.day >= p.startedDay &&
           store.player.day <= p.startedDay + p.durationDays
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
    get().addNotification('促销启动', `${productName} 已开启 ${discountPercent}% 折扣促销，明日起持续 ${durationDays} 天`, 'success');
    return { success: true, message: `促销已启动，明日起生效，每日费用 $${costPerDay}` };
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
    if (store.gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(store.gamePhase) };
    // 等级解锁：门槛与底部导航共用 FEATURE_LEVEL
    if (store.player.shopLevel < FEATURE_LEVEL.research) return { success: false, message: levelRequiredMessage(FEATURE_LEVEL.research) };

    const { state: nextState, result } = conductResearchFn(store, type);

    if (result.success) {
      set({
        player: nextState.player,
        cashLedger: nextState.cashLedger,
        cashTotal: nextState.cashTotal,
        marketInsights: nextState.marketInsights,
        insightBuffs: nextState.insightBuffs,
      });
      set(refreshDailyMetrics(get()));
      get().addNotification('市场研究', result.message, 'success');
    } else {
      get().addNotification('市场研究', result.message, 'warning');
    }

    return result;
  },

  // === 客户互动（Phase 2-4）===
  replyReview: (reviewId, replyType) => {
    const store = get();
    if (store.gamePhase !== 'playing') return { success: false, message: actionBlockedMessage(store.gamePhase) };

    const result = replyToReview(store, reviewId, replyType);

    if (result.success) {
      set({
        player: result.state.player,
        reviews: result.state.reviews,
        cashLedger: result.state.cashLedger,
        cashTotal: result.state.cashTotal,
      });
      set(refreshDailyMetrics(get()));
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
  addNotification: (title: string, message: string, type: Notification['type'], day = get().player.day) => {
    const notification: Notification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      message,
      type,
      timestamp: Date.now(),
      day,
      read: false,
    };
    if (type === 'danger') audioManager.playSfx('error');
    else if (type === 'warning') audioManager.playSfx('warning');
    else if (type === 'success') audioManager.playSfx('success');
    set(state => ({
      notifications: appendNotification(state.notifications, notification),
    }));
  },

  markNotificationRead: (id: string) => {
    set(state => ({
      notifications: state.notifications.map(n =>
        n.id === id ? { ...n, read: true } : n
      ),
    }));
  },

  // === 教学层（P0 流程地图 / 归因报告） ===
  markEndReportReviewed: () => {
    set(state => ({
      workflowFlags: { ...state.workflowFlags, report_reviewed: true },
      storyFlags: { ...state.storyFlags, end_report_viewed: true },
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
      set({ player: paid.player, cashLedger: paid.cashLedger, cashTotal: paid.cashTotal });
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

    const eventDaySummary = summarizeLedger(ledgerForDay(newState, newState.player.day));
    if (eventDaySummary.netProfit < 0 && !newState.storyFlags.first_loss) {
      newState = {
        ...newState,
        storyFlags: { ...newState.storyFlags, first_loss: true },
      };
    }

    // 终局结算选择「按当前配置重新开始」：立即用本局的身份/难度/地区开新一局，
    // 不再只是写个 flag 然后停在原局里（旧实现点了没有反应）。
    if (store.activeEvent.id === 'end_newgame_plus' && choiceId === 'restart') {
      get().initNewGame({
        identityId: (newState.identityId ?? 'entrepreneur') as IdentityId,
        difficultyId: (newState.difficultyId ?? 'normal') as DifficultyId,
        region: newState.player.currentRegion,
      });
      return;
    }

    // 出售店铺（终局抉择）：净资产 20% 溢价一次性入账，并立即进入结算
    const soldBusiness = store.activeEvent.id === 'act3_choice' && newState.storyFlags?.sold_business === true;
    if (soldBusiness) {
      newState = applySaleProceeds(newState);
    }

    // 事件选项可能一次性把健康分扣到 0：立即按「归零直接关店」结束本局
    const closedByHealth = !soldBusiness && newState.player.healthScore <= 0;
    set({
      ...newState,
      activeEvent: null,
      gamePhase: soldBusiness ? 'victory' : closedByHealth ? 'gameOver' : 'playing',
      ...(soldBusiness ? { endReason: 'victory' as const } : {}),
      ...(closedByHealth ? { endReason: 'healthZero' as const } : {}),
    });
    set(refreshDailyMetrics(get()));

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
    // 事件结算会改动金钱/库存/规则，结算后立即落盘，避免"事件日不触发自动存档"导致进度回退
    SaveSystem.autoSave(pickGameState(get())).catch(() => {});
  },

  dismissEvent: () => {
    const store = get();
    if (store.activeEvent && !isRequiredStoryNode(store.activeEvent.id)) {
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
/** 当日结算/事件分支统一落盘：任何一天结束（含事件日、终局日）都要写自动存档，避免进度回退 */
function persistDay(state: GameState): void {
  SaveSystem.autoSave(state).catch(() => {});
}

/** 页面隐藏/关闭时把当前对局状态立即落盘：mid-day 刷新或关标签页也不丢进度 */
export function flushAutoSave(): void {
  const store = useGameStore.getState();
  if (store.gamePhase !== 'playing' && store.gamePhase !== 'event') return;
  SaveSystem.autoSave(pickGameState(store)).catch(() => {});
}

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

  // 健康分预警：只归因今日实际扣分，已封顶的逾期贷款不再抢占提示。
  const prevHealth = store.player.healthScore;
  const previousOverdueLoans = getOverdueLoans(store, day - 1);
  const currentOverdueLoans = getOverdueLoans(ctx.state, day);
  const previousOverdueIds = new Set(previousOverdueLoans.map((loan) => loan.id));
  const previousLoanHealth = new Map(store.loans.map((loan) => [loan.id, loan.healthPenalty ?? 0]));
  const healthReasons = currentOverdueLoans.flatMap((loan) => {
    const applied = round2((loan.healthPenalty ?? 0) - (previousLoanHealth.get(loan.id) ?? 0));
    return applied > 0
      ? [`贷款 ${loan.id} 今日健康 -${applied.toFixed(1)}（已逾期 ${getLoanOverdueDays(ctx.state, loan, day)} 天、应还 $${loan.repayAmount.toFixed(2)}）`]
      : [];
  });
  if (ctx.overdueCount > 0) {
    healthReasons.push(`${ctx.overdueCount} 笔逾期订单今日健康 -${(ctx.overdueCount * 0.2).toFixed(1)}`);
  }
  const healthAdvice = healthReasons.length > 0
    ? `主要扣分来源：${healthReasons.join('；')}。请先处理逾期事项。`
    : '建议：立即处理所有逾期订单，回复差评提升声誉。';

  if (ctx.paymentReceived > 0 && !trackedFirstPayment) {
    trackedFirstPayment = true;
    track('first_payment', day, { amount: Math.round(ctx.paymentReceived) });
  }
  if (day === 7) {
    track('day_7', day, {
      difficultyId: ctx.state.difficultyId ?? 'easy',
      gold: Math.round(ctx.state.player.gold),
    });
  }

  if (player.healthScore < prevHealth) {
    if (player.healthScore < 2.0 && prevHealth >= 2.0) {
      fxBus.emit('bad', '⚠️ 健康分危急');
      get().addNotification(
        '🚨 健康分危急！',
        `健康分已降至 ${player.healthScore.toFixed(1)}，低于 2.0 将严重影响达人合作成功率；降到 0 平台会直接关店！${healthAdvice}`,
        'danger',
        day,
      );
    } else if (player.healthScore < 3.0 && prevHealth >= 3.0) {
      get().addNotification(
        '⚠️ 健康分警告',
        `健康分已降至 ${player.healthScore.toFixed(1)}，低于 3.0 会限制达人合作；降到 0 平台会直接关店。${healthAdvice}`,
        'warning',
        day,
      );
    }
  }

  for (const loan of currentOverdueLoans) {
    if (previousOverdueIds.has(loan.id)) continue;
    get().addNotification(
      '⚠️ 贷款已逾期',
      `贷款 ${loan.id} 已逾期 ${getLoanOverdueDays(ctx.state, loan, day)} 天，应还 $${loan.repayAmount.toFixed(2)}。今日起健康分每天最多扣 ${DAILY_LOAN_HEALTH_PENALTY}，每笔累计最多扣 ${MAX_LOAN_HEALTH_PENALTY}；请到「贷款」还款。`,
      'warning',
      day,
    );
  }

  // 升级音效（店铺等级较昨日提升）
  if (player.shopLevel > store.player.shopLevel) {
    audioManager.playSfx('levelUp');
    get().addNotification(
      `🏬 店铺升级至 Lv.${player.shopLevel}`,
      '小店规模更上一层楼，自然流量与接单能力随之提升，继续向通关目标迈进！',
      'success',
      day,
    );
  }

  if (!store.onboardingRewardClaimed && ctx.state.onboardingRewardClaimed) {
    fxBus.emit('gold', '🎁 新手引导完成 +$500');
  }

  // 回款特效：当日有营收结算时浮动提示
  if (ctx.todayRevenue > 0) {
    fxBus.emit('gold', `💰 +$${Math.round(ctx.todayRevenue).toLocaleString()}`);
    audioManager.playSfx('coin');
  }

  // 净资产快照（同时用于通关判定与看板趋势推演）
  const netWorth = computeNetWorth(ctx.state);
  const history = [...(store.netWorthHistory ?? []), netWorth].slice(-7);

  // 合并当日自然流量与营销新订单
  const orders = [...ctx.state.orders, ...ctx.newOrders];

  // 经营指标在当日订单合并后统一快照，供数据看板与终局复盘使用。
  const dailyMetrics = refreshDailyMetrics({ ...ctx.state, orders });

  // 事件检查（新一天结束后、存档前）：暂停并展示事件
  let nextState: GameState = {
    ...ctx.state,
    orders,
    todayRevenue: dailyMetrics.todayRevenue,
    todayExpenses: dailyMetrics.todayExpenses,
    todayOrdersCount: dailyMetrics.todayOrdersCount,
    netWorthHistory: history,
    metricsHistory: dailyMetrics.metricsHistory,
  };
  // day processor 可能通过 appendNotification 写入通知（剧情回访、补贴到账等），
  // 它们只在 ctx.state.notifications 里、没有走 store.addNotification；这里补回 store，
  // 否则紧接着的 `notifications: get().notifications` 会把它们整批覆盖掉。
  const liveNotifications = get().notifications;
  const processorOnly = ctx.state.notifications.filter(
    (item) => !liveNotifications.some((live) => live.id === item.id),
  );
  if (processorOnly.length > 0) {
    set({ notifications: [...processorOnly, ...liveNotifications] });
  }
  const previousDayShipping = ledgerForDay(ctx.state, day - 1)
    .filter((entry) => entry.kind === 'shipping');
  if (previousDayShipping.length > 0) {
    const shippingCost = previousDayShipping.reduce((sum, entry) => sum + Math.abs(entry.amount), 0);
    get().addNotification(
      '📦 发货汇总',
      `Day ${day - 1} 共发出 ${previousDayShipping.length} 单，运费 $${shippingCost.toFixed(2)}。逐单结果可在物流面板查看。`,
      'info',
      day - 1,
    );
  }

  if (store.orders.length === 0 && ctx.newOrders.length > 0) {
    const firstPaymentDay = Math.min(...ctx.newOrders.map((order) => order.expectedPaymentDay));
    get().addNotification(
      '🚀 首单加速回款',
      `首批订单已接单，预计 Day ${firstPaymentDay} 收到第一笔回款。发货后可在看板查看「在途应收」。`,
      'info',
      day,
    );
  }
  nextState = { ...nextState, notifications: get().notifications };

  if (store.player.totalRevenue === 0 && ctx.paymentReceived > 0) {
    get().addNotification(
      '💰 首笔回款到账',
      `已收到 $${Math.round(ctx.paymentReceived).toLocaleString()}，继续发货扩大经营吧。`,
      'success',
      day,
    );
    nextState = { ...nextState, notifications: get().notifications };
  }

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
        const sellingPrice = product
          ? suggestProfitableSellingPrice(product, nextState.player.currentRegion, nextState.player.healthScore).price
          : undefined;
        return { ...it, isListed: true, sellingPrice };
      }
      return it;
    });
    nextState = { ...nextState, inventory: autoListed };
    get().addNotification(
      '🎉 开业大吉！',
      '你的跨境小店已通过合规审核正式开业，初始商品已自动上架，自然流量与达人合作已开放。',
      'success',
      day,
    );
    nextState = { ...nextState, notifications: get().notifications };
  }

  // 成就解锁通知（纯观测，不改动经济状态）
  const prevAch = pickGameState(store).achievements ?? [];
  const nextAch = nextState.achievements ?? [];
  for (const a of nextAch) {
    if (!a.unlocked) continue;
    const before = prevAch.find((p) => p.id === a.id);
    if (before && before.unlocked) continue;
    const def = ACHIEVEMENTS.find((d) => d.id === a.id);
    if (def) get().addNotification(`🏆 成就解锁：${def.name}`, def.description, 'success', day);
  }
  nextState = { ...nextState, notifications: get().notifications };

  // 破产优先；随后健康分归零直接关店；达标且必出剧情完成后立即通关（与模拟器判定口径一致）。
  // 必出剧情 = 当前已触发的幕分叉/收束/终局节点。
  if (nextState.player.gold <= BANKRUPTCY_THRESHOLD) {
    persistDay(nextState);
    track('game_end', day, { reason: 'bankrupt', day, level: nextState.player.shopLevel, netWorth: Math.round(netWorth) });
    set({ ...nextState, gamePhase: 'gameOver', endReason: 'bankrupt' });
    return;
  }

  if (nextState.player.healthScore <= 0) {
    fxBus.emit('bad', '🚫 健康分归零，平台关店');
    audioManager.playSfx('warning');
    persistDay({ ...nextState, endReason: 'healthZero' });
    track('game_end', day, { reason: 'healthZero', day, level: nextState.player.shopLevel, netWorth: Math.round(netWorth) });
    set({ ...nextState, gamePhase: 'gameOver', endReason: 'healthZero' });
    return;
  }

  const terminalNode = pickTerminalStoryNode(nextState);
  if (terminalNode) {
    persistDay(nextState);
    audioManager.playSfx('warning');
    set({ ...nextState, activeEvent: terminalNode, gamePhase: 'event' });
    return;
  }

  const goalAchieved = Boolean(
    nextState.goal &&
    nextState.player.shopLevel >= nextState.goal.shopLevel &&
    netWorth >= nextState.goal.netWorth,
  );

  if (nextState.goal && goalAchieved && !hasPendingStoryBeat(nextState)) {
    fxBus.emit('victory', '🏆 通关达成！');
    audioManager.playSfx('victory');
    persistDay({ ...nextState, endReason: 'victory' });
    track('game_end', day, { reason: 'victory', day, level: nextState.player.shopLevel, netWorth: Math.round(netWorth) });
    set({ ...nextState, endReason: 'victory' });
    setTimeout(() => set({ gamePhase: 'victory' }), 200);
    return;
  }

  if (nextState.goal && !goalAchieved && nextState.player.day > nextState.goal.day) {
    fxBus.emit('bad', '⌛ 超期');
    persistDay(nextState);
    track('game_end', day, { reason: 'deadline', day, level: nextState.player.shopLevel, netWorth: Math.round(netWorth) });
    set({ ...nextState, gamePhase: 'gameOver', endReason: 'deadline' });
    return;
  }

  // 库存预警通知：阈值跟随补货周期（写死 3 天时 US 补货要 5–10 天，必然断货）
  const stock = analyzeStock(nextState);
  // 预警必须先于所有事件提前返回，否则事件日会吞掉断货信号。
  const lastInventoryWarning = nextState.lastInventoryWarning ?? 0;
  if (isShopOpen(nextState) && (stock.lowStock || stock.outOfStock) && day - lastInventoryWarning >= 3) {
    if (stock.outOfStock) {
      get().addNotification('🚨 库存断货', '可售库存为零，无法接单！请立即去「选品」补货。', 'danger', day);
    } else {
      get().addNotification(
        '⚠️ 库存预警',
        `库存仅够 ${stock.daysOfStock} 天，而补货要 ${stock.leadTimeDays} 天才到货（约 ${stock.listedStock} 件在售）——现在下单才接得上。`,
        'warning',
        day,
      );
    }
    nextState = {
      ...nextState,
      notifications: get().notifications,
      lastInventoryWarning: day,
    };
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
      persistDay(nextState);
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
    persistDay(nextState);
    set({ ...nextState, activeEvent: storyNode, gamePhase: 'event', eventCooldowns });
    return;
  }

  // 随机非链事件（剧情链事件仅由下方按顺序驱动，避免乱序触发）
  // 若当日已触发故事线节点，跳过随机事件（分帧）；收束节点等间隔的日子也保持安静，
  // 否则多出来的随机事件会把节奏调整变成额外扣血。
  const waitingClosingBeat = !storyNode && isWaitingForClosingBeat(nextState);
  if (!storyNode && !waitingClosingBeat) {
    const randomPool = EVENTS.filter((e) => !e.chainId);
    const triggeredEvent = tryTriggerEvent(nextState, randomPool);
    if (triggeredEvent && store.activeEvent === null) {
      // 写入冷却到期日（基于触发当天的 day），修复 BUG#2：事件可冷却后再次触发
      const eventCooldowns = { ...nextState.eventCooldowns };
      const expiry = nextCooldownDay(nextState, triggeredEvent);
      if (expiry !== undefined) eventCooldowns[triggeredEvent.id] = expiry;
      audioManager.playSfx('event');
      persistDay(nextState);
      set({ ...nextState, activeEvent: triggeredEvent, gamePhase: 'event', eventCooldowns, activeChainId: chainId });
      return;
    }
  }

  // 剧情链按序推进：取当前链（筹备开店链 / 身份链）的下一个可用事件，stage 升序、可重复触发
  const chainEvent = waitingClosingBeat ? null : driveChainEvent(nextState, chainId, EVENTS);
  if (chainEvent && store.activeEvent === null) {
    const eventCooldowns = { ...nextState.eventCooldowns };
    const expiry = nextCooldownDay(nextState, chainEvent);
    if (expiry !== undefined) eventCooldowns[chainEvent.id] = expiry;
    audioManager.playSfx('event');
    persistDay(nextState);
    set({ ...nextState, activeEvent: chainEvent, gamePhase: 'event', eventCooldowns, activeChainId: chainId });
    return;
  }

  // 自动存档
  persistDay(nextState);
  set(nextState);
}
