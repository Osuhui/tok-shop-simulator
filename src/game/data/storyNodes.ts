// ============================================================
// 剧情节点定义（附录 C.5）
// - 20 个节点：3 开场（按身份）、3 幕分叉（2 不可逆）、10 关系线、4 收束
// - 每节点正文 ≤120 字 + 3 档变体句（按 trust 分档）
// - 节点以 GameEvent 形式定义，复用现有事件系统
// ============================================================
import type { GameEvent, GameState, RelationId, GameCommand } from '../types';
import { getStoryProgress, isGoalReached } from '../engine/storyProgress';

/** 变体句：按关系信任值分三档 */
interface VariantText {
  high: string;   // trust > 30
  neutral: string; // -30 <= trust <= 30
  low: string;    // trust < -30
}

/** 剧情节点扩展定义 */
export interface StoryNodeDef {
  id: string;
  act: 1 | 2 | 3 | 4;
  title: string;
  description: string;
  variants?: Partial<Record<RelationId, VariantText>>;
  choices: StoryChoice[];
  triggerWhen: (state: GameState) => boolean;
  cooldownDays: number;
}

export interface StoryChoice {
  id: string;
  text: string;
  successRate: number;
  /**
   * 效果必须是 GameCommand 判别联合的成员：
   * 写错 type / 拼错字段在编译期就会报错，不会等到运行时撞上 EffectBus 的 assertNever。
   */
  effects: GameCommand[];
  /** 判定失败时生效的后果（缺省为空，即失败无事发生） */
  failEffects?: GameCommand[];
}

// ============================================================
// 开场节点（3，按身份，D1）
// ============================================================

export const open_entrepreneur: StoryNodeDef = {
  id: 'open_entrepreneur',
  act: 1,
  title: '创业起步',
  description: '你辞掉了大厂工作，押上全部积蓄创业。家人质疑，但你去意已决。',
  choices: [
    {
      id: 'all_in',
      text: '公积金全押（+$1,500）',
      successRate: 1,
      effects: [{ type: 'gold', value: 1500, description: '公积金投入' }],
    },
    {
      id: 'keep_reserve',
      text: '留足 3 个月备用金（+$800 缓冲）',
      successRate: 1,
      effects: [{ type: 'gold', value: 800, description: '保守起步' }],
    },
    {
      id: 'part_time',
      text: '先兼职（前 30 天流量 −20%，+$800）',
      successRate: 1,
      effects: [
        { type: 'gold', value: 800, description: '兼职收入' },
        { type: 'rule', rule: { kind: 'traffic_mult', mult: 0.8, days: 30 }, description: '兼职流量惩罚' },
      ],
    },
  ],
  triggerWhen: (state) => state.identityId === 'entrepreneur' && state.player.day <= 2,
  cooldownDays: 999,
};

export const open_veteran: StoryNodeDef = {
  id: 'open_veteran',
  act: 1,
  title: '老手入场',
  description: '国内电商太卷了，你来跨境降维打击。经验是你的优势，但水土不服也是隐患。',
  choices: [
    {
      id: 'bring_list',
      text: '带老客名单过来（声誉 +10，但 20 天内平台合规事件概率 ×2）',
      successRate: 1,
      effects: [
        { type: 'reputation', value: 10, description: '老客基础' },
        { type: 'rule', rule: { kind: 'event_prob_mult', chainId: 'COMPLIANCE_CHAIN', mult: 2, days: 20 }, description: '平台关注' },
      ],
    },
    {
      id: 'start_fresh',
      text: '从零开始',
      successRate: 1,
      effects: [],
    },
    {
      id: 'white_label',
      text: '走白牌快钱（+$1,200，`risk` 标签）',
      successRate: 1,
      effects: [
        { type: 'gold', value: 1200, description: '白牌启动资金' },
        { type: 'relation', target: 'platform', delta: -5, tag: 'risk', description: '平台风险标记' },
      ],
    },
  ],
  triggerWhen: (state) => state.identityId === 'veteran' && state.player.day <= 2,
  cooldownDays: 999,
};

