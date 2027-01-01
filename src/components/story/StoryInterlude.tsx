import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CharacterPortrait } from './CharacterPortrait';
import { buildInterludeScript, type InterludeId } from '../../game/data/storyInterludes';
import {
  speakerName,
  speakerPortrait,
  type StorySpeakerId,
} from '../../game/data/storyCharacters';
import type { DifficultyId, IdentityId, RegionId } from '../../game/types';

interface Props {
  interludeId: InterludeId;
  identityId?: IdentityId;
  difficultyId?: DifficultyId;
  regionId: RegionId;
  day: number;
  onFinish: () => void;
}

const SPEAKER_TONE: Record<StorySpeakerId, string> = {
  protagonist: 'bg-amber-300 text-amber-950',
  azhe: 'bg-teal-300 text-teal-950',
  lanjie: 'bg-rose-300 text-rose-950',
  narrator: 'bg-slate-200 text-slate-900',
};

/**
 * 幕间小剧场：每一幕开头的一段日常对话（阿哲 / 兰姐 / 主角）。
 * 只负责表现层；选择只影响前辈的回复，不修改经营数值。
 */
export const StoryInterlude: React.FC<Props> = ({
  interludeId,
  identityId,
  regionId,
  day,
  onFinish,
}) => {
  const script = useMemo(
    () => buildInterludeScript({ interludeId, identityId, regionId, day }),
    [interludeId, identityId, regionId, day],
  );
  const beats = script.beats;
  const [index, setIndex] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(0);

  const safeIndex = Math.min(index, beats.length - 1);
  const beat = beats[safeIndex];
  const isLastBeat = safeIndex >= beats.length - 1;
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

  const portrait = speakerPortrait(speaker ?? 'narrator') ?? 'azhe';
  const portraitDim = speaker ? 0 : 0.35;

  useEffect(() => {
    setVisibleCount(0);
    const text = dialogueText;
    if (!text) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setVisibleCount(text.length);
      return;
    }
    // 选择后的回复直接显示全文，避免选完还要等打字机
    if (choiceBeat && selectedOption) {
      setVisibleCount(text.length);
      return;
    }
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
  }, [safeIndex]);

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

  const progress = ((safeIndex + 1) / beats.length) * 100;
  const nameLabel = speaker ? speakerName(speaker, identityId) : '旁白';

  return (
    <div
      data-testid="story-interlude"
      className="fixed inset-0 z-[65] overflow-hidden bg-[#0c1117] text-slate-100"
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_16%_16%,rgba(61,127,153,0.32),transparent_42%),radial-gradient(circle_at_84%_12%,rgba(244,201,93,0.18),transparent_44%),linear-gradient(180deg,#0c1117_0%,#111a22_56%,#080b0f_100%)]" />
      <div className="pointer-events-none absolute right-[-10%] top-[35%] h-[420px] w-[420px] rounded-full bg-teal-400/10 blur-3xl" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/70 to-transparent" />

      <header className="absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-3 px-4 pt-4 sm:px-7 sm:pt-6">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.24em] text-amber-200/85">
            幕间 · {script.chapterLabel}
          </p>
          <p className="mt-1 truncate text-xs text-slate-400">{script.locationLabel} · {script.title}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden rounded-full border border-white/10 bg-black/25 px-3 py-1 font-mono text-[11px] text-slate-400 sm:inline-flex">
            {safeIndex + 1} / {beats.length}
          </span>
          <button
            type="button"
            onClick={onFinish}
            className="rounded-full border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-white/20 hover:text-white cursor-pointer"
          >
            跳过
          </button>
        </div>
      </header>
      <div className="absolute inset-x-0 top-[58px] z-30 h-[2px] bg-white/[0.06] sm:top-[70px]">
        <div
          className="h-full bg-gradient-to-r from-teal-300 to-amber-300 transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="relative z-10 mx-auto flex h-full w-full max-w-5xl flex-col px-4 pb-4 pt-20 sm:px-8 sm:pb-6 sm:pt-24">
        <div className="flex min-h-0 flex-1 items-end justify-center md:justify-start md:pl-8">
          <CharacterPortrait
            character={portrait}
            dim={portraitDim}
            className="h-[28vh] min-h-[180px] max-h-[340px] w-auto aspect-[4/5] transition-all duration-300"
          />
        </div>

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
            {speaker === 'lanjie' && <span className="text-[11px] text-slate-500">工厂老板 · 货源</span>}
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
                {isLastBeat ? '回到经营' : '继续'}
                <span aria-hidden="true">→</span>
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
