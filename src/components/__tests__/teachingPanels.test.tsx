// @vitest-environment jsdom
// ============================================================
// 教学层面板测试（P0-2 / P0-3 / P0-4）
// 这里只测"玩家做了什么 → 系统记住/改变了什么"，不做像素级断言。
// ============================================================
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { UnitEconomicsPanel } from '../panels/UnitEconomicsPanel';
import { ListingPanel } from '../panels/ListingPanel';
import { EndReportPanel } from '../panels/EndReportPanel';
import { BenchmarkPanel } from '../panels/BenchmarkPanel';
import { TaxPanel } from '../panels/TaxPanel';
import { SandboxDisclaimer } from '../screens/SandboxDisclaimer';
import { OnboardingModal } from '../screens/OnboardingModal';
import { useGameStore } from '../../stores/gameStore';
import { useUIStore } from '../../stores/uiStore';
import { createTestState } from '../../game/testFixtures';
import { readTelemetry, countTelemetry, track, clearTelemetry } from '../../utils/telemetry';
import { getProduct } from '../../game/data/products';
import { calculateBreakEvenPrice } from '../../game/systems/UnitEconomics';
import { getRegionConfig } from '../../game/data/regions';
import { createInitialTax } from '../../game/systems/TaxSystem';

const onClose = () => {};

function stockState(price?: number) {
  return createTestState({
    player: { ...createTestState().player, currentRegion: 'UK', gold: 3000, day: 12 },
    inventory: [
      {
        productId: 'prod_stanup_cup',
        quantity: 20,
        inboundQuantity: 0,
        warehouseType: 'self',
        isListed: true,
        sellingPrice: price,
      },
    ],
  });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  useGameStore.setState({ activePanel: null });
});

describe('UnitEconomicsPanel 单位经济卡', () => {
  it('同屏展示 毛利 / 保本价 / 日平衡单量', () => {
    useGameStore.setState(stockState(30));
    const { container } = render(<UnitEconomicsPanel onClose={onClose} />);

    const text = container.textContent ?? '';
    expect(text).toContain('保守毛利');
    expect(text).toContain('保本价');
    expect(text).toContain('日平衡单量');
    expect(text).toContain('成本拆解');
    // 三个核心数字都必须有值（不是占位符）
    expect(text).toMatch(/保本价.*\$\d/);
  });

  it('调价后可以"按试算价上架"，并记录 unit_econ_price_change 埋点', () => {
    useGameStore.setState(stockState(30));
    const { container } = render(<UnitEconomicsPanel onClose={onClose} />);

    const slider = screen.getByLabelText('试算售价') as HTMLInputElement;
    // 取滑杆合法区间内的一个偏高值，避免被 DOM 的 min/max 夹住
    const target = Math.round(Number(slider.max) - 1);
    fireEvent.change(slider, { target: { value: String(target) } });

    const button = Array.from(container.querySelectorAll('button')).find((b) =>
      (b.textContent ?? '').includes('上架'),
    );
    expect(button).toBeTruthy();
    const matched = (button!.textContent ?? '').match(/\$([\d.,]+)/);
    const price = Number(matched![1].replace(/,/g, ''));

    fireEvent.click(button!);

    expect(useGameStore.getState().inventory[0].sellingPrice).toBe(price);
    expect(countTelemetry('unit_econ_price_change')).toBe(1);
    expect(countTelemetry('unit_econ_open')).toBe(1);
  });

  it('空仓库时引导去选品（而不是显示一张空白卡）', () => {
    useGameStore.setState(createTestState());
    render(<UnitEconomicsPanel onClose={onClose} />);
    fireEvent.click(screen.getByText(/去选品/));
    expect(useGameStore.getState().activePanel).toBe('sourcing');
  });

  it('售价低于真实保本价时给出亏损提示', () => {
    const product = getProduct('prod_stanup_cup')!;
    const realBreakEven = calculateBreakEvenPrice({
      product,
      region: getRegionConfig('UK'),
      includeEstimated: true,
    });
    useGameStore.setState(stockState(Math.max(1, Math.floor(realBreakEven * 0.6))));
    const { container } = render(<UnitEconomicsPanel onClose={onClose} />);
    // 亏损时给的是"卖得越多亏得越多"，而不是"赚了"
    expect(container.textContent).toMatch(/亏|保本价/);
  });
});

