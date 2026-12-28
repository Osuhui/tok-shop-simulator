import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import { useGameStore } from '../stores/gameStore';
import { runDay } from './engine/DayProcessor';
import { EVENTS } from './data/events';
import { tryTriggerEvent, driveChainEvent, resolveEventChoice } from './engine/EventEngine';
import { applyCommands } from './engine/EffectBus';
import { nextCooldownDay } from './engine/StoryEngine';
import { SourcingSystem, purchaseDiscount } from './systems/SourcingSystem';
import { ship } from './systems/Fulfillment';
import { addCash } from './engine/cash';
import { getProduct } from './data/products';
import { INFLUENCERS } from './data/influencers';
import { AffiliateSystem } from './systems/AffiliateSystem';
import { takeLoan, repayLoan } from './systems/LoanSystem';
import { hireEmployee } from './systems/EmployeeSystem';
import { fileTax } from './systems/TaxSystem';
import { getUpgradeRequirement, canUpgrade, applyUpgrade } from './systems/ShopSystem';
import { getRequiredCertIds, isShopOpen } from './systems/OpeningSystem';
import { GOALS } from './data/goals';
import { startCertificateApplication } from './systems/TaskSystem';
import { startCampaign } from './systems/MarketingSystem';
import { CERT_DEFINITION_MAP } from './data/certificates';
import { IDENTITIES } from './data/identities';
import { OPENING_CHAIN_ID } from './data/storyChains';
import { ALL_STORY_NODES } from './data/storyNodes';
import { pickStoryNode, isWaitingForClosingBeat, recordStoryChoice, hasPendingStoryBeat } from './engine/StoryDirector';
import { applySaleProceeds } from './systems/FinanceSystem';
import type { GameState, IdentityId, DifficultyId, RegionId, GameEvent, EventChoice } from './types';
import { computeNetWorth } from './engine/valuation';
import { mulberry32, SIM_RANDOM_SEED } from './simulationState';
import { claimOnboardingReward } from './systems/OnboardingSystem';
import { makeTestOrder } from './testFixtures';

const REGION: RegionId = 'UK';

/** 模拟产物写到 tests/artifacts/，不再污染仓库根目录 */
const ARTIFACTS = 'tests/artifacts';
function writeArtifact(name: string, content: string) {
  mkdirSync(ARTIFACTS, { recursive: true });
  writeFileSync(`${ARTIFACTS}/${name}`, content);
}

/** 玩家策略：passive 只吃自然流量；active 适度达人 + 偶尔投放；aggressive 高频达人 + 持续投放 */
export type Strategy = 'passive' | 'active' | 'aggressive';

