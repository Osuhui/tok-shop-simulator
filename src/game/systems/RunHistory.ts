// ============================================================
// 通关闭环：最佳纪录 + 重玩词条（跨局，只写 localStorage，不进存档、不改数值）
// ------------------------------------------------------------
// - 每局结束（胜利或失败）把「本局成绩」与「同配置最佳」比较；
// - 最佳按 identityId × difficultyId × region 分组，越细越公平；
// - 重玩词条是对自己提的要求（不降难度、不改数值），只作为下一局的目标提示；
// - 所有读写都容忍损坏/不可用存储：回放与重玩只是奖励，不阻塞结算。
// ============================================================
import type { DifficultyId, GameState, IdentityId, RegionId } from '../types';
import { IDENTITIES } from '../data/identities';
import { REGIONS } from '../data/regions';
import { getGoalForConfig } from '../data/goals';
import { buildEndReport } from './EndReport';
import { computeNetWorth } from '../engine/valuation';

export const BEST_RECORDS_KEY = 'tokshop.best-records.v1';

export type BestStorage = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(storage?: BestStorage): BestStorage | undefined {
  if (storage) return storage;
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export type RunEndReason = 'victory' | 'bankrupt' | 'healthZero' | 'deadline';

export interface RunRecord {
  /** 本局配置键：identityId|difficultyId|regionId */
  configKey: string;
  identityId: IdentityId;
  difficultyId: DifficultyId;
  regionId: RegionId;
  identityName: string;
  difficultyName: string;
  regionName: string;
  goalLabel: string;
  outcome: 'victory' | 'failure';
  endReason: RunEndReason;
  grade: string;
  day: number;
  goalDay: number;
  netWorth: number;
  targetNetWorth: number;
  shopLevel: number;
  targetShopLevel: number;
  totalRevenue: number;
  /** 本局通关时未达成 S 级 */
  notPerfect: boolean;
  /** 本局通关时剩余天数比例（0–1），越大越早 */
  finishEfficiency: number;
  /** 本局 ID（旧存档可能没有；用于同一局重复进入结算页时幂等去重） */
  runId?: string;
  /** 成绩去重用的唯一时间戳 */
  finishedAt: number;
}

export interface ReplayModifier {
  id: string;
  label: string;
  description: string;
  available: boolean;
  reason?: string;
}

export interface RunCloseResult {
  /** 本局配置键：identityId|difficultyId|regionId */
  configKey: string;
  /** 本局记录（仅胜利时写入最佳） */
  current: RunRecord;
  /** 是否刷新了同配置最佳 */
  isNewBest: boolean;
  /** 之前的最佳（如果有） */
  previousBest: RunRecord | null;
  /** 首次完成该配置 */
  firstClear: boolean;
  /** 同一局重复进入结算页（已记过成绩） */
  sameRun: boolean;
  /** 可选重玩词条 */
  modifiers: ReplayModifier[];
  /** 一句话结论 */
  headline: string;
}

const DIFFICULTY_NAMES: Record<DifficultyId, string> = {
  easy: '轻松',
  normal: '标准',
  hard: '硬核',
};

export function configKeyOf(identityId: IdentityId, difficultyId: DifficultyId, regionId: RegionId): string {
  return `${identityId}|${difficultyId}|${regionId}`;
}

/** 同一配置下，谁打得更好：先等级、再净资产、再天数更短 */
export function isBetterRecord(candidate: RunRecord, incumbent: RunRecord | null): boolean {
  if (!incumbent) return true;
  if (candidate.shopLevel !== incumbent.shopLevel) return candidate.shopLevel > incumbent.shopLevel;
  if (Math.abs(candidate.netWorth - incumbent.netWorth) > 0.01) return candidate.netWorth > incumbent.netWorth;
  return candidate.day < incumbent.day;
}

function parseRecords(raw: string | null): Record<string, RunRecord> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, RunRecord> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const rec = value as Partial<RunRecord>;
      if (
        typeof rec.configKey === 'string' &&
        typeof rec.netWorth === 'number' &&
        typeof rec.shopLevel === 'number' &&
        typeof rec.day === 'number' &&
        typeof rec.grade === 'string'
      ) {
        result[key] = rec as RunRecord;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function loadBestRecords(storage?: BestStorage): Record<string, RunRecord> {
  const store = safeStorage(storage);
  if (!store) return {};
  try {
    return parseRecords(store.getItem(BEST_RECORDS_KEY));
  } catch {
    return {};
  }
}

export function getBestRecord(
  identityId: IdentityId,
  difficultyId: DifficultyId,
  regionId: RegionId,
  storage?: BestStorage,
): RunRecord | null {
  const records = loadBestRecords(storage);
  return records[configKeyOf(identityId, difficultyId, regionId)] ?? null;
}

function writeRecords(records: Record<string, RunRecord>, storage?: BestStorage): void {
  try {
    safeStorage(storage)?.setItem(BEST_RECORDS_KEY, JSON.stringify(records));
  } catch {
    /* 存储不可用时只失去跨局纪录，不阻塞结算 */
  }
}

/** 结算时调用：只接受终局结果（victory / bankrupt / healthZero / deadline） */
export function evaluateRunClose(
  state: GameState,
  now = Date.now(),
  storage?: BestStorage,
): RunCloseResult | null {
  const reason = state.endReason;
  if (reason !== 'victory' && reason !== 'bankrupt' && reason !== 'healthZero' && reason !== 'deadline') {
    return null;
  }
  const identityId = (state.identityId ?? 'entrepreneur') as IdentityId;
  const difficultyId = (state.difficultyId ?? 'normal') as DifficultyId;
  const regionId = state.player.currentRegion;
  const goal = state.goal ?? getGoalForConfig(difficultyId, regionId);
  const report = buildEndReport(state, reason);
  const netWorth = Math.round(computeNetWorth(state) * 100) / 100;
  const key = configKeyOf(identityId, difficultyId, regionId);
  const records = loadBestRecords(storage);
  const previousBest = records[key] ?? null;
  const runId = typeof state.runId === 'string' ? state.runId : undefined;
  const sameRun = Boolean(runId && previousBest?.runId === runId);
  const current: RunRecord = {
    configKey: key,
    identityId,
    difficultyId,
    regionId,
    identityName: IDENTITIES[identityId]?.name ?? identityId,
    difficultyName: DIFFICULTY_NAMES[difficultyId] ?? difficultyId,
    regionName: REGIONS[regionId]?.nameCN ?? regionId,
    goalLabel: goal.label,
    outcome: reason === 'victory' ? 'victory' : 'failure',
    endReason: reason,
    grade: report.grade ?? '',
    day: state.player.day,
    goalDay: goal.day,
    netWorth,
    targetNetWorth: goal.netWorth,
    shopLevel: state.player.shopLevel,
    targetShopLevel: goal.shopLevel,
    totalRevenue: state.player.totalRevenue,
    notPerfect: report.grade !== 'S',
    finishEfficiency: goal.day > 0 ? Math.max(0, Math.min(1, (goal.day - state.player.day) / goal.day)) : 0,
    ...(runId ? { runId } : {}),
    finishedAt: now,
  };

  const victory = reason === 'victory';
  const isNewBest = victory && !sameRun && isBetterRecord(current, previousBest);
  if (isNewBest) {
    records[key] = current;
    writeRecords(records, storage);
  }

  const previousVictoryBest = previousBest?.outcome === 'victory' ? previousBest : null;
  const comparablePrevious = sameRun ? null : previousVictoryBest;
  const bestAfterRun = isNewBest ? current : comparablePrevious;
  const modifiers = buildReplayModifiers(current, victory ? bestAfterRun : null);
  return {
    configKey: key,
    current,
    isNewBest,
    previousBest: comparablePrevious,
    firstClear: victory && !previousVictoryBest,
    sameRun,
    modifiers,
    headline: sameRun
      ? '本局成绩已记入最佳纪录'
      : victory
        ? isNewBest
          ? previousVictoryBest
            ? '🏅 刷新了这套配置的最佳纪录'
            : '🏅 首次通关这套配置，已记录最佳成绩'
          : '通关成功；这套配置的最佳纪录还没被打破'
        : '这一局没有通关：先看看下面的重玩词条',
  };
}

/** 重玩词条：只根据本局结果给出，不改任何数值 */
export function buildReplayModifiers(record: RunRecord, previousBest: RunRecord | null): ReplayModifier[] {
  const victory = record.outcome === 'victory';
  const best = previousBest && victory ? previousBest : record;
  const mods: ReplayModifier[] = [];

  if (victory) {
    mods.push({
      id: 'restart_same',
      label: '原配置重开',
      description: '用同样的身份、难度、地区再开一局，检验这局的判断是否可复制。',
      available: true,
    });
  } else {
    mods.push({
      id: 'same_config_retry',
      label: '同一配置再来一次',
      description: '失败不等于配置不行：先按归因报告改一个最大的问题，再开一局。',
      available: true,
    });
  }

  mods.push({
    id: 'switch_config',
    label: '换一套配置',
    description: '换一个地区或身份，把本局学到的选品、定价、合规方法用到新市场。',
    available: true,
  });

  if (victory) {
    if (best.notPerfect) {
      mods.push({
        id: 'pursue_s',
        label: '冲刺 S 级',
        description: `上次是 ${best.grade} 级；这次把净资产做到目标 $${Math.round(best.targetNetWorth * 1.15).toLocaleString()} 以上并保持 Lv.${best.targetShopLevel}，争取 S 级。`,
        available: true,
      });
    } else {
      mods.push({
        id: 'pursue_s',
        label: '冲刺 S 级',
        description: '已拿到 S 级：保持住 115% 目标净资产与等级，再挑战更早通关。',
        available: false,
        reason: '这套配置已经拿到 S 级。',
      });
    }
    if (best.finishEfficiency < 0.5) {
      mods.push({
        id: 'faster_finish',
        label: '更早通关',
        description: `上次在第 ${best.day} 天通关（期限第 ${best.goalDay} 天）；这次争取把通关日再提前。`,
        available: true,
      });
    } else {
      mods.push({
        id: 'faster_finish',
        label: '更早通关',
        description: '已经在前半程内通关，可以换配置或挑战更高难度。',
        available: false,
        reason: '这套配置的通关速度已经很快。',
      });
    }
  }

  return mods;
}

/** 所有已记录配置的最佳成绩（按配置字母序，便于测试与 UI 展示） */
export function listBestRecords(storage?: BestStorage): RunRecord[] {
  return Object.values(loadBestRecords(storage)).sort((a, b) => a.configKey.localeCompare(b.configKey));
}
