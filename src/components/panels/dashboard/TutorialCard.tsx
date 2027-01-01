import React from 'react';
import { CharacterPortrait } from '../../story/CharacterPortrait';
import { Icon } from '../../ui/Icon';
import type { TutorialProgress } from '../../../game/systems/Tutorial';

interface Props {
  progress: TutorialProgress;
  onAction: () => void;
  onOpenMap: () => void;
}

const SHORT_LABEL: Record<string, string> = {
  price: '算账',
  order: '接单',
  ship: '发货',
  payment: '回款',
  restock: '补货',
  list: '上架',
};

export const TutorialCard: React.FC<Props> = ({ progress, onAction, onOpenMap }) => {
  const current = progress.current;
  if (!current) return null;
  const percent = (progress.completed / progress.total) * 100;

  return (
    <section className="mb-4 overflow-hidden rounded-2xl border border-amber-200/25 bg-[linear-gradient(140deg,rgba(244,201,93,0.11),rgba(61,127,153,0.08)_48%,rgba(15,23,32,0.2))]">
      <div className="px-4 pb-4 pt-4 sm:px-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-200/15 px-2.5 py-1 text-[10px] font-bold tracking-[0.12em] text-amber-200">
            <Icon name="flow" size={12} />
            主线任务
          </span>
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            {progress.completed}/{progress.total}
          </span>
        </div>

        <div className="flex items-start gap-3 sm:gap-4">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-amber-100/20 bg-white/5 sm:h-20 sm:w-20">
            <CharacterPortrait character="azhe" className="h-full w-full" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold tracking-[0.16em] text-teal-200/80">第一章 · 第一笔生意</p>
            <h3 className="mt-0.5 text-base font-bold leading-snug tracking-tight text-slate-100 sm:text-lg">
              {current.title}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-amber-100/90">「{current.mentorLine}」</p>
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-white/[0.07] bg-black/20 p-3">
          <p className="text-[10px] font-semibold tracking-wide text-slate-500">当前目标</p>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-300 sm:text-sm">{current.why}</p>
        </div>

        {/* 6 步路径 */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {progress.steps.map((step) => (
            <span
              key={step.id}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                step.done
                  ? 'bg-emerald-400/15 text-emerald-300'
                  : step.isCurrent
                    ? 'bg-amber-300 text-amber-950'
                    : 'bg-white/[0.04] text-slate-500'
              }`}
            >
              {step.done ? '✓' : step.index + 1} {SHORT_LABEL[step.id] ?? step.title}
            </span>
          ))}
        </div>

        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/25">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-300 to-teal-300 transition-all duration-500"
            style={{ width: `${Math.min(100, percent)}%` }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-amber-200/10 bg-black/15 px-4 py-3 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={onAction}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-sm font-bold text-amber-950 transition-colors hover:bg-amber-200 cursor-pointer"
        >
          继续主线：{current.actionLabel}
          <Icon name="chevron-right" size={15} />
        </button>
        <button
          type="button"
          onClick={onOpenMap}
          className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.04] hover:text-slate-200 cursor-pointer"
        >
          查看 7 步新手路线
        </button>
      </div>
    </section>
  );
};

interface DoneProps {
  onAcknowledge: () => void;
  onOpenMap: () => void;
}

/** 第一章跑通后的庆祝卡：给玩家一个明确的「我学会了」时刻 */
export const TutorialDoneCard: React.FC<DoneProps> = ({ onAcknowledge, onOpenMap }) => (
  <section className="mb-4 overflow-hidden rounded-2xl border border-emerald-300/25 bg-[linear-gradient(135deg,rgba(52,211,153,0.12),rgba(244,201,93,0.08)_55%,rgba(15,23,32,0.2))]">
    <div className="px-4 pb-4 pt-4 sm:px-5">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-2.5 py-1 text-[10px] font-bold tracking-[0.12em] text-emerald-200">
        <Icon name="flow" size={12} />
        主线任务 · 第一章完成
      </span>
      <div className="mt-3 flex items-start gap-3 sm:gap-4">
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-emerald-200/20 bg-white/5 sm:h-20 sm:w-20">
          <CharacterPortrait character="azhe" className="h-full w-full" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold tracking-tight text-slate-100 sm:text-lg">欢迎入门，老板。</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-amber-100/90">
            「算账 → 接单 → 发货 → 回款 → 补货 → 上架。这一圈跑下来，你就不再是只会点按钮的新手了。接下来的路，自己决定先做哪件事。」
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {['算账', '接单', '发货', '回款', '补货', '上架'].map((label) => (
          <span key={label} className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            ✓ {label}
          </span>
        ))}
      </div>
    </div>
    <div className="flex flex-col gap-2 border-t border-emerald-200/10 bg-black/15 px-4 py-3 sm:flex-row sm:items-center">
      <button
        type="button"
        onClick={onAcknowledge}
        className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-300 px-4 py-2.5 text-sm font-bold text-emerald-950 transition-colors hover:bg-emerald-200 cursor-pointer"
      >
        知道了，进入主线
        <Icon name="chevron-right" size={15} />
      </button>
      <button
        type="button"
        onClick={onOpenMap}
        className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.04] hover:text-slate-200 cursor-pointer"
      >
        查看 7 步新手路线
      </button>
    </div>
  </section>
);