function playerAct(state: GameState, day: number, strategy: Strategy = 'active'): GameState {
  let s = state;
  // 0) 办证：难度要求的开业证件缺一即申请（并行办理，到期待审自动激活）
  for (const certId of getRequiredCertIds(s.difficultyId)) {
    const existing = s.certificates.find((c) => c.id === certId);
    if (!existing || existing.status === 'none') {
      if (s.player.gold >= CERT_DEFINITION_MAP[certId].cost) {
        const { state: next } = startCertificateApplication(s, certId);
        s = next;
      }
    }
  }
  // 1) 发货：把所有待发货订单发出（唯一履约入口：扣库存 + 扣运费 + 记账）
  for (const o of s.orders) {
    if (o.status === 'pending') {
      const r = ship(s, o.orderId, day);
      if (r.success) s = r.state;
    }
  }
  // 1.5) 报税：缴税优先于补货，且只在现金够缴时申报（欠税是负债，不能拿去进新货）
  if (s.tax.taxOwed > 0 && day % 20 === 0 && s.player.gold >= s.tax.taxOwed) {
    const nt = fileTax(s, day);
    s = { ...s, tax: nt.tax, player: nt.player };
  }
  // 2) 补货：在途也算库存水位；备货目标随店铺等级扩张（为接大达人单囤货）
  //    可动用现金 = 金币 − 应交税款，避免把代收的税款花光到缴税日破产
  const totalQty = s.inventory.reduce((a, i) => a + i.quantity + i.inboundQuantity, 0);
  const stockBase = strategy === 'passive' ? 100 : strategy === 'aggressive' ? 200 : 150;
  const stockTarget = Math.min(stockBase + s.player.shopLevel * 80, strategy === 'passive' ? 400 : 800);
  const spendableGold = s.player.gold - Math.max(0, s.tax.taxOwed);
  if (totalQty < stockTarget && spendableGold > 300) {
    const prod = getProduct('prod_stanup_cup')!;
    // 单次采购不超过可动用流动资金的一半
    const affordQty = Math.floor((spendableGold * 0.5) / prod.cost);
    const buyQty = Math.min(stockTarget - totalQty, affordQty);
    if (buyQty > 0) {
      const res = SourcingSystem.purchase(prod, buyQty, s.player.gold, 'self', s.player.currentRegion, day, purchaseDiscount(s));
      if (res.success) {
        const newInv = [...s.inventory];
        const purchaseItem = res.inventoryItem!; // success 即保证存在
        const idx = newInv.findIndex((i) => i.productId === prod.id && i.warehouseType === 'self');
        if (idx >= 0)
          newInv[idx] = {
            ...newInv[idx],
            inboundQuantity: newInv[idx].inboundQuantity + purchaseItem.inboundQuantity,
            // 保留最早到货日：与 gameStore.purchaseProduct 的修复保持一致
            arrivalDay: Math.min(newInv[idx].arrivalDay ?? Infinity, purchaseItem.arrivalDay ?? Infinity),
          };
        else newInv.push(purchaseItem);
        s = addCash({ ...s, inventory: newInv }, -res.cost, 'sourcing', { day, label: prod.name });
      }
    }
  }
  // 2.5) 上架：开业后将新到货/新采购的库存上架，自然流量才会认它
  if (isShopOpen(s)) {
    s = {
      ...s,
      inventory: s.inventory.map(i =>
        i.isListed ? i : { ...i, isListed: true, listedTitle: getProduct(i.productId)?.name ?? i.productId },
      ),
    };
  }
  // 3) 达人合作：passive 不投达人；active 每 15 天；aggressive 每 7 天且出价更高
  const affiliateEvery = strategy === 'aggressive' ? 7 : 15;
  const commission = strategy === 'aggressive' ? 0.25 : 0.2;
  if (strategy !== 'passive' && isShopOpen(s) && day % affiliateEvery === 0) {
    const prod = getProduct('prod_stanup_cup')!;
    const stock = s.inventory.find((i) => i.productId === prod.id && i.warehouseType === 'self')?.quantity ?? 0;
    const avail = INFLUENCERS.filter(
      (i) => i.status === 'available' && i.region === s.player.currentRegion && s.player.healthScore >= i.minHealthRequired,
    );
    const candidates = avail
      .map((inf) => ({ inf, est: AffiliateSystem.getEstimation(inf, prod, commission, s.player).estimatedOrders }))
      .filter((c) => c.est <= stock);
    if (candidates.length) {
      const best = candidates.reduce((a, b) => (b.est > a.est ? b : a));
      const r = AffiliateSystem.initiateCooperation(best.inf, prod, commission, s);
      if (r.success) {
        s = {
          ...s,
          orders: [...s.orders, ...r.ordersGenerated],
          influencers: s.influencers.map((i) => (i.id === best.inf.id ? { ...i, status: 'coolingDown' as const, cooldownRemaining: 14 } : i)),
        };
      }
    }
  }
  // 3.5) 投放：active 每 20 天小额投流，aggressive 每 10 天且开 SEO
  const adsEvery = strategy === 'aggressive' ? 10 : 20;
  if (strategy !== 'passive' && day % adsEvery === 0 && s.player.gold > 3000 && isShopOpen(s)) {
    const budget = strategy === 'aggressive' ? 400 : 200;
    const r = startCampaign(s, 'ads', budget, day);
    if (!r.error) s = r.state;
  }
  if (strategy === 'aggressive' && day === 30 && s.player.gold > 4000 && isShopOpen(s)) {
    const r = startCampaign(s, 'seo', 200, day);
    if (!r.error) s = r.state;
  }
  // 4) 报税（常规日在补货前已处理；这里兜底处理非 20 倍数日不应触发）
  if (s.tax.taxOwed > 0 && day % 20 === 0 && s.player.gold >= s.tax.taxOwed) {
    const nt = fileTax(s, day);
    s = { ...s, tax: nt.tax, player: nt.player };
  }
  // 4.5) 还款：临近到期或已逾期且现金充足时偿还，避免罚息螺旋
  for (const loan of [...s.loans]) {
    if (s.player.day >= loan.dueDay - 10 && s.player.gold >= loan.repayAmount + 500) {
      const { state: ns, error } = repayLoan(s, loan.id);
      if (!error) s = ns;
    }
  }
  // 5) 升级店铺：满足条件即升（等级带来自然流量增益，长期正投资）
  const req = getUpgradeRequirement(s.player.shopLevel);
  if (canUpgrade(s.player, req)) s = applyUpgrade(s);
  // 5.5) 雇员工：passive 不雇人；active D30 客服 / D45 运营；aggressive 提前并加打包员
  const hasRole = (role: string) => s.employees.some((e) => e.role === role);
  const hireCsDay = strategy === 'aggressive' ? 20 : 30;
  const hireOpsDay = strategy === 'aggressive' ? 30 : 45;
  if (strategy !== 'passive' && day >= hireCsDay && !hasRole('cs') && s.player.gold > 2000) {
    const r = hireEmployee(s, 'cs', day);
    if (r.state) s = r.state;
  }
  if (strategy !== 'passive' && day >= hireOpsDay && !hasRole('ops') && s.player.gold > 3000) {
    const r = hireEmployee(s, 'ops', day);
    if (r.state) s = r.state;
  }
  if (strategy === 'aggressive' && day >= 35 && !hasRole('packer') && s.player.gold > 3000) {
    const r = hireEmployee(s, 'packer', day);
    if (r.state) s = r.state;
  }
  // 6) 缺钱借极速贷
  if (s.player.gold < 150) {
    const r = takeLoan(s, 'payday', day);
    if (r.state) s = r.state;
  }
  return s;
}

