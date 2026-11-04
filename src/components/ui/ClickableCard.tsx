import React from 'react';

interface Props {
  onClick?: () => void;
  className?: string;
  children: React.ReactNode;
  /** 不可点击（例如已完成的引导步骤）：不设置 role/tabIndex */
  disabled?: boolean;
  ariaLabel?: string;
}

/**
 * 可点击卡片：把 div + onClick 换成带键盘支持的可交互元素。
 * 用于商品卡、达人卡、通知条目等"整块可点"的场景，
 * 避免 div 上直接挂 onClick 导致的键盘不可达（jsx-a11y）。
 */
export const ClickableCard: React.FC<Props> = ({ onClick, className, children, disabled, ariaLabel }) => {
  const interactive = !disabled && !!onClick;
  return (
    // role/tabIndex 是按 interactive 动态给的，静态规则看不到，故在此豁免
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      onClick={interactive ? onClick : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
      className={className}
    >
      {children}
    </div>
  );
};
