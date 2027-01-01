// ============================================================
// 幕间小剧场 · 阿哲与兰姐的三幕个人线
// ------------------------------------------------------------
// 纯数据 + 纯函数：不读写存档、不消耗随机数、不改任何经营数值。
// 每幕开头播放一段 5~6 句的日常对话；选择只改变前辈的回应，
// 真正的经营后果仍由 storyNodes 里的主线节点承担。
// ============================================================
import type { IdentityId, RegionId } from '../types';
import { protagonistName } from './storyCharacters';
import type { PrologueBeat } from './storyPrologue';

export type InterludeId = 'act1' | 'act2' | 'act3';

export interface StoryInterludeScript {
  id: InterludeId;
  chapterLabel: string;
  title: string;
  locationLabel: string;
  beats: PrologueBeat[];
}

export interface InterludeParams {
  interludeId: InterludeId;
  identityId?: IdentityId;
  regionId: RegionId;
  day?: number;
}

export interface InterludePickParams {
  /** 第一章 6 步新手引导是否已全部完成 */
  tutorialAllDone: boolean;
  /** 玩家是否已确认「第一章完成」庆祝卡 */
  tutorialAckRunId: string | null;
  runKey: string;
  storyLog?: readonly { nodeId: string }[] | null;
  interludesSeen: readonly string[];
}

/**
 * 选出当前该播放的幕间小剧场（每局每幕一次）：
 * - 第一幕：确认完成「第一笔生意」后（起步阶段）
 * - 第二幕：做出第一次危机抉择（act1_first_crisis，25% 进入第二幕）后
 * - 第三幕：做出发展路线抉择（act2_fork，60% 进入第三幕）后
 * 优先最新的未看幕，旧存档不会倒回去补播更早的幕。
 */
export function pickInterludeId(params: InterludePickParams): InterludeId | null {
  const { tutorialAllDone, tutorialAckRunId, runKey, storyLog, interludesSeen } = params;
  const seen = (id: InterludeId) => interludesSeen.includes(`${runKey}:${id}`);
  const logged = (nodeId: string) => (storyLog ?? []).some((entry) => entry.nodeId === nodeId);
  if (logged('act2_fork') && !seen('act3')) return 'act3';
  if (logged('act1_first_crisis') && !seen('act2')) return 'act2';
  if (tutorialAllDone && tutorialAckRunId === runKey && !seen('act1')) return 'act1';
  return null;
}

/** 第一幕：阿哲的个人线——他为什么总把“先算账”挂在嘴边 */
const REGION_ACT1_LINE: Record<RegionId, string> = {
  SEA: '东南亚这站客单价低，COD 拒收率 15%，尾程起步 $2。别嫌单小，把保本价算清，小单也能滚起来。',
  UK: '英国这站客单价高，但 VAT 20%、退货率 10%，还有 CE 合规。想当然的毛利，会被税费和退货吃光。',
  US: '美国这站市场大，但平台佣金 12%、回款要等 10 天，还得备海外仓。现金流一断，单越多越危险。',
};

/** 第二幕：兰姐的个人线——做了十二年工厂，她怎么挑合作的人 */
const REGION_ACT2_LINE: Record<RegionId, string> = {
  SEA: '东南亚的货走量，别光砍价。尾程运费和拒收率先算进去，再跟我谈排期。',
  UK: '英国站别嫌证麻烦。合规就是门票，门票都买不起，货再好也进不去。',
  US: '美国站回款慢、海外仓压货。排期要留缓冲，别让工厂替你的现金流垫背。',
};

