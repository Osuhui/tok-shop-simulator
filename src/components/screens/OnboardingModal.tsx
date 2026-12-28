import React from 'react';
import { Modal } from '../ui/Modal';
import { useGameStore } from '../../stores/gameStore';
import { IDENTITIES } from '../../game/data/identities';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const OnboardingModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const identityId = useGameStore(s => s.identityId);
  const identity = identityId ? IDENTITIES[identityId] : IDENTITIES.entrepreneur;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="主线 · 你的跨境小店" maxWidth="max-w-lg">
      <p className="text-sm leading-relaxed text-slate-300">
        你以「{identity.name}」的身份接手了一家跨境小店。启动资金有限，平台、资质、货源和第一笔订单都还没着落。
      </p>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        这不是一张功能清单。游戏会沿着 7 步新手主线（资格 → 选品 → 算账 → 上架 → 出单 → 回款 → 复盘）推进，只把当前需要的功能推到你看得见的位置；想深挖真实开店的 14 步细节，随时可以打开完整流程地图。
      </p>
      <div className="my-5 space-y-2">
        {[
          ['01', '把店开起来', '选站点、办资质、开通收款'],
          ['02', '让货上架', '选品、算账、完成商品页面'],
          ['03', '做成第一笔生意', '获取流量、发货、处理评价与回款'],
        ].map(([index, title, desc]) => (
          <div key={index} className="flex items-start gap-3 rounded-xl bg-slate-800/40 p-3">
            <span className="font-mono text-xs font-bold text-purple-300">{index}</span>
            <div>
              <p className="text-sm font-medium text-slate-200">{title}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{desc}</p>
            </div>
          </div>
        ))}
      </div>
      <button
        onClick={onClose}
        className="w-full rounded-xl bg-purple-300 px-4 py-2.5 text-sm font-bold text-lime-950 cursor-pointer transition-colors hover:bg-purple-200"
      >
        开始主线
      </button>
    </Modal>
  );
};
