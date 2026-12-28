import React from 'react';
import { Icon } from '../../ui/Icon';
import type { MainQuest } from '../../../game/systems/MainQuest';

interface Props {
  quest: MainQuest;
  onContinue: () => void;
  onOpenMap: () => void;
}

export const MainQuestCard: React.FC<Props> = ({ quest, onContinue, onOpenMap }) => {
  const progress = quest.progress.total > 0 ? (quest.progress.done / quest.progress.total) * 100 : 0;

  return (
    <section className="mb-4 overflow-hidden rounded-2xl border border-purple-300/20 bg-purple-300/[0.055]">
      <div className="px-4 pb-4 pt-4 sm:px-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-300/10 px-2.5 py-1 text-[10px] font-bold tracking-[0.12em] text-purple-200">
            <Icon name="flow" size={12} />
            主线任务
          </span>
          <span className="font-mono text-[11px] tabular-nums text-slate-500">
            {quest.progress.done}/{quest.progress.total}
          </span>
        </div>

        <h3 className="text-lg font-bold tracking-tight text-slate-100">{quest.chapter}</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{quest.chapterGoal}</p>

        <div className="mt-4 rounded-xl border border-white/[0.07] bg-black/15 p-3">
          <p className="text-[10px] font-semibold tracking-wide text-slate-500">当前目标</p>
          <p className="mt-1 text-sm font-semibold text-purple-100">{quest.objective}</p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{quest.reason}</p>
          <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-emerald-300">
            <Icon name="sparkles" size={13} />
            {quest.reward}
          </p>
        </div>

        {quest.storyBeat && (
          <div className="mt-3 border-l-2 border-purple-300/30 pl-3 text-[11px] leading-relaxed text-slate-500">
            <span className="font-medium text-slate-400">上次剧情 · Day {quest.storyBeat.day} · {quest.storyBeat.title}</span>
            <p className="mt-0.5">你选择了：{quest.storyBeat.choice}</p>
          </div>
        )}

        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-black/25">
          <div
            className="h-full rounded-full bg-gradient-to-r from-purple-300 to-teal-300 transition-all duration-500"
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-purple-300/10 bg-black/10 px-4 py-3 sm:flex-row sm:items-center">
        <button
          onClick={onContinue}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-purple-300 px-4 py-2.5 text-sm font-bold text-lime-950 cursor-pointer transition-colors hover:bg-purple-200"
        >
          {quest.finished ? '去看归因报告' : '继续主线'}
          <Icon name="chevron-right" size={15} />
        </button>
        <button
          onClick={onOpenMap}
          className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-medium text-slate-400 cursor-pointer transition-colors hover:bg-white/[0.04] hover:text-slate-200"
        >
          查看 7 步新手路线
        </button>
      </div>
    </section>
  );
};