describe('ListingPanel 调价边界', () => {
  it('非法价格禁用确认，合法价格可保存', () => {
    useGameStore.setState(stockState(30));
    render(<ListingPanel onClose={onClose} />);

    fireEvent.click(screen.getByText('点击调整价格'));
    const input = screen.getByRole('spinbutton', { name: '调整售价' }) as HTMLInputElement;
    const confirm = screen.getByRole('button', { name: '确认' });

    fireEvent.change(input, { target: { value: '0' } });
    expect(confirm).toBeDisabled();
    expect(useGameStore.getState().inventory[0].sellingPrice).toBe(30);

    fireEvent.change(input, { target: { value: input.max } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(useGameStore.getState().inventory[0].sellingPrice).toBe(Number(input.max));
  });
});

describe('TaxPanel 申报到期状态', () => {
  it('到期日显示今日到期，而不是误导为下次申报日', () => {
    useGameStore.setState(createTestState({
      player: { ...createTestState().player, day: 30 },
      tax: { ...createInitialTax(), taxOwed: 100 },
    }));

    render(<TaxPanel onClose={onClose} />);

    expect(screen.getByText('今日申报到期')).toBeInTheDocument();
    expect(screen.getByText('已到期待处理')).toBeInTheDocument();
    expect(screen.getByText(/若今日结算仍未缴税/)).toBeInTheDocument();
    expect(screen.queryByText('下次申报日')).not.toBeInTheDocument();
  });
});

describe('OnboardingModal 新手引导', () => {
  it('用主线章节替代功能清单', () => {
    render(<OnboardingModal isOpen onClose={onClose} />);
    expect(screen.getByText('主线 · 你的跨境小店')).toBeInTheDocument();
    expect(screen.getByText('把店开起来')).toBeInTheDocument();
    expect(screen.getByText('让货上架')).toBeInTheDocument();
    expect(screen.getByText('做成第一笔生意')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '开始主线' })).toBeInTheDocument();
  });
});

describe('EndReportPanel 归因报告', () => {
  it('破产状态打开后：显示三层归因，并把"看过归因报告"写回 state', () => {
    useGameStore.setState(
      createTestState({
        player: { ...createTestState().player, currentRegion: 'UK', gold: -80, day: 40 },
        orders: [
          {
            orderId: 'O1',
            productId: 'prod_stanup_cup',
            productName: '杯',
            quantity: 1,
            unitPrice: 100,
            totalAmount: 100,
            shippingCost: 5,
            platformFeeRate: 0.05,
            status: 'delivered',
            shippingType: 'self',
            region: 'UK',
            createdAt: 1,
            deadline: 3,
            isCOD: false,
            expectedPaymentDay: 60,
            paid: false,
          },
        ],
        endReason: 'bankrupt',
      }),
    );

    const { container } = render(<EndReportPanel onClose={onClose} />);
    const text = container.textContent ?? '';

    expect(text).toContain('归因报告');
    expect(text).toContain('直接原因');
    expect(text).toContain('根本原因');
    expect(text).toContain('下次建议');
    expect(text).toContain('数据证据');
    // 打开报告本身不完成复盘，确认建议后才写回明确动作标记
    expect(useGameStore.getState().storyFlags.end_report_viewed).not.toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '我知道了，下次按建议改' }));
    expect(useGameStore.getState().storyFlags.end_report_viewed).toBe(true);
    expect(useGameStore.getState().workflowFlags.report_reviewed).toBe(true);
  });

  it('中途打开是预览，不显示“第 N 天到期”的终局文案', () => {
    useGameStore.setState(createTestState({
      player: { ...createTestState().player, currentRegion: 'UK', gold: 1000, day: 60 },
      goal: { day: 180, shopLevel: 5, netWorth: 35000, label: '目标' },
      endReason: undefined,
    }));

    const { container } = render(<EndReportPanel onClose={onClose} />);
    expect(container.textContent).toContain('这是中途预览，不是终局结算');
    expect(container.textContent).toContain('如果今天结束');
    expect(container.textContent).not.toContain('第 60 天到期');
  });

  it('数据健康时明确说"没有触发规则"，不硬编失败文案', () => {
    useGameStore.setState(
      createTestState({
        player: { ...createTestState().player, currentRegion: 'SEA', gold: 5000, day: 10 },
        endReason: 'deadline',
      }),
    );
    const { container } = render(<EndReportPanel onClose={onClose} />);
    expect(container.textContent).toContain('没有触发任何问题规则');
  });
});

