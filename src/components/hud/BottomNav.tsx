import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '../../stores/gameStore';
import { getMissingCerts, isShopOpen } from '../../game/systems/OpeningSystem';
import { deriveFlow } from '../../game/systems/FlowMap';
import type { FlowSummary } from '../../game/systems/FlowMap';
import { FEATURE_LEVEL } from '../../game/systems/featureGates';
import { audioManager } from '../../utils/audio';
import { Tooltip } from '../ui/Tooltip';
import { NAV_GLOSSARY } from '../../game/data/glossary';
import { useUIStore } from '../../stores/uiStore';

// ── 导航项 ────────────────────────────────────────────────
// 解锁口径必须与"玩家真的能用这个功能"一致，否则会出现两类互相矛盾的错误：
//   1. 按钮亮了、点进去动作被等级拒（Round 11 §6.6 的员工面板）
//   2. 流程地图让你去做某步、那一步的面板却锁着（预开业的办证/上架）
// 所以这里不再自造一套阶段阶梯，而是复用两个已有的权威来源：
//   · 流程地图进度（HUD 顶部的"下一步"横幅用的就是同一份 deriveFlow）
//   · gameStore 实际校验的等级门槛（FEATURE_LEVEL，与动作校验同源）
export interface NavItem {
  id: string;
  icon: string;
  label: string;
  panel: string;
  /** 常驻：任何阶段都直接可用 */
  core?: boolean;
  /** 跟随流程地图：该面板对应的步骤已做完或正要做时解锁 */
  fromFlow?: boolean;
  /** 硬等级门槛（与 gameStore 的动作校验同源） */
  level?: number;
  /** 开业后解锁 */
  afterOpen?: boolean;
  /** 未解锁时的说明 */
  hint: string;
}

const navItems: NavItem[] = [
  // 常驻：教学锚点 + 随时要用的经营动作
  { id: 'dashboard', icon: '📊', label: '看板', panel: 'dashboard', core: true, hint: '' },
  { id: 'flow', icon: '🧭', label: '流程', panel: 'flow', core: true, hint: '' },
  { id: 'sourcing', icon: '🛒', label: '选品', panel: 'sourcing', core: true, hint: '' },
  { id: 'logistics', icon: '📦', label: '物流', panel: 'logistics', core: true, hint: '' },
  { id: 'orders', icon: '📋', label: '订单', panel: 'orders', core: true, hint: '' },
  // 跟随流程地图的 14 步
  { id: 'shop', icon: '🏪', label: '店铺', panel: 'shop', fromFlow: true, hint: '流程第 1 步「选平台」后解锁' },
  { id: 'compliance', icon: '📜', label: '办证', panel: 'compliance', fromFlow: true, hint: '进入开业筹备流程后解锁' },
  { id: 'unitEconomics', icon: '🧮', label: '算账', panel: 'unitEconomics', fromFlow: true, hint: '流程「成本核算与定价」一步解锁' },
  { id: 'listing', icon: '📝', label: '上架', panel: 'listing', fromFlow: true, hint: '进货后解锁（先有货才谈得上架）' },
  { id: 'talent', icon: '🌟', label: '达人', panel: 'talentHub', fromFlow: true, hint: '流程「获取流量」一步解锁' },
  { id: 'tax', icon: '🧾', label: '税务', panel: 'tax', fromFlow: true, hint: '流程「清关与税务申报」一步解锁' },
  { id: 'customerInteraction', icon: '💬', label: '客服', panel: 'customerInteraction', fromFlow: true, hint: '流程「售后与评价」一步解锁' },
  { id: 'finance', icon: '💰', label: '财务', panel: 'finance', fromFlow: true, hint: '流程「资金回笼与结汇」一步解锁' },
  // 有硬等级门槛的功能：等级不够就不亮，亮了就一定用得了
  { id: 'marketing', icon: '📣', label: '营销', panel: 'marketing', level: FEATURE_LEVEL.campaign, hint: `需 Lv.${FEATURE_LEVEL.campaign}` },
  { id: 'marketResearch', icon: '🔬', label: '研究', panel: 'marketResearch', level: FEATURE_LEVEL.research, hint: `需 Lv.${FEATURE_LEVEL.research}` },
  { id: 'employees', icon: '🧑‍💼', label: '员工', panel: 'employees', level: FEATURE_LEVEL.hire, hint: `需 Lv.${FEATURE_LEVEL.hire}` },
  // 扩张期功能：开业前没有意义
  { id: 'carrier', icon: '🚚', label: '承运商', panel: 'carrier', afterOpen: true, hint: '开业后解锁' },
  { id: 'loans', icon: '💳', label: '贷款', panel: 'loans', afterOpen: true, hint: '开业后有营收流水才能借贷' },
  { id: 'achievements', icon: '🏆', label: '成就', panel: 'achievements', afterOpen: true, hint: '开业后解锁' },
  { id: 'data', icon: '📈', label: '数据', panel: 'data', afterOpen: true, hint: '开业后才有经营数据可看' },
  // 系统功能
  { id: 'save', icon: '💾', label: '存档', panel: 'save', core: true, hint: '' },
];

