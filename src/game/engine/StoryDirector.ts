// ============================================================
// StoryDirector：剧情节点调度器（附录 C.6）
// - 按目标进度分幕（25%/60%/90%），不按固定天数
// - 每幕最多 3 个剧情节点（含幕末分叉），全程 ≤9 个
// - 幕末分叉优先触发；关系线节点按 trust 极端区间筛选
// - 与随机事件分帧：同日若已触发剧情，跳过随机事件判定
// ============================================================
import type { GameState, GameEvent, StoryLogEntry, RelationId } from '../types';
import { getProduct } from '../data/products';
import { ALL_STORY_NODES, toGameEvent, type StoryNodeDef } from '../data/storyNodes';

/** 幕分界点（按目标进度比例） */
const ACT_BOUNDARIES = [0.25, 0.60, 0.90] as const;

/** 每幕剧情节点上限 */
const MAX_NODES_PER_ACT = 3;

/** 关系节点触发阈值 */
const RELATION_THRESHOLD_HIGH = 30;
const RELATION_THRESHOLD_LOW = -30;

/** 获取当前幕编号（1/2/3/4，4=尾声） */
export function getCurrentAct(state: GameState): 1 | 2 | 3 | 4 {
  const progress = getProgress(state);
  if (progress < ACT_BOUNDARIES[0]) return 1;
  if (progress < ACT_BOUNDARIES[1]) return 2;
  if (progress < ACT_BOUNDARIES[2]) return 3;
  return 4;
}

/** 获取目标进度比例 */
export function getProgress(state: GameState): number {
  const goalDay = state.goal?.day ?? 180;
  return Math.min(1, state.player.day / goalDay);
}

/** 统计某幕已触发的剧情节点数 */
function countNodesInAct(storyLog: StoryLogEntry[], act: number): number {
  return storyLog.filter((e) => e.act === act).length;
}

/** 检查关系是否进入极端区间 */
export function isRelationExtreme(state: GameState, target: RelationId): 'high' | 'low' | null {
  const trust = state.relations[target]?.trust ?? 0;
  if (trust > RELATION_THRESHOLD_HIGH) return 'high';
  if (trust < RELATION_THRESHOLD_LOW) return 'low';
  return null;
}

/** 检查冷却：同节点在本幕内不重复触发 */
function isOnCooldown(state: GameState, nodeId: string): boolean {
  const act = getCurrentAct(state);
  return (state.storyLog ?? []).some((e) => e.nodeId === nodeId && e.act === act);
}

/** 检查剧情节点是否可触发（通用条件） */
export function canTriggerStoryNode(state: GameState, nodeId: string, act: 1 | 2 | 3): boolean {
  if (getCurrentAct(state) !== act) return false;
  if (countNodesInAct(state.storyLog ?? [], act) >= MAX_NODES_PER_ACT) return false;
  if (isOnCooldown(state, nodeId)) return false;
  return true;
}

/** 从 ALL_STORY_NODES 构建幕分叉节点查找表 */
function getForkNode(id: string): StoryNodeDef | undefined {
  return ALL_STORY_NODES.find((n) => n.id === id);
}

/** 幕分叉节点 ID 列表 */
const FORK_NODE_IDS = ['act1_first_crisis', 'act2_fork', 'act3_choice'] as const;

/** 关系线节点 ID 列表（按优先级排序） */
const RELATION_NODE_IDS = [
  'sup_exclusive',
  'plat_policy',
  'buy_fans',
  'inner_support',
  'sup_short_ship',
  'plat_audit',
  'buy_defect',
  'riv_pricewar',
  'riv_poach',
  'inner_pressure',
] as const;

/** 关系线节点对应的关系方 */
const RELATION_TARGET: Record<string, RelationId> = {
  sup_short_ship: 'supplier',
  sup_exclusive: 'supplier',
  plat_policy: 'platform',
  plat_audit: 'platform',
  buy_defect: 'buyers',
  buy_fans: 'buyers',
  riv_pricewar: 'rivals',
  riv_poach: 'rivals',
  inner_pressure: 'inner',
  inner_support: 'inner',
};

/** 幕分叉节点 ID 与对应 flag 的映射 */
const FORK_FLAG_MAP: Record<string, string> = {
  act1_first_crisis: 'act1_crisis_done',
  act2_fork: 'act2_route_chosen',
  act3_choice: 'act3_final_choice',
};

