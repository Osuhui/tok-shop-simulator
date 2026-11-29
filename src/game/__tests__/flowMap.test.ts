// ============================================================
// 流程地图派生测试（P0-1 验收）
// ------------------------------------------------------------
// 核心约束：每一步的"完成"必须能从 state 派生。
// 这组测试就是"完成判定"的规格说明——改判定条件必须同步改这里。
// ============================================================
import { describe, it, expect } from 'vitest';
import { deriveFlow, getNextFlowStep, FLOW_STEPS, getRequiredProductCerts } from '../systems/FlowMap';
import { createTestState } from '../testFixtures';
import type { Certificate, CertId, GameState, Order } from '../types';

function cert(id: CertId, status: Certificate['status'] = 'active'): Certificate {
  return { id, name: id, layer: 'L0', cost: 0, leadTimeDays: 1, status, unlocks: [] };
}

function withCerts(state: GameState, ids: CertId[]): GameState {
  return { ...state, certificates: ids.map((id) => cert(id)) };
}

function order(overrides: Partial<Order> = {}): Order {
  return {
    orderId: 'O1',
    productId: 'prod_stanup_cup',
    productName: '杯',
    quantity: 1,
    unitPrice: 10,
    totalAmount: 10,
    shippingCost: 1,
    platformFeeRate: 0.05,
    status: 'pending',
    shippingType: 'self',
    region: 'SEA',
    createdAt: 1,
    deadline: 3,
    isCOD: false,
    expectedPaymentDay: 5,
    ...overrides,
  };
}

