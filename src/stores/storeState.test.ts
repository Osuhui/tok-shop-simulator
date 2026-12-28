import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore } from './gameStore';
import { SaveSystem } from '../game/systems/SaveSystem';
import { makeTestOrder, createTestState } from '../game/testFixtures';
import { computeNetWorth } from '../game/engine/valuation';
import { getSellingPriceRange } from '../game/engine/formulas';
import { getProduct } from '../game/data/products';
import { countActionableUnread } from '../game/systems/NotificationSystem';

function startGame() {
  useGameStore.getState().initNewGame({
    identityId: 'entrepreneur',
    difficultyId: 'normal',
    region: 'SEA',
  });
}

describe('Store 现金账本与持久化', () => {
  beforeEach(() => {
    startGame();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('采购后 cashTotal 与金币变化同步', () => {
    const before = useGameStore.getState();
    const result = useGameStore.getState().purchaseProduct('prod_stanup_cup', 2, 'self');
    const after = useGameStore.getState();

    expect(result.success).toBe(true);
    expect(after.cashTotal - before.cashTotal).toBeCloseTo(
      after.player.gold - before.player.gold,
      2,
    );
    expect(after.inventory[0].unitCost).toBeCloseTo(-(after.player.gold - before.player.gold) / 2, 2);
    expect(after.workflowFlags.sourcing_done).toBe(true);
  });

  it('开局自动上架不冒充玩家完成选品、定价和上架动作', () => {
    const state = useGameStore.getState();
    expect(state.inventory.length).toBeGreaterThan(0);
    expect(state.inventory.some((item) => item.isListed)).toBe(true);
    expect(state.workflowFlags.sourcing_done).not.toBe(true);
    expect(state.workflowFlags.pricing_reviewed).not.toBe(true);
    expect(state.workflowFlags.listing_created).not.toBe(true);
  });

  it('优惠券回复后 cashTotal 与金币变化同步', () => {
    useGameStore.setState({
      reviews: [{
        id: 'review-coupon',
        orderId: 'order-coupon',
        sentiment: 'negative',
        day: 1,
        comment: '物流太慢',
      }],
    });
    const before = useGameStore.getState();

    const result = useGameStore.getState().replyReview('review-coupon', 'offer_coupon');
    const after = useGameStore.getState();

    expect(result.success).toBe(true);
    expect(after.cashTotal - before.cashTotal).toBeCloseTo(
      after.player.gold - before.player.gold,
      2,
    );
  });

  it('首笔订单回款立即提示玩家', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const state = useGameStore.getState();
    useGameStore.setState({
      player: { ...state.player, day: 2, totalRevenue: 0 },
      orders: [makeTestOrder({ expectedPaymentDay: 3 })],
      inventory: [],
      employees: [],
      notifications: [],
      activeEvent: null,
    });

    useGameStore.getState().skipToNextDay();

    expect(useGameStore.getState().notifications.some(
      (notification) => notification.title === '💰 首笔回款到账',
    )).toBe(true);
    random.mockRestore();
  });

  it('顶栏角标只数会改变决策的待处理通知，经营流水不抢注意力', () => {
    const notifications = [
      { id: 'a', title: '缺货', message: '', type: 'danger', timestamp: 1, day: 1, read: false },
      { id: 'b', title: '库存低', message: '', type: 'warning', timestamp: 1, day: 1, read: false },
      { id: 'c', title: '流水', message: '', type: 'info', timestamp: 1, day: 1, read: false },
      { id: 'd', title: '成就', message: '', type: 'success', timestamp: 1, day: 1, read: false },
      { id: 'e', title: '已读警告', message: '', type: 'danger', timestamp: 1, day: 1, read: true },
    ] as never;
    expect(countActionableUnread(notifications)).toBe(2);
  });

  it('高频经营流水不会把危险警告挤出通知中心', () => {
    useGameStore.setState({ notifications: [] });
    for (let i = 0; i < 60; i++) {
      useGameStore.getState().addNotification(`流水 ${i}`, '经营记录', 'success');
    }
    useGameStore.getState().addNotification('🚨 测试危险警告', '必须保留', 'danger');

    const after = useGameStore.getState();
    expect(after.notifications).toHaveLength(50);
    expect(after.notifications[0]).toMatchObject({ title: '🚨 测试危险警告', type: 'danger' });
    expect(after.notifications.some((notification) => notification.title === '流水 0')).toBe(false);
  });

  it('手动与自动发货共用每日一条发货汇总', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    vi.spyOn(SaveSystem, 'autoSave').mockResolvedValue();
    const state = useGameStore.getState();
    useGameStore.setState({
      player: { ...state.player, day: 5 },
      cashLedger: [
        { day: 5, kind: 'shipping', amount: -6, label: 'S1' },
        { day: 5, kind: 'shipping', amount: -8, label: 'S2' },
        { day: 4, kind: 'shipping', amount: -10, label: 'OLD' },
      ],
      notifications: [],
      activeEvent: null,
    });

    useGameStore.getState().skipToNextDay();
    const summaries = useGameStore.getState().notifications.filter(
      (notification) => notification.title === '📦 发货汇总',
    );
    expect(summaries).toHaveLength(1);
    expect(summaries[0].message).toContain('共发出 2 单');
    expect(summaries[0].day).toBe(5);
  });

  it('随机事件提前返回时仍保留当日库存预警', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.spyOn(SaveSystem, 'autoSave').mockResolvedValue();
    const state = useGameStore.getState();
    useGameStore.setState({
      player: { ...state.player, day: 9 },
      difficultyId: 'easy',
      inventory: [{
        productId: 'prod_stanup_cup',
        quantity: 0,
        inboundQuantity: 0,
        warehouseType: 'self',
        isListed: true,
      } as any],
      orders: [],
      employees: [],
      goal: undefined,
      activeChainId: 'NONE',
      lastInventoryWarning: 0,
      notifications: [],
      activeEvent: null,
    });

    useGameStore.getState().skipToNextDay();
    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('event');
    expect(after.notifications.some(
      (notification) => notification.title === '🚨 库存断货' && notification.day === 10,
    )).toBe(true);
  });

  it('新手奖励计入当日营收与净资产快照', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const state = useGameStore.getState();
    useGameStore.setState({
      player: { ...state.player, day: 7, shopLevel: 2 },
      orders: [makeTestOrder({ status: 'shipped', expectedPaymentDay: 99 })],
      onboardingRewardClaimed: false,
      notifications: [],
      activeEvent: null,
    });

    useGameStore.getState().skipToNextDay();
    const after = useGameStore.getState();

    expect(after.onboardingRewardClaimed).toBe(true);
    expect(after.cashLedger).toContainEqual({
      day: 8,
      kind: 'otherRevenue',
      amount: 500,
      label: '新手引导奖励',
    });
    expect(after.todayRevenue).toBe(500);
    expect(after.metricsHistory?.revenue.at(-1)).toBe(500);
    expect(after.metricsHistory?.days?.at(-1)).toBe(8);
    expect(after.netWorthHistory?.at(-1)).toBe(computeNetWorth(after));
  });

  it('库存断货预警保留在日结状态与自动存档中', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const autoSave = vi.spyOn(SaveSystem, 'autoSave').mockResolvedValue();
    const state = useGameStore.getState();
    useGameStore.setState({
      player: { ...state.player, day: 9 },
      difficultyId: 'easy',
      inventory: [{
        productId: 'prod_stanup_cup',
        quantity: 0,
        inboundQuantity: 0,
        warehouseType: 'self',
        isListed: true,
      } as any],
      orders: [],
      employees: [],
      goal: undefined,
      activeChainId: 'NONE',
      lastInventoryWarning: 0,
      notifications: [],
      activeEvent: null,
    });

    useGameStore.getState().skipToNextDay();
    const after = useGameStore.getState();

    expect(after.notifications.some(
      (notification) => notification.title === '🚨 库存断货',
    )).toBe(true);
    expect(after.lastInventoryWarning).toBe(10);
    expect(autoSave.mock.calls[0]?.[0].notifications).toEqual(after.notifications);
  });

  it('事件造成当日经营亏损时记录首次亏损标记', () => {
    useGameStore.setState({
      activeEvent: {
        id: 'test_cost',
        title: '额外支出',
        description: '测试事件',
        type: 'neutral',
        triggerCondition: { probability: 1 },
        cooldownDays: 1,
        choices: [{
          id: 'pay',
          text: '支付',
          cost: 100,
          successRate: 1,
          successEffects: [],
          failEffects: [],
        }],
      },
      gamePhase: 'event',
      storyFlags: {},
    });

    useGameStore.getState().resolveEvent('pay');

    expect(useGameStore.getState().storyFlags.first_loss).toBe(true);
    expect(useGameStore.getState().todayExpenses).toBe(100);
    expect(useGameStore.getState().metricsHistory?.days).toEqual([1]);
    expect(useGameStore.getState().metricsHistory?.expense).toEqual([100]);
  });

  it('手动营销支出立即进入当日指标，不重复追加日期', () => {
    const state = useGameStore.getState();
    useGameStore.setState({
      ...createTestState({
        difficultyId: 'easy',
        player: { ...state.player, shopLevel: 5, day: 10, gold: 10_000 },
      }),
    });

    const result = useGameStore.getState().startCampaign('ads', 100);
    const after = useGameStore.getState();

    expect(result.success).toBe(true);
    expect(after.todayExpenses).toBe(100);
    expect(after.metricsHistory?.days).toEqual([10]);
    expect(after.metricsHistory?.expense).toEqual([100]);
  });

  it('健康预警只归因今日实际扣分的贷款', () => {
    const state = useGameStore.getState();
    useGameStore.setState(createTestState({
      player: { ...state.player, day: 17, healthScore: 3.1 },
      loans: [
        { id: 'capped', type: 'payday', principal: 5000, repayAmount: 6500, dueDay: 10, takenDay: 0, healthPenalty: 1.5 },
        { id: 'active', type: 'payday', principal: 5000, repayAmount: 6500, dueDay: 10, takenDay: 0 },
      ],
      notifications: [],
    }));

    useGameStore.getState().skipToNextDay();
    const warning = useGameStore.getState().notifications.find(
      (notification) => notification.title === '⚠️ 健康分警告',
    );

    expect(warning?.message).toContain('贷款 active 今日健康 -0.3');
    expect(warning?.message).not.toContain('贷款 capped');
  });

  it('手动存档保留库存预警节流日期', async () => {
    const save = vi.spyOn(SaveSystem, 'save').mockResolvedValue(true);
    useGameStore.setState({ lastInventoryWarning: 7 });

    await useGameStore.getState().saveGame(1, 'test');

    expect(save.mock.calls[0]?.[1].lastInventoryWarning).toBe(7);
    save.mockRestore();
  });
});