export const open_student: StoryNodeDef = {
  id: 'open_student',
  act: 1,
  title: '校园创业',
  description: '室友都在打游戏，你想做点不一样的。学业压力与资金短缺是你的双重挑战。',
  choices: [
    {
      id: 'partner',
      text: '拉同学入伙（+$800，此后每笔正利润分给合伙人 10%）',
      successRate: 1,
      effects: [
        { type: 'gold', value: 800, description: '合伙启动' },
        { type: 'pact', pact: { kind: 'partner', share: 0.1, note: '合伙人分 10% 利润' }, description: '合伙契约' },
      ],
    },
    {
      id: 'solo',
      text: '自己扛（健康分 −0.5）',
      successRate: 1,
      effects: [{ type: 'healthScore', value: -0.5, description: '独立扛压' }],
    },
    {
      id: 'grant',
      text: '申请补贴（D30 判定 50% 得 $2,000）',
      successRate: 1,
      effects: [{ type: 'flag', id: 'pending_grant', value: true, description: '等待补贴审批' }],
    },
  ],
  triggerWhen: (state) => state.identityId === 'student' && state.player.day <= 2,
  cooldownDays: 999,
};

// ============================================================
// 幕分叉节点（3）
// ============================================================

export const act1_first_crisis: StoryNodeDef = {
  id: 'act1_first_crisis',
  act: 1,
  title: '第一次危机',
  description: '你的第一批货出了问题：要么被海关扣下，要么收到差评。这是你第一次面对真正的经营危机。',
  choices: [
    {
      id: 'accept_fine',
      text: '认罚（-$500，声誉 −3）',
      successRate: 1,
      effects: [
        { type: 'gold', value: -500, description: '罚款' },
        { type: 'reputation', value: -3, description: '声誉受损' },
        { type: 'relation', target: 'platform', delta: -5, description: '平台印象' },
      ],
    },
    {
      id: 'abandon_goods',
      text: '弃货（损失库存，但避免罚款）',
      successRate: 1,
      effects: [
        { type: 'inventory', target: 'all', value: -999, description: '弃货' },
        { type: 'relation', target: 'supplier', delta: -10, description: '供应商关系' },
      ],
    },
    {
      id: 'find_agent',
      text: '找服务商（60% 成功：只花 $200 且供应商信任 +5；失败照罚 $500、声誉 −3）',
      successRate: 0.6,
      effects: [
        { type: 'gold', value: -200, description: '服务费' },
        { type: 'relation', target: 'supplier', delta: 5, description: '供应商信任' },
      ],
      failEffects: [
        { type: 'gold', value: -500, description: '罚款' },
        { type: 'reputation', value: -3, description: '声誉受损' },
        { type: 'relation', target: 'platform', delta: -5, description: '平台印象' },
      ],
    },
  ],
  triggerWhen: (state) => {
    const progress = getStoryProgress(state);
    return isGoalReached(state) || progress >= 0.25 || (state.storyFlags?.['first_loss'] ?? false);
  },
  cooldownDays: 999,
};

