// ============================================================
// 底部导航数据模型（面板列表、解锁门槛、流程可见面板）
// 从 BottomNav.tsx 抽离，便于复用与单测，也避免 fast-refresh 警告
// ============================================================
import type { FlowSummary } from '../../game/systems/FlowMap';
import { FEATURE_LEVEL } from '../../game/systems/featureGates';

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

export const navItems: NavItem[] = [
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

export const PRIMARY_IDS = ['dashboard', 'sourcing', 'logistics', 'orders'];
export const MORE_GROUPS: { title: string; ids: string[] }[] = [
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
