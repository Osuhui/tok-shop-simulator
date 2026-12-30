// ============================================================
// 存档快照：从 store 摘出纯 GameState
// ------------------------------------------------------------
// gameStore 混有 action 函数，整体序列化（IndexedDB）或参与每日结算会携带函数。
// 单独放在这里，存档/每日推进/测试都不必依赖整个 store，也便于字段完整性守卫。
// ============================================================
import type { GameState } from '../types';
import { createInitialRelations } from '../types';
import { createInitialMetricsHistory } from './MetricsSystem';

/** 从 store 摘出纯数据字段；endReason 不持久化：读档统一回到 playing。 */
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
    runId: store.runId,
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
    activeRules: store.activeRules ?? [],
    upcoming: store.upcoming,
  };
}
