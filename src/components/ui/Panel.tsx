import React from 'react';
import { motion } from 'framer-motion';

interface PanelProps {
  title: string;
  children: React.ReactNode;
  onClose?: () => void;
  className?: string;
  headerRight?: React.ReactNode;
}

export const Panel: React.FC<PanelProps> = ({
  title,
  children,
  onClose,
  className = '',
  headerRight,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      className={`surface-card overflow-hidden ${className}`}
    >
      <div className="panel-header gradient-border flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-purple-300 shadow-[0_0_12px_rgba(190,242,100,0.45)]" />
          <h3 className="text-base font-semibold tracking-tight text-slate-100">{title}</h3>
        </div>
        <div className="flex items-center gap-2">
          {headerRight}
          {onClose && (
            <button
              onClick={onClose}
              aria-label="关闭面板"
              className="icon-button"
            >
              ✕
            </button>
          )}
        </div>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </motion.div>
  );
};
