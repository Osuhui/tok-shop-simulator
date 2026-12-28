import React, { useState } from 'react';
import { useGameStore } from '../../stores/gameStore';
import { useTimeStore } from '../../stores/timeStore';
import { useUIStore } from '../../stores/uiStore';
import { formatGold, formatDay } from '../../utils/format';
import { ProgressBar } from '../ui/ProgressBar';
import type { GameSpeed } from '../../game/types';
import { summarizeReceivables } from '../../game/systems/Receivables';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/Icon';
import { countActionableUnread } from '../../game/systems/NotificationSystem';

const speeds: GameSpeed[] = ['pause', '1x', '2x', '4x', '8x'];

export const TopBar: React.FC = () => {
  const player = useGameStore(s => s.player);
  const gameSpeed = useGameStore(s => s.gameSpeed);
  const dayProgress = useTimeStore(s => s.dayProgress);
  const setGameSpeed = useGameStore(s => s.setGameSpeed);
  const skipToNextDay = useGameStore(s => s.skipToNextDay);
  const gamePhase = useGameStore(s => s.gamePhase);
  const notifications = useGameStore(s => s.notifications);
  useGameStore(s => s.orders);
  const receivables = summarizeReceivables(useGameStore.getState());
  const toggleNotifications = useUIStore(s => s.toggleNotifications);
  const toggleSettings = useUIStore(s => s.toggleSettings);
  const [collapsed, setCollapsed] = useState(false);

  // 角标只提醒会改变决策的「待处理」通知；经营流水/成就等仍记在通知中心，不抢注意力
  const unreadCount = countActionableUnread(notifications);

  return (
    <div className="hud-surface fixed top-0 left-0 right-0 z-40 pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 py-2 md:px-5">
        <button
          onClick={() => setCollapsed(value => !value)}
          aria-label={collapsed ? '展开资源栏' : '收起资源栏'}
          className="flex shrink-0 items-center gap-2.5 cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-300 text-sm font-black tracking-tight text-lime-950 shadow-[0_8px_24px_rgba(190,242,100,0.16)]">
            TS
          </span>
          <span className="hidden text-left sm:block">
            <span className="block text-sm font-bold leading-tight tracking-tight text-slate-100">TokShop</span>
            <span className="block text-[10px] leading-tight text-slate-500">跨境小店模拟器</span>
          </span>
          <span className="hud-chip font-mono text-[11px] text-slate-300">{formatDay(player.day)}</span>
        </button>

        {!collapsed && (
          <div className="order-3 flex w-full min-w-0 items-center justify-center gap-1.5 md:order-none md:w-auto md:gap-2">
            <ResourceChip icon="coins" value={formatGold(player.gold)} tone="text-amber-300" label="当前资金" visibleLabel="现金" />
            {receivables.totalAmount > 0 && (
              <ResourceChip
                icon="clock"
                value={formatGold(receivables.totalAmount)}
                tone="text-teal-300"
                label={`在途应收，预计 Day ${receivables.earliestPaymentDay} 起到账`}
                className="hidden xl:inline-flex"
              />
            )}
            <HealthBadge value={player.healthScore} />
            <ResourceChip icon="star" value={String(player.reputation)} tone="text-slate-300" label="声誉" className="hidden md:inline-flex" />
            <span className="hud-chip border-purple-300/20 bg-purple-300/10 font-semibold text-purple-200">Lv.{player.shopLevel}</span>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1 md:gap-1.5">
          <div className="hidden md:block">
            <ProgressBar value={dayProgress} max={1} color="#bef264" height="h-1.5" />
          </div>

          <div className="flex items-center rounded-xl border border-white/10 bg-white/[0.035] p-0.5">
            {speeds.map(speed => (
              <button
                key={speed}
                aria-label={speed === 'pause' ? '暂停' : `${speed} 速度`}
                aria-pressed={gameSpeed === speed}
                onClick={() => setGameSpeed(speed)}
                className={`min-w-7 rounded-lg px-1.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                  gameSpeed === speed
                    ? 'bg-purple-300 text-lime-950 shadow-sm'
                    : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {speed === 'pause' ? 'Ⅱ' : speed}
              </button>
            ))}
          </div>

          <button
            onClick={skipToNextDay}
            disabled={gamePhase !== 'playing'}
            aria-label="跳过一天"
            title="跳过一天"
            className="icon-button hidden disabled:cursor-not-allowed disabled:opacity-30 sm:inline-flex"
          >
            <Icon name="skip" size={17} />
          </button>

          <button onClick={toggleNotifications} aria-label="通知中心" className="icon-button relative">
            <Icon name="bell" size={18} />
            {unreadCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 min-w-[17px] rounded-full bg-rose-400 px-1 text-[10px] font-bold leading-[17px] text-rose-950">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          <button onClick={toggleSettings} aria-label="设置" className="icon-button">
            <Icon name="settings" size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};

const ResourceChip: React.FC<{ icon: IconName; value: string; tone: string; label: string; visibleLabel?: string; className?: string }> = ({
  icon,
  value,
  tone,
  label,
  visibleLabel,
  className = '',
}) => (
  <div className={`hud-chip ${className}`} title={label} aria-label={label}>
    <Icon name={icon} size={14} className={tone} />
    {visibleLabel && <span className="text-[10px] text-slate-500">{visibleLabel}</span>}
    <span className={`font-mono text-[12px] font-bold tabular-nums ${tone}`}>{value}</span>
  </div>
);

const HealthBadge: React.FC<{ value: number }> = ({ value }) => {
  const color = value >= 4 ? '#34d399' : value >= 3 ? '#fbbf24' : '#fb7185';
  return (
    <div className="hud-chip" title={`健康分 ${value.toFixed(1)} / 5`} aria-label={`健康分 ${value.toFixed(1)}`}>
      <Icon name="heart" size={14} className={value >= 3 ? 'text-rose-300' : 'text-rose-400'} />
      <div className="hidden w-9 sm:block md:w-11">
        <ProgressBar value={value} max={5} color={color} height="h-1.5" />
      </div>
      <span className="font-mono text-[11px] font-bold text-slate-300">{value.toFixed(1)}</span>
    </div>
  );
};
