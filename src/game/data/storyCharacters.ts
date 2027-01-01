// ============================================================
// 故事角色：视觉小说风格对话使用的角色卡与配色
// ============================================================
import type { IdentityId } from '../types';

export type StorySpeakerId = 'narrator' | 'protagonist' | 'azhe' | 'lanjie';
export type PortraitId = 'xiaoman' | 'azhe' | 'lanjie';

export interface StoryCharacter {
  id: PortraitId;
  name: string;
  role: string;
  tagline: string;
  palette: {
    bgFrom: string;
    bgTo: string;
    hair: string;
    hairShade: string;
    skin: string;
    skinShade: string;
    outfit: string;
    outfitShade: string;
    accent: string;
  };
}

export const STORY_CHARACTERS: Record<PortraitId, StoryCharacter> = {
  xiaoman: {
    id: 'xiaoman',
    name: '小满',
    role: '这家小店的老板',
    tagline: '想把一间小店，做成能养活自己的事业。',
    palette: {
      bgFrom: '#f4c95d',
      bgTo: '#e08b46',
      hair: '#2b2a3a',
      hairShade: '#1c1b28',
      skin: '#f7d3b4',
      skinShade: '#e6b592',
      outfit: '#3f6b5b',
      outfitShade: '#2f5145',
      accent: '#f3d26b',
    },
  },
  azhe: {
    id: 'azhe',
    name: '阿哲',
    role: '前跨境运营 · 带路人',
    tagline: '在跨境圈摸爬滚打了几年，最常说的一句话是：先算账。',
    palette: {
      bgFrom: '#8bd3d0',
      bgTo: '#3d7f99',
      hair: '#1d2b36',
      hairShade: '#132029',
      skin: '#f2c9a5',
      skinShade: '#d9a883',
      outfit: '#2f6f7f',
      outfitShade: '#22525e',
      accent: '#f6d88b',
    },
  },
  lanjie: {
    id: 'lanjie',
    name: '兰姐',
    role: '工厂老板 · 货源',
    tagline: '做了十几年工厂，说话直，账也算得比谁都快。',
    palette: {
      bgFrom: '#e8a6a0',
      bgTo: '#a7545a',
      hair: '#4a2b2b',
      hairShade: '#351d1e',
      skin: '#f5cfa9',
      skinShade: '#dca982',
      outfit: '#7a3b4b',
      outfitShade: '#5b2a37',
      accent: '#f2c14e',
    },
  },
};

export function protagonistName(identityId: IdentityId | undefined): string {
  if (identityId === 'veteran') return '老周';
  return '小满';
}

export function speakerName(speaker: StorySpeakerId, identityId?: IdentityId): string {
  switch (speaker) {
    case 'protagonist': return protagonistName(identityId);
    case 'azhe': return '阿哲';
    case 'lanjie': return '兰姐';
    default: return '旁白';
  }
}

export function speakerPortrait(speaker: StorySpeakerId): PortraitId | null {
  switch (speaker) {
    case 'protagonist': return 'xiaoman';
    case 'azhe': return 'azhe';
    case 'lanjie': return 'lanjie';
    default: return null;
  }
}

/** 主线剧情节点对应的场景人物立绘（旁白文字 + 场景人物立绘的视觉小说表现） */
export function scenePortraitForStoryNode(nodeId: string): PortraitId {
  if (nodeId.startsWith('sup_')) return 'lanjie';
  if (
    nodeId === 'act1_first_crisis'
    || nodeId.startsWith('plat_')
    || nodeId.startsWith('buy_')
    || nodeId.startsWith('riv_')
    || nodeId === 'act3_last_order'
    || nodeId === 'act3_season'
  ) {
    return 'azhe';
  }
  return 'xiaoman';
}
