// ============================================================
// 存档系统
// ------------------------------------------------------------
// 版本策略：读档时先跑 migrate()，把老存档缺失的字段补齐再交给游戏；
// 不能只 warn 一句就放行（旧实现会让缺字段的档在运行时到处炸）。
// ============================================================
import type { GameState, MetricHistory, SaveData, RelationId, RelationState } from '../types';
import { INITIAL_PLAYER_STATE } from '../types';
import { get as idbGet, set as idbSet, del as idbDel, keys as idbKeys } from 'idb-keyval';
import { createInitialAchievements } from './AchievementSystem';
import { createInitialMetricsHistory } from './MetricsSystem';
import { createInitialTax } from './TaxSystem';
import { getGoalForConfig } from '../data/goals';
import { getProduct } from '../data/products';
import { getTaxRule } from '../data/taxRules';
import { isValidSellingPrice } from '../engine/formulas';
import { suggestProfitableSellingPrice } from './UnitEconomics';
import { track } from '../../utils/telemetry';

const SAVE_PREFIX = 'tokshop-save-slot-';
export const CURRENT_VERSION = '2.2.0';

let persistPromise: Promise<boolean> | null = null;

/**
 * 申请浏览器持久化存储，降低自动存档被浏览器回收的概率。
 * 不支持的环境（测试 / 老浏览器 / 隐私模式）静默返回 false。
 */
export function requestPersistentStorage(): Promise<boolean> {
  if (!persistPromise) {
    persistPromise = (async () => {
      try {
        if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
        if (await navigator.storage.persisted?.()) return true;
        return await navigator.storage.persist();
      } catch {
        return false;
      }
    })();
  }
  return persistPromise;
}

export interface ImportSaveResult {
  ok: boolean;
  message: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * 导出槽位存档为 JSON 文本（带当前版本与迁移后的状态），用于本机备份。
 * 返回 null 表示槽位不存在或读取失败。
 */
export async function exportSaveText(slot: number): Promise<string | null> {
  const data = await SaveSystem.load(slot);
  if (!data) return null;
  track('save_export', data.state.player?.day ?? 0, { slot });
  return JSON.stringify(data, null, 2);
}

/**
 * 从 JSON 文本导入存档到指定槽位。
 * 兼容两种格式：完整 SaveData（{version,state,...}）或直接导出的 GameState。
 * 导入前会走 migrateState，老版本备份也能补字段。
 */
export async function importSaveText(slot: number, text: string, slotName?: string): Promise<ImportSaveResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, message: '导入失败：文件不是有效的 JSON' };
  }
  if (!isObject(parsed)) {
    return { ok: false, message: '导入失败：文件内容不是存档对象' };
  }

  const wrappedState = isObject(parsed.state) ? parsed.state : null;
  const rawState = wrappedState ?? parsed;
  const player = rawState.player;
  const hasCoreState =
    isObject(player) &&
    typeof player.day === 'number' &&
    Array.isArray(rawState.inventory) &&
    Array.isArray(rawState.orders);
  if (!hasCoreState) {
    return { ok: false, message: '导入失败：不是 TokShop 存档文件（缺少 player / inventory / orders）' };
  }

  try {
    const migrated = migrateState(rawState as unknown as GameState);
    const name = slotName?.trim()
      || (typeof parsed.slotName === 'string' && parsed.slotName.trim())
      || `导入存档 ${slot}`;
    const ok = await SaveSystem.save(slot, migrated, name);
    if (ok) track('save_import', migrated.player.day, { slot });
    return ok
      ? { ok: true, message: `已导入到槽位 ${slot}（Day ${migrated.player.day}）` }
      : { ok: false, message: '导入失败：无法写入本机存档' };
  } catch (err) {
    console.error('Import failed:', err);
    return { ok: false, message: '导入失败：存档数据损坏或版本不兼容' };
  }
}

/** 创建初始关系状态（5 方，信任值 0，无标签） */
function createInitialRelations(): Record<RelationId, RelationState> {
  return {
    supplier: { trust: 0, tags: [] },
    platform: { trust: 0, tags: [] },
    buyers: { trust: 0, tags: [] },
    rivals: { trust: 0, tags: [] },
    inner: { trust: 0, tags: [] },
  };
}

