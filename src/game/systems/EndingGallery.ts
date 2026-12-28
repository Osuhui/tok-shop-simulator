// ============================================================
// 结局图鉴：跨局记录玩家用「哪个身份 × 哪个地区」通关过
// - 只写 localStorage 的一个小数组，不进游戏存档、不影响任何数值；
// - 9 个组合（3 身份 × 3 地区），与 data/endings.ts 的专属结局一一对应。
// ============================================================
import type { IdentityId, RegionId } from '../types';
import { IDENTITIES } from '../data/identities';
import { REGIONS } from '../data/regions';
import { IDENTITY_ENDINGS } from '../data/endings';

export const ENDING_GALLERY_KEY = 'tokshop.endings.v1';

type GalleryStorage = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(storage?: GalleryStorage): GalleryStorage | undefined {
  if (storage) return storage;
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function endingId(identityId: string, regionId: string): string {
  return `${identityId}_${regionId}`;
}

export interface EndingGalleryEntry {
  id: string;
  identityId: IdentityId;
  regionId: RegionId;
  identityName: string;
  regionName: string;
  title: string;
  line: string;
  hint: string;
}

const IDENTITY_ORDER: IdentityId[] = ['entrepreneur', 'veteran', 'student'];
const REGION_ORDER: RegionId[] = ['SEA', 'UK', 'US'];

export const ENDING_GALLERY: EndingGalleryEntry[] = IDENTITY_ORDER.flatMap((identityId) =>
  REGION_ORDER.map((regionId) => {
    const identity = IDENTITIES[identityId];
    const region = REGIONS[regionId];
    return {
      id: endingId(identityId, regionId),
      identityId,
      regionId,
      identityName: identity.name,
      regionName: region.nameCN,
      title: `${identity.name} × ${region.nameCN}`,
      line: IDENTITY_ENDINGS[identityId].success,
      hint: `用「${identity.name}」在「${region.nameCN}」通关解锁`,
    };
  }),
);

export function loadUnlockedEndings(storage?: GalleryStorage): string[] {
  const store = safeStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(ENDING_GALLERY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const valid = new Set(ENDING_GALLERY.map((entry) => entry.id));
    return parsed.filter((id): id is string => typeof id === 'string' && valid.has(id));
  } catch {
    return [];
  }
}

/** 通关时调用：记录本局身份×地区组合，返回最新已解锁列表。 */
export function recordUnlockedEnding(
  identityId: string | undefined,
  regionId: string | undefined,
  storage?: GalleryStorage,
): string[] {
  const id = endingId(identityId ?? 'entrepreneur', regionId ?? 'SEA');
  if (!ENDING_GALLERY.some((entry) => entry.id === id)) return loadUnlockedEndings(storage);
  const existing = loadUnlockedEndings(storage);
  if (existing.includes(id)) return existing;
  const next = [...existing, id];
  try {
    safeStorage(storage)?.setItem(ENDING_GALLERY_KEY, JSON.stringify(next));
  } catch {
    /* 存储不可用时忽略：图鉴只是收集乐趣，不阻塞结算 */
    return existing;
  }
  return next;
}
