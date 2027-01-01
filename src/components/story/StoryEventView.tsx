import React from 'react';
import { CharacterPortrait } from './CharacterPortrait';
import { scenePortraitForStoryNode, STORY_CHARACTERS } from '../../game/data/storyCharacters';
import type { GameEvent } from '../../game/types';
import type { StoryNodeDef } from '../../game/data/storyNodes';

interface Props {
  event: GameEvent;
  node: StoryNodeDef;
  variantText: string | null;
  required: boolean;
  currentHealth: number;
  onChoice: (choiceId: string) => void;
  onDismiss: () => void;
}

/**
 * 主线剧情的视觉小说式呈现：场景立绘 + 旁白对话框 + 带后果提示的选项。
 * 所有数值/成功率/失败后果提示与原 EventDialog 保持同一口径，只换表现层。
 */
export const StoryEventView: React.FC<Props> = ({
  event,
  node,
  variantText,
  required,
  currentHealth,
  onChoice,
  onDismiss,
}) => {
  const portraitId = scenePortraitForStoryNode(node.id);
  const character = STORY_CHARACTERS[portraitId];
  const palette = character.palette;
  const typeEmoji = event.type === 'risk' ? '🔴' : event.type === 'opportunity' ? '🟢' : '🔵';
  const typeLabel = event.type === 'risk' ? '危机' : event.type === 'opportunity' ? '机会' : '抉择';

  return (
    <div
      data-testid="story-event-view"
      className="fixed inset-0 z-[60] overflow-y-auto text-slate-100"
      style={{
        background: `radial-gradient(circle at 18% 16%, ${palette.bgFrom}33, transparent 44%), radial-gradient(circle at 86% 8%, ${palette.bgTo}55, transparent 48%), linear-gradient(180deg, #0a1016 0%, #0d151d 55%, #080b0f 100%)`,
      }}
    >
      <div className="pointer-events-none absolute right-[-10%] top-[22%] h-80 w-80 rounded-full blur-3xl" style={{ backgroundColor: `${palette.accent}18` }} />
      <div className="relative mx-auto flex min-h-full w-full max-w-4xl flex-col px-4 pb-8 pt-5 sm:px-6 sm:pt-7">
        {/* 顶部章节条 */}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.22em] text-amber-200/85">
              主线剧情 · 第 {node.act} 幕
            </p>
            <h2 className="mt-1 text-xl font-black tracking-tight text-slate-50 sm:text-2xl">{event.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/25 px-3 py-1 text-[11px] text-slate-300">
              <span>{typeEmoji}</span>{typeLabel}
            </span>
            <span className={`rounded-full px-3 py-1 text-[11px] font-semibold ${required ? 'bg-amber-300/15 text-amber-200' : 'bg-white/5 text-slate-400'}`}>
              {required ? '关键抉择 · 必须面对' : '支线剧情'}
            </span>
          </div>
        </header>

        {/* 幕进度 */}
        <div className="mt-3 flex items-center gap-1.5">
          {[1, 2, 3, 4].map((act) => (
            <span
              key={act}
              className={`h-1 flex-1 rounded-full ${
                act < node.act ? 'bg-amber-200/45' : act === node.act ? 'bg-amber-300' : 'bg-white/10'
              }`}
            />
          ))}
        </div>

        {/* 舞台：宽屏双栏（左立绘 / 右对话与选项），窄屏上下堆叠 */}
        <div className="mt-4 grid flex-1 grid-cols-1 gap-3 sm:grid-cols-[164px_minmax(0,1fr)] sm:gap-4">
          <div className="flex items-center gap-3 sm:flex-col sm:items-stretch sm:gap-3">
            <div className="h-36 w-[116px] shrink-0 overflow-hidden rounded-[22px] border border-white/15 bg-white/5 shadow-[0_18px_40px_rgba(0,0,0,0.45)] sm:h-52 sm:w-full">
              <CharacterPortrait character={portraitId} className="h-full w-full" />
            </div>
            <div className="min-w-0 sm:px-1">
              <p className="text-[10px] font-semibold tracking-[0.2em] text-slate-500">场景人物</p>
              <p className="mt-0.5 text-base font-bold text-slate-100">{character.name}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">{character.role}</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">「{character.tagline}」</p>
            </div>
          </div>

          {/* 旁白对话框 */}
          <section className="relative z-10 rounded-[24px] border border-white/12 bg-[#0b1118]/92 p-4 shadow-[0_24px_70px_rgba(0,0,0,0.55)] backdrop-blur-xl sm:p-5">
            <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/45 to-transparent" />
            <span className="inline-flex items-center rounded-full bg-slate-200 px-3 py-1 text-xs font-black text-slate-900">旁白</span>
            <p className="mt-2 text-[15px] leading-7 text-slate-100 sm:text-base">{event.description}</p>
            {variantText && (
              <p className="mt-2 rounded-xl border-l-2 border-amber-300/60 bg-amber-200/[0.06] px-3 py-2 text-sm italic leading-relaxed text-amber-100/90">
                「{variantText}」
              </p>
            )}

            {/* 选择 */}
            <div className="mt-3.5">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-slate-500">你的选择</p>
              <div className="mt-2 space-y-2">
                {event.choices.map((choice) => {
                  const risky = choice.successRate < 0.5 && choice.failEffects.length > 0;
                  const healthDeltas = [...(choice.successEffects ?? []), ...(choice.failEffects ?? [])]
                    .filter((e) => e.type === 'healthScore')
                    .map((e) => e.value);
                  const minHealthDelta = healthDeltas.length > 0 ? Math.min(...healthDeltas) : 0;
                  const fatalHealth = minHealthDelta < 0 && currentHealth + minHealthDelta <= 0;
                  const worstOutcome = risky
                    ? choice.failEffects.reduce(
                        (worst, e) => (e.type === 'gold' && e.value < worst ? e.value : worst),
                        0,
                      )
                    : 0;
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      onClick={() => onChoice(choice.id)}
                      className={`group w-full rounded-2xl border p-3 text-left transition-all cursor-pointer sm:p-3.5 ${
                        risky
                          ? 'border-red-500/60 bg-red-500/[0.06] hover:border-red-400 hover:bg-red-500/10'
                          : 'border-white/10 bg-white/[0.035] hover:border-amber-200/50 hover:bg-amber-200/[0.07]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-sm text-slate-100 group-hover:text-white sm:text-[15px]">{choice.text}</span>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${
                            risky ? 'bg-red-500/20 font-bold text-red-300' : 'bg-slate-700/70 text-slate-400'
                          }`}
                        >
                          {risky && '⚠️ '}成功率 {(choice.successRate * 100).toFixed(0)}%
                        </span>
                      </div>
                      {choice.cost && choice.cost > 0 && (
                        <p className="mt-1 text-xs text-amber-300">💸 费用：${choice.cost}</p>
                      )}
                      {risky && (
                        <p className="mt-1.5 text-xs text-red-300/90">
                          失败：{choice.failEffects.map((e) => e.description).join('；')}
                          {worstOutcome < 0 && '（可能直接破产）'}
                        </p>
                      )}
                      {fatalHealth && (
                        <p className="mt-1.5 text-xs font-bold text-red-300">
                          🚫 健康分可能归零 → 平台直接关店
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {!required && (
              <button
                type="button"
                onClick={onDismiss}
                className="mt-3 w-full py-2 text-center text-xs text-slate-500 transition-colors hover:text-slate-300 cursor-pointer"
              >
                忽略此事件（不推荐）
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
