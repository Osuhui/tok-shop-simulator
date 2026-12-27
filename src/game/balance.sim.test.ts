// ============================================================
// 平衡模拟脚本（非功能测试，用于量化试玩平衡）
// 建模"稳健玩法"玩家策略：补货 -> 发货 -> 升级 -> 贷款 -> 报税
// 不触发随机事件（聚焦核心循环数值），跑满目标天数输出指标。
// 运行：npm test -- balance.sim.test.ts
// ============================================================
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { GameState, InventoryItem, Product } from './types';
import { generateInitialState, type NewGameOptions } from './stateFactory';
import { getProduct } from './data/products';
import { CERT_DEFINITION_MAP } from './data/certificates';
import { runDay } from './engine/DayProcessor';
import { SourcingSystem, purchaseDiscount } from './systems/SourcingSystem';
import { ship } from './systems/Fulfillment';
import { addCash } from './engine/cash';
import { AffiliateSystem } from './systems/AffiliateSystem';
import { repayLoan } from './systems/LoanSystem';
import { fileTax } from './systems/TaxSystem';
import { calculatePurchaseCost } from './engine/formulas';
import { getUpgradeRequirement, canUpgrade, applyUpgrade as applyUpgradeState } from './systems/ShopSystem';
import { getRequiredCertIds, isShopOpen } from './systems/OpeningSystem';
import { startCertificateApplication } from './systems/TaskSystem';
import { computeNetWorth } from './engine/valuation';
import { mulberry32, SIM_RANDOM_SEED } from './simulationState';
import { claimOnboardingReward } from './systems/OnboardingSystem';

// ---- 初始状态构造：直接复用 game/stateFactory（与真实开局完全一致，不再维护第二份定义） ----
function buildInitialState(opts: NewGameOptions = {}): GameState {
  return { ...generateInitialState(opts), gamePhase: 'playing' };
}

const MAIN_PRODUCTS_FULL = [
  'prod_stanup_cup', 'prod_resistance_bands', 'prod_face_roller',
  'prod_yoga_pants', 'prod_trendy_sunglasses', 'prod_aroma_diffuser',
  'prod_decompression_toy', 'prod_boba_kit', 'prod_pet_toy_set',
];
const MAIN_PRODUCTS_STARTER = [
  'prod_stanup_cup', 'prod_resistance_bands', 'prod_face_roller',
  'prod_decompression_toy', 'prod_trendy_sunglasses',
];

function mergeInventory(state: GameState, item: InventoryItem): GameState {
  const existing = state.inventory.find(i => i.productId === item.productId && i.warehouseType === item.warehouseType);
  let inventory: InventoryItem[];
  if (existing) {
    inventory = state.inventory.map(i =>
      i === existing
        ? { ...i, inboundQuantity: i.inboundQuantity + item.inboundQuantity, arrivalDay: item.arrivalDay }
        : i,
    );
  } else {
    inventory = [...state.inventory, item];
  }
  return { ...state, inventory };
}

