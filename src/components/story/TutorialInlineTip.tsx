import React from 'react';
import { CharacterPortrait } from './CharacterPortrait';
import { useGameStore } from '../../stores/gameStore';
import { deriveTutorial } from '../../game/systems/Tutorial';

interface Props {
  panel: string;
}

/**
 * 面板内的新手提示条：只在「当前引导步骤正好需要这个面板」时出现，
 * 做完对应动作（例如点了确认定价 / 一键开张）后自动消失。
 */
export const TutorialInlineTip: React.FC<Props> = ({ panel }) => {
  const workflowFlags = useGameStore((s) => s.workflowFlags);
  const orders = useGameStore((s) => s.orders);
  const cashLedger = useGameStore((s) => s.cashLedger);
  const progress = deriveTutorial({ workflowFlags, orders, cashLedger });
  const current = progress.current;

  if (!current || current.panel !== panel) return null;

  return (
    <div
      data-testid="tutorial-inline-tip"
      className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-200/30 bg-[linear-gradient(135deg,rgba(244,201,93,0.14),rgba(61,127,153,0.08))] p-3"
    >
      <div className="h-12 w-10 shrink-0 overflow-hidden rounded-xl border border-amber-100/20 bg-white/5">
        <CharacterPortrait character="azhe" className="h-full w-full" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-950">阿哲提示</span>
          <span className="font-mono text-[10px] text-slate-400">{progress.completed + 1}/{progress.total}</span>
          <span className="text-xs font-semibold text-amber-100">{current.title}</span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-200">{current.why}</p>
      </div>
    </div>
  );
};