/** 选取当日剧情节点（在随机事件判定之前调用） */
export function pickStoryNode(state: GameState): GameEvent | null {
  const progress = getProgress(state);
  const currentAct = getCurrentAct(state);
  const storyFlags = state.storyFlags ?? {};
  const storyLog = state.storyLog ?? [];

  // 0) 开场节点（D1，按身份）
  if (state.player.day === 1 && currentAct === 1) {
    const openingNode = ALL_STORY_NODES.find((n) => n.id.startsWith('open_') && n.triggerWhen(state));
    if (openingNode && !isOnCooldown(state, openingNode.id)) {
      return toGameEvent(openingNode);
    }
  }

  if (currentAct === 4) {
    // 尾声节点
    const endNode = ALL_STORY_NODES.find((n) => n.act === 4 && n.triggerWhen(state));
    return endNode ? toGameEvent(endNode) : null;
  }

  // 1) 幕末分叉优先：越过阈值且未触发 → 必出
  for (const forkId of FORK_NODE_IDS) {
    const fork = getForkNode(forkId);
    if (!fork || fork.act !== currentAct) continue;

    const flagKey = FORK_FLAG_MAP[forkId];
    if (flagKey && storyFlags[flagKey]) continue;
    if (!fork.triggerWhen(state)) continue;
    if (countNodesInAct(storyLog, currentAct) >= MAX_NODES_PER_ACT) continue;
    return toGameEvent(fork);
  }

  // 2) 关系线：trust 进入极端区间且本幕未达上限
  for (const relId of RELATION_NODE_IDS) {
    const node = ALL_STORY_NODES.find((n) => n.id === relId);
    if (!node || node.act !== currentAct) continue;
    if (isOnCooldown(state, node.id)) continue;
    if (!node.triggerWhen(state)) continue;
    if (countNodesInAct(storyLog, currentAct) >= MAX_NODES_PER_ACT) continue;
    return toGameEvent(node);
  }

  // 3) 其他收束节点（act3_last_order, act3_season）
  for (const node of ALL_STORY_NODES) {
    if (node.act !== currentAct) continue;
    if (FORK_NODE_IDS.includes(node.id as typeof FORK_NODE_IDS[number])) continue;
    if (RELATION_NODE_IDS.includes(node.id as typeof RELATION_NODE_IDS[number])) continue;
    if (isOnCooldown(state, node.id)) continue;
    if (!node.triggerWhen(state)) continue;
    if (countNodesInAct(storyLog, currentAct) >= MAX_NODES_PER_ACT) continue;
    return toGameEvent(node);
  }

  return null;
}

/** 记录剧情选择到 storyLog */
export function recordStoryChoice(
  state: GameState,
  nodeId: string,
  choiceId: string,
): StoryLogEntry {
  const entry: StoryLogEntry = {
    day: state.player.day,
    nodeId,
    choiceId,
    act: getCurrentAct(state) as 1 | 2 | 3,
    snapshot: {
      netWorth: computeNetWorth(state),
      reputation: state.player.reputation,
      gold: state.player.gold,
    },
  };
  return entry;
}

/** 简易净资产计算（与 achievements.ts 口径一致） */
function computeNetWorth(state: GameState): number {
  const invValue = state.inventory.reduce((sum, it) => {
    const product = getProduct(it.productId);
    const price = it.sellingPrice ?? product?.basePrice ?? 0;
    return sum + price * it.quantity;
  }, 0);
  const debt = state.loans.reduce((sum, l) => sum + l.repayAmount, 0);
  return Math.round((state.player.gold + invValue - debt) * 100) / 100;
}

/** 更新预告（foreshadowing） */
export function updatePreview(state: GameState): GameState {
  const progress = getProgress(state);
  const currentAct = getCurrentAct(state);
  const storyFlags = state.storyFlags ?? {};

  // 检查是否有即将触发的幕末分叉
  for (const forkId of FORK_NODE_IDS) {
    const fork = getForkNode(forkId);
    if (!fork || fork.act !== currentAct) continue;

    const flagKey = FORK_FLAG_MAP[forkId];
    if (flagKey && storyFlags[flagKey]) continue;

    const boundary = ACT_BOUNDARIES[fork.act - 1];
    const daysUntilBoundary = Math.ceil((boundary - progress) * (state.goal?.day ?? 180));

    if (daysUntilBoundary <= 7 && daysUntilBoundary > 0) {
      return {
        ...state,
        upcoming: {
          nodeId: fork.id,
          title: getForkPreviewTitle(fork.id),
          hint: getForkPreviewHint(fork.id),
          triggerDay: state.player.day + daysUntilBoundary,
        },
      };
    }
  }

  return { ...state, upcoming: undefined };
}

function getForkPreviewTitle(nodeId: string): string {
  const titles: Record<string, string> = {
    act1_first_crisis: '第一次危机将至',
    act2_fork: '发展路线抉择',
    act3_choice: '终局抉择',
  };
  return titles[nodeId] ?? '未知事件';
}

function getForkPreviewHint(nodeId: string): string {
  const hints: Record<string, string> = {
    act1_first_crisis: '你即将面临第一个重大抉择……',
    act2_fork: '是激进扩张还是稳健经营？',
    act3_choice: '融资、独立、还是出售？',
  };
  return hints[nodeId] ?? '';
}

/** 清理过期的规则效果 */
export function cleanupExpiredRules(state: GameState): GameState {
  const today = state.player.day;
  const activeRules = (state.activeRules ?? []).filter((r) => r.untilDay > today);
  return { ...state, activeRules };
}

/** 获取当前激活的规则乘数（供 FinanceSystem 等读取） */
export function getActiveRuleMults(state: GameState): {
  costMult: Record<string, number>;
  trafficMult: number;
  eventProbMults: Record<string, number>;
} {
  const costMult: Record<string, number> = { sourcing: 1, shipping: 1, operating: 1 };
  let trafficMult = 1;
  const eventProbMults: Record<string, number> = {};

  for (const rule of state.activeRules ?? []) {
    if (rule.kind === 'cost_mult') {
      costMult[rule.key] *= rule.mult;
    } else if (rule.kind === 'traffic_mult') {
      trafficMult *= rule.mult;
    } else if (rule.kind === 'event_prob_mult') {
      eventProbMults[rule.chainId] = (eventProbMults[rule.chainId] ?? 1) * rule.mult;
    }
  }

  return { costMult, trafficMult, eventProbMults };
}
