import { describe, expect, it } from 'vitest';
import { createInitialCompetitors, COMPETITOR_NAMES } from './CompetitionSystem';
import type { RegionId } from '../types';

// 避免把真实平台/品牌写进虚构竞品名，降低商标与商店审核风险。
const REAL_BRAND_PATTERN =
  /亚马逊|Amazon|Shopee|Lazada|Temu|TikTok|速卖通|AliExpress|eBay|Wish|SHEIN|Temu|Tmall|淘宝|京东|拼多多/i;

describe('竞品品牌安全', () => {
  it('所有竞品名都不包含真实平台/品牌', () => {
    for (const name of COMPETITOR_NAMES) {
      expect(name).not.toMatch(REAL_BRAND_PATTERN);
    }
  });

  it('三个区域生成的竞品名都不含真实品牌', () => {
    for (const region of ['SEA', 'UK', 'US'] as RegionId[]) {
      const names = createInitialCompetitors(region).map((c) => c.name);
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) expect(name).not.toMatch(REAL_BRAND_PATTERN);
    }
  });
});
