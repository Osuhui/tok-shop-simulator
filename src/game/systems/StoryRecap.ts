// ============================================================
// StoryRecap：终局回顾页的「本局完整故事线」
// - 只读 state.storyLog，不改任何经营数值
// - 过滤 end_echo / end_newgame_plus 这类结算流程节点
// - 节点标题与选项文案复用 storyNodes / storyChoiceLabels，不在这里另造一套
// ============================================================
import { ALL_STORY_NODES } from '../data/storyNodes';
import { describeStoryChoice } from '../data/storyChoiceLabels';
import type { StoryLogEntry } from '../types';

export type StoryAct = 1 | 2 | 3 | 4;

export interface StoryRecapItem {
  day: number;
  nodeId: string;
  choiceId: string;
  act: StoryAct;
  actLabel: string;
  nodeName: string;
  choiceLabel: string;
}

export interface StoryRecapGroup {
  act: StoryAct;
  label: string;
  items: StoryRecapItem[];
}

const ACT_LABELS: Record<StoryAct, string> = {
  1: '第一幕 · 起步',
  2: '第二幕 · 成长',
  3: '第三幕 · 收束',
  4: '尾声',
};

/** 结算流程节点不算故事回顾内容 */
const META_NODES = new Set(['end_echo', 'end_newgame_plus']);

export function isRecapStoryNode(nodeId: string): boolean {
  return !META_NODES.has(nodeId);
}

/** 把单个选择翻译成短标签：优先共用文案表，其次节点原文，最后退回 id */
export function storyChoiceLabel(entry: StoryLogEntry): string {
  const def = ALL_STORY_NODES.find((node) => node.id === entry.nodeId);
  const label = describeStoryChoice(entry.nodeId, entry.choiceId);
  const rawChoice = def?.choices.find((choice) => choice.id === entry.choiceId)?.text;
  const text = label ?? rawChoice ?? entry.choiceId;
  return text.split('（')[0];
}

/** 单行描述，例如「第 20 天 · 第一次危机：认罚止损」 */
export function formatStoryEntry(entry: StoryLogEntry): string {
  const def = ALL_STORY_NODES.find((node) => node.id === entry.nodeId);
  return `第 ${entry.day} 天 · ${def?.title ?? entry.nodeId}：${storyChoiceLabel(entry)}`;
}

/** 构建完整故事线（按发生顺序返回，过滤结算流程节点） */
export function buildStoryRecap(storyLog: StoryLogEntry[] | undefined): StoryRecapItem[] {
  if (!storyLog?.length) return [];
  const items: StoryRecapItem[] = [];
  for (const entry of storyLog) {
    if (!isRecapStoryNode(entry.nodeId)) continue;
    const def = ALL_STORY_NODES.find((node) => node.id === entry.nodeId);
    const act = (def?.act ?? entry.act ?? 1) as StoryAct;
    items.push({
      day: entry.day,
      nodeId: entry.nodeId,
      choiceId: entry.choiceId,
      act,
      actLabel: ACT_LABELS[act] ?? ACT_LABELS[1],
      nodeName: def?.title ?? entry.nodeId,
      choiceLabel: storyChoiceLabel(entry),
    });
  }
  return items;
}

/** 按幕分组，幕的顺序固定为 1 → 4，空幕不返回 */
export function groupStoryRecapByAct(items: StoryRecapItem[]): StoryRecapGroup[] {
  const groups: StoryRecapGroup[] = [];
  for (const act of [1, 2, 3, 4] as StoryAct[]) {
    const actItems = items.filter((item) => item.act === act);
    if (actItems.length === 0) continue;
    groups.push({ act, label: ACT_LABELS[act], items: actItems });
  }
  return groups;
}