export const act2_fork: StoryNodeDef = {
  id: 'act2_fork',
  act: 2,
  title: '发展路线抉择',
  description: '店铺已经站稳脚跟，现在你面临战略选择：是激进扩张，还是稳健经营？这个选择将决定你的发展路线。',
  variants: {
    supplier: {
      high: '供应商给你开了独家合作的條件。',
      neutral: '供应商关系一般，你需要做出选择。',
      low: '供应商对你不满，但你仍要决定方向。',
    },
  },
  choices: [
    {
      id: 'expand',
      text: '扩张（运营成本 ×1.25、流量 ×1.3，不可逆）',
      successRate: 1,
      effects: [
        { type: 'rule', rule: { kind: 'cost_mult', key: 'operating', mult: 1.25, days: 999 }, description: '扩张成本' },
        { type: 'rule', rule: { kind: 'traffic_mult', mult: 1.3, days: 999 }, description: '扩张流量' },
        { type: 'flag', id: 'route_grow', value: true, description: '扩张路线' },
      ],
    },
    {
      id: 'steady',
      text: '稳健（成本 ×0.9、流量 ×0.9，不可逆）',
      successRate: 1,
      effects: [
        { type: 'rule', rule: { kind: 'cost_mult', key: 'operating', mult: 0.9, days: 999 }, description: '稳健成本' },
        { type: 'rule', rule: { kind: 'traffic_mult', mult: 0.9, days: 999 }, description: '稳健流量' },
        { type: 'flag', id: 'route_steady', value: true, description: '稳健路线' },
      ],
    },
  ],
  triggerWhen: (state) => {
    const progress = getStoryProgress(state);
    return progress >= 0.60 || isGoalReached(state);
  },
  cooldownDays: 999,
};

export const act3_choice: StoryNodeDef = {
  id: 'act3_choice',
  act: 3,
  title: '终局抉择',
  description: '你的店铺已经有了相当规模。投资人找上门来，竞争对手也在观望。这是最后的选择：融资、独立、还是出售？',
  choices: [
    {
      id: 'investor',
      text: '融资（+$50k，此后每笔正利润分给投资人 30%）',
      successRate: 1,
      effects: [
        { type: 'gold', value: 50000, description: '融资到账' },
        { type: 'pact', pact: { kind: 'investor', share: 0.3, note: '融资后分出 30% 经营利润' }, description: '融资契约' },
      ],
    },
    {
      id: 'independent',
      text: '保持独立（控制权不变）',
      successRate: 1,
      effects: [{ type: 'flag', id: 'stay_independent', value: true, description: '独立经营' }],
    },
    {
      id: 'sell',
      text: '出售店铺（净资产溢价 20% 现金入账，本局立即结束）',
      successRate: 1,
      effects: [
        { type: 'flag', id: 'sold_business', value: true, description: '出售店铺' },
      ],
    },
  ],
  triggerWhen: (state) => {
    const progress = getStoryProgress(state);
    return progress >= 0.90 || isGoalReached(state);
  },
  cooldownDays: 999,
};

// ============================================================
// 关系线节点（10，每条关系 2 个节点）
// ============================================================

// --- 供应商 ---
export const sup_short_ship: StoryNodeDef = {
  id: 'sup_short_ship',
  act: 2,
  title: '供应短缺',
  description: '旺季来临，供应商的货不够分了。你和供应商的关系决定了你能拿到多少货。',
  variants: {
    supplier: {
      high: '供应商优先给你供货。',
      neutral: '供应商按常规分配。',
      low: '供应商把你的订单往后排。',
    },
  },
  choices: [
    {
      id: 'deposit',
      text: '追加订金保供（-$300）',
      successRate: 1,
      effects: [
        { type: 'gold', value: -300, description: '订金' },
        { type: 'relation', target: 'supplier', delta: 10, description: '供应商信任' },
      ],
    },
    {
      id: 'switch',
      text: '临时转单（成本 +20%）',
      successRate: 1,
      effects: [
        { type: 'rule', rule: { kind: 'cost_mult', key: 'sourcing', mult: 1.2, days: 14 }, description: '转单成本' },
        { type: 'relation', target: 'supplier', delta: -5, description: '供应商不满' },
      ],
    },
    {
      id: 'wait',
      text: '断货硬扛',
      successRate: 1,
      effects: [{ type: 'reputation', value: -5, description: '缺货影响声誉' }],
    },
  ],
  triggerWhen: (state) => {
    const totalQty = state.inventory.reduce((s, i) => s + i.quantity, 0);
    return totalQty > 200 && (state.relations?.supplier?.trust ?? 0) >= 0;
  },
  cooldownDays: 30,
};

