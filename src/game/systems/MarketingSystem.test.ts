import { describe, expect, it } from 'vitest';
import { createTestState, makeTestOrder } from '../testFixtures';
import { getProduct } from '../data/products';
import type { GameState } from '../types';
import { cancelCampaign, getCampaignEstimation, marketingProcessor, startCampaign } from './MarketingSystem';
import { runDay } from '../engine/DayProcessor';

function stockedState(): GameState {
  return createTestState({
    player: { ...createTestState().player, day: 10, gold: 10_000 },
    inventory: [{
      productId: 'prod_stanup_cup',
      quantity: 100,
      inboundQuantity: 0,
      warehouseType: 'self',
      isListed: true,
    }],
  });
}

function processDay(state: GameState, day: number): GameState {
  const ctx = marketingProcessor({
    state: { ...state, player: { ...state.player, day } },
    day,
    newOrders: [],
    report: null,
    paymentReceived: 0,
    overduePenalty: 0,
    overdueCount: 0,
    todayRevenue: 0,
    todayExpenses: 0,
    todayOrdersCount: 0,
    auditTriggered: false,
  }, day);
  return { ...ctx.state, orders: [...ctx.state.orders, ...ctx.newOrders] };
}

describe('MarketingSystem', () => {
  it('$200 投流预估与实际结果统一为 3 单、9 件', () => {
    const initial = stockedState();
    const estimation = getCampaignEstimation(initial, 'ads', 200);
    expect(estimation.estimatedOrders).toBe(3);
    expect(estimation.estimatedUnits).toBe(9);
    expect(estimation.estimatedRevenue).toBe((getProduct('prod_stanup_cup')!.basePrice * 9));

    let state = startCampaign(initial, 'ads', 200, 10).state;
    expect(processDay(state, 10).orders).toHaveLength(0);
    for (let day = 11; day <= 13; day++) state = processDay(state, day);

    const orders = state.orders.filter(order => order.orderId.startsWith('MK-'));
    expect(orders).toHaveLength(3);
    expect(orders.reduce((sum, order) => sum + order.quantity, 0)).toBe(9);
    expect(state.campaigns[0]).toMatchObject({
      generatedOrders: 3,
      generatedUnits: 9,
      generatedRevenue: estimation.estimatedRevenue,
    });
  });

  it('广告到期后停止生成并保留最近结果', () => {
    let state = startCampaign(stockedState(), 'ads', 100, 10).state;
    for (let day = 11; day <= 15; day++) state = processDay(state, day);

    expect(state.orders.filter(order => order.orderId.startsWith('MK-'))).toHaveLength(3);
    expect(state.campaigns[0]).toMatchObject({ endedDay: 13, generatedOrders: 3, generatedUnits: 6 });
  });

  it('社媒从启动次日开始隔日生效，5 天产生 3 单', () => {
    let state = startCampaign(stockedState(), 'social', 50, 9).state;
    for (let day = 10; day <= 15; day++) state = processDay(state, day);

    const orders = state.orders.filter(order => order.orderId.startsWith('MK-'));
    expect(orders.map(order => order.createdAt)).toEqual([10, 12, 14]);
    expect(state.campaigns[0]).toMatchObject({ endedDay: 14, generatedOrders: 3, generatedUnits: 3 });
  });

  it('SEO 不再把自然流量加成虚报成固定订单数', () => {
    const estimation = getCampaignEstimation(stockedState(), 'seo', 200);
    expect(estimation.estimatedOrders).toBe(0);
    expect(estimation.estimatedUnits).toBe(0);
  });

  it('预估订单与件数受当前可售库存约束', () => {
    const state = stockedState();
    state.inventory[0].quantity = 5;

    const estimation = getCampaignEstimation(state, 'ads', 200);

    expect(estimation.estimatedOrders).toBe(2);
    expect(estimation.estimatedUnits).toBe(5);
    expect(estimation.estimatedRevenue).toBe(getProduct('prod_stanup_cup')!.basePrice * 5);
  });

  it('无库存时不预估营销订单', () => {
    const state = stockedState();
    state.inventory[0].quantity = 0;

    expect(getCampaignEstimation(state, 'ads', 200)).toMatchObject({
      estimatedOrders: 0,
      estimatedUnits: 0,
      estimatedRevenue: 0,
    });
  });

  it('预估按可售量计算：待发货订单占用会从预估里扣除', () => {
    const state = stockedState();
    state.inventory[0].quantity = 5;
    // 已有 3 件被一笔待发货订单占用 → 可售只剩 2 件
    state.orders = [{
      ...makeTestOrder({ productId: 'prod_stanup_cup', quantity: 3 }),
      status: 'pending',
      shippingType: 'self',
    }];

    const estimation = getCampaignEstimation(state, 'ads', 200);

    expect(estimation.estimatedOrders).toBe(1);
    expect(estimation.estimatedUnits).toBe(2);
    expect(estimation.estimatedRevenue).toBe(getProduct('prod_stanup_cup')!.basePrice * 2);
  });

  it('预估与多 SKU 实际生成一致：首个 SKU 耗尽后切到下一个', () => {
    const state = stockedState();
    state.inventory = [
      { productId: 'prod_stanup_cup', quantity: 1, inboundQuantity: 0, warehouseType: 'self', isListed: true },
      { productId: 'prod_yoga_pants', quantity: 10, inboundQuantity: 0, warehouseType: 'self', isListed: true },
    ];
    const estimation = getCampaignEstimation(state, 'ads', 200);
    // 第 1 天首个 SKU 只能拿 1 件，后两天切到第二个 SKU 每天 3 件
    expect(estimation.estimatedOrders).toBe(3);
    expect(estimation.estimatedUnits).toBe(7);
    expect(estimation.estimatedRevenue).toBe(
      getProduct('prod_stanup_cup')!.basePrice + getProduct('prod_yoga_pants')!.basePrice * 6,
    );

    let actual = startCampaign(state, 'ads', 200, 10).state;
    for (let day = 11; day <= 13; day++) actual = processDay(actual, day);
    const mkOrders = actual.orders.filter((order) => order.orderId.startsWith('MK-'));
    expect(mkOrders).toHaveLength(3);
    expect(mkOrders.reduce((sum, order) => sum + order.quantity, 0)).toBe(7);
    expect(mkOrders.reduce((sum, order) => sum + order.totalAmount, 0)).toBe(estimation.estimatedRevenue);
  });

  it('营销订单进入当日新单流，不直接重复写入现有订单', () => {
    const state = startCampaign(stockedState(), 'ads', 100, 10).state;
    const ctx = marketingProcessor({
      state: { ...state, player: { ...state.player, day: 11 } },
      day: 11,
      newOrders: [],
      report: null,
      paymentReceived: 0,
      overduePenalty: 0,
      overdueCount: 0,
      todayRevenue: 0,
      todayExpenses: 0,
      todayOrdersCount: 0,
      auditTriggered: false,
    }, 11);

    expect(ctx.state.orders).toHaveLength(0);
    expect(ctx.newOrders).toHaveLength(1);
    expect(ctx.newOrders[0].orderId).toMatch(/^MK-/);
  });

  it('日结把营销订单计入今日新单数', () => {
    const state = startCampaign(stockedState(), 'ads', 100, 10).state;
    const ctx = runDay(state, 11);

    const marketingOrders = ctx.newOrders.filter((o) => o.orderId.startsWith('MK-'));
    expect(marketingOrders).toHaveLength(1);
    expect(ctx.todayOrdersCount).toBe(ctx.newOrders.length);
  });

  it('店铺未开业（标准/硬核未办齐证件）时不能启动投流，也不产生营销订单', () => {
    const closed = createTestState({
      difficultyId: 'normal',
      player: { ...createTestState().player, day: 10, shopLevel: 3, gold: 10_000 },
      certificates: [],
      inventory: [{
        productId: 'prod_stanup_cup',
        quantity: 100,
        inboundQuantity: 0,
        warehouseType: 'self',
        isListed: true,
      }],
    });
    const started = startCampaign(closed, 'ads', 100, 10);
    expect(started.error).toContain('尚未开业');
    expect(started.state.player.gold).toBe(closed.player.gold);

    // 旧存档/剧情直接写入的战役也不会在未开业时偷偷出单
    const legacy = {
      ...closed,
      campaigns: [{ id: 'cmp-x', type: 'ads', spend: 100, startedDay: 10, durationDays: 3 } as GameState['campaigns'][number]],
    };
    const ctx = marketingProcessor({
      state: { ...legacy, player: { ...legacy.player, day: 11 } },
      day: 11,
      newOrders: [],
      report: null,
      paymentReceived: 0,
      overduePenalty: 0,
      overdueCount: 0,
      todayRevenue: 0,
      todayExpenses: 0,
      todayOrdersCount: 0,
      auditTriggered: false,
    }, 11);

    expect(ctx.newOrders).toHaveLength(0);
    expect(getCampaignEstimation({ inventory: closed.inventory, orders: [] }, 'ads', 300, false).estimatedOrders).toBe(0);
  });
});


describe('取消营销活动', () => {
  it('停止进行中的广告后，次日不再产生投放订单（已投费用不退）', () => {
    const started = startCampaign(stockedState(), 'ads', 200, 10).state;
    const id = started.campaigns[0].id;
    const goldAfterStart = started.player.gold;

    const { state: cancelled, error } = cancelCampaign(started, id);
    expect(error).toBeUndefined();
    expect(cancelled.campaigns).toHaveLength(0);
    // 取消不退款
    expect(cancelled.player.gold).toBe(goldAfterStart);

    const next = processDay(cancelled, 11);
    expect(next.orders.filter((order) => order.orderId.startsWith('MK-'))).toHaveLength(0);
  });

  it('取消不存在的活动或已结束活动返回错误', () => {
    const started = startCampaign(stockedState(), 'ads', 100, 10).state;
    expect(cancelCampaign(started, 'no-such-id').error).toBeTruthy();
    let done = started;
    for (let day = 11; day <= 15; day++) done = processDay(done, day);
    expect(done.campaigns[0].endedDay).toBeDefined();
    expect(cancelCampaign(done, done.campaigns[0].id).error).toBeTruthy();
  });
});
