/**
 * 功能等级门槛的唯一出处。
 *
 * gameStore 的动作校验和底部导航的解锁状态都读这里。两边各写一份字面量时，
 * 导航就会出现"按钮亮了、点进去却因等级不够用不了"（Round 11 §6.6），
 * 反过来也会出现"功能已经能用、导航还锁着"。
 */
export const FEATURE_LEVEL = {
  /** 海外仓采购 */
  overseasWarehouse: 5,
  /** 达人带货合作 */
  affiliate: 2,
  /** 商品促销 */
  promotion: 2,
  /** 广告投放 */
  campaign: 3,
  /** 市场调研 */
  research: 3,
  /** 雇佣员工 */
  hire: 4,
} as const;

export const FEATURE_LEVEL_SHORT: Record<keyof typeof FEATURE_LEVEL, string> = {
  overseasWarehouse: '海外仓采购',
  affiliate: '达人带货',
  promotion: '商品促销',
  campaign: '广告投放',
  research: '市场调研',
  hire: '雇佣员工',
};

/** 升到该等级时解锁的功能名（给升级反馈用；没有则返回空数组） */
export function unlocksAtLevel(level: number): string[] {
  return (Object.keys(FEATURE_LEVEL) as Array<keyof typeof FEATURE_LEVEL>)
    .filter((key) => FEATURE_LEVEL[key] === level)
    .map((key) => FEATURE_LEVEL_SHORT[key]);
}

/**
 * 面板级门槛登记在 `BottomNav` 的导航项上（员工/研究/营销），
 * 那里同时负责"需 Lv.N"的展示口径；此处只保留动作级常量，避免两处清单再次分叉。
 */
export function levelRequiredMessage(required: number, extra = ''): string {
  return `店铺等级不足（需要 Lv.${required}）${extra}`;
}
