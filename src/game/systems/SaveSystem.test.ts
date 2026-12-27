// ============================================================
// 存档迁移：老版本存档必须能被补齐，而不是读进来就炸
// ============================================================
import { describe, it, expect } from 'vitest';
import { migrateState, CURRENT_VERSION } from './SaveSystem';
import { checkAudit } from './TaxSystem';
import type { GameState } from '../types';

/** 模拟 2.0.0 时代的最小存档：没有账本、没有 goal、tax 缺 latePenalty */
function legacySave(): GameState {
  return {
    player: {
      gold: 1234,
      shopLevel: 3,
      healthScore: 4,
      reputation: 60,
      currentRegion: 'UK',
      unlockedRegions: ['SEA', 'UK'],
      day: 42,
      totalOrdersCompleted: 10,
      totalRevenue: 5000,
      totalFines: 0,
    },
    inventory: [{ productId: 'prod_stanup_cup', quantity: 5, inboundQuantity: 0, warehouseType: 'self' }],
    orders: [
      {
        orderId: 'OLD-1',
        productId: 'prod_stanup_cup',
        productName: '杯',
        quantity: 1,
        unitPrice: 10,
        totalAmount: 10,
        shippingCost: 1,
        platformFeeRate: 0.05,
        status: 'delivered',
        shippingType: 'self',
        region: 'UK',
        createdAt: 1,
        deadline: 3,
        isCOD: false,
        expectedPaymentDay: 5,
      },
    ],
    influencers: [],
    notifications: [],
    gameSpeed: '1x',
    gamePhase: 'playing',
    activePanel: null,
    activeScene: 'office',
    todayRevenue: 0,
    todayExpenses: 0,
    todayOrdersCount: 0,
    eventCooldowns: {},
    certificates: [],
    competitors: [],
    competitionPressure: 1,
    employees: [],
    tax: { taxOwed: 12, lastFilingDay: 0, vatRegistered: false, auditRisk: 0, lastAuditDay: 0 },
    campaigns: [],
    loans: [],
    reviews: [],
    carrierId: 'rabbit',
    season: 0,
    hotCategories: [],
    achievements: [],
    difficultyId: 'normal',
    identityId: 'entrepreneur',
  } as unknown as GameState;
}