export const sup_exclusive: StoryNodeDef = {
  id: 'sup_exclusive',
  act: 2,
  title: '独家合作',
  description: '供应商提出独家合作：成本 −8%，但你不能找其他供应商。',
  choices: [
    {
      id: 'sign',
      text: '签独家（成本 −8%）',
      successRate: 1,
      effects: [
        { type: 'rule', rule: { kind: 'cost_mult', key: 'sourcing', mult: 0.92, days: 999 }, description: '独家成本优惠' },
        { type: 'flag', id: 'exclusive_supplier', value: true, description: '独家契约' },
        { type: 'relation', target: 'supplier', delta: 15, description: '供应商信任' },
      ],
    },
    {
      id: 'decline',
      text: '拒绝（保持灵活）',
      successRate: 1,
      effects: [{ type: 'relation', target: 'supplier', delta: -5, description: '供应商失望' }],
    },
  ],
  triggerWhen: (state) => {
    const trust = state.relations?.supplier?.trust ?? 0;
    return trust > 30 && state.player.shopLevel >= 4;
  },
  cooldownDays: 999,
};

// --- 平台 ---
export const plat_policy: StoryNodeDef = {
  id: 'plat_policy',
  act: 2,
  title: '新规内测',
  description: '平台推出新规内测，报名可获得流量加成，但合规要求更严。',
  choices: [
    {
      id: 'join',
      text: '报名内测（30 天流量 +20%，平台信任 +5）',
      successRate: 1,
      effects: [
        { type: 'rule', rule: { kind: 'traffic_mult', mult: 1.2, days: 30 }, description: '内测流量' },
        { type: 'relation', target: 'platform', delta: 5, description: '平台信任' },
      ],
    },
    {
      id: 'skip',
      text: '不参与',
      successRate: 1,
      effects: [],
    },
  ],
  triggerWhen: (state) => (state.relations?.platform?.trust ?? 0) >= 30,
  cooldownDays: 60,
};

export const plat_audit: StoryNodeDef = {
  id: 'plat_audit',
  act: 2,
  title: '平台抽查',
  description: '平台来抽查你的资质证件。配合还是拖延？',
  choices: [
    {
      id: 'cooperate',
      text: '配合抽查（声誉 −3）',
      successRate: 1,
      effects: [{ type: 'reputation', value: -3, description: '抽查影响' }],
    },
    {
      id: 'delay',
      text: '拖延（30% 概率被封 7 天）',
      successRate: 0.7,
      effects: [
        { type: 'rule', rule: { kind: 'supply_block', days: 7 }, description: '封禁' },
        { type: 'relation', target: 'platform', delta: -15, description: '平台信任' },
      ],
    },
  ],
  triggerWhen: (state) => {
    return state.certificates.some((c) => c.status === 'expired');
  },
  cooldownDays: 30,
};

// --- 买家 ---
export const buy_defect: StoryNodeDef = {
  id: 'buy_defect',
  act: 2,
  title: '差评危机',
  description: '连续收到 3 条差评，买家们开始质疑你的商品质量。',
  variants: {
    buyers: {
      high: '老客为你说话，差评影响减弱。',
      neutral: '买家们观望中。',
      low: '买家们开始抵制。',
    },
  },
  choices: [
    {
      id: 'refund_all',
      text: '全退（成本 $500）',
      successRate: 1,
      effects: [
        { type: 'gold', value: -500, description: '退款成本' },
        { type: 'relation', target: 'buyers', delta: 10, description: '买家信任' },
      ],
    },
    {
      id: 'replace',
      text: '换货（成本 $250，买家信任 +5）',
      successRate: 1,
      effects: [
        { type: 'gold', value: -250, description: '换货成本' },
        { type: 'relation', target: 'buyers', delta: 5, description: '买家信任' },
      ],
    },
    {
      id: 'ignore',
      text: '硬扛（声誉 −15）',
      successRate: 1,
      effects: [
        { type: 'reputation', value: -15, description: '声誉受损' },
        { type: 'relation', target: 'buyers', delta: -10, description: '买家失望' },
      ],
    },
  ],
  triggerWhen: (state) => {
    const negativeReviews = state.reviews.filter((r) => r.sentiment === 'negative').length;
    return negativeReviews >= 3;
  },
  cooldownDays: 14,
};

