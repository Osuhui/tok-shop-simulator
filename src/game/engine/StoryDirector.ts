// ============================================================
// StoryDirector：剧情节点调度器（附录 C.6）
// - 按目标进度分幕（25%/60%/90%），不按固定天数
// - 每幕最多 3 个剧情节点（含幕末分叉），全程 ≤9 个
// - 幕末分叉优先触发；关系线节点按 trust 极端区间筛选
// - 与随机事件分帧：同日若已触发剧情，跳过随机事件判定
// ============================================================
import type { GameState, GameEvent, StoryLogEntry, RelationId, RuleEffect } from '../types';
import { ALL_STORY_NODES, toGameEvent, type StoryNodeDef } from '../data/storyNodes';
import { computeNetWorth } from './valuation';
import { getStoryProgress } from './storyProgress';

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

/** 获取目标进度比例（按天与等级取较大值，见 storyProgress.getStoryProgress） */
export function getProgress(state: GameState): number {
  return getStoryProgress(state);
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

/** 检查节点是否已经做出过选择；剧情决策只记在 storyLog，不占用世界观 flag */
function hasRecordedNode(storyLog: StoryLogEntry[], nodeId: string): boolean {
  return storyLog.some((entry) => entry.nodeId === nodeId);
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

/** 从 ALL_STORY_NODES 构建节点查找表 */
function getStoryNode(id: string): StoryNodeDef | undefined {
  return ALL_STORY_NODES.find((node) => node.id === id);
}

/** 幕分叉节点 ID 列表 */
const FORK_NODE_IDS = ['act1_first_crisis', 'act2_fork', 'act3_choice'] as const;

/** 90% 后的收束节点 */
const CLOSING_NODE_IDS = ['act3_last_order', 'act3_season'] as const;

/** 收束节点之间至少空出一天：避免第 3 幕 4 个节点在最后几天连播。 */
const CLOSING_MIN_GAP_DAYS = 2;

/**
 * 收束节点是否已和上一个剧情节点错开至少一天。
 * 只在「中后期提前达标」的窗口（目标日 35%~60%）拉开节奏：
 * - 超早期碾压局不用刻意拖，（35% 前）让玩家享受速通爽感；
 * - 临近死线（>60%）不再插空档，避免慢热玩家被节奏调整挤出通关窗口。
 */
function isClosingBeatSpaced(state: GameState, nodeId: string): boolean {
  if (!(CLOSING_NODE_IDS as readonly string[]).includes(nodeId)) return true;
  const goalDay = state.goal?.day;
  if (goalDay !== undefined) {
    const ratio = state.player.day / goalDay;
    if (ratio < 0.35 || ratio > 0.6) return true;
  }
  const log = state.storyLog ?? [];
  const last = log[log.length - 1];
  if (!last) return true;
  return state.player.day - last.day >= CLOSING_MIN_GAP_DAYS;
}

/** 必出收束节点今天只是在等间隔（不是没有剧情）：这种日子不再叠加随机/链事件 */
export function isWaitingForClosingBeat(state: GameState): boolean {
  const node = findRequiredStoryNode(state);
  return !!node && !isClosingBeatSpaced(state, node.id);
}

/** 必须让玩家看到的幕分叉、收束与终局节点 */
const REQUIRED_NODE_IDS = [
  ...FORK_NODE_IDS,
  ...CLOSING_NODE_IDS,
  'end_echo',
  'end_newgame_plus',
] as const;

export function isRequiredStoryNode(nodeId: string): boolean {
  return (REQUIRED_NODE_IDS as readonly string[]).includes(nodeId);
}

export function isTerminalStoryNode(nodeId: string): boolean {
  return nodeId === 'end_echo' || nodeId === 'end_newgame_plus';
}

export function pickTerminalStoryNode(state: GameState): GameEvent | null {
  const storyLog = state.storyLog ?? [];
  const node = ALL_STORY_NODES.find(
    (candidate) =>
      isTerminalStoryNode(candidate.id) &&
      !hasRecordedNode(storyLog, candidate.id) &&
      candidate.triggerWhen(state),
  );
  return node ? toGameEvent(node) : null;
}

function findRequiredStoryNode(state: GameState): StoryNodeDef | undefined {
  const storyLog = state.storyLog ?? [];
  for (const nodeId of REQUIRED_NODE_IDS) {
    const node = getStoryNode(nodeId);
    if (!node || hasRecordedNode(storyLog, node.id)) continue;
    if (node.triggerWhen(state)) return node;
  }
  return undefined;
}

/** 是否还有必出剧情未完成；通关判定必须为这些节点让路 */
export function hasPendingStoryBeat(state: GameState): boolean {
  return findRequiredStoryNode(state) !== undefined;
}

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

/** 选取当日剧情节点（在随机事件判定之前调用） */
export function pickStoryNode(state: GameState): GameEvent | null {
  const currentAct = getCurrentAct(state);
  const storyLog = state.storyLog ?? [];

  // 开场节点在首次推进时触发；initNewGame 保持 playing，避免启动流程被弹窗截断。
  if (state.player.day <= 2 && currentAct === 1) {
    const openingNode = ALL_STORY_NODES.find(
      (node) => node.id.startsWith('open_') && node.triggerWhen(state),
    );
    if (openingNode && !hasRecordedNode(storyLog, openingNode.id)) {
      return toGameEvent(openingNode);
    }
  }

  // 幕末分叉跨幕保留：阈值落在下一幕起点，必须等玩家做出选择，不能被幕号或上限吞掉。
  const requiredNode = findRequiredStoryNode(state);
  if (requiredNode) {
    // 间隔未到：今天先不弹收束节点，但 hasPendingStoryBeat 仍为 true，通关判定会继续等它
    if (!isClosingBeatSpaced(state, requiredNode.id)) return null;
    return toGameEvent(requiredNode);
  }

  if (currentAct === 4) {
    const endNode = ALL_STORY_NODES.find(
      (node) => node.act === 4 && node.triggerWhen(state) && !hasRecordedNode(storyLog, node.id),
    );
    return endNode ? toGameEvent(endNode) : null;
  }

  // 关系线：trust 进入极端区间且本幕未达上限
  for (const relId of RELATION_NODE_IDS) {
    const node = ALL_STORY_NODES.find((n) => n.id === relId);
    if (!node || node.act !== currentAct) continue;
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
    act: getCurrentAct(state),
    snapshot: {
      netWorth: computeNetWorth(state),
      reputation: state.player.reputation,
      gold: state.player.gold,
    },
  };
  return entry;
}

/** 更新预告（foreshadowing） */
export function updatePreview(state: GameState): GameState {
  const progress = getProgress(state);
  const currentAct = getCurrentAct(state);
  const storyLog = state.storyLog ?? [];

  // 检查是否有即将触发的幕末分叉
  for (const forkId of FORK_NODE_IDS) {
    const fork = getStoryNode(forkId);
    if (!fork || fork.act !== currentAct) continue;
    if (hasRecordedNode(storyLog, fork.id)) continue;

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

/** 判断规则在目标日是否生效；untilDay 是首个不再生效的目标日。 */
export function isRuleActive(
  state: GameState,
  kind: RuleEffect['kind'],
  scope?: 'affiliate' | 'marketing',
  day = state.player.day,
): boolean {
  return (state.activeRules ?? []).some((rule) => {
    if (rule.kind !== kind || rule.untilDay <= day) return false;
    if (rule.kind === 'action_lock') return scope === undefined || rule.scope === scope;
    return true;
  });
}

/** 清理过期的规则效果 */
export function cleanupExpiredRules(state: GameState): GameState {
  const today = state.player.day;
  const activeRules = (state.activeRules ?? []).filter((r) => r.untilDay > today);
  return { ...state, activeRules };
}

/** 获取当前激活的规则乘数（供 FinanceSystem 等读取） */
export function getActiveRuleMults(state: Pick<GameState, 'activeRules' | 'player'>): {
  costMult: Record<string, number>;
  trafficMult: number;
  eventProbMults: Record<string, number>;
} {
  const costMult: Record<string, number> = { sourcing: 1, shipping: 1, operating: 1 };
  let trafficMult = 1;
  const eventProbMults: Record<string, number> = {};

  for (const rule of state.activeRules ?? []) {
    if (rule.untilDay <= state.player.day) continue;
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
