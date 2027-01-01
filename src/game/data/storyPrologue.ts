// ============================================================
// 序章脚本 · 凌晨两点的出租屋
// ------------------------------------------------------------
// 纯数据 + 纯函数：不读写存档、不消耗随机数，只负责第一屏的
// 视觉小说对话。身份不同，开场独白不同；选择只改变阿哲的回应。
// ============================================================
import type { DifficultyId, IdentityId, RegionId } from '../types';
import type { StorySpeakerId } from './storyCharacters';

export interface PrologueLineBeat {
  kind: 'line';
  speaker: StorySpeakerId;
  text: string;
}

export interface PrologueNarrationBeat {
  kind: 'narration';
  text: string;
}

export interface PrologueChoiceOption {
  id: string;
  text: string;
  reply: string;
  /** 回复者，缺省为阿哲；幕间小剧场可让兰姐直接回答 */
  replySpeaker?: StorySpeakerId;
}

export interface PrologueChoiceBeat {
  kind: 'choice';
  prompt: string;
  options: PrologueChoiceOption[];
}

export type PrologueBeat = PrologueLineBeat | PrologueNarrationBeat | PrologueChoiceBeat;

export interface PrologueScript {
  chapterLabel: string;
  locationLabel: string;
  title: string;
  beats: PrologueBeat[];
}

export interface PrologueParams {
  identityId?: IdentityId;
  difficultyId?: DifficultyId;
  regionId: RegionId;
  day: number;
  startingCash: number;
  goal?: { day: number; shopLevel: number; netWorth: number } | null;
}

const REGION_LABEL: Record<RegionId, string> = {
  SEA: '东南亚站',
  UK: '英国站',
  US: '美国站',
};

/** 地区章节专属开场：阿哲在序章里先交代这一站要交的“学费” */
const REGION_BRIEFING: Record<RegionId, string> = {
  SEA: '先说这一站：东南亚客单价低，COD 拒收率 15%，尾程起步 $2。别嫌单小——把保本价算清，小单也能滚起来。',
  UK: '先说这一站：英国客单价高，但 VAT 20%、退货率 10%，还有 CE 合规。想当然的毛利，会被税费和退货吃光。',
  US: '先说这一站：美国市场大，但平台佣金 12%、回款要等 10 天，还得备海外仓。现金流一断，单越多越危险。',
};

const DIFFICULTY_LABEL: Record<DifficultyId, string> = {
  easy: '轻松',
  normal: '标准',
  hard: '硬核',
};

const IDENTITY_OPENING: Record<IdentityId, { who: 'protagonist'; line: string }> = {
  entrepreneur: {
    who: 'protagonist',
    line: '辞掉大厂工作的第 37 天。我不想再等一个「以后」了。',
  },
  veteran: {
    who: 'protagonist',
    line: '在外贸公司跑了十年展会。这一次，我想为自己开一张报价单。',
  },
  student: {
    who: 'protagonist',
    line: '毕业季，室友都在投简历。我偷偷注册了一家跨境小店，想先试试自己的判断。',
  },
};

const formatMoney = (value: number) => `$${Math.round(value).toLocaleString('en-US')}`;

export function buildPrologueScript(params: PrologueParams): PrologueScript {
  const identityId: IdentityId = params.identityId ?? 'entrepreneur';
  const difficultyId: DifficultyId = params.difficultyId ?? 'easy';
  const opening = IDENTITY_OPENING[identityId];
  const goal = params.goal ?? { day: 150, shopLevel: 6, netWorth: 12000 };

  return {
    chapterLabel: '序章 · 第一笔生意',
    locationLabel: `Day ${params.day} · ${REGION_LABEL[params.regionId]} · ${DIFFICULTY_LABEL[difficultyId]}`,
    title: '凌晨两点的出租屋',
    beats: [
      {
        kind: 'narration',
        text: '凌晨两点，出租屋里只剩屏幕的光。桌上摊着一张写满数字的纸：房租、生活费、运费，还有你全部的启动资金。',
      },
      {
        kind: 'line',
        speaker: opening.who,
        text: opening.line,
      },
      {
        kind: 'narration',
        text: '手机屏幕突然亮起。一个陌生号码发来一条消息：「听说你要开店？我在楼下便利店，下来聊聊。」',
      },
      {
        kind: 'line',
        speaker: 'azhe',
        text: '我是阿哲，以前做跨境运营，现在自己带几个小团队。听说你要开店，我来看看——顺便蹭你一瓶水。',
      },
      {
        kind: 'line',
        speaker: 'azhe',
        text: '开店这件事，说复杂也复杂，说简单也简单。第一课不是选品，也不是投流，而是先算清一单的账。',
      },
      {
        kind: 'line',
        speaker: 'azhe',
        text: REGION_BRIEFING[params.regionId],
      },
      {
        kind: 'line',
        speaker: 'azhe',
        text: '你手里现在有 ' + formatMoney(params.startingCash) + ' 启动资金。先说好，我不会替你做决定，但每一步我都会在旁边提醒你。',
      },
      {
        kind: 'choice',
        prompt: '面对这笔启动资金，你决定先怎么走？',
        options: [
          {
            id: 'calculate',
            text: '先把一单的账算清，再决定卖什么。',
            reply: '对。售价减进价只是毛利，运费、平台佣金、退货都要算进去。走，先去算第一笔账。',
          },
          {
            id: 'dive',
            text: '先干起来，边卖边学。',
            reply: '有冲劲是好事。但跨境的钱要压在货和时间上，算清楚再冲，能少交很多学费。',
          },
          {
            id: 'steady',
            text: '先留足现金，慢一点也稳一点。',
            reply: '稳不是慢，是知道哪一步该留余地。先看清成本结构，再给现金留出呼吸的空间。',
          },
        ],
      },
      {
        kind: 'line',
        speaker: 'azhe',
        text: `你的目标是在 Day ${goal.day} 前做到 Lv.${goal.shopLevel}、净资产 ${formatMoney(goal.netWorth)}。别被数字吓到——先跑通第一笔生意，剩下的我们边做边说。`,
      },
      {
        kind: 'line',
        speaker: 'azhe',
        text: '第一步：打开【算账】，确认一款商品的售价。我会一直站在你旁边，卡住了就看看我的提示。',
      },
      {
        kind: 'narration',
        text: '窗外开始泛白。你深吸一口气，伸出手，握住了鼠标。——这家店的故事，从今天开始。',
      },
    ],
  };
}
