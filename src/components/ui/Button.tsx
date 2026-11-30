import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'success' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

const variantStyles: Record<string, string> = {
  primary: 'bg-purple-300 hover:bg-purple-200 text-lime-950 font-semibold shadow-[0_8px_24px_rgba(190,242,100,0.14)]',
  secondary: 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 border border-white/10',
  danger: 'bg-rose-500/90 hover:bg-rose-400 text-white font-semibold',
  success: 'bg-emerald-400/90 hover:bg-emerald-300 text-emerald-950 font-semibold',
  ghost: 'bg-transparent hover:bg-white/[0.05] text-slate-300',
};

const sizeStyles: Record<string, string> = {
  sm: 'px-3 py-1.5 text-xs rounded-lg',
  md: 'px-4 py-2.5 text-sm rounded-xl',
  lg: 'px-6 py-3 text-base rounded-xl',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  disabled,
  ...props
}) => {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-medium transition-all duration-200
        ${variantStyles[variant]}
        ${sizeStyles[size]}
        ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer active:scale-[0.97]'}
        ${className}`}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  );
};