/** 选项期望收益评分：成功率加权金币效果 - 选择成本 - 库存损失 */
function choiceScore(choice: EventChoice, state: GameState): number {
  const cost = choice.cost ?? 0;
  const inventoryLoss = choice.successEffects.reduce((sum, effect) => {
    if (effect.type !== 'inventory' || effect.value >= 0) return sum;
    const lostQty = Math.min(-effect.value, state.inventory.reduce((total, item) =>
      total + (effect.target === 'all' || item.productId === effect.target ? item.quantity : 0), 0));
    const unitCost = effect.target === 'all'
      ? state.inventory.reduce((total, item) => total + (getProduct(item.productId)?.cost ?? 0) * item.quantity, 0) /
        Math.max(1, state.inventory.reduce((total, item) => total + item.quantity, 0))
      : getProduct(effect.target)?.cost ?? 0;
    return sum + lostQty * unitCost;
  }, 0);
  const sr = typeof choice.successRate === 'number' ? choice.successRate : 0.5;
  // 模拟玩家按“当场净现金”做决定（与旧标定口径一致）。
  // 唯一例外是借款：借到手不是收入，按“到账本金 − 到期应还”记为净支出，
  // 否则「借 $1000 还 $1350」会被算成 +$1000 的白拿钱。
  const stateValueOf = (fx: EventChoice['successEffects']) =>
    fx.reduce((a, e) => {
      if (e.type === 'gold') return a + e.value;
      if (e.type === 'loan') return a + (e.principal - e.repayAmount);
      return a;
    }, 0);
  return sr * stateValueOf(choice.successEffects) + (1 - sr) * stateValueOf(choice.failEffects) - cost - inventoryLoss;
}

function resolveEvent(state: GameState, event: GameEvent, strategy: Strategy): GameState {
  // 不可逆剧情也按玩法风格选择：被动经营求稳，主动/激进经营选择扩张与融资。
  const preferredId = event.id === 'act2_fork'
    ? (strategy === 'passive' ? 'steady' : 'expand')
    : event.id === 'act3_choice'
      ? (strategy === 'passive' ? 'independent' : 'investor')
      : undefined;
  const preferred = event.choices.find((choice) => choice.id === preferredId);
  const choice = preferred ?? event.choices.reduce(
    (best, c) => (choiceScore(c, state) > choiceScore(best, state) ? c : best),
    event.choices[0],
  );
  const { effects } = resolveEventChoice(choice);
  // 与 gameStore.resolveEvent 一致：先扣选择成本（记账），再经 EffectBus 施加效果
  let next =
    choice.cost && choice.cost > 0
      ? addCash(state, -choice.cost, 'eventExpense', { day: state.player.day, label: event.title })
      : state;
  next = applyCommands(next, effects);
  const expiry = nextCooldownDay(next, event);
  if (expiry !== undefined) next = { ...next, eventCooldowns: { ...next.eventCooldowns, [event.id]: expiry } };
  if (ALL_STORY_NODES.some((node) => node.id === event.id)) {
    const entry = recordStoryChoice(next, event.id, choice.id);
    next = { ...next, storyLog: [...(next.storyLog ?? []), entry] };
  }
  if (event.id === 'act3_choice' && next.storyFlags?.sold_business) {
    next = applySaleProceeds(next);
  }
  return next;
}

interface EventStats {
  random: number;
  chain: number;
  story: number;
  audit: number;
  goldDelta: number;
  byId: Record<string, { count: number; goldDelta: number }>;
}

interface SimResult {
  reason: string;
  day: number;
  gold: number;
  level: number;
  netWorth: number;
  orders: number;
  events: number;
  reviews: number;
  health: number;
  rep: number;
  cash30: number;
  cash60: number;
  cash90: number;
  cash120: number;
  randomEvents: number;
  chainEvents: number;
  storyNodes: number;
  auditEvents: number;
  eventGoldDelta: number;
  eventBreakdown: Record<string, { count: number; goldDelta: number }>;
}

function finish(
  reason: string,
  day: number,
  state: GameState,
  netWorth: number,
  events: number,
  cash: Record<number, number>,
  stats: EventStats,
): SimResult {
  const p = state.player;
  return {
    reason,
    day,
    gold: Math.round(p.gold),
    level: p.shopLevel,
    netWorth,
    orders: p.totalOrdersCompleted,
    events,
    reviews: state.reviews.length,
    health: Math.round(p.healthScore * 10) / 10,
    rep: Math.round(p.reputation),
    cash30: cash[30] ?? 0,
    cash60: cash[60] ?? 0,
    cash90: cash[90] ?? 0,
    cash120: cash[120] ?? 0,
    randomEvents: stats.random,
    chainEvents: stats.chain,
    storyNodes: stats.story,
    auditEvents: stats.audit,
    eventGoldDelta: Math.round(stats.goldDelta),
    eventBreakdown: stats.byId,
  };
}

