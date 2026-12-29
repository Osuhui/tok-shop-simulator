// ============================================================
// 身份规则：把 IdentityConfig 里的真实差异翻译成玩家能读懂的一条核心规则
// ------------------------------------------------------------
// 规则文案全部从竞品配置（启动金/贷款/自有证件/折扣/达人加成）派生，
// 避免 UI 写死一套说明、数值改动后对不上。
// ============================================================
import type { IdentityId } from '../types';
import { IDENTITIES } from './identities';
import { CERT_DEFINITION_MAP } from './certificates';

export interface IdentityRule {
  title: string;
  tagline: string;
  /** 当前身份真实生效的核心规则（从配置派生） */
  rule: string;
  watchout: string;
}

const RULE_META: Record<IdentityId, Omit<IdentityRule, 'rule'>> = {
  entrepreneur: {
    title: '背水一战',
    tagline: '用一笔 90 天到期的启动贷款，先把店开起来。',
    watchout: 'Day 90 要还的本息不会等你，先让回款跑在还款日之前。',
  },
  veteran: {
    title: '供应链老手',
    tagline: '采购价天生打 9 折，起步就在成本线上领先。',
    watchout: '便宜进货不等于能卖出去，别忘了先补齐经营资质。',
  },
  student: {
    title: '校园人脉',
    tagline: '达人更愿意和你合作，用内容撬动第一批订单。',
    watchout: '启动金只有 $3,500，先小批量试单，别一次把库存压满。',
  },
};

const money = (value: number) => `$${value.toLocaleString('en-US')}`;

export function getIdentityRule(identityId: IdentityId): IdentityRule {
  const identity = IDENTITIES[identityId];
  const meta = RULE_META[identityId];
  const facts: string[] = [];

  if (identity.loan) {
    facts.push(
      `自有启动金 ${money(identity.startGold)} + 启动贷款 ${money(identity.loan.amount)}（Day ${identity.loan.dueInDays} 应还 ${money(identity.loan.repay)}）`,
    );
  } else {
    facts.push(`启动金 ${money(identity.startGold)}`);
  }
  facts.push(`Lv.${identity.startShopLevel} 起步`);

  if (identity.preownedCerts.length > 0) {
    const certNames = identity.preownedCerts.map((id) => CERT_DEFINITION_MAP[id]?.name ?? id);
    facts.push(`自带${certNames.join('、')}`);
  } else {
    facts.push('无自带证件');
  }
  if (identity.purchaseDiscount !== undefined) {
    facts.push(`采购成本 ×${identity.purchaseDiscount}`);
  }
  if (identity.influencerWillingnessBonus !== undefined) {
    facts.push(`达人合作意愿 +${Math.round(identity.influencerWillingnessBonus * 100)}%`);
  }

  return { ...meta, rule: facts.join('；') };
}