export function buildInterludeScript(params: InterludeParams): StoryInterludeScript {
  const identityId: IdentityId = params.identityId ?? 'entrepreneur';
  const name = protagonistName(identityId);
  const day = params.day ?? 1;
  const { regionId } = params;

  if (params.interludeId === 'act1') {
    return {
      id: 'act1',
      chapterLabel: '第一幕 · 起步',
      title: '便利店门口的两个人',
      locationLabel: `Day ${day} · 楼下便利店`,
      beats: [
        {
          kind: 'narration',
          text: '第一笔回款到账后的那个晚上，阿哲约你在楼下便利店见面。他身边站着一位拎着样品袋的女人。',
        },
        {
          kind: 'line',
          speaker: 'azhe',
          text: '介绍一下，兰姐，做了十几年工厂。你后面要补货、要赶旺季，绕不开她。',
        },
        {
          kind: 'line',
          speaker: 'lanjie',
          text: '别听他吹。我只认两样：下单按数，回款按时。',
        },
        {
          kind: 'line',
          speaker: 'azhe',
          text: '我以前也压过一柜货，赔得比你还惨。所以我才总念叨——先算账，再做梦。',
        },
        {
          kind: 'line',
          speaker: 'azhe',
          text: REGION_ACT1_LINE[regionId],
        },
        {
          kind: 'line',
          speaker: 'lanjie',
          text: `${name}，先把第一笔生意跑稳。工厂的排期，我给你留着。`,
        },
        {
          kind: 'choice',
          prompt: '面对两位前辈，你想说什么？',
          options: [
            {
              id: 'bookkeeping',
              text: '我会先把账算清，再谈下一步。',
              reply: '这句话我记下了。账清的人，路才走得长。',
              replySpeaker: 'azhe',
            },
            {
              id: 'plan',
              text: '兰姐，以后补货我提前跟你对计划。',
              reply: '好。提前说，比什么都强。',
              replySpeaker: 'lanjie',
            },
            {
              id: 'cheers',
              text: '先干杯，明天再说。',
              reply: '行，今晚先放松。明天记得把账本打开。',
              replySpeaker: 'azhe',
            },
          ],
        },
      ],
    };
  }

  if (params.interludeId === 'act2') {
    return {
      id: 'act2',
      chapterLabel: '第二幕 · 成长',
      title: '兰姐的工厂',
      locationLabel: `Day ${day} · 兰姐的工厂办公室`,
      beats: [
        {
          kind: 'narration',
          text: '订单慢慢稳定下来。这天傍晚，兰姐第一次把你叫进工厂办公室，桌上摊着一沓排产单。',
        },
        {
          kind: 'line',
          speaker: 'lanjie',
          text: '做了十二年工厂，我见过太多卖家来了又走。旺季压价、淡季跑路，最后连样品钱都赖。',
        },
        {
          kind: 'line',
          speaker: 'lanjie',
          text: '你不一样。每次补货都按数来，卖不动也提前说。生意做到最后，拼的是让人敢给你留排期。',
        },
        {
          kind: 'line',
          speaker: 'azhe',
          text: '兰姐难得夸人。她肯把旺季的产能给你留一块，这可是钱买不到的。',
        },
        {
          kind: 'line',
          speaker: 'lanjie',
          text: REGION_ACT2_LINE[regionId],
        },
        {
          kind: 'line',
          speaker: 'lanjie',
          text: '别高兴太早。厂里也有难处——原料涨、工人难留。订单多了，你得学会提前告诉我。',
        },
        {
          kind: 'choice',
          prompt: '你怎么回应兰姐？',
          options: [
            {
              id: 'plan_ahead',
              text: '我会提前报计划，不让厂里临时赶工。',
              reply: '这句话比一箱样品值钱。',
              replySpeaker: 'lanjie',
            },
            {
              id: 'ask_price',
              text: '价格能不能再让一点？',
              reply: '让不了。我给你的是排期和稳定，不是最低价。',
              replySpeaker: 'lanjie',
            },
            {
              id: 'thanks',
              text: '谢谢兰姐，我记着这份情。',
              reply: '记着就行，别光嘴上说。',
              replySpeaker: 'lanjie',
            },
          ],
        },
      ],
    };
  }

  return {
    id: 'act3',
    chapterLabel: '第三幕 · 收束',
    title: '仓库门口的夜谈',
    locationLabel: `Day ${day} · 旺季前的仓库`,
    beats: [
      {
        kind: 'narration',
        text: '第三幕开始。仓库的灯还亮着，桌上摊着这一年的账本。阿哲和兰姐都没有先开口。',
      },
      {
        kind: 'line',
        speaker: 'azhe',
        text: '从凌晨两点的出租屋，走到能接下大单的店，你比我想的快。',
      },
      {
        kind: 'line',
        speaker: 'azhe',
        text: '我带你走到这里，差不多该撤了。以后的路，你得自己看账、自己拿主意。',
      },
      {
        kind: 'line',
        speaker: 'lanjie',
        text: '工厂那边我给你留了一班排期。最后这一程，别贪，也别怂。',
      },
      {
        kind: 'line',
        speaker: 'lanjie',
        text: '做工厂十二年我学会一件事：订单再大，也要给明天留口气。',
      },
      {
        kind: 'choice',
        prompt: '最后一程，你对两位前辈说什么？',
        options: [
          {
            id: 'own_way',
            text: '接下来这一程，我自己走。',
            reply: '好。真拿不定主意，再给我发消息。',
            replySpeaker: 'azhe',
          },
          {
            id: 'stay_close',
            text: '最后一程，还得麻烦你们多看着点。',
            reply: '行，厂里的排期给你留着。',
            replySpeaker: 'lanjie',
          },
          {
            id: 'thank_you',
            text: '谢谢你们把我带到这儿。',
            reply: '别谢。把店做下去，就是最好的谢。',
            replySpeaker: 'azhe',
          },
        ],
      },
    ],
  };
}