export const buy_fans: StoryNodeDef = {
  id: 'buy_fans',
  act: 2,
  title: '老客团购',
  description: '你的好评积累到 10 条，复购率超过 5%。可以办一次老客团购活动。',
  choices: [
    {
      id: 'host',
      text: '办老客团购（投入 $400，买家信任 +15，声誉 +5）',
      successRate: 1,
      effects: [
        { type: 'gold', value: -400, description: '团购让利' },
        { type: 'relation', target: 'buyers', delta: 15, description: '买家忠诚' },
        { type: 'reputation', value: 5, description: '口碑提升' },
      ],
    },
    {
      id: 'skip',
      text: '不做',
      successRate: 1,
      effects: [],
    },
  ],
  triggerWhen: (state) => {
    const positiveReviews = state.reviews.filter((r) => r.sentiment === 'positive').length;
    return positiveReviews >= 10 && state.player.reputation >= 55;
  },
  cooldownDays: 30,
};

// --- 同行 ---
export const riv_pricewar: StoryNodeDef = {
  id: 'riv_pricewar',
  act: 2,
  title: '价格战',
  description: '竞品开始 aggressive 降价，你的流量被分走。如何应对？',
  variants: {
    rivals: {
      high: '同行对你忌惮，价格战有缓和空间。',
      neutral: '同行正常竞争。',
      low: '同行对你发起猛攻。',
    },
  },
  choices: [
    {
      id: 'follow',
      text: '跟价（利润 −15%）',
      successRate: 1,
      effects: [
        { type: 'rule', rule: { kind: 'cost_mult', key: 'operating', mult: 1.15, days: 14 }, description: '价格战成本' },
        { type: 'relation', target: 'rivals', delta: -5, description: '竞争加剧' },
      ],
    },
    {
      id: 'differentiate',
      text: '差异化（成本 +$500，声誉 +8）',
      successRate: 1,
      effects: [
        { type: 'gold', value: -500, description: '差异化投入' },
        { type: 'reputation', value: 8, description: '品牌提升' },
        { type: 'relation', target: 'rivals', delta: 5, description: '错开竞争' },
      ],
    },
    {
      id: 'ignore',
      text: '不理',
      successRate: 1,
      effects: [{ type: 'relation', target: 'rivals', delta: -10, description: '被压制' }],
    },
  ],
  triggerWhen: (state) => {
    return state.competitors.some((c) => c.aggressive > 0.5);
  },
  cooldownDays: 21,
};

export const riv_poach: StoryNodeDef = {
  id: 'riv_poach',
  act: 2,
  title: '达人被挖',
  description: '竞品在挖你的合作达人，要不要加佣金留人？',
  choices: [
    {
      id: 'match',
      text: '加佣金留人（补贴 $300，声誉 +3，对手关系 −5）',
      successRate: 1,
      effects: [
        { type: 'gold', value: -300, description: '佣金补贴' },
        { type: 'reputation', value: 3, description: '留住达人' },
        { type: 'relation', target: 'rivals', delta: -5, description: '竞争摩擦' },
      ],
    },
    {
      id: 'let_go',
      text: '放走',
      successRate: 1,
      effects: [{ type: 'relation', target: 'rivals', delta: 5, description: '避免冲突' }],
    },
  ],
  triggerWhen: (state) => {
    return state.influencers.some((inf) => inf.status === 'coolingDown');
  },
  cooldownDays: 14,
};