/** 某个面板对应的导航项（流程地图跳转前用得上，也用于测试不变量） */
export function navItemForPanel(panel: string): NavItem | undefined {
  return navItems.find(i => i.panel === panel);
}

/** 导航解锁判定所需的最小输入 */
export interface NavGateInput {
  shopLevel: number;
  shopOpened: boolean;
  /** 流程地图当前放开的面板 */
  flowPanels: Set<string>;
}

export function isNavItemAvailable(item: NavItem, input: NavGateInput): boolean {
  if (item.core) return true;
  if (item.level !== undefined) return input.shopLevel >= item.level;
  if (item.afterOpen) return input.shopOpened;
  if (item.fromFlow) return input.flowPanels.has(item.panel);
  return false;
}

/**
 * 从流程进度派生放开哪些面板：已完成的 + 正在做的这一步 + 往后多放开一步。
 * 与 HUD"下一步"横幅共用同一份 deriveFlow，保证横幅指向的面板永远是亮的；
 * 往后放开一步是为了避免"必须去 X 面板操作、X 却还锁着"（例如定价步要先进上架）。
 */
export function computeFlowPanels(flow: FlowSummary): Set<string> {
  const panels = new Set<string>();
  let lookahead = 0;
  for (const { step, done, active } of flow.steps) {
    if (!done && !active && lookahead === 0) continue;
    if (step.panel) panels.add(step.panel);
    if (active) lookahead = 1;
    else if (lookahead > 0) lookahead -= 1;
  }
  return panels;
}

