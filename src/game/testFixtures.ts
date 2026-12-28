// 测试用最小 GameState 构造器
import type { GameState, Order } from './types';
import { INITIAL_PLAYER_STATE, createInitialRelations } from './types';
import { INFLUENCERS } from './data/influencers';
import { createInitialTax } from './systems/TaxSystem';
import { createInitialAchievements } from './systems/AchievementSystem';
import { createInitialMetricsHistory } from './systems/MetricsSystem';

export function createTestState(overrides: Partial<GameState> = {}): GameState {
  return {
    player: { ...INITIAL_PLAYER_STATE },
    inventory: [],
    orders: [],
    influencers: [...INFLUENCERS],
    notifications: [],
    gameSpeed: '1x',
    gamePhase: 'playing',
    activePanel: null,
    activeScene: 'office',
    todayRevenue: 0,
    todayExpenses: 0,
    todayOrdersCount: 0,
    certificates: [],
    eventCooldowns: {},
    competitors: [],
    competitionPressure: 1,
    employees: [],
    tax: createInitialTax(),
    campaigns: [],
    promotions: [],
    marketInsights: [],
    insightBuffs: [],
    loans: [],
    reviews: [],
    carrierId: 'rabbit',
    season: 0,
    hotCategories: [],
    achievements: createInitialAchievements(),
    metricsHistory: createInitialMetricsHistory(),
    cashLedger: [],
    cashTotal: 0,
    // 可选字段也显式给值：zustand setState 是浅合并，缺省键会沿用上一条测试留下的值
    goal: undefined,
    endReason: undefined,
    netWorthHistory: [],
    onboardingRewardClaimed: false,
    workflowFlags: { platform_selected: true },
    // 故事线字段（附录 C.2.1）——新增状态字段时必须在此补齐，否则测试与真实存档会分叉
    storyFlags: {},
    storyLog: [],
    relations: createInitialRelations(),
    relationProgress: {},
    pact: undefined,
    activeRules: [],
    upcoming: undefined,
    ...overrides,
  };
}

/** 构造一个最小可用的测试订单（默认已签收、待结算） */
export function makeTestOrder(overrides: Partial<Order> = {}): Order {
  return {
    orderId: 'T1',
    productId: 'prod_stanup_cup',
    productName: '杯',
    quantity: 2,
    unitPrice: 10,
    totalAmount: 20,
    shippingCost: 1,
    platformFeeRate: 0.05,
    status: 'delivered',
    shippingType: 'self',
    region: 'UK',
    createdAt: 1,
    deadline: 3,
    isCOD: false,
    expectedPaymentDay: 2,
    ...overrides,
  };
}