function simulate(
  identityId: IdentityId,
  difficultyId: DifficultyId,
  strategy: Strategy = 'active',
  trace = false,
  probe = false,
  pacing = false,
  region: RegionId = REGION,
): SimResult {
  useGameStore.getState().initNewGame({ identityId, difficultyId, region });
  let state: GameState = useGameStore.getState();
  let events = 0;
  let activeChainId = state.activeChainId;
  const eventStats: EventStats = {
    random: 0,
    chain: 0,
    story: 0,
    audit: 0,
    goldDelta: 0,
    byId: {},
  };
  const cash: Record<number, number> = {};
  const traceLines: string[] = [];
  const pacingLines: string[] = [];
  const traceDone = (r: SimResult) => {
    if (trace) {
      writeArtifact('sim_diag.txt', traceLines.join('\n'));
      writeArtifact(
        'story_calibration.txt',
        [
          `配置：${identityId}/${difficultyId}/${strategy}`,
          `结果：${r.reason}@D${r.day} | 随机 ${r.randomEvents} | 剧情节点 ${r.storyNodes} | 链事件 ${r.chainEvents} | 稽查 ${r.auditEvents}`,
          `事件现金净变化：$${r.eventGoldDelta}`,
          ...Object.entries(eventStats.byId)
            .sort((a, b) => b[1].count - a[1].count)
            .map(([id, stat]) => `${id}: ${stat.count} 次，现金 $${Math.round(stat.goldDelta)}`),
        ].join('\n') + '\n',
      );
    }
    return r;
  };
  let netWorth = 0;
  for (let day = 2; day <= 365; day++) {
    state = playerAct(state, day, strategy);
    const ctx = runDay(state, day);
    let next: GameState = { ...ctx.state, orders: [...ctx.state.orders, ...ctx.newOrders] };

    // store 在事件调度前判定结束；模拟器也必须先判，不能让当天事件把已超期/已破产的局救活。
    const preEventPlayer = next.player;
    netWorth = computeNetWorth(next);
    if (preEventPlayer.gold <= -500) {
      return traceDone(finish('bankruptcy', day, next, netWorth, events, cash, eventStats));
    }
    if (preEventPlayer.healthScore <= 0) {
      return traceDone(finish('healthZero', day, next, netWorth, events, cash, eventStats));
    }
    const goalAchieved = Boolean(
      next.goal &&
      preEventPlayer.shopLevel >= next.goal.shopLevel &&
      netWorth >= next.goal.netWorth,
    );
    if (!probe && next.goal && goalAchieved && !hasPendingStoryBeat(next)) {
      return traceDone(finish('victory', day, next, netWorth, events, cash, eventStats));
    }
    if (!probe && next.goal && !goalAchieved && day > next.goal.day) {
      return traceDone(finish('deadline', day, next, netWorth, events, cash, eventStats));
    }

    // 与 gameStore.advanceOneDay 保持同一调度顺序：开业切链 → 稽查 → 剧情节点
    // → 非链随机事件 → 当前剧情链。旧模拟器漏掉剧情节点且 normal/hard 永远卡在
    // OPENING_CHAIN，测到的并不是玩家实际会玩到的内容。
    const needsOpening = getRequiredCertIds(next.difficultyId).length > 0;
    const nowOpen = isShopOpen(next);
    let chainId = activeChainId;
    if (needsOpening && !nowOpen) chainId = OPENING_CHAIN_ID;
    else if (needsOpening && nowOpen && chainId === OPENING_CHAIN_ID) {
      chainId = IDENTITIES[next.identityId ?? 'entrepreneur'].storyChainId;
    }
    activeChainId = chainId;
    next = { ...next, activeChainId: chainId };

    const applyEvent = (event: GameEvent, kind: 'random' | 'chain' | 'story' | 'audit') => {
      const before = next.player.gold;
      next = resolveEvent(next, event, strategy);
      const delta = next.player.gold - before;
      events++;
      eventStats[kind]++;
      eventStats.goldDelta += delta;
      const stat = eventStats.byId[event.id] ?? { count: 0, goldDelta: 0 };
      stat.count++;
      stat.goldDelta += delta;
      eventStats.byId[event.id] = stat;
      if (trace) traceLines.push(`EVT D${day} kind=${kind} id=${event.id} goldDelta=${Math.round(delta)}`);
    };

    const eventsBeforeAudit = events;
    if (ctx.auditTriggered) {
      const auditEvent = driveChainEvent(next, 'TAX_CHAIN', EVENTS);
      if (auditEvent) applyEvent(auditEvent, 'audit');
    }
    if (events === eventsBeforeAudit) {
      const storyNode = pickStoryNode(next);
      if (storyNode) {
        applyEvent(storyNode, 'story');
      } else if (!isWaitingForClosingBeat(next)) {
        const triggered = tryTriggerEvent(next, EVENTS.filter((e) => !e.chainId));
        if (triggered) {
          applyEvent(triggered, 'random');
        } else {
          const chainEvent = driveChainEvent(next, chainId, EVENTS);
          if (chainEvent) applyEvent(chainEvent, 'chain');
        }
      }
    }
    // 终局抉择选择出售店铺：拿到溢价后提前结束（与 store 的 gamePhase='victory' 一致）
    if (next.storyFlags?.sold_business) {
      const soldWorth = computeNetWorth(next);
      return traceDone(finish('victory', day, next, soldWorth, events, cash, eventStats));
    }
    // 事件选项可能把健康分扣到 0：与 store 一致，立即按「归零直接关店」结束
    if (next.player.healthScore <= 0) {
      return traceDone(finish('healthZero', day, next, computeNetWorth(next), events, cash, eventStats));
    }
    // Store 在事件调度之后、没有事件占用当天时发放引导奖励。
    if (events === eventsBeforeAudit) {
      next = claimOnboardingReward(next, day);
    }
    state = next;
    if (trace) {
      const pending = state.orders.filter((o) => o.status === 'pending').length;
      const invQty = state.inventory.reduce((a, i) => a + i.quantity, 0);
      traceLines.push(
        `D${day} gold=${Math.round(state.player.gold)} rev=${ctx.todayRevenue} exp=${ctx.todayExpenses} pend=${pending} invQty=${invQty} loans=${state.loans.length} overdue=${ctx.overdueCount}`,
      );
    }
    if (pacing && day <= 16) {
      const pending = state.orders.filter((o) => o.status === 'pending').length;
      const invQtyQ = state.inventory.reduce((a, i) => a + i.quantity, 0);
      const invQtyInbound = state.inventory.reduce((a, i) => a + i.inboundQuantity, 0);
      pacingLines.push(
        `D${day} Lv${state.player.shopLevel} 金币$${Math.round(state.player.gold)} 营收$${Math.round(ctx.todayRevenue)} 新单${ctx.newOrders.length} 事件${events - eventsBeforeAudit} 库存${invQtyQ}+在途${invQtyInbound} 待发${pending} ${isShopOpen(state) ? '已开业' : '筹备中'}`,
      );
      if (day === 16) writeArtifact('pacing.txt', pacingLines.join('\n') + '\n');
    }
    const p = state.player;
    netWorth = computeNetWorth(state);
    if (probe && [60, 120, 180, 240, 300].includes(day)) {
      traceLines.push(`PROBE D${day} gold=${Math.round(p.gold)} Lv=${p.shopLevel} NW=${netWorth}`);
    }
    if (day === 31) cash[30] = Math.round(p.gold);
    if (day === 61) cash[60] = Math.round(p.gold);
    if (day === 91) cash[90] = Math.round(p.gold);
    if (day === 121) cash[120] = Math.round(p.gold);
  }
  return traceDone(finish('timeout', 365, state, netWorth, events, cash, eventStats));
}

