// ============================================================
// 选品研究系统（Phase 2-3）
// ============================================================
import type { GameState, MarketInsight, InsightBuff, ProductCategory } from '../types';
import { seasonForDay, SEASONS } from '../data/seasonConfig';
import { addCash } from '../engine/cash';

export type ResearchType = 'trend_forecast' | 'competitor_analysis' | 'customer_preference';

export interface ResearchResult {
  success: boolean;
  message: string;
  insight?: MarketInsight;
  buff?: InsightBuff;
}

const RESEARCH_COST: Record<ResearchType, number> = {
  trend_forecast: 500,
  competitor_analysis: 800,
  customer_preference: 600,
};

const RESEARCH_COOLDOWN_DAYS = 7; // 每种研究 7 天冷却

/**
 * 执行市场研究
 */
export function conductResearch(
  state: GameState,
  researchType: ResearchType
): { state: GameState; result: ResearchResult } {
  const cost = RESEARCH_COST[researchType];

  // 检查资金
  if (state.player.gold < cost) {
    return {
      state,
      result: { success: false, message: `资金不足，需要 $${cost}` },
    };
  }

  // 检查冷却
  const lastResearch = state.marketInsights
    .filter(i => i.type === researchType)
    .sort((a, b) => b.discoveredDay - a.discoveredDay)[0];

  if (lastResearch && state.player.day - lastResearch.discoveredDay < RESEARCH_COOLDOWN_DAYS) {
    const daysLeft = RESEARCH_COOLDOWN_DAYS - (state.player.day - lastResearch.discoveredDay);
    return {
      state,
      result: { success: false, message: `研究冷却中，还需 ${daysLeft} 天` },
    };
  }

  // 扣除费用
  let nextState = addCash(state, -cost, 'marketing', { label: `市场研究：${researchType}`, day: state.player.day });

  // 生成研究结果
  const insight = generateInsight(nextState, researchType);
  const buff = generateBuff(nextState, researchType, insight.id);

  // 添加到状态
  nextState = {
    ...nextState,
    marketInsights: [...nextState.marketInsights, insight],
    insightBuffs: [...nextState.insightBuffs, buff],
  };

  return {
    state: nextState,
    result: {
      success: true,
      message: getResearchMessage(researchType, buff),
      insight,
      buff,
    },
  };
}

function generateInsight(state: GameState, type: ResearchType): MarketInsight {
  const currentSeason = seasonForDay(state.player.day);
  const nextSeasonIndex = (currentSeason.index + 1) % SEASONS.length;
  const nextSeason = SEASONS[nextSeasonIndex];

  const baseInsight = {
    id: `insight-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    discoveredDay: state.player.day,
    expiresDay: state.player.day + 30, // 洞察 30 天后过期
  };

  switch (type) {
    case 'trend_forecast':
      return {
        ...baseInsight,
        type: 'trend_forecast',
        data: {
          upcomingHotCategories: nextSeason.hotCategories,
        },
      };

    case 'competitor_analysis': {
      // 分析竞品薄弱品类（当前非热门品类）
      const allCategories: ProductCategory[] = ['electronics', 'fashion', 'beauty', 'home', 'toys', 'snacks', 'accessories', 'sports', 'pets'];
      const weakCategories = allCategories.filter(c => !currentSeason.hotCategories.includes(c));
      return {
        ...baseInsight,
        type: 'competitor_analysis',
        data: {
          competitorWeakness: weakCategories.slice(0, 3), // 返回 3 个薄弱品类
        },
      };
    }

    case 'customer_preference': {
      // 生成顾客需求强度
      const demand: Record<string, number> = {};
      currentSeason.hotCategories.forEach(cat => {
        demand[cat] = 1.2 + Math.random() * 0.3; // 热门品类需求 1.2-1.5
      });
      const allCategories: ProductCategory[] = ['electronics', 'fashion', 'beauty', 'home', 'toys', 'snacks', 'accessories', 'sports', 'pets'];
      allCategories.filter(c => !currentSeason.hotCategories.includes(c)).forEach(cat => {
        demand[cat] = 0.7 + Math.random() * 0.2; // 非热门品类需求 0.7-0.9
      });
      return {
        ...baseInsight,
        type: 'customer_preference',
        data: {
          customerDemand: demand as Record<ProductCategory, number>,
        },
      };
    }
  }
}

function generateBuff(state: GameState, type: ResearchType, sourceId: string): InsightBuff {
  const buffBase = {
    id: `buff-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    startedDay: state.player.day,
    expiresDay: state.player.day + 14, // 增益持续 14 天
    source: sourceId,
  };

  switch (type) {
    case 'trend_forecast':
      return {
        ...buffBase,
        type: 'sourcing_discount',
        value: 0.1, // 采购成本 -10%
      };

    case 'competitor_analysis':
      return {
        ...buffBase,
        type: 'traffic_boost',
        value: 0.15, // 流量 +15%
      };

    case 'customer_preference':
      return {
        ...buffBase,
        type: 'conversion_rate',
        value: 0.2, // 转化率 +20%
      };
  }
}

function getResearchMessage(type: ResearchType, buff: InsightBuff): string {
  const typeNames: Record<ResearchType, string> = {
    trend_forecast: '趋势预测',
    competitor_analysis: '竞品分析',
    customer_preference: '顾客偏好',
  };

  const buffDescriptions: Record<string, string> = {
    sourcing_discount: '采购成本 -10%',
    traffic_boost: '自然流量 +15%',
    conversion_rate: '成交转化率 +20%',
  };

  return `${typeNames[type]}完成！获得增益效果：${buffDescriptions[buff.type]}，持续 14 天`;
}

/**
 * 获取当前活跃的增益效果乘数
 */
export function getActiveBuffMults(state: GameState): {
  sourcingCostMult: number;
  trafficMult: number;
  conversionMult: number;
} {
  const activeBuffs = (state.insightBuffs ?? []).filter(
    b => state.player.day >= b.startedDay && state.player.day < b.expiresDay
  );

  let sourcingCostMult = 1;
  let trafficMult = 1;
  let conversionMult = 1;

  for (const buff of activeBuffs) {
    switch (buff.type) {
      case 'sourcing_discount':
        sourcingCostMult *= (1 - buff.value);
        break;
      case 'traffic_boost':
        trafficMult *= (1 + buff.value);
        break;
      case 'conversion_rate':
        conversionMult *= (1 + buff.value);
        break;
    }
  }

  return { sourcingCostMult, trafficMult, conversionMult };
}

/**
 * 清理过期的洞察和增益
 */
export function cleanupExpiredInsights(state: GameState): GameState {
  const currentDay = state.player.day;
  return {
    ...state,
    marketInsights: (state.marketInsights ?? []).filter(i => i.expiresDay > currentDay),
    insightBuffs: (state.insightBuffs ?? []).filter(b => b.expiresDay > currentDay),
  };
}
