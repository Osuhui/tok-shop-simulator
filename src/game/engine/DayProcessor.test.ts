import { describe, it, expect, vi, afterEach } from 'vitest';
import { runDay } from './DayProcessor';
import { startCertificateApplication, advanceCertificatesProcessor } from '../systems/TaskSystem';
import { createTestState, makeTestOrder } from '../testFixtures';

describe('DayProcessor', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('runDay：把玩家 day 推进到目标 day', () => {
    const s = createTestState({ player: { ...createTestState().player, day: 5 } });
    const ctx = runDay(s, 6);
    expect(ctx.state.player.day).toBe(6);
    expect(ctx.day).toBe(6);
  });

  it('runDay：有库存时生成自然流量订单', () => {
    const s = createTestState({
      inventory: [{ productId: 'p1', quantity: 50, warehouseType: 'self' } as any],
    });
    const ctx = runDay(s, 2);
    expect(Array.isArray(ctx.newOrders)).toBe(true);
  });

  it('runDay：无库存时不生成自然流量订单', () => {
    const ctx = runDay(createTestState(), 2);
    expect(ctx.newOrders).toHaveLength(0);
  });

  it('开业封锁：normal 未办齐两证时不生成自然流量订单（即使库存已上架）', () => {
    const s = createTestState({
      difficultyId: 'normal',
      inventory: [{ productId: 'prod_stanup_cup', quantity: 50, inboundQuantity: 0, warehouseType: 'self', isListed: true }],
    });
    const ctx = runDay(s, 2);
    expect(ctx.newOrders).toHaveLength(0);
  });

  it('开业封锁：办齐两证后自然流量恢复', () => {
    const s = createTestState({
      difficultyId: 'normal',
      inventory: [{ productId: 'prod_stanup_cup', quantity: 50, inboundQuantity: 0, warehouseType: 'self', isListed: true }],
      certificates: [
        { id: 'SELLER_VERIFY', name: '卖家实名认证', layer: 'L0', cost: 0, leadTimeDays: 1, status: 'active', unlocks: [] },
        { id: 'RECEIVING_ACCOUNT', name: '跨境收款账户', layer: 'L0', cost: 0, leadTimeDays: 1, status: 'active', unlocks: [] },
      ],
    });
    const ctx = runDay(s, 2);
    expect(ctx.newOrders.length).toBeGreaterThan(0);
  });

  it('advanceCertificatesProcessor：到期待审自动转 active', () => {
    const applying = createTestState();
    const withCert = startCertificateApplication(applying, 'CE').state; // grantedDay = day + 7
    const grantedDay = withCert.certificates[0].grantedDay!;
    const ctx = advanceCertificatesProcessor(
      { state: withCert, day: grantedDay, newOrders: [], report: null, paymentReceived: 0, overduePenalty: 0, overdueCount: 0, todayRevenue: 0, todayExpenses: 0, todayOrdersCount: 0, auditTriggered: false },
      grantedDay,
    );
    expect(ctx.state.certificates[0].status).toBe('active');
  });

  it('runDay 集成：申请证件后在 leadTime 后转为 active', () => {
    const s = createTestState({ player: { ...createTestState().player, day: 1 } });
    const withCert = startCertificateApplication(s, 'CE').state; // grantedDay = 8
    const ctx = runDay(withCert, 10);
    expect(ctx.state.certificates[0].status).toBe('active');
  });

  it('runDay：客服先于积压处罚处理当天生成的评价队列', () => {
    const base = createTestState();
    const reviews = Array.from({ length: 10 }, (_, i) => ({
      id: `old-negative-${i}`,
      orderId: `old-order-${i}`,
      sentiment: 'negative' as const,
      day: 1,
      comment: '物流太慢',
    }));
    const state = createTestState({
      player: { ...base.player, day: 9 },
      reviews,
      employees: [{ id: 'cs-1', role: 'cs', name: '客服专员', salary: 200, hiredDay: 1 }],
    });

    const ctx = runDay(state, 10);
    const replied = ctx.state.reviews.filter((review) => review.reply);

    expect(replied).toHaveLength(8);
    expect(replied.every((review) => review.repliedAt === 10 && review.replySource === 'employee')).toBe(true);
    expect(ctx.state.player.reputation).toBe(75);
  });

  it('打包员警告按游戏日节流，不被旧存档的真实时间戳干扰', () => {
    const base = createTestState();
    const state = createTestState({
      player: { ...base.player, day: 5 },
      employees: [{ id: 'packer-1', role: 'packer', name: '打包员', salary: 150, hiredDay: 1 }],
      orders: [
        makeTestOrder({ orderId: 'P1', status: 'pending', deadline: 30 }),
        makeTestOrder({ orderId: 'P2', status: 'pending', deadline: 30 }),
      ],
      notifications: [{
        id: 'legacy-packer-warning',
        title: '📦 打包员发不出货',
        message: '旧通知',
        type: 'warning',
        timestamp: Date.now(),
        read: false,
      }],
    });

    const first = runDay(state, 6).state;
    expect(first.notifications.filter((n) => n.title === '📦 打包员发不出货')).toHaveLength(2);
    expect(first.notifications[0].day).toBe(6);

    const second = runDay(first, 7).state;
    expect(second.notifications.filter((n) => n.title === '📦 打包员发不出货')).toHaveLength(2);
  });

  it('日报表包含财务 processor 之后产生的工资支出', () => {
    const base = createTestState();
    const state = createTestState({
      player: { ...base.player, day: 29, gold: 1000 },
      employees: [{ id: 'cs-1', role: 'cs', name: '客服专员', salary: 200, hiredDay: 1 }],
    });

    const ctx = runDay(state, 30);

    expect(ctx.report?.expenses.salary).toBe(200);
    expect(ctx.report?.cashDelta).toBeCloseTo(ctx.state.player.gold - 1000, 2);
  });

  it('runDay 内所有 processor 都看到目标日', () => {
    const base = createTestState();
    const state = createTestState({
      player: { ...base.player, day: 5 },
      activeRules: [{ kind: 'traffic_mult', mult: 0.5, days: 1, untilDay: 6 }],
    });

    const ctx = runDay(state, 6);

    expect(ctx.state.player.day).toBe(6);
    expect(ctx.state.activeRules).toHaveLength(0);
  });

  it('真实经营亏损会写入 first_loss 世界事实', () => {
    const base = createTestState();
    const state = createTestState({ player: { ...base.player, day: 5 } });
    const ctx = runDay(state, 6);
    expect(ctx.report?.netProfit).toBeLessThan(0);
    expect(ctx.state.storyFlags.first_loss).toBe(true);
  });

  it('融资分成以工资等当日全部支出后的利润为基数', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const base = createTestState({
      player: { ...createTestState().player, day: 29 },
      cashLedger: [{ day: 30, kind: 'orderRevenue', amount: 1000 }],
      employees: [{ id: 'cs-1', role: 'cs', name: '客服专员', salary: 200, hiredDay: 1 }],
    });
    const normal = runDay(base, 30);
    const invested = runDay({
      ...base,
      pact: { kind: 'investor', share: 0.3, sinceDay: 1, note: '融资' },
    }, 30);
    const share = invested.state.cashLedger.find((entry) => entry.kind === 'investorShare');

    expect(share?.amount).toBeCloseTo(-normal.report!.netProfit * 0.3, 2);
    expect(invested.report?.netProfit).toBeCloseTo(normal.report!.netProfit * 0.7, 2);
  });

  it('盈利日不会凭空写入 first_loss', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const base = createTestState();
    const order = makeTestOrder({
      totalAmount: 1000,
      taxAmount: 0,
      expectedPaymentDay: 6,
      paid: false,
      isCOD: false,
    });
    const state = createTestState({
      player: { ...base.player, day: 5 },
      orders: [order],
    });
    const ctx = runDay(state, 6);
    expect(ctx.report?.netProfit).toBeGreaterThan(0);
    expect(ctx.state.storyFlags.first_loss).toBeUndefined();
  });
});