/** 把五个指标序列对齐到同一长度（缺失的前段补 0 占位、多余的前段截断），并补齐日期轴 */
function normalizeMetricsHistory(raw: MetricHistory | undefined, day: number): MetricHistory {
  const base = raw ?? createInitialMetricsHistory();
  const revenue = Array.isArray(base.revenue) ? base.revenue : [];
  const length = revenue.length;
  const fit = (values: number[] | undefined): number[] => {
    const arr = Array.isArray(values) ? values : [];
    if (arr.length === length) return arr;
    if (arr.length > length) return arr.slice(-length);
    return [...Array(length - arr.length).fill(0), ...arr];
  };
  const days = Array.isArray(base.days) && base.days.length === length
    ? base.days
    : revenue.map((_, index) => day - length + index + 1);
  return {
    days,
    netWorth: fit(base.netWorth),
    revenue,
    expense: fit(base.expense),
    orders: fit(base.orders),
  };
}

/** 把任意历史版本的存档补齐成当前 GameState（缺什么补什么，绝不覆盖已有值） */
export function migrateState(raw: GameState): GameState {
  const playerState = { ...INITIAL_PLAYER_STATE, ...raw.player };
  // 老存档没有“本等级进度基线”：把基线设为当前累计值，升级需重新在本等级内赚够营收/订单，
  // 避免读入旧档后立刻连升五级。
  if (raw.player?.levelStartRevenue === undefined) {
    playerState.levelStartRevenue = playerState.totalRevenue ?? 0;
  }
  if (raw.player?.levelStartOrders === undefined) {
    playerState.levelStartOrders = playerState.totalOrdersCompleted ?? 0;
  }
  const tax = { ...createInitialTax(), ...raw.tax };
  if (raw.tax?.lastPenaltyDay === undefined) {
    const cycle = getTaxRule(playerState.currentRegion).filingCycleDays;
    // 存档里的 day 是"当天结算完成后的天数"，所以结算日当天写入的档也带着结算后的 day，
    // 直接用 floor 推断周期数不会把边界日误判为"未计收"。
    const elapsedCycles = Math.max(0, Math.floor((playerState.day - tax.lastFilingDay) / cycle));
    tax.lastPenaltyDay = (raw.tax?.latePenalty ?? 0) > 0
      ? tax.lastFilingDay + elapsedCycles * cycle
      : tax.lastFilingDay;
  }
  const metricsHistory = normalizeMetricsHistory(raw.metricsHistory, playerState.day);
  const state: GameState = {
    ...raw,
    player: playerState,
    inventory: (raw.inventory ?? []).map((i) => {
      const migrated = { ...i, isListed: i.isListed ?? true };
      const product = getProduct(migrated.productId);
      if (product) {
        const missingPrice = migrated.sellingPrice === undefined && migrated.isListed;
        const invalidPrice = migrated.sellingPrice !== undefined
          && !isValidSellingPrice(product, playerState.currentRegion, migrated.sellingPrice);
        if (missingPrice || invalidPrice) {
          migrated.sellingPrice = suggestProfitableSellingPrice(
            product,
            playerState.currentRegion,
            playerState.healthScore,
          ).price;
        }
      }
      return migrated;
    }),
    orders: (raw.orders ?? []).map((o) => ({ ...o, taxAmount: o.taxAmount ?? 0, createdAt: o.createdAt ?? 0 })),
    notifications: raw.notifications ?? [],
    certificates: raw.certificates ?? [],
    competitors: raw.competitors ?? [],
    employees: raw.employees ?? [],
    campaigns: raw.campaigns ?? [],
    promotions: raw.promotions ?? [],
    marketInsights: raw.marketInsights ?? [],
    insightBuffs: raw.insightBuffs ?? [],
    loans: raw.loans ?? [],
    reviews: raw.reviews ?? [],
    tax,
    eventCooldowns: raw.eventCooldowns ?? {},
    achievements: raw.achievements?.length ? raw.achievements : createInitialAchievements(),
    metricsHistory,
    // 账本类字段是 2.1.0 新增：老档没有历史流水，从 0 起算（后续变动照常记账）
    cashLedger: Array.isArray(raw.cashLedger) ? raw.cashLedger : [],
    cashTotal: typeof raw.cashTotal === 'number' ? raw.cashTotal : 0,
    goal: raw.goal ?? (raw.difficultyId ? getGoalForConfig(raw.difficultyId, raw.player?.currentRegion) : undefined),
    runId: typeof raw.runId === 'string' ? raw.runId : undefined,
    netWorthHistory: raw.netWorthHistory ?? [],
    onboardingRewardClaimed: raw.onboardingRewardClaimed ?? false,
    lastInventoryWarning: raw.lastInventoryWarning ?? 0,
    competitionPressure: raw.competitionPressure ?? 1,
    hotCategories: raw.hotCategories ?? [],
    season: raw.season ?? 0,
    workflowFlags: {
      platform_selected: true,
      sourcing_done: (raw.inventory ?? []).some((i) => i.quantity > 0 || i.inboundQuantity > 0),
      pricing_reviewed: (raw.inventory ?? []).some((i) => (i.isListed ?? false) && (i.sellingPrice ?? 0) > 0),
      listing_created: (raw.inventory ?? []).some((i) => i.isListed ?? false),
      report_reviewed: raw.storyFlags?.end_report_viewed === true,
      ...(raw.workflowFlags ?? {}),
    },
    // 故事线字段（2.2.0 新增）
    storyFlags: raw.storyFlags ?? {},
    storyLog: raw.storyLog ?? [],
    relations: raw.relations ?? createInitialRelations(),
    relationProgress: raw.relationProgress ?? {},
    pact: raw.pact,
    activeRules: raw.activeRules ?? [],
    upcoming: raw.upcoming,
  };
  return state;
}

