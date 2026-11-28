// ============================================================
// 本地埋点（P0-1 / P1-5 验收用）
// ------------------------------------------------------------
// 方案明确要求"埋点本地即可，不上第三方"（Improvement_Plan_v2 §10）。
// 事件只落在 localStorage，按上限滚动覆盖；失败一律静默（埋点不该影响游戏）。
// 读取：readTelemetry()；导出：exportTelemetryJson()（方便贴在反馈里）。
// ============================================================

export type TelemetryName =
  | 'flow_map_open'
  | 'flow_step_view'
  | 'unit_econ_open'
  | 'unit_econ_price_change'
  | 'end_report_view'
  | 'quiz_answer';

export interface TelemetryEvent {
  name: TelemetryName;
  /** 事件发生时的游戏天数（没有对局上下文时为 0） */
  day: number;
  /** 毫秒时间戳 */
  at: number;
  props?: Record<string, string | number | boolean>;
}

const STORAGE_KEY = 'tokshop.telemetry';
const MAX_EVENTS = 400;

function storageAvailable(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

/** 记录一条本地事件 */
export function track(name: TelemetryName, day = 0, props?: Record<string, string | number | boolean>): void {
  if (!storageAvailable()) return;
  try {
    const events = readTelemetry();
    events.push({ name, day, at: Date.now(), props });
    // 只保留最近的 MAX_EVENTS 条，避免把 localStorage 写爆
    const trimmed = events.slice(-MAX_EVENTS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // 埋点失败不影响游戏
  }
}

/** 读取全部本地事件（解析失败返回空数组） */
export function readTelemetry(): TelemetryEvent[] {
  if (!storageAvailable()) return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is TelemetryEvent =>
        typeof e === 'object' && e !== null && typeof (e as TelemetryEvent).name === 'string',
    );
  } catch {
    return [];
  }
}

/** 清空本地事件 */
export function clearTelemetry(): void {
  if (!storageAvailable()) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** 统计某个事件的次数（验收口径直接用） */
export function countTelemetry(name: TelemetryName): number {
  return readTelemetry().filter((e) => e.name === name).length;
}

/** 导出为 JSON 字符串（供"我的开店清单"或反馈附件使用） */
export function exportTelemetryJson(): string {
  return JSON.stringify(readTelemetry(), null, 2);
}
