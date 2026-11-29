// @vitest-environment jsdom
// ============================================================
// 流程地图面板测试（P0-1 验收）
// 断言的是"玩家能看懂什么"，不是"组件有没有渲染"：
//  - 打开就能看到进度与"下一步该做"
//  - 每步展开后有四要素（为什么/耗时/花费/坑）
//  - 点"去完成"会跳到对应面板
// ============================================================
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { FlowMapPanel } from '../panels/FlowMapPanel';
import { useGameStore } from '../../stores/gameStore';
import { createTestState } from '../../game/testFixtures';
import { readTelemetry } from '../../utils/telemetry';
import type { Certificate, CertId } from '../../game/types';

function cert(id: CertId): Certificate {
  return { id, name: id, layer: 'L0', cost: 0, leadTimeDays: 1, status: 'active', unlocks: [] };
}

const onClose = () => {};

describe('FlowMapPanel 流程地图', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.setState(
      createTestState({
        difficultyId: 'hard',
        certificates: [cert('SELLER_VERIFY'), cert('BUSINESS_LICENSE'), cert('RECEIVING_ACCOUNT')],
        player: { ...createTestState().player, currentRegion: 'SEA' },
      }),
    );
  });

  it('渲染 14 步与完成度', () => {
    render(<FlowMapPanel onClose={onClose} />);
    expect(screen.getByText(/开店流程地图/)).toBeTruthy();
    // 14 个步骤标题都在（默认只展开下一步的卡片，其余折叠但标题可见）
    const titles = [
      '选平台 / 选站点',
      '注册经营主体（营业执照）',
      '平台入驻与实名审核',
      '开通跨境收款账户',
      '选品与备货',
      '成本核算与定价',
      '上架（标题 / 主图 / 类目）',
      '获取流量（自然 / 达人 / 广告）',
      '履约发货',
      '清关与税务申报',
      '售后与评价',
      '资金回笼与结汇',
      '产品合规与知识产权',
      '复盘与迭代',
    ];
    for (const title of titles) {
      // 同一步骤在"下一步该做"卡片与列表里都可能出现，所以用 getAllByText
      expect(screen.getAllByText(new RegExp(escapeRegExp(title))).length).toBeGreaterThan(0);
    }
  });

  it('默认展开"下一步该做"，并给出四要素', () => {
    render(<FlowMapPanel onClose={onClose} />);
    // 办齐三证 + 空仓库 → 下一步是选品
    expect(screen.getByText(/下一步该做/)).toBeTruthy();
    expect(screen.getAllByText(/选品与备货/).length).toBeGreaterThan(0);

    // 四要素：为什么 / 真实耗时 / 真实花费 / 常见坑（展开态才有）
    expect(screen.getByText('为什么必须做')).toBeTruthy();
    expect(screen.getByText('真实耗时')).toBeTruthy();
    expect(screen.getByText('真实花费')).toBeTruthy();
    expect(screen.getByText('常见坑')).toBeTruthy();
  });

  it('点击"去完成这一步"会打开对应面板', () => {
    render(<FlowMapPanel onClose={onClose} />);
    const go = screen.getByText(/去完成这一步/);
    fireEvent.click(go);
    expect(useGameStore.getState().activePanel).toBe('sourcing');
  });

  it('展开其他步骤会切换内容并记录 flow_step_view 埋点', () => {
    render(<FlowMapPanel onClose={onClose} />);
    fireEvent.click(screen.getByText(/清关与税务申报/));
    expect(screen.getAllByText(/VAT 注册 1–4 周/).length).toBeGreaterThan(0);

    const events = readTelemetry();
    expect(events.some((e) => e.name === 'flow_map_open')).toBe(true);
    expect(events.some((e) => e.name === 'flow_step_view')).toBe(true);
  });

  it('SEA 站点会说明"税务这步不适用"，而不是假装已完成', () => {
    render(<FlowMapPanel onClose={onClose} />);
    expect(screen.getAllByText(/本站点不适用/).length).toBeGreaterThan(0);
  });

  it('全部完成时提示去看归因报告', () => {
    useGameStore.setState(
      createTestState({
        difficultyId: 'hard',
        certificates: [
          cert('SELLER_VERIFY'),
          cert('BUSINESS_LICENSE'),
          cert('RECEIVING_ACCOUNT'),
          cert('CUSTOMS_REG'),
        ],
        inventory: [
          {
            productId: 'prod_stanup_cup',
            quantity: 5,
            inboundQuantity: 0,
            warehouseType: 'self',
            isListed: true,
            sellingPrice: 30,
          },
        ],
        orders: [
          {
            orderId: 'O1',
            productId: 'prod_stanup_cup',
            productName: '杯',
            quantity: 1,
            unitPrice: 30,
            totalAmount: 30,
            shippingCost: 2,
            platformFeeRate: 0.05,
            status: 'delivered',
            shippingType: 'self',
            region: 'SEA',
            createdAt: 1,
            deadline: 3,
            isCOD: false,
            expectedPaymentDay: 5,
          },
        ],
        reviews: [{ id: 'r1', orderId: 'O1', sentiment: 'positive', day: 3, comment: '好', reply: '谢谢' }],
        player: { ...createTestState().player, currentRegion: 'SEA', totalRevenue: 30 },
        storyFlags: { end_report_viewed: true },
        workflowFlags: {
          platform_selected: true,
          sourcing_done: true,
          pricing_reviewed: true,
          listing_created: true,
          report_reviewed: true,
        },
      }),
    );

    render(<FlowMapPanel onClose={onClose} />);
    expect(screen.getByText(/步全部走完/)).toBeTruthy();
  });
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