describe('Store 调价边界', () => {
  function setListedInventory() {
    const product = getProduct('prod_stanup_cup')!;
    useGameStore.setState(createTestState({
      player: { ...createTestState().player, currentRegion: 'UK' },
      inventory: [{
        productId: product.id,
        quantity: 20,
        inboundQuantity: 0,
        warehouseType: 'self',
        isListed: true,
        sellingPrice: 30,
      }],
    }));
    return product;
  }

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1_000_000])(
    '拒绝非法售价 %s，库存估值与净资产保持不变',
    (price) => {
      setListedInventory();
      const before = useGameStore.getState();
      const netWorth = computeNetWorth(before);

      const result = useGameStore.getState().updateSellingPrice('prod_stanup_cup', 'self', price);
      const after = useGameStore.getState();

      expect(result.success).toBe(false);
      expect(after.inventory[0].sellingPrice).toBe(30);
      expect(computeNetWorth(after)).toBe(netWorth);
    },
  );

  it('确认相同售价也会记录玩家已核对定价', () => {
    setListedInventory();
    const result = useGameStore.getState().updateSellingPrice('prod_stanup_cup', 'self', 30);
    expect(result.success).toBe(true);
    expect(useGameStore.getState().workflowFlags.pricing_reviewed).toBe(true);
  });

  it('允许区间端点内的正常售价', () => {
    const product = setListedInventory();
    const range = getSellingPriceRange(product, 'UK');

    const result = useGameStore.getState().updateSellingPrice(product.id, 'self', range.max);

    expect(result.success).toBe(true);
    expect(useGameStore.getState().inventory[0].sellingPrice).toBe(range.max);
  });

  it('day processor 写入的通知不会被当日推进覆盖（剧情回访能进通知中心）', () => {
    const base = useGameStore.getState();
    useGameStore.setState({
      ...createTestState({
        player: { ...base.player, day: 4, gold: 5000 },
        storyLog: [{ day: 1, nodeId: 'act1_first_crisis', choiceId: 'accept_fine', act: 1, snapshot: { netWorth: 5000, reputation: 50, gold: 5000 } }],
      }),
      gamePhase: 'playing',
    });
    useGameStore.getState().skipToNextDay();
    const notifications = useGameStore.getState().notifications;
    expect(notifications.some((item) => item.title === '回访 · 第一次危机')).toBe(true);
    startGame(); // 推进可能弹出新事件，给后续用例恢复干净的 playing 状态
  });

  it('现金不足时不能申报缴税：不会把金币扣成负数', () => {
    const base = useGameStore.getState();
    useGameStore.setState({
      player: { ...base.player, gold: 100 },
      tax: { ...base.tax, taxOwed: 5000 },
    });

    const result = useGameStore.getState().fileTax();
    const after = useGameStore.getState();

    expect(result.success).toBe(false);
    expect(result.message).toContain('现金不足');
    expect(after.player.gold).toBe(100);
    expect(after.tax.taxOwed).toBe(5000);
  });
});

