// ============================================================
// 序章 · 第一笔生意（新手引导的状态派生）
// ------------------------------------------------------------
// 不新增存档字段：每一步是否完成都从真实经营状态派生，
// 旧存档/刷新页面都能对齐到当前该做的那一步。
// 只读、纯函数，不影响经营数值与标定。
// ============================================================
import type { GameState } from '../types';

export type TutorialStepId = 'price' | 'order' | 'ship' | 'payment' | 'restock' | 'list';

export interface TutorialStateView {
  workflowFlags: GameState['workflowFlags'];
  orders: GameState['orders'];
  cashLedger: GameState['cashLedger'];
}

export interface TutorialStepDef {
  id: TutorialStepId;
  title: string;
  /** 阿哲在卡片/提示条上的一句话，像 galgame 的对话框台词 */
  mentorLine: string;
  /** 为什么做这一步（教学要点） */
  why: string;
  /** 主按钮文案 */
  actionLabel: string;
  /** 点击主按钮后打开的面板；null 表示设置时间加速 */
  panel: string | null;
  /** 游戏日接口（JSDoc 方便维护者对照） */
  done: (state: TutorialStateView) => boolean;
}

export interface TutorialStepStatus extends Omit<TutorialStepDef, 'done'> {
  index: number;
  done: boolean;
  isCurrent: boolean;
}

export interface TutorialProgress {
  steps: TutorialStepStatus[];
  current: TutorialStepStatus | null;
  completed: number;
  total: number;
  allDone: boolean;
}

const SHIPPED_STATUSES = new Set(['shipped', 'inTransit', 'delivered']);

export const TUTORIAL_STEPS: TutorialStepDef[] = [
  {
    id: 'price',
    title: '确认第一款商品的售价',
    mentorLine: '别急着进货。先看清一单能赚多少，再决定怎么卖。',
    why: '利润不是「售价减进价」：运费、平台佣金、退货都会吃掉利润。在【算账】里确认售价，才算真正开张。',
    actionLabel: '去算账',
    panel: 'unitEconomics',
    done: (state) => state.workflowFlags.pricing_reviewed === true,
  },
  {
    id: 'order',
    title: '等来第一笔订单',
    mentorLine: '店已经开了。把时间拨快一点，第一波客人马上到。',
    why: '自然流量会随着时间带来订单。先加速看看，订单来之前不用做任何操作。',
    actionLabel: '加速等第一单',
    panel: null,
    done: (state) => state.orders.length > 0,
  },
  {
    id: 'ship',
    title: '把第一单发出去',
    mentorLine: '客人下单了！货在仓库里不算你的业绩，发出去才算。',
    why: '进【物流】点「打包发货」。跨境订单有发货时限，拖久了会被平台处罚。',
    actionLabel: '去发货',
    panel: 'logistics',
    done: (state) => state.orders.some((order) => SHIPPED_STATUSES.has(order.status)),
  },
  {
    id: 'payment',
    title: '等回款到账',
    mentorLine: '货走了，钱还在路上。跨境就是这样：先垫钱，再等回款，通常要等 7 天。',
    why: '把时间拨快，留意「在途应收」何时变成可用现金。途中来了新订单，就先去【物流】发货——回款到账后这一步会自动完成。',
    actionLabel: '加速等回款',
    panel: null,
    done: (state) => state.cashLedger.some((entry) => entry.kind === 'orderRevenue'),
  },
  {
    id: 'restock',
    title: '用利润补一批货',
    mentorLine: '钱回来了？别让货架空着。拿一小部分利润，补一批新货试试。',
    why: '先小批量补货试水，别一次压满现金。在【选品】挑一款货，数量 50 左右就好，点「确认采购」。',
    actionLabel: '去选品补货',
    panel: 'sourcing',
    done: (state) => state.workflowFlags.sourcing_done === true,
  },
  {
    id: 'list',
    title: '把新货上架开卖',
    mentorLine: '货到了只是库存，上架才能被客人看见。最后一步——让货架转起来。',
    why: '进【上架】点「一键开张全部」，或者给商品起个标题再上架。未上架的商品不会带来订单。',
    actionLabel: '去上架',
    panel: 'listing',
    done: (state) => state.workflowFlags.listing_created === true,
  },
];

export function deriveTutorial(state: TutorialStateView): TutorialProgress {
  const statuses: TutorialStepStatus[] = TUTORIAL_STEPS.map((step, index) => ({
    ...step,
    index,
    done: step.done(state),
    isCurrent: false,
  }));
  const current = statuses.find((step) => !step.done) ?? null;
  if (current) current.isCurrent = true;
  const completed = statuses.filter((step) => step.done).length;
  return {
    steps: statuses,
    current,
    completed,
    total: statuses.length,
    allDone: current === null,
  };
}
