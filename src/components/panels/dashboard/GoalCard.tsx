import React from 'react';
import { ProgressBar } from '../../ui/ProgressBar';
import { RingProgress } from './widgets';
import { formatGold } from '../../../utils/format';
import { estimateDaysToNetWorth } from '../../../game/engine/projection';
import { getLevelUpRequirement } from '../../../game/engine/formulas';
import { getLevelProgress } from '../../../game/systems/ShopSystem';
import type { GameGoal, PlayerState } from '../../../game/types';

interface Props {
  player: PlayerState;
  goal: GameGoal;
  netWorth: number;
  netWorthHistory: number[] | undefined;
}

/** 经营目标：等级/净资产进度、环形速览与达标天数推演 */
export const GoalCard: React.FC<Props> = ({ player, goal, netWorth, netWorthHistory }) => {
  const levelRatio = goal.shopLevel > 0 ? player.shopLevel / goal.shopLevel : 0;
  const worthRatio = goal.netWorth > 0 ? netWorth / goal.netWorth : 0;
  const levelAchieved = player.shopLevel >= goal.shopLevel;
  const worthAchieved = netWorth >= goal.netWorth;
  const stageFeedback = levelAchieved && worthAchieved
    ? '目标已达成，等待终局/剧情'
    : worthAchieved
      ? '净资产已达标，继续提升店铺等级'
      : levelAchieved
        ? '店铺等级已达标，继续积累净资产'
        : null;

  return (
    <div className="glass-panel mb-4 bg-gradient-to-r from-emerald-500/3 to-purple-500/3">
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-bold text-emerald-400">🏁 经营目标</h4>
        <span className="text-xs text-slate-500 font-mono">
          Day {player.day} / {goal.day}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-4 mb-3">
        <div>
          <ProgressBar
            label="店铺等级"
            value={player.shopLevel}
            max={goal.shopLevel}
            display={`Lv.${player.shopLevel} / ${goal.shopLevel}`}
            color="#a855f7"
            glow
          />
          <div className="mt-2" />
          <ProgressBar
            label="净资产"
            value={netWorth}
            max={goal.netWorth}
            display={`${formatGold(netWorth)} / ${formatGold(goal.netWorth)}`}
            color="#10b981"
            glow
          />
        </div>
        <div className="flex items-center justify-center gap-4">
          <RingProgress pct={levelRatio} color="#a855f7" label="等级" />
          <RingProgress pct={worthRatio} color="#10b981" label="资产" />
        </div>
      </div>
      {stageFeedback && (
        <output className={`block mb-3 rounded-lg px-3 py-2 text-xs ${levelAchieved && worthAchieved ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'}`}>
          {stageFeedback}
        </output>
      )}
      {netWorthHistory && <EtaRow player={player} goal={goal} netWorth={netWorth} history={netWorthHistory} />}
    </div>
  );
};

const EtaRow: React.FC<{
  player: PlayerState;
  goal: GameGoal;
  netWorth: number;
  history: number[];
}> = ({ player, goal, netWorth, history }) => {
  const eta = estimateDaysToNetWorth(history, goal.netWorth);
  const levelRatio = goal.shopLevel > 0 ? player.shopLevel / goal.shopLevel : 0;
  const worthRatio = goal.netWorth > 0 ? netWorth / goal.netWorth : 0;
  const bottleneck = worthRatio < levelRatio ? '净资产' : '店铺等级';
  const req = getLevelUpRequirement(player.shopLevel);
  const levelProgress = getLevelProgress(player);
  const needsRevenue = Math.max(0, req.revenueRequired - levelProgress.revenue);
  const needsOrders = Math.max(0, req.ordersRequired - levelProgress.orders);

  return (
    <div className="mt-3 pt-3 border-t border-slate-700/30 text-xs space-y-1.5">
      <div className="flex items-center justify-between text-slate-400">
        <span>{eta !== null ? `📈 预计 Day ${player.day + eta} 达标` : '📉 增速不足 — 需更多订单'}</span>
        <span className="text-amber-400">瓶颈：{bottleneck}</span>
      </div>
      <p className="text-slate-500">
        下次升级差（本等级内新增）：营收 {formatGold(needsRevenue)} · 订单 {needsOrders} 单 · 金币 {formatGold(req.goldCost)}
      </p>
    </div>
  );
};