describe('非 playing 阶段写操作统一拦截', () => {
  beforeEach(() => {
    startGame();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('事件/结算阶段禁止采购、调价、上架、发货，金币与订单不变', () => {
    const base = useGameStore.getState();
    useGameStore.setState({
      ...createTestState({
        player: { ...base.player, day: 10, gold: 5000 },
        inventory: [{
          productId: 'prod_stanup_cup',
          quantity: 5,
          inboundQuantity: 0,
          warehouseType: 'self',
          isListed: true,
          sellingPrice: 30,
        }],
        orders: [makeTestOrder({
          orderId: 'O-1',
          productId: 'prod_stanup_cup',
          quantity: 1,
          status: 'pending',
          shippingType: 'self',
        })],
      }),
      gamePhase: 'event',
    });
    const gold = useGameStore.getState().player.gold;

    expect(useGameStore.getState().purchaseProduct('prod_stanup_cup', 1, 'self').success).toBe(false);
    expect(useGameStore.getState().updateSellingPrice('prod_stanup_cup', 'self', 35).success).toBe(false);
    expect(useGameStore.getState().checkAndListProduct('prod_stanup_cup', '测试标题').passed).toBe(false);
    expect(useGameStore.getState().shipOrder('O-1').success).toBe(false);
    expect(useGameStore.getState().player.gold).toBe(gold);
    expect(useGameStore.getState().orders[0].status).toBe('pending');
  });
});
