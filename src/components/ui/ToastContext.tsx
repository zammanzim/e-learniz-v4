import React, { createContext, useCallback, useContext, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { SPRING_SNAPPY } from './MotionPrimitives';

export type ToastVariant = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: (message: string, variant?: ToastVariant) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const remove = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, variant: ToastVariant = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setItems((prev) => [...prev.slice(-3), { id, message, variant }]);
      window.setTimeout(() => remove(id), 3800);
    },
    [remove],
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-20 right-4 left-4 sm:left-auto sm:bottom-5 sm:right-5 z-[120] flex flex-col gap-2 sm:w-96 pointer-events-none">
        <AnimatePresence initial={false} mode="popLayout">
          {items.map((item) => (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 28, scale: 0.94 }}
              transition={SPRING_SNAPPY}
              className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-border-line bg-bg-elevated px-3.5 py-3 shadow-lg"
            >
              {item.variant === 'success' && (
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
              )}
              {item.variant === 'error' && (
                <AlertCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
              )}
              {item.variant === 'info' && (
                <Info className="h-4 w-4 text-accent shrink-0 mt-0.5" />
              )}
              <p className="flex-1 text-sm text-fg-primary leading-snug">{item.message}</p>
              <button
                type="button"
                onClick={() => remove(item.id)}
                className="text-fg-muted hover:text-fg-primary p-0.5 rounded-md cursor-pointer"
                aria-label="Tutup notifikasi"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast wajib dipakai di dalam ToastProvider');
  return ctx;
}
