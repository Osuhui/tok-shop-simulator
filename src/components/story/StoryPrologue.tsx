import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CharacterPortrait } from './CharacterPortrait';
import { buildPrologueScript } from '../../game/data/storyPrologue';
import {
  speakerName,
  speakerPortrait,
  type StorySpeakerId,
} from '../../game/data/storyCharacters';
import type { DifficultyId, IdentityId, RegionId } from '../../game/types';

interface Props {
  identityId?: IdentityId;
  difficultyId?: DifficultyId;
  regionId: RegionId;
  day: number;
  startingCash: number;
  goal?: { day: number; shopLevel: number; netWorth: number } | null;
  onFinish: () => void;
  /** 跳过序章：只标记已读并回到看板，不直接把玩家塞进某个面板 */
  onSkip?: () => void;
}

const SPEAKER_TONE: Record<StorySpeakerId, string> = {
  protagonist: 'bg-amber-300 text-amber-950',
  azhe: 'bg-teal-300 text-teal-950',
  lanjie: 'bg-rose-300 text-rose-950',
  narrator: 'bg-slate-200 text-slate-900',
};

export const StoryPrologue: React.FC<Props> = ({
  identityId,
  difficultyId,
  regionId,
  day,
  startingCash,
  goal,
  onFinish,
  onSkip,
}) => {
  const script = useMemo(
    () => buildPrologueScript({ identityId, difficultyId, regionId, day, startingCash, goal }),
    [identityId, difficultyId, regionId, day, startingCash, goal],
  );
  const beats = script.beats;
  const [index, setIndex] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(0);
  const beat = beats[Math.min(index, beats.length - 1)];
  const isLastBeat = index >= beats.length - 1;

  const choiceBeat = beat.kind === 'choice' ? beat : null;
  const selectedOption = choiceBeat?.options.find((o) => o.id === selectedChoice) ?? null;
  const speaker: StorySpeakerId | null =
    beat.kind === 'line'
      ? beat.speaker
      : choiceBeat && selectedOption
        ? selectedOption.replySpeaker ?? 'azhe'
        : null;
  const dialogueText =
    beat.kind === 'narration'
      ? beat.text
      : beat.kind === 'line'
        ? beat.text
        : selectedOption
          ? selectedOption.reply
          : beat.prompt;

  const portrait = speakerPortrait(speaker ?? 'protagonist') ?? 'xiaoman';
  const portraitDim = speaker ? 0 : 0.35;

  // 打字机：只做视觉呈现，不阻塞继续按钮与选项。
  useEffect(() => {
    setVisibleCount(0);
    const text = dialogueText;
    if (!text) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setVisibleCount(text.length);
      return;
    }
    // 选择后的回复直接显示全文，避免玩家选完还要等打字机
    if (choiceBeat && selectedOption) {
      setVisibleCount(text.length);
      return;
    }
    setVisibleCount(0);
    const timer = window.setInterval(() => {
      setVisibleCount((count) => {
        if (count >= text.length) {
          window.clearInterval(timer);
          return count;
        }
        return count + 1;
      });
    }, 18);
    return () => window.clearInterval(timer);
  }, [choiceBeat, dialogueText, selectedOption]);

  useEffect(() => {
    setSelectedChoice(null);
  }, [index]);

  const advance = useCallback(() => {
    if (choiceBeat && !selectedOption) return;
    if (isLastBeat) {
      onFinish();
      return;
    }
    setIndex((value) => Math.min(value + 1, beats.length - 1));
  }, [beats.length, choiceBeat, isLastBeat, onFinish, selectedOption]);

  const revealOrAdvance = () => {
    if (visibleCount < dialogueText.length) {
      setVisibleCount(dialogueText.length);
      return;
    }
    advance();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (beat.kind === 'choice' && !selectedOption) return;
      event.preventDefault();
      advance();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advance, beat.kind, selectedOption]);

  const progress = ((index + 1) / beats.length) * 100;
  const nameLabel = speaker ? speakerName(speaker, identityId) : '旁白';
  const nextLabel = isLastBeat
    ? '去算第一笔账'
    : choiceBeat && selectedOption
      ? '继续'
      : '继续';

  return (
    <div
      data-testid="story-prologue"
      className="fixed inset-0 z-[70] overflow-hidden bg-[#0c1117] text-slate-100"
    >
      {/* 场景背景：凌晨出租屋的暖灯与窗 */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(244,201,93,0.22),transparent_42%),radial-gradient(circle_at_82%_10%,rgba(61,127,153,0.34),transparent_46%),linear-gradient(180deg,#0c1117_0%,#111a22_56%,#080b0f_100%)]" />
      <div className="pointer-events-none absolute right-[8%] top-[12%] hidden h-[42%] w-[34%] rounded-t-[26px] border border-white/10 bg-[linear-gradient(180deg,rgba(139,211,208,0.16),rgba(13,24,32,0.4))] md:block">
        <div className="absolute inset-x-4 top-4 bottom-10 rounded-t-[18px] border border-white/[0.07] bg-[linear-gradient(180deg,rgba(11,20,28,0.4),rgba(236,196,116,0.06))]">
          <div className="absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-200/30 blur-md" />
          <div className="absolute inset-x-0 bottom-0 h-[38%] bg-[linear-gradient(180deg,transparent,rgba(4,8,12,0.82))]" />
          <div className="absolute bottom-[32%] left-[18%] h-6 w-2 rounded-t-sm bg-black/50" />
          <div className="absolute bottom-[30%] left-[30%] h-9 w-3 rounded-t-sm bg-black/45" />
          <div className="absolute bottom-[33%] right-[24%] h-7 w-2 rounded-t-sm bg-black/50" />
        </div>
        <div className="absolute inset-x-5 bottom-2 flex items-center justify-center gap-2 text-[10px] tracking-[0.28em] text-slate-400/70">
          <span>凌晨 02:14</span>
          <span className="h-1 w-1 rounded-full bg-amber-200/60" />
          <span>雨</span>
        </div>
      </div>
      <div className="pointer-events-none absolute left-[-10%] top-[35%] h-[420px] w-[420px] rounded-full bg-amber-400/10 blur-3xl" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/70 to-transparent" />

      {/* 顶栏 */}
      <header className="absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-3 px-4 pt-4 sm:px-7 sm:pt-6">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.24em] text-amber-200/85">{script.chapterLabel}</p>
          <p className="mt-1 truncate text-xs text-slate-400">{script.locationLabel} · {script.title}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden rounded-full border border-white/10 bg-black/25 px-3 py-1 font-mono text-[11px] text-slate-400 sm:inline-flex">
            {index + 1} / {beats.length}
          </span>
          <button
            type="button"
            onClick={onSkip ?? onFinish}
            className="rounded-full border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-white/20 hover:text-white cursor-pointer"
          >
            跳过序章
          </button>
        </div>
      </header>
      <div className="absolute inset-x-0 top-[58px] z-30 h-[2px] bg-white/[0.06] sm:top-[70px]">
        <div className="h-full bg-gradient-to-r from-amber-300 to-teal-300 transition-all duration-500" style={{ width: `${progress}%` }} />
      </div>

      {/* 主舞台 */}
      <div className="relative z-10 mx-auto flex h-full w-full max-w-5xl flex-col px-4 pb-4 pt-20 sm:px-8 sm:pb-6 sm:pt-24">
        <div className="flex min-h-0 flex-1 items-end justify-center md:justify-start md:pl-8">
          <CharacterPortrait
            character={portrait}
            dim={portraitDim}
            className="h-[30vh] min-h-[190px] max-h-[360px] w-auto aspect-[4/5] transition-all duration-300"
          />
        </div>

        {/* 对话框 */}
        <section
          className={`relative z-20 -mt-4 w-full rounded-[26px] border border-amber-100/15 bg-[#0d131a]/92 p-4 shadow-[0_24px_70px_rgba(0,0,0,0.55)] backdrop-blur-xl sm:-mt-7 sm:p-6 ${
            choiceBeat && !selectedOption ? 'min-h-[220px]' : 'min-h-[150px]'
          }`}
        >
          <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/50 to-transparent" />
          <div className="mb-2 flex items-center gap-2">
            <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-black tracking-wide ${SPEAKER_TONE[speaker ?? 'narrator']}`}>
              {nameLabel}
            </span>
            {speaker === 'azhe' && <span className="text-[11px] text-slate-500">前跨境运营 · 带路人</span>}
            {speaker === 'protagonist' && <span className="text-[11px] text-slate-500">这家小店的老板</span>}
          </div>

          {beat.kind === 'narration' && (
            <button
              type="button"
              onClick={revealOrAdvance}
              className="block min-h-[56px] w-full cursor-pointer text-left text-[15px] italic leading-7 text-slate-300 sm:text-base"
            >
              {dialogueText.slice(0, visibleCount)}
              {visibleCount < dialogueText.length && <span className="ml-0.5 animate-pulse text-amber-300">▍</span>}
            </button>
          )}

          {beat.kind === 'line' && (
            <button
              type="button"
              onClick={revealOrAdvance}
              className="block min-h-[56px] w-full cursor-pointer text-left text-[15px] leading-7 text-slate-100 sm:text-base"
            >
              {dialogueText.slice(0, visibleCount)}
              {visibleCount < dialogueText.length && <span className="ml-0.5 animate-pulse text-amber-300">▍</span>}
            </button>
          )}

          {choiceBeat && (
            <div>
              {!selectedOption ? (
                <>
                  <button
                    type="button"
                    onClick={revealOrAdvance}
                    className="block w-full cursor-pointer text-left text-[15px] leading-7 text-slate-100 sm:text-base"
                  >
                    {choiceBeat.prompt.slice(0, visibleCount)}
                    {visibleCount < choiceBeat.prompt.length && <span className="ml-0.5 animate-pulse text-amber-300">▍</span>}
                  </button>
                  <div className="mt-3 grid gap-2">
                    {choiceBeat.options.map((option, optionIndex) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setVisibleCount(option.reply.length);
                          setSelectedChoice(option.id);
                        }}
                        className="group flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-left text-sm text-slate-200 transition-all hover:border-amber-200/50 hover:bg-amber-200/10 hover:text-white cursor-pointer"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-200/15 font-mono text-[11px] font-bold text-amber-200 group-hover:bg-amber-200 group-hover:text-amber-950">
                          {'ABC'[optionIndex] ?? optionIndex + 1}
                        </span>
                        <span>{option.text}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={revealOrAdvance}
                    className="block min-h-[56px] w-full cursor-pointer text-left text-[15px] leading-7 text-slate-100 sm:text-base"
                  >
                    {dialogueText.slice(0, visibleCount)}
                    {visibleCount < dialogueText.length && <span className="ml-0.5 animate-pulse text-amber-300">▍</span>}
                  </button>
                  <p className="mt-2 text-[11px] text-slate-500">你选择了：{selectedOption.text}</p>
                </>
              )}
            </div>
          )}

          {(!choiceBeat || selectedOption) && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="hidden text-[11px] text-slate-500 sm:inline">点击文字显示全文 · 空格键继续</span>
              <button
                type="button"
                onClick={advance}
                className="ml-auto inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2 text-sm font-bold text-amber-950 transition-colors hover:bg-amber-200 cursor-pointer"
              >
                {nextLabel}
                <span aria-hidden="true">→</span>
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