describe('FlowMap 流程地图', () => {
  it('共 14 步，序号连续', () => {
    expect(FLOW_STEPS).toHaveLength(14);
    FLOW_STEPS.forEach((step, idx) => expect(step.index).toBe(idx + 1));
  });

  it('每步四个教学要素 + 游戏值都非空（不允许占位空文案）', () => {
    for (const step of FLOW_STEPS) {
      expect(step.why.length, `${step.id} 缺 why`).toBeGreaterThan(8);
      expect(step.realDays.length, `${step.id} 缺 realDays`).toBeGreaterThan(0);
      expect(step.realCost.length, `${step.id} 缺 realCost`).toBeGreaterThan(0);
      expect(step.pitfall.length, `${step.id} 缺 pitfall`).toBeGreaterThan(8);
      expect(step.gameValue.length, `${step.id} 缺 gameValue`).toBeGreaterThan(0);
    }
  });

  it('开局：站点已选，下一步是办执照/实名（取决于已持有的证件）', () => {
    const state = createTestState({ difficultyId: 'hard' });
    const flow = deriveFlow(state);

    expect(flow.steps.find((s) => s.step.id === 'platform')?.done).toBe(true);
    // 没有执照 → 第 2 步应是"下一步"
    expect(flow.next?.step.id).toBe('entity');
    expect(flow.done).toBeLessThan(3);
  });

  it('办齐 L0 证件后，下一步推进到"选品"（测试夹具默认空仓库）', () => {
    const state = withCerts(createTestState(), [
      'SELLER_VERIFY',
      'BUSINESS_LICENSE',
      'RECEIVING_ACCOUNT',
      'CUSTOMS_REG',
    ]);
    const flow = deriveFlow(state);
    expect(flow.steps.find((s) => s.step.id === 'entity')?.done).toBe(true);
    expect(flow.steps.find((s) => s.step.id === 'seller_verify')?.done).toBe(true);
    expect(flow.steps.find((s) => s.step.id === 'receiving')?.done).toBe(true);
    // 空仓库 → 选品还没做
    expect(flow.steps.find((s) => s.step.id === 'sourcing')?.done).toBe(false);
    expect(flow.next?.step.id).toBe('sourcing');
  });

  it('有货 + 办齐证件 → 下一步推进到"定价"', () => {
    const base = withCerts(createTestState(), ['SELLER_VERIFY', 'BUSINESS_LICENSE', 'RECEIVING_ACCOUNT']);
    const stocked = {
      ...base,
      inventory: [{ productId: 'prod_stanup_cup', quantity: 10, inboundQuantity: 0, warehouseType: 'self' as const }],
      workflowFlags: { ...base.workflowFlags, sourcing_done: true },
    };
    const flow = deriveFlow(stocked);
    expect(flow.steps.find((s) => s.step.id === 'sourcing')?.done).toBe(true);
    expect(flow.next?.step.id).toBe('pricing');
  });

  it('玩家确认定价后才算成本核算完成，库存与自动上架状态不能代做', () => {
    const base = withCerts(createTestState(), ['BUSINESS_LICENSE']);
    const unpriced = deriveFlow(base);
    expect(unpriced.steps.find((s) => s.step.id === 'pricing')?.done).toBe(false);

    const autoListed = {
      ...base,
      inventory: [{ ...base.inventory[0], isListed: true, sellingPrice: 12 }],
    };
    expect(deriveFlow(autoListed).steps.find((s) => s.step.id === 'pricing')?.done).toBe(false);

    const priced = { ...base, workflowFlags: { ...base.workflowFlags, pricing_reviewed: true } };
    expect(deriveFlow(priced).steps.find((s) => s.step.id === 'pricing')?.done).toBe(true);
  });

  it('首单 → 流量完成；发出 → 履约完成', () => {
    const base = withCerts(createTestState(), ['BUSINESS_LICENSE']);
    const withOrder = { ...base, orders: [order({ status: 'pending' })] };
    const flow1 = deriveFlow(withOrder);
    expect(flow1.steps.find((s) => s.step.id === 'traffic')?.done).toBe(true);
    expect(flow1.steps.find((s) => s.step.id === 'fulfillment')?.done).toBe(false);

    const shipped = { ...base, orders: [order({ status: 'shipped' })] };
    expect(deriveFlow(shipped).steps.find((s) => s.step.id === 'fulfillment')?.done).toBe(true);
  });

  it('SEA 站点不需要 VAT 申报（该步标为不适用，不计入总步数）', () => {
    const state = createTestState({ player: { ...createTestState().player, currentRegion: 'SEA' }, difficultyId: 'hard' });
    const flow = deriveFlow(state);
    const taxStep = flow.steps.find((s) => s.step.id === 'tax');
    expect(taxStep?.applicable).toBe(false);
    expect(taxStep?.done).toBe(true);
    expect(flow.total).toBe(FLOW_STEPS.length - flow.steps.filter((s) => !s.applicable).length);
  });

  it('UK 站点需要申报：没报过税则该步未完成', () => {
    const base = createTestState({ player: { ...createTestState().player, currentRegion: 'UK' } });
    const flow = deriveFlow(base);
    const taxStep = flow.steps.find((s) => s.step.id === 'tax');
    expect(taxStep?.applicable).toBe(true);
    expect(taxStep?.done).toBe(false);

    const filed = { ...base, tax: { ...base.tax, lastFilingDay: 30 } };
    expect(deriveFlow(filed).steps.find((s) => s.step.id === 'tax')?.done).toBe(true);
  });

  it('只有看过归因报告，复盘步骤才算完成', () => {
    const base = createTestState();
    expect(deriveFlow(base).steps.find((s) => s.step.id === 'review')?.done).toBe(false);

    const viewed = { ...base, workflowFlags: { ...base.workflowFlags, report_reviewed: true } };
    expect(deriveFlow(viewed).steps.find((s) => s.step.id === 'review')?.done).toBe(true);
  });

  it('产品合规按 站点 × 类目 派生要求（US 电子 → FCC；SEA → 无要求）', () => {
    const us = createTestState({ player: { ...createTestState().player, currentRegion: 'US' } });
    const usWithElectronics = {
      ...us,
      inventory: [{ productId: 'prod_face_roller', quantity: 5, inboundQuantity: 0, warehouseType: 'self' as const }],
    };
    const req = getRequiredProductCerts(usWithElectronics);
    expect(req.length).toBeGreaterThan(0);
    // 没办认证 → 合规步骤未完成；办了 → 完成
    expect(deriveFlow(usWithElectronics).steps.find((s) => s.step.id === 'product_compliance')?.done).toBe(false);
    const certified = withCerts(usWithElectronics, req);
    expect(deriveFlow(certified).steps.find((s) => s.step.id === 'product_compliance')?.done).toBe(true);

    const sea = createTestState();
    expect(getRequiredProductCerts(sea)).toHaveLength(0);
    expect(deriveFlow(sea).steps.find((s) => s.step.id === 'product_compliance')?.done).toBe(true);
  });

  it('系统自动上架不会替玩家完成选品、定价和上架动作', () => {
    const base = withCerts(createTestState(), ['SELLER_VERIFY', 'BUSINESS_LICENSE', 'RECEIVING_ACCOUNT']);
    const automated = {
      ...base,
      inventory: [{ productId: 'prod_stanup_cup', quantity: 10, inboundQuantity: 0, warehouseType: 'self' as const, isListed: true, sellingPrice: 30 }],
    };
    const flow = deriveFlow(automated);
    expect(flow.steps.find((s) => s.step.id === 'sourcing')?.done).toBe(false);
    expect(flow.steps.find((s) => s.step.id === 'pricing')?.done).toBe(false);
    expect(flow.steps.find((s) => s.step.id === 'listing')?.done).toBe(false);
  });

  it('空产品认证要求标为不适用，没有评价的售后步也不阻塞总流程', () => {
    const base = createTestState();
    const flow = deriveFlow(base);
    const compliance = flow.steps.find((s) => s.step.id === 'product_compliance');
    const afterSales = flow.steps.find((s) => s.step.id === 'after_sales');
    expect(compliance?.applicable).toBe(false);
    expect(afterSales?.applicable).toBe(false);
    expect(flow.total).toBeLessThan(FLOW_STEPS.length);
  });

  it('getNextFlowStep 与 deriveFlow().next 一致（HUD 与面板不会不同步）', () => {
    const state = createTestState();
    expect(getNextFlowStep(state)?.step.id).toBe(deriveFlow(state).next?.step.id);
  });

  it('只有第一个未完成步骤是 active（不会同时高亮多步）', () => {
    const flow = deriveFlow(createTestState());
    expect(flow.steps.filter((s) => s.active)).toHaveLength(flow.finished ? 0 : 1);
  });
});