// --- 身份专属 ---
export const inner_pressure: StoryNodeDef = {
  id: 'inner_pressure',
  act: 2,
  title: '内在压力',
  description: '身份专属的压力来了：家人质疑、老关系拉你回国、或者挂科警告。',
  variants: {
    inner: {
      high: '你的内心坚定，压力影响减弱。',
      neutral: '压力让你有些动摇。',
      low: '压力让你几乎崩溃。',
    },
  },
  choices: [
    {
      id: 'persist',
      text: '坚持（健康 −0.5）',
      successRate: 1,
      effects: [{ type: 'healthScore', value: -0.5, description: '压力影响' }],
    },
    {
      id: 'pause',
      text: '暂停（7 天内不能投放与新增达人合作，健康 +0.5）',
      successRate: 1,
      effects: [
        { type: 'rule', rule: { kind: 'action_lock', scope: 'marketing', days: 7 }, description: '暂停投放' },
        { type: 'rule', rule: { kind: 'action_lock', scope: 'affiliate', days: 7 }, description: '暂停达人合作' },
        { type: 'healthScore', value: 0.5, description: '恢复精力' },
      ],
    },
  ],
  triggerWhen: (state) => {
    const progress = getStoryProgress(state);
    return isGoalReached(state) || (progress >= 0.3 && progress < 0.35) || (progress >= 0.6 && progress < 0.65);
  },
  cooldownDays: 60,
};

export const inner_support: StoryNodeDef = {
  id: 'inner_support',
  act: 2,
  title: '内在支持',
  description: '你的内心力量给你支撑：亲友周转、朋友帮忙，或者你可以谢绝。',
  choices: [
    {
      id: 'loan',
      text: '亲友周转（+$3,000，无需归还，内心信任 +5）',
      successRate: 1,
      effects: [
        { type: 'gold', value: 3000, description: '亲友周转' },
        { type: 'relation', target: 'inner', delta: 5, description: '家人支持' },
      ],
    },
    {
      id: 'helper',
      text: '朋友帮忙打包（30 天内运费 ×0.8，内心信任 +5）',
      successRate: 1,
      effects: [
        { type: 'rule', rule: { kind: 'cost_mult', key: 'shipping', mult: 0.8, days: 30 }, description: '运费优惠' },
        { type: 'relation', target: 'inner', delta: 5, description: '朋友帮忙' },
      ],
    },
    {
      id: 'decline',
      text: '谢绝',
      successRate: 1,
      effects: [{ type: 'relation', target: 'inner', delta: 5, description: '独立精神' }],
    },
  ],
  triggerWhen: (state) => (state.relations?.inner?.trust ?? 0) > 30,
  cooldownDays: 60,
};

// ============================================================
// 收束节点（4）
// ============================================================

export const act3_last_order: StoryNodeDef = {
  id: 'act3_last_order',
  act: 3,
  title: '终极订单',
  description: '一票大单来了：接还是不接？接单有八成把握，赌输了要付违约金。',
  choices: [
    {
      id: 'accept',
      text: '接单（80% 成功：+$5,000、声誉 +10；失败赔 $1,000）',
      successRate: 0.8,
      effects: [
        { type: 'gold', value: 5000, description: '大单收入' },
        { type: 'reputation', value: 10, description: '声誉提升' },
      ],
      failEffects: [
        { type: 'gold', value: -1000, description: '违约赔付' },
      ],
    },
    {
      id: 'decline',
      text: '推掉（声誉 −5）',
      successRate: 1,
      effects: [{ type: 'reputation', value: -5, description: '错失机会' }],
    },
  ],
  triggerWhen: (state) => {
    const progress = getStoryProgress(state);
    return isGoalReached(state) || progress >= 0.90;
  },
  cooldownDays: 999,
};

export const act3_season: StoryNodeDef = {
  id: 'act3_season',
  act: 3,
  title: '旺季决战',
  description: '黑五/圣诞/双 11 来了！这是最后的冲刺机会。',
  choices: [
    {
      id: 'stock_up',
      text: '备货冲刺（-$1000，流量 ×1.5 for 7 天）',
      successRate: 1,
      effects: [
        { type: 'gold', value: -1000, description: '备货成本' },
        { type: 'rule', rule: { kind: 'traffic_mult', mult: 1.5, days: 7 }, description: '旺季流量' },
      ],
    },
    {
      id: 'conservative',
      text: '保守观望',
      successRate: 1,
      effects: [],
    },
  ],
  triggerWhen: (state) => {
    const progress = getStoryProgress(state);
    return isGoalReached(state) || (progress >= 0.92 && progress < 0.95);
  },
  cooldownDays: 999,
};