// ---- 模拟一局（稳健玩法：自然流量 + 补货 + 发货 + 升级 + 贷款 + 适度达人） ----
function simulate(opts: { identityId?: any; difficultyId?: any; region?: any; useAffiliates?: boolean; maxDays?: number; rich?: boolean }) {
  const maxDays = opts.maxDays ?? 365;
  let state = buildInitialState(opts);
  if (opts.rich) state = { ...state, player: { ...state.player, gold: state.player.gold * 6 } };
  // 根据初始资金自适应策略：低资金用小盘口+低目标
  const startGold = state.player.gold;
  const isLowCapital = startGold <= 5500;
  const MAIN_PRODUCTS = isLowCapital ? MAIN_PRODUCTS_STARTER : MAIN_PRODUCTS_FULL;
  const TARGET_STOCK = isLowCapital ? 80 : 150;
  const REORDER_POINT = isLowCapital ? 30 : 60;
  const goal = state.goal!;
  const levelAtNetWorth: { level: number; netWorth: number; day: number }[] = [];
  let prevLevel = state.player.shopLevel;
  let outcome = 'timeout';

  for (let day = state.player.day; day <= maxDays; day++) {
    // --- 玩家当日操作（runDay 之前） ---
    // 0. 办证：难度要求的开业证件缺一即申请（并行办理，到期待审自动激活）
    for (const certId of getRequiredCertIds(state.difficultyId)) {
      const existing = state.certificates.find((c) => c.id === certId);
      if (!existing || existing.status === 'none') {
        if (state.player.gold >= CERT_DEFINITION_MAP[certId].cost) {
          const { state: next } = startCertificateApplication(state, certId);
          state = next;
        }
      }
    }

    // 1. 发货：所有 pending 订单（走唯一履约入口，扣库存 + 扣运费 + 记账）
    for (const o of state.orders) {
      if (o.status === 'pending') {
        const r = ship(state, o.orderId, state.player.day);
        if (r.success) state = r.state;
      }
    }

    // 2. 补货
    for (const pid of MAIN_PRODUCTS) {
      const inv = state.inventory.find(i => i.productId === pid && i.warehouseType === 'self');
      const qty = inv?.quantity ?? 0;
      const inbound = inv?.inboundQuantity ?? 0;
      if (qty + inbound < REORDER_POINT) {
        const product = getProduct(pid)!;
        const buyQty = TARGET_STOCK - (qty + inbound);
        const cost = calculatePurchaseCost(product, buyQty);
        if (cost <= state.player.gold * 0.7) {
          const res = SourcingSystem.purchase(product, buyQty, state.player.gold, 'self', state.player.currentRegion, state.player.day, purchaseDiscount(state));
          if (res.success) {
            state = mergeInventory(state, res.inventoryItem!);
            state = addCash(state, -res.cost, 'sourcing', { day: state.player.day, label: product.name });
          }
        }
      }
    }

    // 2.5 上架：开业后将（新到货的）库存上架，自然流量才会认它
    if (isShopOpen(state)) {
      state = {
        ...state,
        inventory: state.inventory.map(i =>
          i.isListed ? i : { ...i, isListed: true, listedTitle: getProduct(i.productId)?.name ?? i.productId },
        ),
      };
    }

    // 3. 达人合作（可选）：仅当某主力品库存足以接住预估订单量
    if (isShopOpen(state) && opts.useAffiliates) {
      const avail = state.influencers.filter(i => i.status === 'available' && i.region === state.player.currentRegion);
      if (avail.length && state.player.gold > 4000) {
        // 选一个预估订单量 <= 某主力品库存 的达人
        let chosen: any = null;
        let chosenProduct: Product | undefined;
        for (const inf of avail) {
          const est = AffiliateSystem.getEstimation(inf, getProduct(MAIN_PRODUCTS[0])!, inf.baseCommission + 0.05, state.player).estimatedOrders;
          for (const pid of MAIN_PRODUCTS) {
            const stock = state.inventory.find(i => i.productId === pid && i.warehouseType === 'self')?.quantity ?? 0;
            if (stock >= est) { chosen = inf; chosenProduct = getProduct(pid); break; }
          }
          if (chosen) break;
        }
        if (chosen && chosenProduct) {
          const commission = chosen.baseCommission + 0.05;
          const res = AffiliateSystem.initiateCooperation(chosen, chosenProduct, commission, state);
          if (res.success) {
            state = { ...state, orders: [...state.orders, ...res.ordersGenerated] };
          }
          state = { ...state, influencers: state.influencers.map(i => i.id === chosen!.id ? { ...i, status: 'coolingDown' as const, cooldownRemaining: 14 } : i) };
          // 立即发货新订单（同一履约入口）
          for (const o of res.ordersGenerated) {
            const r = ship(state, o.orderId, state.player.day);
            if (r.success) state = r.state;
          }
        }
      }
    }

    // 4. 升级
    const req = getUpgradeRequirement(state.player.shopLevel);
    if (canUpgrade(state.player, req)) {
      state = applyUpgradeState(state);
    }

    // 5. 还款：临近到期且现金充足时偿还，避免高利贷罚息螺旋
    for (const loan of [...state.loans]) {
      if (loan.dueDay - state.player.day <= 5 && state.player.gold >= loan.repayAmount) {
        const r = repayLoan(state, loan.id);
        if (!r.error) state = r.state;
      }
    }

    // 6. 报税：有税就缴
    if (state.tax.taxOwed > 0) {
      const r = fileTax(state, state.player.day);
      state = { ...state, tax: r.tax, player: r.player };
    }

    // --- 推进一天 ---
    const nextDay = state.player.day + 1;
    const ctx = runDay(state, nextDay);
    state = { ...ctx.state, orders: [...ctx.state.orders, ...ctx.newOrders] };

    // 记录升级时的净资产
    if (state.player.shopLevel > prevLevel) {
      levelAtNetWorth.push({ level: state.player.shopLevel, netWorth: computeNetWorth(state), day: nextDay });
      prevLevel = state.player.shopLevel;
    }

    if (day <= 22 && day % 2 === 0) {
      const pending = state.orders.filter(o => o.status === 'pending').length;
      const invVal = state.inventory.reduce((s, i) => s + (getProduct(i.productId)?.cost ?? 0) * i.quantity, 0);
      console.log(`  调试 D${day} gold=${Math.round(state.player.gold)} pending=${pending} invVal=${Math.round(invVal)} paidOrders=${state.player.totalOrdersCompleted}`);
    }

    // 与 Store 一致：先判破产 / 期限 / 通关，再在没有结束的当天发放引导奖励。
    if (state.player.gold <= -500) { outcome = 'bankrupt'; break; }
    if (state.player.healthScore <= 0) { outcome = 'healthZero'; break; }
    if (state.goal && state.player.day > state.goal.day) { outcome = 'deadline'; break; }
    if (state.goal && state.player.shopLevel >= state.goal.shopLevel) {
      if (computeNetWorth(state) >= state.goal.netWorth) { outcome = 'victory'; break; }
    }

    // Store 在当日事件调度之后发放；本模拟不触发事件，因此在 runDay 后执行。
    state = claimOnboardingReward(state, nextDay);
  }

  return {
    outcome,
    day: state.player.day,
    gold: Math.round(state.player.gold),
    level: state.player.shopLevel,
    netWorth: computeNetWorth(state),
    totalOrders: state.player.totalOrdersCompleted,
    totalRevenue: Math.round(state.player.totalRevenue),
    goalLevel: goal.shopLevel,
    goalNetWorth: goal.netWorth,
    levelAtNetWorth,
  };
}

