import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  maxWidth?: string;
}

const modalStack: React.MutableRefObject<(() => void) | null>[] = [];

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = 'max-w-lg',
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    modalStack.push(onCloseRef);
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (modalStack.length > 0 && modalStack[modalStack.length - 1] === onCloseRef) {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      const idx = modalStack.indexOf(onCloseRef);
      if (idx !== -1) modalStack.splice(idx, 1);
    };
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-[#020806]/75 backdrop-blur-md"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 16 }}
            transition={{ duration: 0.2 }}
            className={`relative w-full ${maxWidth} surface-card overflow-hidden`}
          >
            {title && (
              <div className="panel-header gradient-border flex items-center justify-between px-5 py-4">
                <h3 className="text-lg font-semibold tracking-tight text-slate-100">{title}</h3>
                <button
                  onClick={onClose}
                  aria-label="关闭弹窗"
                  className="icon-button"
                >
                  ✕
                </button>
              </div>
            )}
            <div className="p-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