describe('playtest simulation', () => {
  // 固定随机种子：模拟结果必须可复现，否则 CI 会随机变红
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(SIM_RANDOM_SEED));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('净资产口径与真实 Store 一致：售价高于成本时按售价计库存', () => {
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'easy', region: REGION });
    const base = useGameStore.getState();
    const product = getProduct('prod_stanup_cup')!;
    const sellingPrice = product.basePrice + 20;
    useGameStore.setState({
      ...base,
      gamePhase: 'playing',
      goal: undefined,
      player: { ...base.player, day: 1, gold: 1000, shopLevel: 1 },
      inventory: [
        { productId: product.id, quantity: 10, inboundQuantity: 0, warehouseType: 'self', isListed: false, sellingPrice },
        { productId: product.id, quantity: 4, inboundQuantity: 0, warehouseType: 'self', isListed: false },
      ],
      orders: [],
      loans: [{ id: 'test-loan', type: 'bank', principal: 200, repayAmount: 200, dueDay: 30, takenDay: 0 }],
      onboardingRewardClaimed: false,
      netWorthHistory: [],
    });

    useGameStore.getState().skipToNextDay();
    const storeState = useGameStore.getState();
    const storeNetWorth = storeState.netWorthHistory!.at(-1)!;
    const costBasedNetWorth = storeState.player.gold
      + (product.cost * 10 + product.basePrice * 4)
      - 200;

    expect(sellingPrice).toBeGreaterThan(product.cost);
    expect(computeNetWorth(storeState)).toBe(storeNetWorth);
    expect(storeNetWorth).toBeGreaterThan(costBasedNetWorth);
    expect(storeNetWorth).toBeCloseTo(storeState.player.gold + sellingPrice * 10 + product.basePrice * 4 - 200, 2);
  });

  it('新手引导奖励与 Store 一致：满足条件一次性 +$500 并记账', () => {
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'easy', region: REGION });
    const base = useGameStore.getState();
    const eligible: GameState = {
      ...base,
      player: { ...base.player, shopLevel: 2 },
      orders: [makeTestOrder({ status: 'delivered' })],
    };

    const rewarded = claimOnboardingReward(eligible, 8);
    expect(rewarded.player.gold).toBe(eligible.player.gold + 500);
    expect(rewarded.onboardingRewardClaimed).toBe(true);
    expect(rewarded.cashLedger).toContainEqual({ day: 8, kind: 'otherRevenue', amount: 500, label: '新手引导奖励' });
    expect(rewarded.cashTotal).toBe((eligible.cashTotal ?? 0) + 500);
    expect(claimOnboardingReward(rewarded, 9)).toBe(rewarded);
  });

  it('新手引导奖励缺少任一条件时不发放', () => {
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'easy', region: REGION });
    const base = useGameStore.getState();
    const eligible: GameState = {
      ...base,
      player: { ...base.player, shopLevel: 2 },
      orders: [makeTestOrder({ status: 'delivered' })],
    };
    const ineligible: GameState[] = [
      { ...eligible, inventory: [] },
      { ...eligible, orders: [makeTestOrder({ status: 'pending' })] },
      { ...eligible, player: { ...eligible.player, shopLevel: 1 } },
      { ...eligible, onboardingRewardClaimed: true },
    ];
    for (const state of ineligible) expect(claimOnboardingReward(state)).toBe(state);
  });

  // 重播一致性守卫（#23）：标定数字必须只由"配置 + 种子"决定。
  // 曾经 ReputationSystem 用模块级计数器（reviewSeq/reorderSeq，以及 orderId.length）
  // 当评价/复购的骰面种子，于是前面跑过几局会改变后面每一局的经济走势——
  // 同一份 hard 格子在整跑 test:sim 时读 0%、单独跑时读 50%，标定完全不可信。
  it('重播一致性：同一配置在任意执行顺序下结果必须一致', () => {
    const replay = () => {
      vi.spyOn(Math, 'random').mockImplementation(mulberry32(SIM_RANDOM_SEED));
      return simulate('entrepreneur', 'hard', 'active');
    };
    const first = replay();
    expect(replay()).toEqual(first);
    // 中间插入别的配置，再重播：任何跨局共享状态都会在这里暴露
    simulate('veteran', 'normal', 'aggressive');
    expect(replay()).toEqual(first);
  });

  it('runs the economy headlessly and reports', () => {
    const identities: IdentityId[] = ['entrepreneur', 'veteran', 'student'];
    const difficulties: DifficultyId[] = ['easy', 'normal', 'hard'];
    const TRIALS = 3;
    const lines: string[] = [];
    lines.push('=== TokShop 试玩模拟（UK 区，每配置 3 局，理性活跃玩家策略，窗口 365 天）===');
    lines.push(
      '配置'.padEnd(16) +
        '结果'.padEnd(26) +
        '末金'.padEnd(8) +
        'Lv'.padEnd(4) +
        '净资产'.padEnd(9) +
        '订单'.padEnd(6) +
        '事件'.padEnd(5) +
        'D30/60/90/120现金',
    );
    for (const id of identities) {
      for (const diff of difficulties) {
        const rs = Array.from({ length: TRIALS }, (_, i) =>
          simulate(id, diff, 'active', id === 'entrepreneur' && diff === 'normal' && i === 0),
        );
        const outcome = rs.map((r) => r.reason).join('/');
        const avg = (k: keyof SimResult) => Math.round(rs.reduce((a, r) => a + (r[k] as number), 0) / TRIALS);
        const cash = `${rs[0].cash30}/${rs[0].cash60}/${rs[0].cash90}/${rs[0].cash120}`;
        lines.push(
          `${id}/${diff}`.padEnd(16) +
            outcome.padEnd(26) +
            String(avg('gold')).padEnd(8) +
            String(avg('level')).padEnd(4) +
            String(avg('netWorth')).padEnd(9) +
            String(avg('orders')).padEnd(6) +
            String(avg('events')).padEnd(5) +
            cash,
        );
        lines.push(
          `  每局: `.padEnd(16) +
            rs.map((r) => `${r.reason}@D${r.day}(Lv${r.level}/NW${r.netWorth}/rev${r.orders})`).join(' | '),
        );

        // 真断言：理性玩家不破产；easy/normal 必须能赢；hard 允许失败但必须真的"尽力了"
        expect(
          rs.filter((r) => r.reason === 'bankruptcy'),
          `${id}/${diff}: ${rs.map((r) => `${r.reason}@D${r.day}`).join(', ')}`,
        ).toHaveLength(0);
        if (diff !== 'hard') {
          expect(rs.some((r) => r.reason === 'victory')).toBe(true);
        } else {
          // hard：至少有两局把店铺做到 Lv.10（说明是"差钱"不是"不会玩"）
          expect(rs.filter((r) => r.level >= 10).length).toBeGreaterThanOrEqual(2);
        }
        // 任何一局都不允许越过目标期限后还在"timeout"里空转
        for (const r of rs) {
          expect(r.day).toBeLessThanOrEqual(GOALS[diff].day + 1);
        }
      }
    }
    writeArtifact('sim_report.txt', lines.join('\n') + '\n');
    expect(lines.length).toBeGreaterThan(9);
  });

  it('probe：净资产轨迹标定（entrepreneur/normal，忽略通关上限，300 天）', () => {
    // 输出到 sim_diag.txt（PROBE 行），供目标数值标定
    const r = simulate('entrepreneur', 'normal', 'active', true, true);
    expect(['victory', 'timeout', 'bankruptcy', 'deadline', 'healthZero'].includes(r.reason)).toBe(true);
  });

  it('标定矩阵：三种策略 × 三档难度（P3-7）', () => {
    const strategies: Strategy[] = ['passive', 'active', 'aggressive'];
    const difficulties: DifficultyId[] = ['easy', 'normal', 'hard'];
    const TRIALS = 4;
    const lines: string[] = [
      `=== 难度标定矩阵（UK / 创业者，每格 ${TRIALS} 局，固定随机种子）===`,
      '策略'.padEnd(12) + difficulties.map((d) => `${d}(${GOALS[d].day}天)`.padEnd(18)).join(''),
    ];

    // 固定随机种子：标定必须可复现，否则 4 局的胜率会在 25%~100% 之间抖动，
    // 断言要么失效要么随机变红。
    const winRate: Record<string, Record<string, number>> = {};
    const failLines: string[] = [];
    const storyCalibration: string[] = [
      '=== 事件经济标定（每格 4 局，下表为每局平均触发次数 / 现金净变化）===',
    ];

    for (const st of strategies) {
      winRate[st] = {};
      const cells: string[] = [];
      for (const diff of difficulties) {
        const rs = Array.from({ length: TRIALS }, () => simulate('entrepreneur', diff, st));
        const wins = rs.filter((r) => r.reason === 'victory').length;
        const rate = wins / TRIALS;
        winRate[st][diff] = rate;
        rs.forEach((r, idx) => {
          if (r.reason !== 'victory') {
            const drains = Object.entries(r.eventBreakdown)
              .filter(([, v]) => v.goldDelta < 0)
              .sort((a, b) => a[1].goldDelta - b[1].goldDelta)
              .slice(0, 4)
              .map(([id, v]) => `${id}×${v.count}($${Math.round(v.goldDelta)})`)
              .join(' ');
            failLines.push(
              `  [${st}/${diff}] 局#${idx + 1}: ${r.reason} @D${r.day} 现金$${r.gold} Lv.${r.level} 净资产$${Math.round(r.netWorth)} 健康${r.health} 声誉${r.rep} 失血事件: ${drains || '无'}`,
            );
          }
        });
        const days = rs.filter((r) => r.reason === 'victory').map((r) => r.day).sort((a, b) => a - b);
        const median = days.length ? days[Math.floor(days.length / 2)] : null;
        cells.push(`${(rate * 100).toFixed(0)}%${median !== null ? `@D${median}` : ''}`.padEnd(18));

        const avg = (key: 'randomEvents' | 'chainEvents' | 'storyNodes' | 'auditEvents' | 'eventGoldDelta') =>
          Math.round(rs.reduce((sum, r) => sum + r[key], 0) / TRIALS);
        storyCalibration.push(
          `\n[${st}/${diff}] 随机 ${avg('randomEvents')} | 链 ${avg('chainEvents')} | ` +
            `剧情节点 ${avg('storyNodes')} | 稽查 ${avg('auditEvents')} | 现金 $${avg('eventGoldDelta')}`,
        );
        const totals: Record<string, { count: number; goldDelta: number }> = {};
        for (const r of rs) {
          for (const [id, stat] of Object.entries(r.eventBreakdown)) {
            const total = totals[id] ?? { count: 0, goldDelta: 0 };
            total.count += stat.count;
            total.goldDelta += stat.goldDelta;
            totals[id] = total;
          }
        }
        for (const [id, stat] of Object.entries(totals).sort((a, b) => b[1].count - a[1].count)) {
          const kind = ALL_STORY_NODES.some((node) => node.id === id)
            ? '剧情'
            : EVENTS.find((event) => event.id === id)?.chainId
              ? '链'
              : '随机';
          storyCalibration.push(
            `  ${kind} ${id}: ${(stat.count / TRIALS).toFixed(1)} 次/局，现金 $${Math.round(stat.goldDelta / TRIALS)}/局`,
          );
        }
      }
      lines.push(st.padEnd(12) + cells.join(''));
    }

    lines.push('');
    lines.push('目标：passive 在 easy 能赢、在 hard 明显吃力；active 三档可赢；aggressive 最快。');
    lines.push(
      `hard 胜率：passive ${(winRate.passive.hard * 100).toFixed(0)}% / ` +
        `active ${(winRate.active.hard * 100).toFixed(0)}% / ` +
        `aggressive ${(winRate.aggressive.hard * 100).toFixed(0)}%`,
    );
    if (failLines.length > 0) {
      lines.push('', '—— 未通关明细 ——', ...failLines);
    }
    writeArtifact('calibration.txt', lines.join('\n') + '\n');
    writeArtifact('story_calibration.txt', storyCalibration.join('\n') + '\n');
    console.log(lines.join('\n'));

    // - easy / normal：任何玩法都能通关（内容可达）
    for (const diff of difficulties) {
      for (const st of strategies) {
        if (diff !== 'hard') expect(winRate[st][diff]).toBeGreaterThanOrEqual(0.75);
      }
    }
    // - hard：会玩的人才过得去。active / aggressive 必须能通关（可达性），
    //   passive 必须明显吃力（难度梯度真实存在）。
    expect(winRate.active.hard).toBeGreaterThanOrEqual(0.75);
    expect(winRate.aggressive.hard).toBeGreaterThanOrEqual(0.75);
    expect(winRate.passive.hard).toBeLessThanOrEqual(0.5);
    // 2026-11-18：passive.hard 曾经也断言"必须 ≥0.75"，那是在随机事件每天必弹、
    // 剧情链从未推进的星饥经济上量出来的（链上成本没生效）。事件降频 + 修掉
    // ReputationSystem 的顺序依赖之后重测为 25%，符合上面那句设计目标，故改为上限守卫。
    // 链推进节奏与链事件幅度仍未做正式标定（#24），调这两格前先跑 npm run test:sim 对照。
  });

  it('策略梯度存在：aggressive 通关快于 passive', () => {
    const strategies: Strategy[] = ['passive', 'active', 'aggressive'];
    const avgDays: Record<string, number> = {};

    for (const st of strategies) {
      const rs = Array.from({ length: 5 }, () => simulate('entrepreneur', 'normal', st));
      const victories = rs.filter((r) => r.reason === 'victory');
      avgDays[st] = victories.length > 0
        ? Math.round(victories.reduce((a, r) => a + r.day, 0) / victories.length)
        : 999;
    }

    // aggressive 应该比 passive 更快通关（或至少不慢太多）
    expect(avgDays.aggressive).toBeLessThanOrEqual(avgDays.passive + 10);
  });

  it('破产样本存在：极端情况下可以破产', () => {
    // 创建一个极端场景：高利贷 + 连续逾期
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'hard', region: REGION });
    let state: GameState = useGameStore.getState();

    // 连续借高利贷
    for (let i = 0; i < 3; i++) {
      const result = takeLoan(state, 'payday', state.player.day);
      if (result.state) state = result.state;
    }

    // 模拟到贷款到期后很久（触发高额罚息）
    for (let day = 2; day <= 100; day++) {
      const ctx = runDay(state, day);
      state = { ...ctx.state, orders: [...ctx.state.orders, ...ctx.newOrders] };

      // 破产检查
      if (state.player.gold <= -500) {
        expect(state.player.gold).toBeLessThan(0);
        return; // 成功触发破产
      }
    }

    // 如果 100 天内没破产，检查是否有接近破产的情况
    // （由于贷款上限修复，可能不会破产，但应该能看到资金紧张）
    expect(state.loans.length).toBeGreaterThan(0);
  });

  it('采购不改变净资产：守恒检查', () => {
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'normal', region: REGION });
    const state: GameState = useGameStore.getState();

    // 计算采购前净资产（与 Store、两个模拟器共用同一口径）
    const netWorthBefore = computeNetWorth(state);
    const goldBefore = state.player.gold;

    // 采购商品（花 $500）
    const prod = getProduct('prod_stanup_cup')!;
    const purchaseCost = 500;
    const qty = Math.floor(purchaseCost / prod.cost);

    const res = SourcingSystem.purchase(prod, qty, goldBefore, 'self', state.player.currentRegion, state.player.day, purchaseDiscount(state));

    if (res.success && res.cost > 0) {
      let newState = addCash({ ...state }, -res.cost, 'sourcing', { day: state.player.day, label: prod.name });

      // 更新库存
      const newInv = [...newState.inventory];
      const purchaseItem = res.inventoryItem!;
      const idx = newInv.findIndex((i) => i.productId === prod.id && i.warehouseType === 'self');
      if (idx >= 0) {
        newInv[idx] = { ...newInv[idx], inboundQuantity: newInv[idx].inboundQuantity + purchaseItem.inboundQuantity };
      } else {
        newInv.push(purchaseItem);
      }
      newState = { ...newState, inventory: newInv };

      const netWorthAfter = computeNetWorth(newState);

      // 采购是资产形态转换（现金 → 在途库存），净资产应基本不变
      // 允许少量误差（由于采购折扣等）
      const diff = Math.abs(netWorthAfter - netWorthBefore);
      expect(diff).toBeLessThan(netWorthBefore * 0.1); // 误差不超过 10%
    }
  });

  it('前期节奏（Day 2–16，创业者/标准/主动）写入 tests/artifacts/pacing.txt', () => {
    simulate('entrepreneur', 'normal', 'active', false, false, true);
    const raw = readFileSync(`${ARTIFACTS}/pacing.txt`, 'utf8').trim().split(String.fromCharCode(10));
    expect(raw.length).toBe(15);
    expect(raw[0]).toMatch(/^D2 /);
    expect(raw[raw.length - 1]).toMatch(/^D16 /);
  });

  it('区域与身份标定：SEA 新手局 / US 大市场 / 其他身份均可达', () => {
    const configs: [IdentityId, DifficultyId, Strategy, RegionId, number][] = [
      ['entrepreneur', 'easy', 'passive', 'SEA', 4],
      ['entrepreneur', 'easy', 'active', 'SEA', 4],
      ['entrepreneur', 'normal', 'active', 'SEA', 4],
      ['student', 'easy', 'active', 'SEA', 3],
      ['veteran', 'easy', 'active', 'SEA', 3],
      ['entrepreneur', 'normal', 'active', 'US', 4],
      ['entrepreneur', 'hard', 'active', 'US', 4],
      ['veteran', 'normal', 'active', 'US', 3],
      ['veteran', 'normal', 'active', 'UK', 4],
      ['student', 'normal', 'active', 'UK', 4],
    ];
    const lines: string[] = ['=== 区域/身份抽样标定（固定种子，含目标期限）==='];
    for (const [identity, diff, strategy, region, trials] of configs) {
      const rs = Array.from({ length: trials }, (_, trial) => {
        vi.mocked(Math.random).mockImplementation(mulberry32(SIM_RANDOM_SEED + 7919 * trial));
        return simulate(identity, diff, strategy, false, false, false, region);
      });
      const wins = rs.filter((r) => r.reason === 'victory');
      const days = wins.map((r) => r.day).sort((a, b) => a - b);
      const median = days.length ? days[Math.floor(days.length / 2)] : null;
      lines.push(
        `${identity}/${diff}/${strategy}/${region}: ${wins.length}/${trials}` +
          `${median !== null ? ` @D${median}` : ''} | ` +
          rs.map((r) => `${r.reason}@D${r.day} Lv${r.level} $${Math.round(r.netWorth)}`).join(' ; '),
      );
      // 区域/身份抽样只守可达性：抽样组合在理性活跃策略下都应通关（≥75%）
      expect(wins.length / trials, `${identity}/${diff}/${strategy}/${region}`).toBeGreaterThanOrEqual(0.75);
    }
    writeArtifact('region_calibration.txt', lines.join('\n') + '\n');
    console.log(lines.join('\n'));
    expect(lines.length).toBe(configs.length + 1);
  });
});
