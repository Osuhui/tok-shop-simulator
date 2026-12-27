// ============================================================
// 剧情选项文案表：终局报告与经营回顾共用的「人话」标签
// 与 storyNodes.ts 的 choice id 一一对应，避免报告出现裸 id
// ============================================================
export const STORY_CHOICE_LABELS: Record<string, Record<string, string>> = {
  open_entrepreneur: {
    all_in: '公积金全押',
    keep_reserve: '留足 3 个月备用金',
    part_time: '先兼职起步',
  },
  open_veteran: {
    bring_list: '带老客名单入场',
    start_fresh: '从零开始',
    white_label: '走白牌快钱',
  },
  open_student: {
    partner: '拉同学入伙（分 10% 利润）',
    solo: '自己扛（健康分 −0.5）',
    grant: '申请创业补贴',
  },
  act1_first_crisis: {
    accept_fine: '认罚止损',
    abandon_goods: '弃货保现金',
    find_agent: '找服务商',
  },
  buy_fans: {
    host: '办老客团购',
    skip: '暂不办团购',
  },
  buy_defect: {
    refund_all: '全额退款并致歉',
    replace: '换货',
    ignore: '硬扛不改',
  },
  act2_fork: {
    expand: '扩张路线（成本 ×1.25 / 流量 ×1.3）',
    steady: '稳健路线（成本 ×0.9 / 流量 ×0.9）',
  },
  act3_choice: {
    investor: '接受融资（分出 30% 利润）',
    independent: '保持独立',
    sell: '出售店铺离场',
  },
  act3_last_order: {
    accept: '接下终极订单',
    decline: '推掉终极订单',
  },
  act3_season: {
    stock_up: '旺季备货冲刺',
    conservative: '旺季保守观望',
  },
  end_echo: {
    view: '查看经营回顾',
  },
  end_newgame_plus: {
    continue: '完成结算',
    restart: '按当前配置重新开始',
  },
};

export interface StoryChoiceRef {
  nodeId: string;
  choiceId: string;
}

/** 把单个剧情选择翻译成人话；未知节点/选项返回 null */
export function describeStoryChoice(nodeId: string, choiceId: string): string | null {
  return STORY_CHOICE_LABELS[nodeId]?.[choiceId] ?? null;
}

/** 终局报告用的「关键抉择」摘要：只取路线抉择与终局抉择，按发生顺序拼接 */
export function summarizeKeyChoices(storyLog: StoryChoiceRef[]): string | null {
  const keyNodes = ['act2_fork', 'act3_choice'];
  const parts: string[] = [];
  for (const nodeId of keyNodes) {
    const entry = storyLog.find((e) => e.nodeId === nodeId);
    if (!entry) continue;
    const label = describeStoryChoice(entry.nodeId, entry.choiceId);
    if (label) parts.push(label);
  }
  return parts.length > 0 ? parts.join(' → ') : null;
}
