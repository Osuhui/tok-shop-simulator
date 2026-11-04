// ============================================================
// 时间进度（与游戏主状态分离的高频更新）
// ------------------------------------------------------------
// 游戏循环每帧都会更新当天进度条。如果把它放在 gameStore 里，
// 每帧 set 都会让所有订阅 gameStore 的组件走一遍选择器比较；
// 单独放一个 store 后，只有真正需要进度条的组件（TopBar）会重渲染。
// ============================================================
import { create } from 'zustand';

interface TimeState {
  /** 当天已流逝比例 0..1 */
  dayProgress: number;
  setDayProgress: (value: number) => void;
}

export const useTimeStore = create<TimeState>((set) => ({
  dayProgress: 0,
  setDayProgress: (value: number) => set({ dayProgress: value }),
}));