describe('SaveSystem.migrateState', () => {
  it('老存档缺字段会被补齐，已有值不被覆盖', () => {
    const migrated = migrateState(legacySave());

    expect(CURRENT_VERSION).toBe('2.2.0');
    // 账本字段（2.1.0 新增）
    expect(migrated.cashLedger).toEqual([]);
    expect(migrated.cashTotal).toBe(0);
    // 故事线字段（2.2.0 新增）
    expect(migrated.storyFlags).toEqual({});
    expect(migrated.storyLog).toEqual([]);
    expect(migrated.relations.supplier).toEqual({ trust: 0, tags: [] });
    expect(migrated.relations.platform).toEqual({ trust: 0, tags: [] });
    expect(migrated.relations.buyers).toEqual({ trust: 0, tags: [] });
    expect(migrated.relations.rivals).toEqual({ trust: 0, tags: [] });
    expect(migrated.relations.inner).toEqual({ trust: 0, tags: [] });
    expect(migrated.pact).toBeUndefined();
    expect(migrated.activeRules).toEqual([]);
    // 缺失的派生字段
    expect(migrated.goal?.shopLevel).toBe(8);
    expect(migrated.metricsHistory).toBeDefined();
    expect(migrated.achievements.length).toBeGreaterThan(0);
    // 缺省的税字段被补上
    expect(migrated.tax.latePenalty).toBe(0);
    expect(migrated.tax.taxOwed).toBe(12); // 已有值保留
    // 订单补 taxAmount，库存默认上架
    expect(migrated.orders[0].taxAmount).toBe(0);
    expect(migrated.inventory[0].isListed).toBe(true);
    expect(migrated.workflowFlags).toMatchObject({
      platform_selected: true,
      sourcing_done: true,
      pricing_reviewed: false,
      listing_created: false,
    });
    // 玩家数据原样保留
    expect(migrated.player.gold).toBe(1234);
    expect(migrated.player.day).toBe(42);
  });

  it('旧指标窗口没有日期时，按当前游戏日补齐真实日期', () => {
    const raw = legacySave();
    raw.metricsHistory = {
      netWorth: [500, 480, 460],
      revenue: [100, 200, 300],
      expense: [120, 180, 240],
      orders: [1, 2, 3],
    };

    const migrated = migrateState(raw);

    expect(migrated.metricsHistory?.days).toEqual([40, 41, 42]);
    expect(raw.metricsHistory.days).toBeUndefined();
  });

  it('旧指标窗口缺 orders 数组时会被补零对齐，且后续刷新不抛错', async () => {
    const raw = legacySave();
    raw.metricsHistory = {
      days: [40, 41],
      netWorth: [500, 480],
      revenue: [100, 200],
      expense: [120, 180],
    } as GameState['metricsHistory'];

    const migrated = migrateState(raw);
    expect(migrated.metricsHistory?.orders).toEqual([0, 0]);

    const { refreshDailyMetrics } = await import('./MetricsSystem');
    const refreshed = refreshDailyMetrics(migrated);
    expect(refreshed.metricsHistory.days).toEqual([40, 41, 42]);
  });

  it('旧订单缺少 createdAt 时回填 0，不会被误算成今日新单', async () => {
    const raw = legacySave();
    delete (raw.orders[0] as Partial<typeof raw.orders[0]>).createdAt;

    const migrated = migrateState(raw);
    expect(migrated.orders[0].createdAt).toBe(0);

    const { refreshDailyMetrics } = await import('./MetricsSystem');
    expect(refreshDailyMetrics(migrated).todayOrdersCount).toBe(0);
  });

  it('旧存档缺少 lastPenaltyDay 时按已发生滞纳金校准，避免当前周期重复补扣', () => {
    const raw = legacySave();
    raw.tax = {
      taxOwed: 1100,
      lastFilingDay: 0,
      vatRegistered: false,
      auditRisk: 0.25,
      lastAuditDay: 0,
      latePenalty: 100,
    };

    const migrated = migrateState(raw);
    expect(migrated.tax.lastPenaltyDay).toBe(30);
    expect(checkAudit(migrated, 31).state.tax.taxOwed).toBe(1100);
  });

  it('旧存档中的极端售价会被重置为建议价，避免污染净资产', () => {
    const raw = legacySave();
    raw.inventory[0].sellingPrice = 1_000_000;

    const migrated = migrateState(raw);

    expect(migrated.inventory[0].sellingPrice).toBe(35);
  });

  it('未知区域不再抛错（回退到 SEA）', async () => {
    const { getRegionConfig } = await import('../data/regions');
    const cfg = getRegionConfig('MARS');
    expect(cfg.id).toBe('SEA');
  });
});

describe('SaveSystem.migrateState：本等级进度基线', () => {
  it('老存档缺 levelStart* 时，以当前累计值当基线，读档后不能立刻连点升级', () => {
    const raw = legacySave();
    // 老存档没有 levelStartRevenue / levelStartOrders（TS 类型外字段也缺失）
    const migrated = migrateState(raw);
    expect(migrated.player.levelStartRevenue).toBe(migrated.player.totalRevenue);
    expect(migrated.player.levelStartOrders).toBe(migrated.player.totalOrdersCompleted);
  });

  it('已有基线的存档不被覆盖', () => {
    const raw = legacySave();
    raw.player.levelStartRevenue = 1200;
    raw.player.levelStartOrders = 3;
    const migrated = migrateState(raw);
    expect(migrated.player.levelStartRevenue).toBe(1200);
    expect(migrated.player.levelStartOrders).toBe(3);
  });
});