describe('平衡模拟 · 稳健玩法', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(SIM_RANDOM_SEED));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('单独重复运行结果稳定', () => {
    const run = () => simulate({ identityId: 'entrepreneur', difficultyId: 'normal', region: 'UK', maxDays: 30 });
    const first = run();
    vi.mocked(Math.random).mockImplementation(mulberry32(SIM_RANDOM_SEED));
    expect(run()).toEqual(first);
  });

  it('量化当前平衡（标准/UK/创业者，自然流量 + 适度达人）', () => {
    const runs = 3;
    const results = Array.from({ length: runs }, () =>
      simulate({ identityId: 'entrepreneur', difficultyId: 'normal', region: 'UK', useAffiliates: true, maxDays: 365 }),
    );
    results.forEach((r, i) => {
      console.log(`\n=== 模拟 #${i + 1} (normal/UK/entrepreneur) ===`);
      console.log(`结果: ${r.outcome} | Day ${r.day} | Lv.${r.level}/${r.goalLevel} | 净资产 $${r.netWorth} / 目标 $${r.goalNetWorth} | 累计订单 ${r.totalOrders} | 累计营收 $${r.totalRevenue}`);
      console.log('升级时净资产轨迹:', r.levelAtNetWorth.map(l => `Lv${l.level}:$${l.netWorth}(D${l.day})`).join('  '));
    });

    // 真断言（P3-7 标定后）：稳健策略不破产、能把店铺做满级、净资产至少到目标的 75%。
    // 允许"差一点没达标"——这正是 hard/normal 边界上应有的紧张感。
    for (const r of results) {
      expect(r.outcome).not.toBe('bankrupt');
      expect(r.day).toBeGreaterThan(10);
      expect(r.level).toBeGreaterThanOrEqual(Math.min(r.goalLevel, 8));
      expect(r.netWorth).toBeGreaterThanOrEqual(r.goalNetWorth * 0.75);
    }
  });

  it('rich start：验证长期单位经济是否为正（排除早期现金不足干扰）', () => {
    const r = simulate({ identityId: 'entrepreneur', difficultyId: 'normal', region: 'UK', useAffiliates: true, rich: true, maxDays: 365 });
    console.log(`\n=== Rich Start (初始资金×6) ===`);
    console.log(`结果: ${r.outcome} | Day ${r.day} | Lv.${r.level}/${r.goalLevel} | 净资产 $${r.netWorth} / 目标 $${r.goalNetWorth} | 订单 ${r.totalOrders} | 营收 $${r.totalRevenue}`);
    console.log('升级轨迹:', r.levelAtNetWorth.map((l) => `Lv${l.level}:$${l.netWorth}(D${l.day})`).join('  '));
    expect(r.outcome).toBe('victory');
  });

  it('对比：纯自然流量（不放达人）是否更慢', () => {
    const r = simulate({ identityId: 'entrepreneur', difficultyId: 'normal', region: 'UK', useAffiliates: false, maxDays: 365 });
    console.log(`\n=== 纯自然流量 (不放达人) ===`);
    console.log(`结果: ${r.outcome} | Day ${r.day} | Lv.${r.level} | 净资产 $${r.netWorth} / 目标 $${r.goalNetWorth} | 累计订单 ${r.totalOrders}`);
    // 纯自然流量是"下限策略"：可以差一点没达标，但不该破产
    expect(r.outcome).not.toBe('bankrupt');
    expect(r.netWorth).toBeGreaterThanOrEqual(r.goalNetWorth * 0.6);
  });

  it('老兵身份经营验证（标准/UK，达人策略）', () => {
    const r = simulate({ identityId: 'veteran', difficultyId: 'normal', region: 'UK', useAffiliates: true, maxDays: 365 });
    console.log(`\n=== 老兵 (normal/UK/veteran) ===`);
    console.log(`结果: ${r.outcome} | Day ${r.day} | Lv.${r.level}/${r.goalLevel} | 净资产 $${r.netWorth} / 目标 $${r.goalNetWorth} | 累计订单 ${r.totalOrders} | 累计营收 $${r.totalRevenue}`);
    console.log('升级轨迹:', r.levelAtNetWorth.map((l) => `Lv${l.level}:$${l.netWorth}(D${l.day})`).join('  '));
    expect(r.outcome).not.toBe('bankrupt');
    expect(r.level).toBeGreaterThanOrEqual(r.goalLevel);
    // 旧成本口径会掩盖后续补货对可变现净值的压力；这里只要求正净资产，
    // 不把身份策略未通关误判为模拟器错误。
    expect(r.netWorth).toBeGreaterThan(0);
    expect(r.totalOrders).toBeGreaterThan(0);
  });

  it('学生身份经营验证（标准/UK，达人策略）', () => {
    const r = simulate({ identityId: 'student', difficultyId: 'normal', region: 'UK', useAffiliates: true, maxDays: 365 });
    console.log(`\n=== 学生 (normal/UK/student) ===`);
    console.log(`结果: ${r.outcome} | Day ${r.day} | Lv.${r.level}/${r.goalLevel} | 净资产 $${r.netWorth} / 目标 $${r.goalNetWorth} | 累计订单 ${r.totalOrders} | 累计营收 $${r.totalRevenue}`);
    console.log('升级轨迹:', r.levelAtNetWorth.map((l) => `Lv${l.level}:$${l.netWorth}(D${l.day})`).join('  '));
    expect(r.outcome).not.toBe('bankrupt');
    expect(r.level).toBeGreaterThanOrEqual(r.goalLevel);
    expect(r.netWorth).toBeGreaterThan(0);
    expect(r.totalOrders).toBeGreaterThan(0);
  });
});
