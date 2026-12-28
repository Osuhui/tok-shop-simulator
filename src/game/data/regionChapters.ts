// ============================================================
// 区域章节：三个站点不是三套难度皮肤，而是三个经营课题
// - 第一章 SEA：低客单价市场 → 学会选品与定价
// - 第二章 UK ：合规与税率市场 → 学会把合规成本算进利润
// - 第三章 US ：大市场与长账期 → 学会现金流与规模
// 数值目标见 data/goals.ts getGoalForConfig（UK 保留原标定口径）
// ============================================================
import type { RegionId } from '../types';

export interface RegionChapter {
  order: number;
  /** 章节标题（用于选角页与地区卡） */
  title: string;
  /** 本章要教会玩家的一件事 */
  lesson: string;
  /** 2~3 条可执行的经营提示 */
  tips: string[];
  /** 本章结束语（终局归因页展示） */
  epilogue: string;
}

export const REGION_CHAPTERS: Record<RegionId, RegionChapter> = {
  SEA: {
    order: 1,
    title: '第一章 · 低价市场的选品与定价',
    lesson: '在客单价 $5–$15 的市场里，卖贵货不如选对便宜品、把保本价算清。',
    tips: [
      'COD 拒收率 15%，保本价必须把它摊进去',
      '尾程起步价 $2，低价品才卖得动',
      'GST 免税、无强制办证，适合先跑通第一笔回款',
    ],
    epilogue: '你在低价市场学会了第一课：先看单件赚不赚，再看单量。',
  },
  UK: {
    order: 2,
    title: '第二章 · 合规市场的利润经营',
    lesson: '客单价高了，但 VAT、退货率和合规门槛会吃掉想当然的毛利。',
    tips: [
      'VAT 20% 与合规办证是真实成本项，不是可选项',
      '客单价 $25–$55，适合做品牌与差异化',
      '退货率 10%，定价要留出退款摊销',
    ],
    epilogue: '你在合规市场学会了第二课：把税费和退货算进去，利润才是真的。',
  },
  US: {
    order: 3,
    title: '第三章 · 大市场的现金流与规模',
    lesson: '订单越多越要盯现金：平台佣金 12%、回款 10 天、还必须有海外仓。',
    tips: [
      '平台佣金 12%，毛利再被切一刀',
      '回款周期 10 天，备货会压住大笔现金',
      '海外仓是硬门槛，仓储与头程成本更重',
    ],
    epilogue: '你在规模市场学会了第三课：现金流不断，规模才是护城河。',
  },
};

export function getRegionChapter(regionId: string): RegionChapter {
  return REGION_CHAPTERS[regionId as RegionId] ?? REGION_CHAPTERS.SEA;
}