export const BottomNav: React.FC = () => {
  const activePanel = useGameStore(s => s.activePanel);
  const setActivePanel = useGameStore(s => s.setActivePanel);
  const orders = useGameStore(s => s.orders);
  const inventory = useGameStore(s => s.inventory);
  const player = useGameStore(s => s.player);
  const certificates = useGameStore(s => s.certificates);
  const difficultyId = useGameStore(s => s.difficultyId);
  const tax = useGameStore(s => s.tax);
  const reviews = useGameStore(s => s.reviews);
  const mainCategory = useGameStore(s => s.mainCategory);
  const workflowFlags = useGameStore(s => s.workflowFlags);
  const storyFlags = useGameStore(s => s.storyFlags);
  const addToast = useUIStore(s => s.addToast);

  const shopOpened = useMemo(
    () => isShopOpen({ certificates, difficultyId }),
    [certificates, difficultyId],
  );

  const flowPanels = useMemo(
    () =>
      computeFlowPanels(
        deriveFlow({ player, certificates, inventory, orders, tax, reviews, difficultyId, mainCategory, workflowFlags, storyFlags }),
      ),
    [player, certificates, inventory, orders, tax, reviews, difficultyId, mainCategory, workflowFlags, storyFlags],
  );

  const availableIds = useMemo(() => {
    const gate: NavGateInput = { shopLevel: player.shopLevel, shopOpened, flowPanels };
    return new Set(navItems.filter(i => isNavItemAvailable(i, gate)).map(i => i.id));
  }, [flowPanels, shopOpened, player.shopLevel]);

  // 新解锁时提示一次（首轮渲染只记基线，不弹"解锁"）
  const prevAvailableRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const prev = prevAvailableRef.current;
    prevAvailableRef.current = availableIds;
    if (!prev) return;
    const newly = navItems.filter(i => availableIds.has(i.id) && !prev.has(i.id));
    if (newly.length > 0) {
      addToast(`🔓 解锁「${newly.map(i => i.label).join(' / ')}」`, 'success');
    }
  }, [availableIds, addToast]);

  const pendingCount = orders.filter(o => o.status === 'pending').length;
  const unlistedCount = inventory.filter(i => i.quantity > 0 && !(i.isListed ?? false)).length;
  const missingCertsCount = getMissingCerts({ certificates, difficultyId }).length;
  const unrepliedReviewsCount = reviews.filter(r => !r.reply).length;

  const badges: Record<string, { count: number; color: string } | undefined> = {
    orders: pendingCount > 0 ? { count: pendingCount, color: 'bg-red-500' } : undefined,
    logistics: pendingCount > 0 ? { count: pendingCount, color: 'bg-amber-500' } : undefined,
    listing: unlistedCount > 0 ? { count: unlistedCount, color: 'bg-sky-500' } : undefined,
    compliance: missingCertsCount > 0 ? { count: missingCertsCount, color: 'bg-rose-500' } : undefined,
    customerInteraction: unrepliedReviewsCount > 0 ? { count: unrepliedReviewsCount, color: 'bg-purple-500' } : undefined,
  };

  const complianceHighlight = missingCertsCount > 0;

  const shown = navItems.filter(i => availableIds.has(i.id));
  const locked = navItems.filter(i => !availableIds.has(i.id));
  const [showLocked, setShowLocked] = useState(false);

  const renderButton = (item: NavItem, unlocked: boolean) => {
    const badge = unlocked ? badges[item.id] : undefined;
    return (
      <button
        key={item.id}
        aria-label={unlocked ? item.label : `${item.label}（未解锁，${item.hint}）`}
        aria-current={unlocked && activePanel === item.panel ? 'page' : undefined}
        disabled={!unlocked}
        onClick={() => {
          if (!unlocked) return;
          audioManager.playSfx('click');
          setActivePanel(activePanel === item.panel ? null : item.panel);
        }}
        className={`shrink-0 flex flex-col items-center gap-0.5 px-1.5 py-1.5 rounded-lg transition-all ${
          !unlocked
            ? 'text-slate-600 cursor-not-allowed'
            : activePanel === item.panel
              ? 'bg-purple-600/20 text-purple-400 cursor-pointer'
              : complianceHighlight && item.id === 'compliance'
                ? 'text-rose-400 bg-rose-500/10 ring-1 ring-rose-500/50 nav-pulse cursor-pointer'
                : 'text-slate-500 hover:text-slate-300 cursor-pointer'
        }`}
      >
        <Tooltip content={unlocked ? (NAV_GLOSSARY[item.id] ?? '') : item.hint} side="top">
          <span className="relative text-lg">
            {item.icon}
            {badge && (
              <span className={`absolute -top-1 -right-2 min-w-4 h-4 px-1 ${badge.color} text-white text-[10px] rounded-full flex items-center justify-center font-bold`}>
                {badge.count > 9 ? '9+' : badge.count}
              </span>
            )}
          </span>
          <span className="text-[10px] font-medium flex flex-col items-center leading-tight">
            {item.label}
            {!unlocked && <span className="text-[9px] text-slate-600">{item.hint}</span>}
          </span>
        </Tooltip>
      </button>
    );
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 bg-slate-900/90 backdrop-blur-md border-t border-slate-700/50 pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center gap-0.5 px-1 py-1.5 overflow-x-auto overflow-y-hidden">
        {shown.map(item => renderButton(item, true))}

        {locked.length > 0 && (
          <button
            onClick={() => setShowLocked(v => !v)}
            aria-expanded={showLocked}
            aria-label={showLocked ? '收起未解锁功能' : `展开 ${locked.length} 个未解锁功能`}
            className="shrink-0 flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-800/60 transition-colors cursor-pointer border-l border-slate-700/50 ml-0.5"
          >
            <span className="text-lg">🔒</span>
            <span className="text-[10px] font-medium">
              {showLocked ? '收起' : `未解锁 ${locked.length}`}
            </span>
          </button>
        )}

        {/* 未解锁的默认折叠：整排灰色按钮既占位又让人以为"再点一下就能用"
            （Round 9/10/11 连续三轮提出，dimming 方案已否） */}
        {showLocked && locked.map(item => renderButton(item, false))}
      </div>
    </div>
  );
};
