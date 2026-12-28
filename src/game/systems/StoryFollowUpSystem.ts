// ============================================================
// 剧情选择回访：把「当时选了这条路，几天后怎样了」说清楚
// ------------------------------------------------------------
// 不改任何数值，只做经营结果回读：
// - 分叉/危机/契约类选择在 3~5 天后弹一条「回访」通知；
// - 通知里的数字全部从真实账本、现金、净资产现算；
// - 每个选择只回访一次（storyFlags 记录 fired key）。
// ============================================================
import type { DayProcessor } from '../engine/DayProcessor';
import type { GameState, StoryLogEntry } from '../types';
import { computeNetWorth } from '../engine/valuation';
import { appendNotification } from './NotificationSystem';

export interface StoryFollowUpDef {
  id: string;
  nodeId: string;
  choiceId: string;
  /** 距离做出选择的游戏天数（3~5 天） */
  delayDays: number;
  title: string;
  /** 选择发生当天 + 回访当天，返回一句具体的经营结果 */
  detail: (state: GameState, entry: StoryLogEntry, day: number) => string;
}

const money = (value: number) => `$${Math.abs(value).toFixed(2)}`;

/** 选择当天之后到回访当天之间（不含选择当天）的现金流水净额 */
function netCashSince(state: GameState, entryDay: number, day: number): number {
  return state.cashLedger
    .filter((entry) => entry.day > entryDay && entry.day <= day)
    .reduce((sum, entry) => sum + entry.amount, 0);
}

export const STORY_FOLLOW_UPS: StoryFollowUpDef[] = [
  {
    id: 'fu_crisis_fine',
    nodeId: 'act1_first_crisis',
    choiceId: 'accept_fine',
    delayDays: 3,
    title: '回访 · 第一次危机',
    detail: (state) => {
      const region = state.player.currentRegion;
      return `认罚当天已扣 $500、声誉 −3；3 天后声誉 ${state.player.reputation}，平台信任 ${state.relations.platform?.trust ?? 0}。当前站点 ${region}，把罚款当成一次性的合规学费，别让它变成常态。`;
    },
  },
  {
    id: 'fu_crisis_abandon',
    nodeId: 'act1_first_crisis',
    choiceId: 'abandon_goods',
    delayDays: 3,
    title: '回访 · 第一次危机',
    detail: (state) => {
      const trust = state.relations.supplier?.trust ?? 0;
      return `你当时弃货保住了现金：没有罚款，但供应商信任降到 ${trust}。现在现金 $${state.player.gold.toFixed(2)}，补货时注意供应商关系会影响缺货优先级。`;
    },
  },
  {
    id: 'fu_crisis_agent',
    nodeId: 'act1_first_crisis',
    choiceId: 'find_agent',
    delayDays: 3,
    title: '回访 · 第一次危机',
    detail: (state, entry, day) => {
      const cashDelta = netCashSince(state, entry.day, day);
      return `找服务商那天的结果已经落在账上：这 ${day - entry.day} 天现金净变化 ${cashDelta >= 0 ? '+' : '−'}${money(cashDelta)}。下次遇到危机，先看选项里的成功概率再决定。`;
    },
  },
  {
    id: 'fu_route_expand',
    nodeId: 'act2_fork',
    choiceId: 'expand',
    delayDays: 4,
    title: '回访 · 扩张路线',
    detail: (state, entry, day) => {
      const delta = netCashSince(state, entry.day, day);
      return `扩张规则已生效 ${day - entry.day} 天：运营成本 ×1.25、流量 ×1.3。这几天现金净变化 ${delta >= 0 ? '+' : '−'}${money(delta)}；如果单量没有同步上涨，去财务面板看 operating 支出，必要时调价或减员。`;
    },
  },
  {
    id: 'fu_route_steady',
    nodeId: 'act2_fork',
    choiceId: 'steady',
    delayDays: 4,
    title: '回访 · 稳健路线',
    detail: (state, entry, day) => {
      const delta = netCashSince(state, entry.day, day);
      return `稳健规则已生效 ${day - entry.day} 天：运营成本 ×0.9、流量 ×0.9。这几天现金净变化 ${delta >= 0 ? '+' : '−'}${money(delta)}；省下来的现金能帮你扛过更长的回款账期。`;
    },
  },
  {
    id: 'fu_choice_investor',
    nodeId: 'act3_choice',
    choiceId: 'investor',
    delayDays: 5,
    title: '回访 · 投资人',
    detail: (state, _entry, day) => {
      const share = Math.abs(
        state.cashLedger
          .filter((item) => item.kind === 'investorShare' && item.day > _entry.day && item.day <= day)
          .reduce((sum, item) => sum + item.amount, 0),
      );
      return `+$50,000 已入账；这 ${day - _entry.day} 天按 30% 契约已分出利润 ${money(share)}（每笔正利润都会自动分）。账上现金 $${state.player.gold.toFixed(2)}，扩规模前先算清楚分成后的净利。`;
    },
  },
  {
    id: 'fu_choice_independent',
    nodeId: 'act3_choice',
    choiceId: 'independent',
    delayDays: 5,
    title: '回访 · 保持独立',
    detail: (state, entry, day) => `保持独立 ${day - entry.day} 天：没有利润分成，赚的都归你。当前现金 $${state.player.gold.toFixed(2)}，按目标线继续推进净资产。`,
  },
  {
    id: 'fu_supplier_exclusive',
    nodeId: 'sup_exclusive',
    choiceId: 'sign',
    delayDays: 4,
    title: '回访 · 独家合作',
    detail: (state, entry, day) =>
      `独家采购价已生效 ${day - entry.day} 天（采购成本 ×0.92），但其他供应商的门暂时关上了。现在供应商信任 ${state.relations.supplier?.trust ?? 0}，别在同一家断货。`,
  },
  {
    id: 'fu_supplier_short_switch',
    nodeId: 'sup_short_ship',
    choiceId: 'switch',
    delayDays: 4,
    title: '回访 · 临时转单',
    detail: (state, entry, day) => `转单的采购成本 ×1.2 还在 14 天规则里；这 ${day - entry.day} 天现金净变化 ${netCashSince(state, entry.day, day) >= 0 ? '+' : '−'}${money(netCashSince(state, entry.day, day))}。供应商信任 ${state.relations.supplier?.trust ?? 0}，记得补回关系。`,
  },
];

