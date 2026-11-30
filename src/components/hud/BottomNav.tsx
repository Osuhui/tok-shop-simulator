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
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/Icon';
import { Modal } from '../ui/Modal';

export interface NavItem {
  id: string;
  icon: string;
  label: string;
  panel: string;
  core?: boolean;
  fromFlow?: boolean;
  level?: number;
  afterOpen?: boolean;
  hint: string;
}

const navItems: NavItem[] = [
  { id: 'dashboard', icon: '📊', label: '看板', panel: 'dashboard', core: true, hint: '' },
  { id: 'flow', icon: '🧭', label: '流程', panel: 'flow', core: true, hint: '' },
  { id: 'sourcing', icon: '🛒', label: '选品', panel: 'sourcing', core: true, hint: '' },
  { id: 'logistics', icon: '📦', label: '物流', panel: 'logistics', core: true, hint: '' },
  { id: 'orders', icon: '📋', label: '订单', panel: 'orders', core: true, hint: '' },
  { id: 'shop', icon: '🏪', label: '店铺', panel: 'shop', fromFlow: true, hint: '流程第 1 步「选平台」后解锁' },
  { id: 'compliance', icon: '📜', label: '办证', panel: 'compliance', fromFlow: true, hint: '进入开业筹备流程后解锁' },
  { id: 'unitEconomics', icon: '🧮', label: '算账', panel: 'unitEconomics', fromFlow: true, hint: '流程「成本核算与定价」一步解锁' },
  { id: 'listing', icon: '📝', label: '上架', panel: 'listing', fromFlow: true, hint: '进货后解锁（先有货才谈得上架）' },
  { id: 'talent', icon: '🌟', label: '达人', panel: 'talentHub', fromFlow: true, hint: '流程「获取流量」一步解锁' },
  { id: 'tax', icon: '🧾', label: '税务', panel: 'tax', fromFlow: true, hint: '流程「清关与税务申报」一步解锁' },
  { id: 'customerInteraction', icon: '💬', label: '客服', panel: 'customerInteraction', fromFlow: true, hint: '流程「售后与评价」一步解锁' },
  { id: 'finance', icon: '💰', label: '财务', panel: 'finance', fromFlow: true, hint: '流程「资金回笼与结汇」一步解锁' },
  { id: 'marketing', icon: '📣', label: '营销', panel: 'marketing', level: FEATURE_LEVEL.campaign, hint: `需 Lv.${FEATURE_LEVEL.campaign}` },
  { id: 'marketResearch', icon: '🔬', label: '研究', panel: 'marketResearch', level: FEATURE_LEVEL.research, hint: `需 Lv.${FEATURE_LEVEL.research}` },
  { id: 'employees', icon: '🧑‍💼', label: '员工', panel: 'employees', level: FEATURE_LEVEL.hire, hint: `需 Lv.${FEATURE_LEVEL.hire}` },
  { id: 'carrier', icon: '🚚', label: '承运商', panel: 'carrier', afterOpen: true, hint: '开业后解锁' },
  { id: 'loans', icon: '💳', label: '贷款', panel: 'loans', afterOpen: true, hint: '开业后有营收流水才能借贷' },
  { id: 'achievements', icon: '🏆', label: '成就', panel: 'achievements', afterOpen: true, hint: '开业后解锁' },
  { id: 'data', icon: '📈', label: '数据', panel: 'data', afterOpen: true, hint: '开业后才有经营数据可看' },
  { id: 'save', icon: '💾', label: '存档', panel: 'save', core: true, hint: '' },
];

const NAV_ICONS: Record<string, IconName> = {
  dashboard: 'dashboard',
  flow: 'flow',
  sourcing: 'cart',
  logistics: 'box',
  orders: 'clipboard',
  shop: 'shop',
  compliance: 'file',
  unitEconomics: 'calculator',
  listing: 'tag',
  talent: 'star',
  tax: 'receipt',
  customerInteraction: 'chat',
  finance: 'wallet',
  marketing: 'megaphone',
  marketResearch: 'research',
  employees: 'users',
  carrier: 'truck',
  loans: 'credit-card',
  achievements: 'trophy',
  data: 'chart',
  save: 'save',
};

