import { describe, expect, it } from 'vitest';
import { createTestState } from '../testFixtures';
import { getProduct } from '../data/products';
import type { GameState } from '../types';
import { getCampaignEstimation, marketingProcessor, startCampaign } from './MarketingSystem';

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
  return marketingProcessor({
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
  }, day).state;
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
});