/**
 * 当天应弹的回访（纯函数，供 processor 与测试共用）。
 * 规则：同一 (def, 选择发生日) 只回访一次；即使错过当天，也在下一次推进时补上。
 */
export function dueStoryFollowUps(state: GameState, day: number): { def: StoryFollowUpDef; entry: StoryLogEntry }[] {
  const flags = state.storyFlags ?? {};
  const due: { def: StoryFollowUpDef; entry: StoryLogEntry }[] = [];
  for (const def of STORY_FOLLOW_UPS) {
    for (const entry of state.storyLog ?? []) {
      if (entry.nodeId !== def.nodeId || entry.choiceId !== def.choiceId) continue;
      if (day - entry.day < def.delayDays) continue;
      if (flags[`followup_${def.id}_${entry.day}`]) continue;
      due.push({ def, entry });
      break; // 同一节点选择通常只发生一次；本节点多条日志只取最早未回访的
    }
  }
  return due;
}

export function applyStoryFollowUps(state: GameState, day: number): GameState {
  const due = dueStoryFollowUps(state, day);
  if (due.length === 0) return state;

  let next = state;
  for (const { def, entry } of due) {
    const before = entry.snapshot.netWorth;
    const after = computeNetWorth({ ...next, player: { ...next.player, day } });
    const delta = after - before;
    const detail = def.detail({ ...next, player: { ...next.player, day } }, entry, day);
    const worthLine = `做出选择时净资产 $${before.toFixed(2)} → 现在 $${after.toFixed(2)}（${delta >= 0 ? '+' : '−'}${money(delta)}）。`;
    next = {
      ...next,
      storyFlags: { ...next.storyFlags, [`followup_${def.id}_${entry.day}`]: true },
      notifications: appendNotification(next.notifications, {
        id: `followup-${def.id}-${entry.day}`,
        title: def.title,
        message: `${detail} ${worthLine}`,
        type: 'info',
        timestamp: Date.now(),
        day,
        read: false,
      }),
    };
  }
  return next;
}

export const storyFollowUpProcessor: DayProcessor = (ctx, day) => {
  const state = applyStoryFollowUps(ctx.state, day);
  return state === ctx.state ? ctx : { ...ctx, state };
};