const PRIMARY_IDS = ['dashboard', 'sourcing', 'logistics', 'orders'];
const MORE_GROUPS: { title: string; ids: string[] }[] = [
  { title: '经营', ids: ['flow', 'shop', 'compliance', 'unitEconomics', 'listing', 'finance', 'tax'] },
  { title: '增长', ids: ['talent', 'marketing', 'marketResearch'] },
  { title: '团队与支持', ids: ['employees', 'customerInteraction', 'carrier', 'loans'] },
  { title: '其他', ids: ['achievements', 'data', 'save'] },
];

export function navItemForPanel(panel: string): NavItem | undefined {
  return navItems.find(i => i.panel === panel);
}

export interface NavGateInput {
  shopLevel: number;
  shopOpened: boolean;
  flowPanels: Set<string>;
}

export function isNavItemAvailable(item: NavItem, input: NavGateInput): boolean {
  if (item.core) return true;
  if (item.level !== undefined) return input.shopLevel >= item.level;
  if (item.afterOpen) return input.shopOpened;
  if (item.fromFlow) return input.flowPanels.has(item.panel);
  return false;
}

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
  const [showMore, setShowMore] = useState(false);
  const [showLocked, setShowLocked] = useState(false);
  const [query, setQuery] = useState('');

  const shopOpened = useMemo(
    () => isShopOpen({ certificates, difficultyId }),
    [certificates, difficultyId],
  );

  const flowPanels = useMemo(
    () => computeFlowPanels(
      deriveFlow({ player, certificates, inventory, orders, tax, reviews, difficultyId, mainCategory, workflowFlags, storyFlags }),
    ),
    [player, certificates, inventory, orders, tax, reviews, difficultyId, mainCategory, workflowFlags, storyFlags],
  );

  const availableIds = useMemo(() => {
    const gate: NavGateInput = { shopLevel: player.shopLevel, shopOpened, flowPanels };
    return new Set(navItems.filter(i => isNavItemAvailable(i, gate)).map(i => i.id));
  }, [flowPanels, shopOpened, player.shopLevel]);

  const prevAvailableRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const prev = prevAvailableRef.current;
    prevAvailableRef.current = availableIds;
    if (!prev) return;
    const newly = navItems.filter(i => availableIds.has(i.id) && !prev.has(i.id));
    if (newly.length > 0) addToast(`解锁「${newly.map(i => i.label).join(' / ')}」`, 'success');
  }, [availableIds, addToast]);

  const pendingCount = orders.filter(o => o.status === 'pending').length;
  const unlistedCount = inventory.filter(i => i.quantity > 0 && !(i.isListed ?? false)).length;
  const missingCertsCount = getMissingCerts({ certificates, difficultyId }).length;
  const unrepliedReviewsCount = reviews.filter(r => !r.reply).length;

  const badges: Record<string, { count: number; color: string } | undefined> = {
    orders: pendingCount > 0 ? { count: pendingCount, color: 'bg-rose-400 text-rose-950' } : undefined,
    logistics: pendingCount > 0 ? { count: pendingCount, color: 'bg-amber-300 text-amber-950' } : undefined,
    listing: unlistedCount > 0 ? { count: unlistedCount, color: 'bg-sky-300 text-sky-950' } : undefined,
    compliance: missingCertsCount > 0 ? { count: missingCertsCount, color: 'bg-rose-300 text-rose-950' } : undefined,
    customerInteraction: unrepliedReviewsCount > 0 ? { count: unrepliedReviewsCount, color: 'bg-purple-300 text-purple-950' } : undefined,
  };

  const primaryItems = PRIMARY_IDS
    .map(id => navItems.find(item => item.id === id)!)
    .filter(item => {
      if (item.id === 'orders') return orders.length > 0 || workflowFlags.listing_created === true;
      if (item.id === 'logistics') return orders.length > 0;
      return true;
    });
  const primaryPanels = new Set(primaryItems.map(item => item.panel));
  const moreActive = Boolean(activePanel && !primaryPanels.has(activePanel));
  const moreAlertCount = Object.values(badges).filter(Boolean).length;
  const normalizedQuery = query.trim().toLowerCase();
  const matchesQuery = (item: NavItem) => {
    if (normalizedQuery) {
      return `${item.label} ${item.hint}`.toLowerCase().includes(normalizedQuery);
    }
    return showLocked || availableIds.has(item.id);
  };
  const visibleGroups = MORE_GROUPS.map(group => ({
    ...group,
    items: group.ids.map(id => navItems.find(item => item.id === id)!).filter(item => item && matchesQuery(item)),
  })).filter(group => group.items.length > 0);
  const lockedCount = navItems.filter(item => MORE_GROUPS.some(group => group.ids.includes(item.id)) && !availableIds.has(item.id)).length;

  const openPanel = (item: NavItem) => {
    if (!availableIds.has(item.id)) return;
    audioManager.playSfx('click');
    setShowMore(false);
    setShowLocked(false);
    setQuery('');
    setActivePanel(activePanel === item.panel ? null : item.panel);
  };

  const renderBadge = (item: NavItem) => {
    const badge = badges[item.id];
    if (!badge) return null;
    return (
      <span className={`absolute -right-2 -top-1 min-w-[17px] rounded-full px-1 text-[10px] font-bold leading-[17px] ${badge.color}`}>
        {badge.count > 9 ? '9+' : badge.count}
      </span>
    );
  };

  const renderPrimary = (item: NavItem) => {
    const active = activePanel === item.panel;
    return (
      <button
        key={item.id}
        aria-label={item.label}
        aria-current={active ? 'page' : undefined}
        onClick={() => openPanel(item)}
        className={`dock-button ${active ? 'dock-button-active' : ''}`}
      >
        <Tooltip content={NAV_GLOSSARY[item.id] ?? item.label} side="top">
          <span className="relative">
            <Icon name={NAV_ICONS[item.id]} size={21} />
            {renderBadge(item)}
          </span>
        </Tooltip>
        <span className="text-[10px] font-medium">{item.label}</span>
      </button>
    );
  };

  const renderMoreItem = (item: NavItem) => {
    const unlocked = availableIds.has(item.id);
    return (
      <button
        key={item.id}
        aria-label={unlocked ? item.label : `${item.label}（未解锁，${item.hint}）`}
        disabled={!unlocked}
        onClick={() => openPanel(item)}
        className="menu-tile"
      >
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${unlocked ? 'bg-purple-300/10 text-purple-200' : 'bg-white/[0.03] text-slate-600'}`}>
          <Icon name={NAV_ICONS[item.id]} size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{item.label}</span>
          <span className="block truncate text-[11px] text-slate-500">
            {unlocked ? (NAV_GLOSSARY[item.id] ?? '打开功能面板') : item.hint}
          </span>
        </span>
        {renderBadge(item)}
        {unlocked && <Icon name="chevron-right" size={15} className="text-slate-600" />}
      </button>
    );
  };

  return (
    <>
      <div
        className="fixed left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 px-1 pb-[env(safe-area-inset-bottom)]"
        style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <nav aria-label="主导航" className="dock-shell flex items-center gap-1 rounded-[1.4rem] p-1.5">
          {primaryItems.map(renderPrimary)}
          <button
            aria-label="更多功能"
            aria-expanded={showMore}
            onClick={() => {
              audioManager.playSfx('click');
              setShowMore(true);
            }}
            className={`dock-button ${moreActive ? 'dock-button-active' : ''}`}
          >
            <span className="relative">
              <Icon name="more" size={22} />
              {moreAlertCount > 0 && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-rose-400 ring-2 ring-slate-900" />}
            </span>
            <span className="text-[10px] font-medium">更多</span>
          </button>
        </nav>
      </div>

      <Modal isOpen={showMore} onClose={() => { setShowMore(false); setShowLocked(false); setQuery(''); }} title="更多功能" maxWidth="max-w-xl">
        <div className="relative mb-4">
          <Icon name="search" size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="搜索功能，例如税务、员工、贷款"
            className="w-full pl-10"
            aria-label="搜索功能"
          />
        </div>
        {lockedCount > 0 && !normalizedQuery && (
          <button
            onClick={() => setShowLocked(value => !value)}
            className="mb-4 text-xs font-medium text-purple-300 hover:text-purple-200 cursor-pointer"
          >
            {showLocked ? '收起未解锁功能' : `查看未解锁功能（${lockedCount}）`}
          </button>
        )}
        <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
          {visibleGroups.length === 0 && (
            <p className="py-8 text-center text-sm text-slate-500">
              {normalizedQuery ? '没有匹配的功能' : '新功能会随着主线推进逐步解锁'}
            </p>
          )}
          {visibleGroups.map(group => (
            <section key={group.title}>
              <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">{group.title}</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                {group.items.map(renderMoreItem)}
              </div>
            </section>
          ))}
        </div>
      </Modal>
    </>
  );
};
