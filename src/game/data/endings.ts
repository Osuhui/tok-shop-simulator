// ============================================================
// 结局文案：身份 × 区域章节，让同一局结果有专属落点
// - 不参与数值结算，只读 identityId / currentRegion / 评级；
// - 通关或达标用 success 线，失败/超期用 setback 线。
// ============================================================
import type { GameState, IdentityId, RegionId } from '../types';
import { getRegionChapter } from './regionChapters';

type EndingGrade = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';

export interface EndingLines {
  title: string;
  success: string;
  setback: string;
}

export const IDENTITY_ENDINGS: Record<IdentityId, EndingLines> = {
  entrepreneur: {
    title: '辞职创业者的结局',
    success: '你辞掉工作押上的那笔钱没有白费：这家店从一个人的副业式冒险，变成了能持续赚钱的事业。',
    setback: '辞职创业最难的不是决心，而是现金流。下一局先把 Day 90 的贷款还款日写进计划，再谈扩张。',
  },
  veteran: {
    title: '国内电商老手的结局',
    success: '你把国内电商的采购经验带到了海外，从海关备案到 9 折拿货，老手优势一路兑现。',
    setback: '老经验能省成本，但替不了对海外规则的学习。下一局先把合规和本地渠道补齐，再放大单量。',
  },
  student: {
    title: '大学生创业者的结局',
    success: '启动金最少的一局被你走完了：靠达人合作和轻资产选品，校园里的第一家公司没有夭折。',
    setback: '学生身份的好处是试错成本低，坏处是现金薄。下一局先别急着扩品，把回款周期算清楚再投入。',
  },
};

export const REGION_ENDINGS: Record<RegionId, { title: string; success: string; setback: string }> = {
  SEA: {
    title: '东南亚章节',
    success: '低价市场这一课你过关了：选对便宜品、把 COD 拒收算进保本价，小单也能赚钱。',
    setback: '东南亚不是「便宜就能卖」：COD 拒收和尾程运费会吃掉毛利，下一局先按建议价挑 2–3 个可行品。',
  },
  UK: {
    title: '英国章节',
    success: '你扛住了 VAT 和合规成本，把「贵但能赚」的生意做成了。',
    setback: '英国市场客单价高，但税费、退货和合规会把想当然的毛利吃光；下一局先把税与退货摊销算进定价。',
  },
  US: {
    title: '美国章节',
    success: '你在大市场里守住了现金流：佣金、长账期和海外仓都没有拖垮你。',
    setback: '美国市场考的是现金流周转：佣金 12%、回款 10 天、海外仓压货，下一局先留足三个月现金再冲量。',
  },
};

export interface EndingEpilogue {
  identityTitle: string;
  identityLine: string;
  regionTitle: string;
  regionLine: string;
}

function isSuccess(reason: string, grade?: EndingGrade): boolean {
  if (reason === 'victory') return true;
  return grade === 'S' || grade === 'A';
}

export function buildEndingEpilogue(
  state: Pick<GameState, 'identityId' | 'player' | 'difficultyId'>,
  reason: string,
  grade?: EndingGrade,
): EndingEpilogue | undefined {
  if (reason === 'preview') return undefined;
  const identityId = (state.identityId ?? 'entrepreneur') as IdentityId;
  const regionId = state.player.currentRegion as RegionId;
  const identity = IDENTITY_ENDINGS[identityId] ?? IDENTITY_ENDINGS.entrepreneur;
  const region = REGION_ENDINGS[regionId] ?? REGION_ENDINGS.SEA;
  const chapter = getRegionChapter(regionId);
  const ok = isSuccess(reason, grade);
  return {
    identityTitle: identity.title,
    identityLine: ok ? identity.success : identity.setback,
    regionTitle: `${chapter.order}/3 ${chapter.title}`,
    regionLine: ok ? region.success : region.setback,
  };
}
