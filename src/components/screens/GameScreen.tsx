import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useGameStore } from '../../stores/gameStore';
import { useUIStore } from '../../stores/uiStore';
import { useGameLoop } from '../../hooks/useGameLoop';

// 3D 场景按需加载：把 three / @react-three 从首屏关键路径上挪走
const GameScene = lazy(() => import('../scene/GameScene').then((m) => ({ default: m.GameScene })));

// 二级面板全部按需加载：只有 DashboardPanel 是开局默认面板保留在首屏，
// 其余面板（含 461 行的 ListingPanel）打开时再下载，降低首屏 JS 体积。
const FlowMapPanel = lazy(() => import('../panels/FlowMapPanel').then((m) => ({ default: m.FlowMapPanel })));
const UnitEconomicsPanel = lazy(() =>
  import('../panels/UnitEconomicsPanel').then((m) => ({ default: m.UnitEconomicsPanel })),
);
const EndReportPanel = lazy(() =>
  import('../panels/EndReportPanel').then((m) => ({ default: m.EndReportPanel })),
);
const BenchmarkPanel = lazy(() =>
  import('../panels/BenchmarkPanel').then((m) => ({ default: m.BenchmarkPanel })),
);
const SourcingPanel = lazy(() => import('../panels/SourcingPanel').then((m) => ({ default: m.SourcingPanel })));
const OrderPanel = lazy(() => import('../panels/OrderPanel').then((m) => ({ default: m.OrderPanel })));
const LogisticsPanel = lazy(() => import('../panels/LogisticsPanel').then((m) => ({ default: m.LogisticsPanel })));
const FinancePanel = lazy(() => import('../panels/FinancePanel').then((m) => ({ default: m.FinancePanel })));
const ShopPanel = lazy(() => import('../panels/ShopPanel').then((m) => ({ default: m.ShopPanel })));
const TalentHubPanel = lazy(() => import('../panels/TalentHubPanel').then((m) => ({ default: m.TalentHubPanel })));
const TaxPanel = lazy(() => import('../panels/TaxPanel').then((m) => ({ default: m.TaxPanel })));
const EmployeePanel = lazy(() => import('../panels/EmployeePanel').then((m) => ({ default: m.EmployeePanel })));
const LoanPanel = lazy(() => import('../panels/LoanPanel').then((m) => ({ default: m.LoanPanel })));
const MarketingPanel = lazy(() => import('../panels/MarketingPanel').then((m) => ({ default: m.MarketingPanel })));
const CarrierPanel = lazy(() => import('../panels/CarrierPanel').then((m) => ({ default: m.CarrierPanel })));
const ListingPanel = lazy(() => import('../panels/ListingPanel').then((m) => ({ default: m.ListingPanel })));
const MarketResearchPanel = lazy(() =>
  import('../panels/MarketResearchPanel').then((m) => ({ default: m.MarketResearchPanel })),
);
const CustomerInteractionPanel = lazy(() =>
  import('../panels/CustomerInteractionPanel').then((m) => ({ default: m.CustomerInteractionPanel })),
);
const CompliancePanel = lazy(() => import('../panels/CompliancePanel').then((m) => ({ default: m.CompliancePanel })));
const AchievementPanel = lazy(() => import('../panels/AchievementPanel').then((m) => ({ default: m.AchievementPanel })));
const DataPanel = lazy(() => import('../panels/DataPanel').then((m) => ({ default: m.DataPanel })));
const SaveLoadPanel = lazy(() => import('../panels/SaveLoadPanel').then((m) => ({ default: m.SaveLoadPanel })));