/** 主线必看节点：终局回顾（end_echo）必须等这一幕全部走完才播放 */
const CORE_ARC_NODE_IDS = [
  'act1_first_crisis',
  'act2_fork',
  'act3_choice',
  'act3_last_order',
  'act3_season',
] as const;

function coreArcCompleted(state: GameState): boolean {
  const log = state.storyLog ?? [];
  return CORE_ARC_NODE_IDS.every((id) => log.some((entry) => entry.nodeId === id));
}

export const end_echo: StoryNodeDef = {
  id: 'end_echo',
  act: 4,
  title: '经营回顾',
  description: '这一年结束了。让我们回顾你的旅程。',
  choices: [
    {
      id: 'view',
      text: '查看回顾',
      successRate: 1,
      effects: [{ type: 'flag', id: 'reviewed', value: true, description: '已回顾' }],
    },
  ],
  triggerWhen: (state) => {
    const progress = getStoryProgress(state);
    return (isGoalReached(state) || progress >= 1) && coreArcCompleted(state);
  },
  cooldownDays: 999,
};

export const end_newgame_plus: StoryNodeDef = {
  id: 'end_newgame_plus',
  act: 4,
  title: '终局结算',
  description: '这一局经营告一段落：你走完了自己的路线。查看终局报告，或按当前身份/难度/地区直接再来一局。',
  choices: [
    {
      id: 'continue',
      text: '完成结算',
      successRate: 1,
      effects: [{ type: 'flag', id: 'endgame_complete', value: true, description: '完成终局回顾' }],
    },
    {
      id: 'restart',
      text: '按当前配置重新开始',
      successRate: 1,
      effects: [{ type: 'flag', id: 'endgame_complete', value: true, description: '完成终局回顾' }],
    },
  ],
  triggerWhen: (state) => (state.storyFlags?.['reviewed'] ?? false),
  cooldownDays: 999,
};

// ============================================================
// 节点池导出
// ============================================================

export const ALL_STORY_NODES: StoryNodeDef[] = [
  // 开场
  open_entrepreneur,
  open_veteran,
  open_student,
  // 幕分叉
  act1_first_crisis,
  act2_fork,
  act3_choice,
  // 关系线
  sup_short_ship,
  sup_exclusive,
  plat_policy,
  plat_audit,
  buy_defect,
  buy_fans,
  riv_pricewar,
  riv_poach,
  inner_pressure,
  inner_support,
  // 收束
  act3_last_order,
  act3_season,
  end_echo,
  end_newgame_plus,
];

/** 将 StoryNodeDef 转换为 GameEvent（复用现有事件系统） */
export function toGameEvent(node: StoryNodeDef): GameEvent {
  return {
    id: node.id,
    title: node.title,
    description: node.description,
    type: 'neutral',
    triggerCondition: {
      probability: 1,
      minDay: node.act === 1 ? 1 : undefined,
    },
    choices: node.choices.map((c) => ({
      id: c.id,
      text: c.text,
      successRate: c.successRate,
      successEffects: c.effects,
      failEffects: c.failEffects ?? [],
    })),
    cooldownDays: node.cooldownDays,
    chainId: 'STORY',
  };
}

/** 获取按关系信任值分档的变体文本 */
export function getVariantText(node: StoryNodeDef, state: GameState, target: RelationId): string | null {
  const variants = node.variants?.[target];
  if (!variants) return null;

  const trust = state.relations?.[target]?.trust ?? 0;
  if (trust > 30) return variants.high;
  if (trust < -30) return variants.low;
  return variants.neutral;
}
