import React from 'react';
import { Modal } from '../ui/Modal';
import { useGameStore } from '../../stores/gameStore';
import { SANDBOX_DISCLAIMER } from '../../game/data/sandboxDisclaimer';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /**
   * 玩家主动点了"查看参数对照表"时调用。
   * 首启 effect 会在声明关闭后自动打开流程地图，若不让它知道玩家已经
   * 自己选了要看什么，benchmarks 会立刻被 flow 覆盖掉（Round 11 §6.4）。
   */
  onClaimFlowIntro: () => void;
}

/**
 * 首启一次性声明（P0-4）
 * - 只弹一次（localStorage 持久化，跨存档不重复打扰）
 * - 可跳过（"跳过这段说明"与关闭都算看过）
 * - 目的不是免责，而是校正预期：游戏里的天数/费用是简化值
 */
export const SandboxDisclaimer: React.FC<Props> = ({ isOpen, onClose, onClaimFlowIntro }) => {
  const setActivePanel = useGameStore((s) => s.setActivePanel);

  const handleOpenBenchmark = () => {
    onClaimFlowIntro();
    setActivePanel('benchmarks');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`⚠️ ${SANDBOX_DISCLAIMER.title}`} maxWidth="max-w-md">
      <div className="space-y-3">
        <ul className="space-y-2">
          {SANDBOX_DISCLAIMER.points.map((point) => (
            <li key={point} className="flex items-start gap-2 text-xs text-slate-300 leading-relaxed">
              <span className="text-amber-400 shrink-0 mt-0.5">•</span>
              {/* 轻量处理 **强调**：避免引入 markdown 依赖 */}
              <span>{renderEmphasis(point)}</span>
            </li>
          ))}
        </ul>

        <div className="flex gap-2 pt-2">
          <button
            onClick={onClose}
            className="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs py-2 rounded-lg cursor-pointer transition-colors"
          >
            {SANDBOX_DISCLAIMER.skip}
          </button>
          <button
            onClick={handleOpenBenchmark}
            className="flex-1 bg-purple-600 hover:bg-purple-700 text-white text-xs py-2 rounded-lg cursor-pointer transition-colors"
          >
            查看参数对照表
          </button>
        </div>

        <button
          onClick={onClose}
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium py-2.5 rounded-lg cursor-pointer transition-colors"
        >
          {SANDBOX_DISCLAIMER.accept}
        </button>
      </div>
    </Modal>
  );
};

/** 把 **文字** 渲染成高亮（只支持这一种标记，够用且零依赖） */
function renderEmphasis(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((part) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <span key={part} className="text-amber-300 font-medium">
        {part.slice(2, -2)}
      </span>
    ) : (
      <React.Fragment key={part}>{part}</React.Fragment>
    ),
  );
}