import { TopBar } from '../hud/TopBar';
import { DayReceiptStrip } from '../hud/DayReceiptStrip';
import { BottomNav } from '../hud/BottomNav';
import { NotificationToast } from '../hud/NotificationToast';
import { DashboardPanel } from '../panels/DashboardPanel';
import { Modal } from '../ui/Modal';
import { ClickableCard } from '../ui/ClickableCard';
import { StoryPrologue } from '../story/StoryPrologue';
import { StoryInterlude } from '../story/StoryInterlude';
import { pickInterludeId, type InterludeId } from '../../game/data/storyInterludes';
import { EventDialog } from '../panels/EventDialog';
import { deriveTutorial } from '../../game/systems/Tutorial';
import { FxLayer } from '../fx/FxLayer';
import { storage } from '../../utils/storage';
import type { GameSettings } from '../../utils/storage';
import { audioManager } from '../../utils/audio';
import { buildTelemetryReport } from '../../utils/telemetry';
import { downloadTextFile, fileStamp } from '../../utils/download';
import { deriveMainQuest } from '../../game/systems/MainQuest';
import { canUpgrade, getUpgradeRequirement } from '../../game/systems/ShopSystem';
import { analyzeStock } from '../../game/systems/StockAlert';
import type { Notification } from '../../game/types';

