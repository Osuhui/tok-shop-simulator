import React, { useId } from 'react';
import { STORY_CHARACTERS, type PortraitId } from '../../game/data/storyCharacters';

interface Props {
  character: PortraitId;
  className?: string;
  /** 0~1，用于非当前说话人时压暗 */
  dim?: number;
}

/**
 * 纸片感扁平角色立绘（纯 SVG，不依赖外部素材）。
 * 三个角色共用同一骨架，用发型、配色、配饰区分。
 */
export const CharacterPortrait: React.FC<Props> = ({ character, className = '', dim = 0 }) => {
  const data = STORY_CHARACTERS[character];
  const p = data.palette;
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');
  const bgId = `bg-${uid}`;
  const faceId = `face-${uid}`;

  return (
    <div className={`relative select-none ${className}`} style={{ filter: dim > 0 ? `brightness(${1 - dim * 0.45}) saturate(${1 - dim * 0.25})` : undefined }}>
      <svg viewBox="0 0 160 200" role="img" aria-label={`${data.name}立绘`} className="h-full w-full drop-shadow-[0_18px_30px_rgba(0,0,0,0.35)]">
        <defs>
          <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={p.bgFrom} />
            <stop offset="100%" stopColor={p.bgTo} />
          </linearGradient>
          <linearGradient id={faceId} x1="0" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor={p.skin} />
            <stop offset="100%" stopColor={p.skinShade} />
          </linearGradient>
        </defs>

        {/* 背景卡 */}
        <rect x="4" y="4" width="152" height="192" rx="26" fill={`url(#${bgId})`} />
        <circle cx="128" cy="34" r="34" fill="#ffffff" opacity="0.12" />
        <circle cx="26" cy="160" r="44" fill="#000000" opacity="0.10" />
        <path d="M16 44 Q 36 22 64 18" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="3" fill="none" strokeLinecap="round" />

        {/* 肩膀与衣服 */}
        <path d="M18 200 C20 170 44 154 80 154 C116 154 140 170 142 200 Z" fill={p.outfit} />
        <path d="M18 200 C20 170 44 154 80 154 L80 200 Z" fill={p.outfitShade} opacity="0.55" />
        {/* 领口 */}
        {character === 'lanjie' ? (
          <>
            <path d="M62 156 L80 184 L98 156 L90 152 L80 168 L70 152 Z" fill="#f6ead9" />
            <path d="M80 184 L86 200 L74 200 Z" fill={p.outfitShade} />
            <circle cx="80" cy="196" r="3" fill={p.accent} />
          </>
        ) : character === 'azhe' ? (
          <>
            <path d="M60 156 L80 188 L100 156 C92 160 86 162 80 162 C74 162 68 160 60 156 Z" fill="#e8f4f2" />
            <path d="M80 188 L80 200" stroke={p.outfitShade} strokeWidth="2.5" />
            <path d="M72 156 Q80 164 88 156" stroke={p.accent} strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M62 156 L80 188 L98 156 C90 160 86 162 80 162 C74 162 70 160 62 156 Z" fill="#f1e7d8" />
            <path d="M78 188 L78 200 L86 200 L86 188 Z" fill={p.outfitShade} />
            <path d="M66 168 L62 200 M94 168 L98 200" stroke={p.outfitShade} strokeWidth="2" opacity="0.6" />
          </>
        )}

        {/* 脖子 */}
        <path d="M67 128 L67 158 Q80 166 93 158 L93 128 Z" fill={p.skin} />
        <path d="M67 134 Q80 150 93 134 L93 144 Q80 158 67 144 Z" fill={p.skinShade} opacity="0.6" />

        {/* 后发（先画在脸后） */}
        {character === 'xiaoman' && (
          <path d="M42 104 C34 64 52 36 80 36 C108 36 128 64 120 106 L116 138 C110 122 108 108 106 90 L54 90 C52 108 50 122 44 138 Z" fill={p.hair} />
        )}
        {character === 'azhe' && (
          <path d="M44 98 C38 62 56 36 82 36 C110 36 126 60 118 98 L112 86 L50 86 Z" fill={p.hair} />
        )}
        {character === 'lanjie' && (
          <>
            <circle cx="80" cy="30" r="17" fill={p.hairShade} />
            <path d="M64 28 Q80 12 96 28" stroke={p.accent} strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M44 102 C38 62 56 40 82 40 C108 40 126 60 118 104 L114 126 C110 108 108 98 104 88 L58 88 C54 100 50 112 46 126 Z" fill={p.hair} />
          </>
        )}

        {/* 耳朵 */}
        <ellipse cx="44" cy="100" rx="7" ry="10" fill={p.skin} />
        <ellipse cx="116" cy="100" rx="7" ry="10" fill={p.skin} />
        <ellipse cx="44" cy="100" rx="3" ry="5" fill={p.skinShade} opacity="0.55" />
        <ellipse cx="116" cy="100" rx="3" ry="5" fill={p.skinShade} opacity="0.55" />

        {/* 脸 */}
        <path d="M46 90 C46 62 60 46 80 46 C100 46 114 62 114 90 C114 118 100 138 80 142 C60 138 46 118 46 90 Z" fill={`url(#${faceId})`} />

        {/* 腮红 */}
        <ellipse cx="59" cy="112" rx="8" ry="4.5" fill="#e97b6b" opacity="0.24" />
        <ellipse cx="101" cy="112" rx="8" ry="4.5" fill="#e97b6b" opacity="0.24" />

        {/* 眉毛 */}
        <path d="M58 84 Q67 80 75 84" stroke={p.hairShade} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M85 84 Q93 80 102 84" stroke={p.hairShade} strokeWidth="2.6" fill="none" strokeLinecap="round" />

        {/* 眼睛 */}
        <ellipse cx="67" cy="97" rx="4.2" ry="6" fill="#2a2431" />
        <ellipse cx="93" cy="97" rx="4.2" ry="6" fill="#2a2431" />
        <circle cx="68.4" cy="94.8" r="1.5" fill="#ffffff" />
        <circle cx="94.4" cy="94.8" r="1.5" fill="#ffffff" />
        <path d="M62 90 Q67 88 72 90" stroke={p.hairShade} strokeWidth="1.4" fill="none" opacity="0.5" />
        <path d="M88 90 Q93 88 98 90" stroke={p.hairShade} strokeWidth="1.4" fill="none" opacity="0.5" />

        {/* 眼镜（阿哲） */}
        {character === 'azhe' && (
          <>
            <rect x="56" y="89" width="22" height="17" rx="7" fill="#ffffff" fillOpacity="0.14" stroke="#1c2a33" strokeWidth="2" />
            <rect x="82" y="89" width="22" height="17" rx="7" fill="#ffffff" fillOpacity="0.14" stroke="#1c2a33" strokeWidth="2" />
            <path d="M78 96 Q80 94 82 96" stroke="#1c2a33" strokeWidth="2" fill="none" />
          </>
        )}

        {/* 鼻子与嘴 */}
        <path d="M80 102 Q78 109 81 111" stroke={p.skinShade} strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M73 120 Q80 126 87 120" stroke="#8c4a45" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        {character === 'lanjie' && <path d="M75 124 Q80 127 85 124" stroke="#8c4a45" strokeWidth="1.4" fill="none" opacity="0.45" />}

        {/* 前发/刘海 */}
        {character === 'xiaoman' && (
          <>
            <path d="M46 84 C50 58 64 44 82 44 C100 44 114 58 114 84 C106 68 94 62 80 66 C66 62 54 70 46 84 Z" fill={p.hairShade} />
            <path d="M52 78 C58 64 68 56 80 58" stroke={p.hair} strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.8" />
            <rect x="98" y="62" width="14" height="6" rx="3" fill={p.accent} transform="rotate(18 105 65)" />
          </>
        )}
        {character === 'azhe' && (
          <>
            <path d="M46 86 C50 58 64 42 82 42 C100 42 114 58 114 86 C108 72 98 64 86 66 C74 68 62 76 54 92 Z" fill={p.hairShade} />
            <path d="M62 58 Q76 48 94 54" stroke="#ffffff" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.18" />
          </>
        )}
        {character === 'lanjie' && (
          <>
            <path d="M46 86 C50 60 64 44 82 44 C100 44 114 60 114 86 C104 72 94 68 86 72 C72 66 56 72 46 86 Z" fill={p.hairShade} />
            <circle cx="43" cy="114" r="3.2" fill={p.accent} />
            <circle cx="117" cy="114" r="3.2" fill={p.accent} />
          </>
        )}

        {/* 高光 */}
        <path d="M54 60 Q62 52 72 50" stroke="#ffffff" strokeWidth="2.6" fill="none" strokeLinecap="round" opacity="0.22" />
      </svg>
    </div>
  );
};
