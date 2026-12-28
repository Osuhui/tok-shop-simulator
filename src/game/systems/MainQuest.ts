import type { StoryLogEntry } from '../types';
import { ALL_STORY_NODES } from '../data/storyNodes';
import { deriveFlow, deriveStarterFlow, type FlowStage, type FlowState } from './FlowMap';

export type MainQuestState = FlowState & { storyLog?: StoryLogEntry[] };

export interface MainQuest {
  chapter: string;
  chapterGoal: string;
  objective: string;
  reason: string;
  panel?: string;
  progress: { done: number; total: number };
  reward: string;
  storyBeat?: { title: string; choice: string; day: number };
  finished: boolean;
}

const CHAPTERS: Record<FlowStage, { chapter: string; goal: string }> = {
  entry: {
    chapter: '第一章 · 拿到开店资格',
    goal: '你选好了站点。先把主体、审核和收款账户补齐，让这家店合法地开张。',
  },
  product: {
    chapter: '第二章 · 找到能卖的商品',
    goal: '资格只是开始。选一款算得清利润、又能稳定交付的商品，把店填起来。',
  },
  grow: {
    chapter: '第三章 · 做成第一笔生意',
    goal: '从流量到发货，再到评价，你要把第一笔订单真正做完，而不只是收到它。',
  },
  capital: {
    chapter: '第四章 · 让小店活下来',
    goal: '生意不只是销售额。处理税务、回款与合规，判断这家店能不能持续经营。',
  },
};

const PANEL_LABELS: Record<string, string> = {
  shop: '店铺',
  compliance: '办证',
  sourcing: '选品',
  unitEconomics: '算账',
  listing: '上架',
  talentHub: '达人',
  logistics: '物流',
  tax: '税务',
  customerInteraction: '客服',
  finance: '财务',
  endReport: '归因报告',
};

export function deriveMainQuest(state: MainQuestState): MainQuest {
  const flow = deriveFlow(state);
  const starter = deriveStarterFlow(state);
  const next = flow.next;
  const stage = next?.step.stage ?? 'capital';
  const chapter = CHAPTERS[stage];
  const following = next
    ? flow.steps.find(item => item.step.index > next.step.index && item.applicable && !item.done)
    : undefined;
  const latest = (state.storyLog ?? [])
    .slice()
    .reverse()
    .map(entry => {
      const node = ALL_STORY_NODES.find(candidate => candidate.id === entry.nodeId);
      const choice = node?.choices.find(candidate => candidate.id === entry.choiceId);
      return node && choice ? { title: node.title, choice: choice.text, day: entry.day } : undefined;
    })
    .find(Boolean);

  return {
    chapter: flow.finished ? '终章 · 复盘这一局' : chapter.chapter,
    chapterGoal: flow.finished
      ? '你已经走完整条开店链路。回看每个选择，把经验带到下一局。'
      : chapter.goal,
    objective: next?.step.title ?? '复盘与迭代',
    reason: next?.step.why ?? '看看钱、货和订单分别留下了什么经验，再决定下一局怎么走。',
    panel: next?.step.panel,
    progress: { done: starter.done, total: starter.total },
    reward: following
      ? `推进后：${following.step.title}${following.step.panel ? ` · ${PANEL_LABELS[following.step.panel] ?? '新功能'}` : ''}`
      : '完成主线 · 解锁终局归因报告',
    storyBeat: latest,
    finished: flow.finished,
  };
}