export const GameScreen: React.FC = () => {
  const activePanel = useGameStore(s => s.activePanel);
  const setActivePanel = useGameStore(s => s.setActivePanel);
  const gamePhase = useGameStore(s => s.gamePhase);
  const showNotifications = useUIStore(s => s.showNotifications);
  const showSettings = useUIStore(s => s.showSettings);
  const toggleNotifications = useUIStore(s => s.toggleNotifications);
  const toggleSettings = useUIStore(s => s.toggleSettings);
  const onboardingSeen = useUIStore(s => s.onboardingSeen);
  const setOnboardingSeen = useUIStore(s => s.setOnboardingSeen);
  const sandboxDisclaimerSeen = useUIStore(s => s.sandboxDisclaimerSeen);
  const setSandboxDisclaimerSeen = useUIStore(s => s.setSandboxDisclaimerSeen);
  const flowIntroSeen = useUIStore(s => s.flowIntroSeen);
  const setFlowIntroSeen = useUIStore(s => s.setFlowIntroSeen);
  const prologueRunId = useUIStore(s => s.prologueRunId);
  const setPrologueRunId = useUIStore(s => s.setPrologueRunId);
  const tutorialDoneAckRunId = useUIStore(s => s.tutorialDoneAckRunId);
  const interludesSeen = useUIStore(s => s.interludesSeen);
  const markInterludeSeen = useUIStore(s => s.markInterludeSeen);
  const workflowFlags = useGameStore(s => s.workflowFlags);
  const orders = useGameStore(s => s.orders);
  const cashLedger = useGameStore(s => s.cashLedger);
  const storyLog = useGameStore(s => s.storyLog);
  const identityId = useGameStore(s => s.identityId);
  const difficultyId = useGameStore(s => s.difficultyId);
  const regionId = useGameStore(s => s.player.currentRegion);
  const playerDay = useGameStore(s => s.player.day);
  const startingCash = useGameStore(s => s.player.gold);
  const goal = useGameStore(s => s.goal);
  const runId = useGameStore(s => s.runId);
  const notifications = useGameStore(s => s.notifications);
  const markNotificationRead = useGameStore(s => s.markNotificationRead);
  const activeEvent = useGameStore(s => s.activeEvent);
  const runKey = runId ?? 'legacy';
  // 只在新开局的头几天播序章；旧存档读档时不强行插播
  const prologueOpen = gamePhase === 'playing' && playerDay <= 3 && prologueRunId !== runKey;
  const tutorial = useMemo(
    () => deriveTutorial({ workflowFlags, orders, cashLedger }),
    [workflowFlags, orders, cashLedger],
  );
  // 幕间小剧场：第一幕在「第一章确认完成」后，第二幕在第一次危机后，第三幕在路线抉择后。
  const interludeId = useMemo<InterludeId | null>(() => {
    if (gamePhase !== 'playing' || prologueOpen || activeEvent) return null;
    return pickInterludeId({
      tutorialAllDone: tutorial.allDone,
      tutorialAckRunId: tutorialDoneAckRunId,
      runKey,
      storyLog,
      interludesSeen,
    });
  }, [gamePhase, prologueOpen, activeEvent, interludesSeen, storyLog, tutorial, tutorialDoneAckRunId, runKey]);

  // 音频设置：本地状态 + 持久化 + 实时应用到 AudioManager
  const [settings, setSettings] = useState<GameSettings>(storage.getSettings());
  const [diagnosticMsg, setDiagnosticMsg] = useState<string | null>(null);
  const updateSettings = (patch: Partial<GameSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    storage.setSettings(next);
    audioManager.configure(next);
  };
  useEffect(() => { audioManager.configure(storage.getSettings()); }, []);

  // 启动游戏循环
  // 打开全屏面板/序章/幕间小剧场时暂停时间推进：玩家看故事、看报表时不会被后台日结和事件突袭
  useGameLoop(gamePhase === 'playing' && !prologueOpen && !activeEvent && !activePanel && !interludeId);

  // 第一屏视觉小说序章：看完后永久标记本局已读；正常看完直接送到第一步面板，跳过则回看板
  const finishPrologue = useCallback((openFirstStep: boolean) => {
    const state = useGameStore.getState();
    const key = state.runId ?? 'legacy';
    setPrologueRunId(key);
    setOnboardingSeen();
    setSandboxDisclaimerSeen();
    setFlowIntroSeen();
    if (!openFirstStep) {
      setActivePanel('dashboard');
      return;
    }
    const tutorial = deriveTutorial({
      workflowFlags: state.workflowFlags,
      orders: state.orders,
      cashLedger: state.cashLedger,
    });
    if (tutorial.current?.panel) {
      setActivePanel(tutorial.current.panel);
    } else {
      setActivePanel(null);
      state.setGameSpeed('8x');
    }
  }, [setPrologueRunId, setOnboardingSeen, setSandboxDisclaimerSeen, setFlowIntroSeen, setActivePanel]);

  // 首启只标记流程介绍已看过；当前目标直接展示在看板主线卡，不再用全屏流程图打断。
  useEffect(() => {
    if (gamePhase !== 'playing') return;
    if (!onboardingSeen || !sandboxDisclaimerSeen || flowIntroSeen) return;
    setFlowIntroSeen();
  }, [gamePhase, onboardingSeen, sandboxDisclaimerSeen, flowIntroSeen, setFlowIntroSeen]);

  const handleClosePanel = useCallback(() => setActivePanel(null), [setActivePanel]);
  const notificationGroups = [
    {
      title: '待处理',
      items: notifications.filter((n) => !n.read && (n.type === 'danger' || n.type === 'warning')),
    },
    {
      title: '经营流水',
      items: notifications.filter((n) => !n.read && n.type !== 'danger' && n.type !== 'warning'),
    },
    { title: '已读', items: notifications.filter((n) => n.read) },
  ].filter((group) => group.items.length > 0);

  const renderPanel = () => {
    if (!activePanel) return null;
    const onClose = handleClosePanel;

    switch (activePanel) {
      case 'dashboard': return <DashboardPanel onClose={onClose} />;
      case 'flow': return <FlowMapPanel onClose={onClose} />;
      case 'unitEconomics': return <UnitEconomicsPanel onClose={onClose} />;
      case 'endReport': return <EndReportPanel onClose={onClose} />;
      case 'sourcing': return <SourcingPanel onClose={onClose} />;
      case 'talentHub': return <TalentHubPanel onClose={onClose} />;
      case 'listing': return <ListingPanel onClose={onClose} />;
      case 'marketResearch': return <MarketResearchPanel onClose={onClose} />;
      case 'customerInteraction': return <CustomerInteractionPanel onClose={onClose} />;
      case 'orders': return <OrderPanel onClose={onClose} />;
      case 'logistics': return <LogisticsPanel onClose={onClose} />;
      case 'finance': return <FinancePanel onClose={onClose} />;
      case 'shop': return <ShopPanel onClose={onClose} />;
      case 'tax': return <TaxPanel onClose={onClose} />;
      case 'employees': return <EmployeePanel onClose={onClose} />;
      case 'loans': return <LoanPanel onClose={onClose} />;
      case 'compliance': return <CompliancePanel onClose={onClose} />;
      case 'achievements': return <AchievementPanel onClose={onClose} />;
      case 'data': return <DataPanel onClose={onClose} />;
      case 'marketing': return <MarketingPanel onClose={onClose} />;
      case 'carrier': return <CarrierPanel onClose={onClose} />;
      case 'save': return <SaveLoadPanel onClose={onClose} />;
      case 'benchmarks': return <BenchmarkPanel onClose={onClose} />;
      default: return null;
    }
  };

  return (
    <div className="app-backdrop h-screen w-screen overflow-hidden">
      {/* 3D场景层（懒加载，加载完成前显示加载动画） */}
      <Suspense fallback={
        <div className="absolute inset-0 bg-slate-950 flex flex-col items-center justify-center gap-4">
          <div className="w-12 h-12 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin" />
          <p className="text-slate-500 text-sm animate-pulse">正在搭建办公室...</p>
        </div>
      }>
        <GameScene />
      </Suspense>

      {/* HUD层 */}
      <TopBar />
      <div className="pointer-events-none absolute left-1/2 top-14 z-20 -translate-x-1/2 sm:top-16">
        <DayReceiptStrip />
      </div>
      <BottomNav />
      <NotificationToast />
      <FxLayer />
      <NowDoBanner />

      {/* 面板层：不用 AnimatePresence 包普通 div——Panel 的 exit 会在嵌套层卡住，
          导致面板已透明但残留在 DOM 里继续拦截整块区域的点击 */}
      {activePanel && (
        <div className="absolute inset-0 z-30 flex items-start justify-center pb-28 pt-16 pointer-events-none">
          <div className="pointer-events-auto mx-4 max-h-full w-full max-w-4xl overflow-y-auto pb-2">
            <Suspense
              fallback={
                <div className="surface-card p-6 text-center text-sm text-slate-400">
                  正在打开面板…
                </div>
              }
            >
              {renderPanel()}
            </Suspense>
          </div>
        </div>
      )}

      {/* 通知模态 */}
      <Modal isOpen={showNotifications} onClose={toggleNotifications} title="通知中心" maxWidth="max-w-md">
        <div className="space-y-2 max-h-96 overflow-y-auto">
        {notificationGroups.length === 0 ? (
          <p className="text-slate-500 text-sm text-center py-8">暂无通知</p>
        ) : (
          <div className="space-y-4">
            {notificationGroups.map((group) => (
              <NotificationGroup
                key={group.title}
                title={group.title}
                notifications={group.items}
                onRead={markNotificationRead}
              />
            ))}
          </div>
        )}
        </div>
      </Modal>

      {/* 事件对话框 */}
      <EventDialog />

      {/* 设置模态 */}
      <Modal isOpen={showSettings} onClose={toggleSettings} title="设置" maxWidth="max-w-sm">
        <div className="space-y-5">
          {/* 音频 */}
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-slate-300">🔊 音频</h4>
            <ToggleRow label="音效" desc="按钮 / 收款 / 升级 / 成就提示" value={settings.sfxEnabled} onChange={(v) => updateSettings({ sfxEnabled: v })} />
            <SliderRow label="音效音量" value={settings.sfxVolume} onChange={(v) => updateSettings({ sfxVolume: v })} />
            <ToggleRow label="背景音乐" desc="程序化生成的环境音 pad" value={settings.musicEnabled} onChange={(v) => updateSettings({ musicEnabled: v })} />
            <SliderRow label="音乐音量" value={settings.musicVolume} onChange={(v) => updateSettings({ musicVolume: v })} />
          </div>

          {/* 存档 */}
          <div className="space-y-3 pt-3 border-t border-slate-700/40">
            <h4 className="text-sm font-semibold text-slate-300">💾 存档</h4>
            <p className="text-sm text-slate-400">管理你的游戏存档：保存进度、读取旧档、删除无用槽位。</p>
            <button
              onClick={() => { toggleSettings(); setActivePanel('save'); }}
              className="w-full rounded-xl bg-purple-300 px-3 py-2.5 text-sm font-semibold text-lime-950 cursor-pointer transition-colors hover:bg-purple-200"
            >
              打开存档管理
            </button>
          </div>

          {/* 本地诊断数据 */}
          <div className="space-y-2 pt-3 border-t border-slate-700/40">
            <h4 className="text-sm font-semibold text-slate-300">📋 反馈与诊断</h4>
            <p className="text-xs text-slate-500">
              导出本机记录的功能使用与关键节点事件（不含账号、支付等个人信息），可附在问题反馈里。
            </p>
            <button
              onClick={() => {
                const ok = downloadTextFile(
                  `tokshop-diagnostics-${fileStamp()}.json`,
                  buildTelemetryReport(),
                );
                setDiagnosticMsg(ok ? '已导出诊断数据文件' : '导出失败：当前环境不支持下载');
              }}
              className="w-full rounded-xl border border-slate-600 px-3 py-2 text-sm text-slate-200 cursor-pointer transition-colors hover:border-purple-400 hover:text-purple-200"
            >
              导出本地诊断数据
            </button>
            {diagnosticMsg && (
              <p className="text-xs text-slate-400">{diagnosticMsg}</p>
            )}
          </div>

          <div className="text-xs text-slate-600 pt-2 text-center">
            Phase 0 · React + Three.js + Zustand
          </div>
        </div>
      </Modal>

      {/* 第一屏视觉小说序章：每个新开局各看一次，看完把玩家直接送到第一步该做的面板 */}
      {prologueOpen && (
        <StoryPrologue
          identityId={identityId}
          difficultyId={difficultyId}
          regionId={regionId}
          day={playerDay}
          startingCash={startingCash}
          goal={goal ? { day: goal.day, shopLevel: goal.shopLevel, netWorth: goal.netWorth } : null}
          onFinish={() => finishPrologue(true)}
          onSkip={() => finishPrologue(false)}
        />
      )}

      {/* 幕间小剧场：每幕开头的一段阿哲 / 兰姐日常对话，看完回到经营 */}
      {interludeId && (
        <StoryInterlude
          interludeId={interludeId}
          identityId={identityId}
          difficultyId={difficultyId}
          regionId={regionId}
          day={playerDay}
          onFinish={() => markInterludeSeen(`${runKey}:${interludeId}`)}
        />
      )}
    </div>
  );
};

