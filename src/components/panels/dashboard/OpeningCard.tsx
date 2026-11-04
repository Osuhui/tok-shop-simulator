import React from 'react';
import { ProgressBar } from '../../ui/ProgressBar';
import { Button } from '../../ui/Button';
import { isShopOpen, getMissingCerts, getOpeningProgress } from '../../../game/systems/OpeningSystem';
import { CERT_DEFINITION_MAP } from '../../../game/data/certificates';
import type { Certificate, DifficultyId } from '../../../game/types';

interface Props {
  certificates: Certificate[];
  difficultyId?: DifficultyId;
  activeChainId?: string;
  onOpenCompliance: () => void;
  onApplyAll: () => void;
}

/** 筹备开业：normal/hard 需先办齐 L0 证件，未开业时展示进度与一键申请 */
export const OpeningCard: React.FC<Props> = ({
  certificates,
  difficultyId,
  activeChainId,
  onOpenCompliance,
  onApplyAll,
}) => {
  const derived = { certificates, difficultyId };
  const progress = getOpeningProgress(derived);
  if (progress.total === 0 || isShopOpen(derived)) return null;

  const missingCerts = getMissingCerts(derived);
  const followingChain = activeChainId === 'OPENING_CHAIN';

  return (
    <div className="glass-panel mb-4 border-rose-500/30">
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-bold text-rose-300">🔒 筹备开业</h4>
        <span className="text-xs text-slate-500 font-mono">
          {progress.done} / {progress.total} 证
        </span>
      </div>
      <ProgressBar
        label="开业证件"
        value={progress.done}
        max={progress.total}
        display={`${progress.done} / ${progress.total}`}
        color="#f43f5e"
        glow
      />
      <p className="text-xs text-slate-400 mt-3">
        办齐 <span className="text-rose-300">{missingCerts.map((id) => CERT_DEFINITION_MAP[id].name).join('、')}</span>{' '}
        后自动开业，未开业无法上架与接单。
        {followingChain && ' 跟随剧情弹窗即可一步步办理，也可随时到「办证」面板查看进度。'}
      </p>
      <Button size="sm" variant="primary" className="mt-3" onClick={onOpenCompliance}>
        📜 {followingChain ? '查看办证进度' : '去办证'} →
      </Button>
      {missingCerts.length > 0 && (
        <Button size="sm" variant="success" className="mt-3 ml-2" onClick={onApplyAll}>
          ⚡ 一键申请开业证件（{missingCerts.length} 项）
        </Button>
      )}
    </div>
  );
};