export const SaveSystem = {
  /** 保存游戏 */
  async save(slot: number, state: GameState, slotName?: string): Promise<boolean> {
    try {
      void requestPersistentStorage();
      const data: SaveData = {
        version: CURRENT_VERSION,
        timestamp: Date.now(),
        slotName: slotName || `存档 ${slot}`,
        state,
      };
      await idbSet(`${SAVE_PREFIX}${slot}`, data);
      return true;
    } catch (err) {
      console.error('Save failed:', err);
      return false;
    }
  },

  /** 读取存档（自动迁移到当前版本） */
  async load(slot: number): Promise<SaveData | null> {
    try {
      const data = await idbGet(`${SAVE_PREFIX}${slot}`);
      if (!data) return null;

      if (data.version !== CURRENT_VERSION) {
        console.warn(`Save version ${data.version} → ${CURRENT_VERSION}, migrating`);
      }
      return { ...data, version: CURRENT_VERSION, state: migrateState(data.state) };
    } catch (err) {
      console.error('Load failed:', err);
      return null;
    }
  },

  /** 删除存档 */
  async delete(slot: number): Promise<boolean> {
    try {
      await idbDel(`${SAVE_PREFIX}${slot}`);
      return true;
    } catch (err) {
      console.error('Delete save failed:', err);
      return false;
    }
  },

  /** 获取所有存档信息 */
  async listSaves(): Promise<{ slot: number; slotName: string; timestamp: number; day: number }[]> {
    if (typeof indexedDB === 'undefined') return [];
    try {
      const allKeys = await idbKeys();
      const saveKeys = allKeys.filter((k) => String(k).startsWith(SAVE_PREFIX));
      const saves: { slot: number; slotName: string; timestamp: number; day: number }[] = [];

      for (const key of saveKeys) {
        const data: SaveData | undefined = await idbGet(key);
        if (data) {
          const slot = parseInt(String(key).replace(SAVE_PREFIX, ''), 10);
          saves.push({
            slot,
            slotName: data.slotName || `存档 ${slot}`,
            timestamp: data.timestamp,
            day: data.state?.player?.day || 1,
          });
        }
      }

      return saves.sort((a, b) => b.timestamp - a.timestamp);
    } catch (err) {
      console.error('List saves failed:', err);
      return [];
    }
  },

  /** 自动保存（每日结算后）；无 IndexedDB 的环境（测试/SSR）直接跳过 */
  async autoSave(state: GameState): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    await SaveSystem.save(0, state, '自动存档');
  },
};