const NowDoBanner: React.FC = () => {
  const activePanel = useGameStore(s => s.activePanel);
  const gamePhase = useGameStore(s => s.gamePhase);
  const orders = useGameStore(s => s.orders);
  const inventory = useGameStore(s => s.inventory);
  const certificates = useGameStore(s => s.certificates);
  const player = useGameStore(s => s.player);
  const tax = useGameStore(s => s.tax);
  const reviews = useGameStore(s => s.reviews);
  const storyFlags = useGameStore(s => s.storyFlags);
  const storyLog = useGameStore(s => s.storyLog);
  const workflowFlags = useGameStore(s => s.workflowFlags);
  const difficultyId = useGameStore(s => s.difficultyId);
  const mainCategory = useGameStore(s => s.mainCategory);
  const upcoming = useGameStore(s => s.upcoming);
  const cashLedger = useGameStore(s => s.cashLedger);
  const currentDay = useGameStore(s => s.player.day);
  const setActivePanel = useGameStore(s => s.setActivePanel);

  const tutorial = useMemo(
    () => deriveTutorial({ workflowFlags, orders, cashLedger }),
    [workflowFlags, orders, cashLedger],
  );

  // 下一步提示统一由流程地图派生（P0-1）：不再在 HUD 里维护第二套启发式规则，
  // 玩家在 HUD 看到的"下一步"和打开流程地图看到的那一步永远是同一步。
  const quest = useMemo(
    () =>
      deriveMainQuest({
        player,
        certificates,
        inventory,
        orders,
        tax,
        reviews,
        difficultyId,
        mainCategory,
        workflowFlags,
        storyFlags,
        storyLog,
      }),
    [player, certificates, inventory, orders, tax, reviews, difficultyId, mainCategory, workflowFlags, storyFlags, storyLog],
  );

  // 紧急运营提示优先级高于流程地图步骤（P0: 玩家容易忽略待发货/补货）
  // 分流口径与物流面板的"能否发货"完全一致（canShip），不再出现
  // "提示去发货、点进去却全因缺货发不出去"的死路。
  const stock = useMemo(
    () => analyzeStock({ player, orders, inventory }),
    [player, orders, inventory],
  );

  // 优先级1: 有待发货订单（区分为"能发"和"卡住"两种引导）
  if (stock.pendingCount > 0) {
    if (stock.shippableCount > 0) {
      return (
        <button
          onClick={() => setActivePanel('logistics')}
          className="action-pill action-pill-danger fixed top-[112px] md:top-[60px] left-1/2 -translate-x-1/2 z-30"
        >
          <span>紧急</span>
          <span className="opacity-90">
            {stock.shippableCount} 个订单可发货
            {stock.blockedCount > 0 && `（另 ${stock.blockedCount} 单缺货待补）`}
          </span>
          <span className="font-bold">→</span>
        </button>
      );
    }
    // 一单都发不出去：缺货或已超期，去发货没有意义，引导去补货
    return (
      <button
        onClick={() => setActivePanel(stock.outOfStock || stock.lowStock ? 'sourcing' : 'logistics')}
        className="action-pill action-pill-danger fixed top-[112px] md:top-[60px] left-1/2 -translate-x-1/2 z-30"
      >
        <span>发不出货</span>
        <span className="opacity-90">
          {stock.blockedCount} 个订单因缺货或超期卡住，{stock.outOfStock || stock.lowStock ? '先去补货' : '去物流查看详情'}
        </span>
        <span className="font-bold">→</span>
      </button>
    );
  }

  // 优先级2: 库存撑不过补货周期（阈值=在售商品最长到货天数，而非写死 3 天）
  if (stock.lowStock) {
    return (
      <button
        onClick={() => setActivePanel('sourcing')}
        className="action-pill action-pill-warning fixed top-[112px] md:top-[60px] left-1/2 -translate-x-1/2 z-30"
      >
        <span>库存预警</span>
        <span className="opacity-90">
          仅够 {stock.daysOfStock} 天，补货要 {stock.leadTimeDays} 天到货 — 现在下单才接得上
        </span>
        <span className="font-bold">→</span>
      </button>
    );
  }

  // 优先级3: 无库存（已断货）
  if (stock.outOfStock) {
    return (
      <button
        onClick={() => setActivePanel('sourcing')}
        className="action-pill action-pill-danger fixed top-[112px] md:top-[60px] left-1/2 -translate-x-1/2 z-30"
      >
        <span>断货</span>
        <span className="opacity-90">库存为零，无法接单！立即补货</span>
        <span className="font-bold">→</span>
      </button>
    );
  }

  // 优先级4: 可以升级店铺（玩家经常不知道要手动升级）
  const upgradeReq = getUpgradeRequirement(player.shopLevel);
  if (canUpgrade(player, upgradeReq)) {
    return (
      <button
        onClick={() => setActivePanel('shop')}
        className="action-pill action-pill-success fixed top-[112px] md:top-[60px] left-1/2 -translate-x-1/2 z-30"
      >
        <span>可升级</span>
        <span className="opacity-90">条件已满足，升级到 Lv.{player.shopLevel + 1}！</span>
        <span className="font-bold">→</span>
      </button>
    );
  }

  if (gamePhase !== 'playing' || activePanel) return null;

  // 新手第一章：优先展示「阿哲的下一步」，点击直接打开对应面板 / 加速等待，避免玩家不知道点哪里
  if (!tutorial.allDone && tutorial.current) {
    const step = tutorial.current;
    return (
      <button
        onClick={() => {
          if (step.panel) {
            setActivePanel(step.panel);
          } else {
            useGameStore.getState().setGameSpeed('8x');
          }
        }}
        className="action-pill action-pill-info fixed top-[112px] md:top-[60px] left-1/2 -translate-x-1/2 z-30 max-w-[92vw]"
        title={step.why}
      >
        <span>阿哲</span>
        <span className="opacity-90 truncate">下一步：{step.title}</span>
        <span className="font-mono opacity-70 shrink-0">{tutorial.completed + 1}/{tutorial.total}</span>
        <span className="font-bold shrink-0">→</span>
      </button>
    );
  }

  // 剧情预告优先显示（附录 C.7）
  if (upcoming && upcoming.triggerDay > currentDay) {
    const daysLeft = upcoming.triggerDay - currentDay;
    return (
      <div className="action-pill action-pill-info fixed top-[112px] md:top-[60px] left-1/2 -translate-x-1/2 z-30">
        <span>{upcoming.title}</span>
        <span className="opacity-90">{upcoming.hint}</span>
        <span className="font-bold">{daysLeft}天后</span>
      </div>
    );
  }

  return (
    <button
      onClick={() => setActivePanel(quest.panel ?? 'endReport')}
      className="action-pill action-pill-danger fixed top-[112px] left-1/2 -translate-x-1/2 z-30 max-w-[92vw]"
      title={quest.reason}
    >
      <span>主线</span>
      <span className="opacity-90 truncate">{quest.objective}</span>
      <span className="font-mono opacity-70 shrink-0">{quest.progress.done}/{quest.progress.total}</span>
      <span className="font-bold shrink-0">→</span>
    </button>
  );
};

