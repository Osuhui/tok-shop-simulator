// ============================================================
// UI 状态 Store
// ============================================================
import { create } from 'zustand';

interface UIState {
  /** 是否显示通知面板 */
  showNotifications: boolean;
  /** 是否显示设置面板 */
  showSettings: boolean;
  /** 3D场景是否加载完成 */
  sceneLoaded: boolean;
  /** Toast消息队列 */
  toasts: Toast[];
  /** 首次进入新手引导是否已看过（本机 localStorage 持久化，跨存档只弹一次） */
  onboardingSeen: boolean;
  /** 首启"这是沙盘，不是报价单"声明是否已看过（只弹一次，可跳过） */
  sandboxDisclaimerSeen: boolean;
  /** 首启是否已经自动打开过流程地图（只自动打开一次，之后从看板/导航进） */
  flowIntroSeen: boolean;
  /** 已看过序章的 runId（每个新开局各看一次视觉小说序章） */
  prologueRunId: string | null;
  /** 已确认「第一章完成」庆祝卡的 runId（确认后看板恢复主线卡） */
  tutorialDoneAckRunId: string | null;
  /** 已看过的幕间小剧场（`${runId}:${interludeId}`，每个新开局各看一次） */
  interludesSeen: string[];

  // Actions
  toggleNotifications: () => void;
  toggleSettings: () => void;
  setSceneLoaded: (loaded: boolean) => void;
  addToast: (message: string, type: Toast['type']) => void;
  removeToast: (id: string) => void;
  setOnboardingSeen: () => void;
  setSandboxDisclaimerSeen: () => void;
  setFlowIntroSeen: () => void;
  setPrologueRunId: (runId: string) => void;
  setTutorialDoneAckRunId: (runId: string) => void;
  markInterludeSeen: (key: string) => void;
}

function readInterludesSeen(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem('tokshop.interludesSeen.v1');
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export interface Toast {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'danger';
}

export const useUIStore = create<UIState>((set) => ({
  showNotifications: false,
  showSettings: false,
  sceneLoaded: false,
  toasts: [],
  onboardingSeen: typeof localStorage !== 'undefined' && localStorage.getItem('tokshop.onboardingSeen') === '1',
  sandboxDisclaimerSeen:
    typeof localStorage !== 'undefined' && localStorage.getItem('tokshop.sandboxDisclaimerSeen') === '1',
  flowIntroSeen: typeof localStorage !== 'undefined' && localStorage.getItem('tokshop.flowIntroSeen') === '1',
  prologueRunId: typeof localStorage !== 'undefined' ? localStorage.getItem('tokshop.prologueRunId.v1') : null,
  tutorialDoneAckRunId:
    typeof localStorage !== 'undefined' ? localStorage.getItem('tokshop.tutorialDoneAckRunId.v1') : null,
  interludesSeen: readInterludesSeen(),

  toggleNotifications: () => set(s => ({ showNotifications: !s.showNotifications })),
  toggleSettings: () => set(s => ({ showSettings: !s.showSettings })),
  setSceneLoaded: (loaded: boolean) => set({ sceneLoaded: loaded }),

  addToast: (message: string, type: Toast['type']) => {
    const toast: Toast = {
      id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      message,
      type,
    };
    set(s => ({ toasts: [...s.toasts, toast] }));
    // 自动消失
    setTimeout(() => {
      set(s => ({ toasts: s.toasts.filter(t => t.id !== toast.id) }));
    }, 3000);
  },

  removeToast: (id: string) => {
    set(s => ({ toasts: s.toasts.filter(t => t.id !== id) }));
  },

  setOnboardingSeen: () => {
    try { localStorage.setItem('tokshop.onboardingSeen', '1'); } catch { /* ignore */ }
    set({ onboardingSeen: true });
  },

  setSandboxDisclaimerSeen: () => {
    try { localStorage.setItem('tokshop.sandboxDisclaimerSeen', '1'); } catch { /* ignore */ }
    set({ sandboxDisclaimerSeen: true });
  },

  setFlowIntroSeen: () => {
    try { localStorage.setItem('tokshop.flowIntroSeen', '1'); } catch { /* ignore */ }
    set({ flowIntroSeen: true });
  },

  setPrologueRunId: (runId: string) => {
    try { localStorage.setItem('tokshop.prologueRunId.v1', runId); } catch { /* ignore */ }
    set({ prologueRunId: runId });
  },

  setTutorialDoneAckRunId: (runId: string) => {
    try { localStorage.setItem('tokshop.tutorialDoneAckRunId.v1', runId); } catch { /* ignore */ }
    set({ tutorialDoneAckRunId: runId });
  },

  markInterludeSeen: (key: string) => {
    set((s) => {
      if (s.interludesSeen.includes(key)) return s;
      const next = [...s.interludesSeen, key];
      try { localStorage.setItem('tokshop.interludesSeen.v1', JSON.stringify(next)); } catch { /* ignore */ }
      return { interludesSeen: next };
    });
  },
}));
