import React, { useMemo } from 'react';
import { Modal } from '../ui/Modal';
import { useGameStore } from '../../stores/gameStore';
import { ALL_STORY_NODES, getVariantText } from '../../game/data/storyNodes';
import { isRequiredStoryNode } from '../../game/engine/StoryDirector';
import { StoryEventView } from '../story/StoryEventView';
import type { RelationId } from '../../game/types';

export const EventDialog: React.FC = () => {
  const activeEvent = useGameStore(s => s.activeEvent);
  const resolveEvent = useGameStore(s => s.resolveEvent);
  const dismissEvent = useGameStore(s => s.dismissEvent);
  const state = useGameStore.getState();
  const currentHealth = useGameStore(s => s.player.healthScore);

  // 检查是否为剧情节点，获取变体文本（必须在早期 return 之前调用 hooks）
  const storyNode = useMemo(() => {
    if (!activeEvent) return null;
    return ALL_STORY_NODES.find((n) => n.id === activeEvent.id);
  }, [activeEvent]);
  const variantText = useMemo(() => {
    if (!activeEvent || !storyNode?.variants) return null;
    const target = Object.keys(storyNode.variants)[0] as RelationId | undefined;
    if (!target) return null;
    return getVariantText(storyNode, state, target);
  }, [activeEvent, storyNode, state]);

  if (!activeEvent) return null;

  const required = isRequiredStoryNode(activeEvent.id) || Boolean(storyNode?.id.startsWith('open_'));

  const handleChoice = (choiceId: string) => {
    // 不重置速度：事件期间 gamePhase='event' 本身就会暂停推进，结算后恢复玩家原来选的速度
    resolveEvent(choiceId);
  };

  const handleDismiss = () => {
    dismissEvent();
  };

  // 主线剧情节点走视觉小说式舞台；随机事件保留轻量弹窗，避免打断日常经营节奏。
  if (storyNode) {
    return (
      <StoryEventView
        event={activeEvent}
        node={storyNode}
        variantText={variantText}
        required={required}
        currentHealth={currentHealth}
        onChoice={handleChoice}
        onDismiss={handleDismiss}
      />
    );
  }

  const typeEmoji = activeEvent.type === 'risk' ? '🔴' : activeEvent.type === 'opportunity' ? '🟢' : '🔵';
  const typeColor = activeEvent.type === 'risk' ? 'text-red-400' : activeEvent.type === 'opportunity' ? 'text-emerald-400' : 'text-blue-400';

  return (
    <Modal isOpen={true} onClose={required ? () => {} : handleDismiss} title={`${typeEmoji} 突发事件`} maxWidth="max-w-lg">
      <div className="space-y-4">
        {/* 事件标题 */}
        <div>
          <h3 className={`text-lg font-bold ${typeColor}`}>{activeEvent.title}</h3>
          <p className="text-sm text-slate-400 mt-2">{activeEvent.description}</p>
          {/* 剧情节点变体文本（附录 C.4） */}
          {variantText && (
            <p className="text-sm text-amber-400/80 mt-2 italic">"{variantText}"</p>
          )}
        </div>

        {/* 选择 */}
        <div className="space-y-2">
          <p className="text-xs text-slate-500 font-medium">请做出选择：</p>
          {activeEvent.choices.map(choice => {
            // 低成功率 + 有失败后果 = 需要一眼看出来的赌局。
            // 光靠灰色小字写"成功率 5%"不够醒目，新手会当成普通选项点下去（Round 11 §3.2）。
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
                onClick={() => handleChoice(choice.id)}
                className={`w-full text-left p-4 rounded-xl border bg-slate-800/50 cursor-pointer transition-all group ${
                  risky
                    ? 'border-red-500/60 hover:border-red-400 hover:bg-red-500/10'
                    : 'border-slate-700 hover:border-purple-500 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="text-sm text-slate-200 group-hover:text-white">{choice.text}</span>
                  <span
                    className={`text-xs px-2 py-0.5 rounded whitespace-nowrap ${
                      risky ? 'bg-red-500/20 text-red-300 font-bold' : 'text-slate-500 bg-slate-700'
                    }`}
                  >
                    {risky && '⚠️ '}成功率 {(choice.successRate * 100).toFixed(0)}%
                  </span>
                </div>
                {choice.cost && choice.cost > 0 && (
                  <p className="text-xs text-amber-400 mt-1">💸 费用：${choice.cost}</p>
                )}
                {risky && (
                  <p className="text-xs text-red-400/90 mt-1.5">
                    失败：{choice.failEffects.map((e) => e.description).join('；')}
                    {worstOutcome < 0 && '（可能直接破产）'}
                  </p>
                )}
                {fatalHealth && (
                  <p className="text-xs font-bold text-red-400 mt-1.5">
                    🚫 健康分可能归零 → 平台直接关店
                  </p>
                )}
              </button>
            );
          })}
        </div>

        {/* 必跑剧情必须做出选择，不能跳过 */}
        {!required && (
          <button
            onClick={handleDismiss}
            className="w-full text-center text-xs text-slate-600 hover:text-slate-400 py-2 cursor-pointer transition-colors"
          >
            忽略此事件（不推荐）
          </button>
        )}
      </div>
    </Modal>
  );
};