const NotificationGroup: React.FC<{
  title: string;
  notifications: Notification[];
  onRead: (id: string) => void;
}> = ({ title, notifications, onRead }) => (
  <section>
    <div className="flex items-center justify-between px-1 mb-1.5">
      <h3 className="text-[11px] font-semibold text-slate-500">{title}</h3>
      <span className="text-[10px] text-slate-600">{notifications.length}</span>
    </div>
    <div className="space-y-2">
      {notifications.map((n) => (
        <ClickableCard
          key={n.id}
          ariaLabel={`通知：${n.title}`}
          onClick={() => onRead(n.id)}
          className={`p-3 rounded-lg cursor-pointer transition-colors ${
            n.read ? 'bg-slate-800/50' : 'bg-slate-800 border border-slate-700'
          }`}
        >
          <div className="flex items-start gap-2">
            <span className="text-sm">
              {n.type === 'danger' ? '🔴' : n.type === 'warning' ? '🟡' : n.type === 'success' ? '🟢' : '🔵'}
            </span>
            <div className="min-w-0">
              <p className={`text-sm ${n.read ? 'text-slate-400' : 'text-slate-200 font-medium'}`}>
                {n.title}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">{n.message}</p>
              <p className="text-[10px] text-slate-600 mt-1">
                {n.day !== undefined
                  ? `Day ${n.day}`
                  : new Date(n.timestamp).toLocaleString('zh-CN', {
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
              </p>
            </div>
            {!n.read && <span className="w-2 h-2 bg-purple-500 rounded-full flex-shrink-0 mt-1.5" />}
          </div>
        </ClickableCard>
      ))}
    </div>
  </section>
);

const ToggleRow: React.FC<{ label: string; desc: string; value: boolean; onChange: (v: boolean) => void }> = ({
  label,
  desc,
  value,
  onChange,
}) => (
  <div className="flex items-center justify-between gap-3">
    <div>
      <p className="text-sm text-slate-200">{label}</p>
      <p className="text-xs text-slate-500">{desc}</p>
    </div>
    <button
      onClick={() => onChange(!value)}
      aria-label={`${label}${value ? '：开' : '：关'}`}
      className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
        value ? 'bg-purple-600' : 'bg-slate-700'
      }`}
      aria-pressed={value}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform ${
          value ? 'translate-x-5' : ''
        }`}
      />
    </button>
  </div>
);

const SliderRow: React.FC<{ label: string; value: number; onChange: (v: number) => void }> = ({
  label,
  value,
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between">
      <span className="text-sm text-slate-200">{label}</span>
      <span className="text-xs text-slate-500 font-mono">{Math.round(value * 100)}%</span>
    </div>
    <input
      type="range"
      min={0}
      max={1}
      step={0.05}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-purple-500 cursor-pointer"
    />
  </div>
);