describe('BenchmarkPanel 参数对照（P0-4）', () => {
  it('同时展示游戏值与行业区间，并标出简化项', () => {
    const { container } = render(<BenchmarkPanel onClose={onClose} />);
    const text = container.textContent ?? '';
    expect(text).toContain('真实参数对照表');
    expect(text).toContain('游戏值');
    expect(text).toContain('行业区间');
    expect(screen.getAllByText('⚠️ 已简化').length).toBeGreaterThan(0);
    expect(screen.getAllByText('✓ 接近真实').length).toBeGreaterThan(0);
    expect(text).toContain('这是沙盘，不是报价单');
  });
});

describe('SandboxDisclaimer 首启声明（P0-4）', () => {
  it('展示要点，且可跳过', () => {
    let closed = false;
    const { container } = render(
      <SandboxDisclaimer
        isOpen
        onClose={() => { closed = true; }}
        onClaimFlowIntro={useUIStore.getState().setFlowIntroSeen}
      />,
    );

    expect(container.textContent).toContain('这是沙盘，不是报价单');
    expect(container.textContent).toContain('开始经营');

    fireEvent.click(screen.getByText(/跳过这段说明/));
    expect(closed).toBe(true);
  });

  it('从声明里可以直接跳去参数对照表', () => {
    let closed = false;
    render(
      <SandboxDisclaimer
        isOpen
        onClose={() => { closed = true; }}
        onClaimFlowIntro={useUIStore.getState().setFlowIntroSeen}
      />,
    );
    fireEvent.click(screen.getByText(/查看参数对照表/));
    expect(closed).toBe(true);
    expect(useGameStore.getState().activePanel).toBe('benchmarks');
  });

  it('跳去对照表时标记首启流程已看过，不会被其他面板覆盖', () => {
    let claimed = false;
    render(
      <SandboxDisclaimer
        isOpen
        onClose={() => {}}
        onClaimFlowIntro={() => { claimed = true; }}
      />,
    );
    fireEvent.click(screen.getByText(/查看参数对照表/));
    expect(claimed).toBe(true);
    expect(useGameStore.getState().activePanel).toBe('benchmarks');
  });

  it('只弹一次：uiStore 持久化已看过标记', () => {
    expect(useUIStore.getState().sandboxDisclaimerSeen).toBe(false);
    useUIStore.getState().setSandboxDisclaimerSeen();
    expect(useUIStore.getState().sandboxDisclaimerSeen).toBe(true);
    expect(localStorage.getItem('tokshop.sandboxDisclaimerSeen')).toBe('1');
  });
});

describe('埋点工具', () => {
  it('写入/读取/清空与数量统计', () => {
    clearTelemetry();
    expect(readTelemetry()).toEqual([]);

    track('quiz_answer', 3, { questionId: 'q1', correct: true });
    track('quiz_answer', 4, { questionId: 'q2', correct: false });

    expect(countTelemetry('quiz_answer')).toBe(2);
    expect(readTelemetry()[0]).toMatchObject({ name: 'quiz_answer', day: 3 });

    clearTelemetry();
    expect(readTelemetry()).toEqual([]);
  });
});
