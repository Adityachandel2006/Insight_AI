import { createContext, useCallback, useContext, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';

const ToastContext = createContext(null);

const VARIANT_STYLES = {
  success: {
    icon: CheckCircle2,
    iconClass: 'text-emerald-400',
    ringClass: 'border-emerald-500/25',
  },
  error: {
    icon: AlertCircle,
    iconClass: 'text-rose-400',
    ringClass: 'border-rose-500/25',
  },
  warning: {
    icon: TriangleAlert,
    iconClass: 'text-amber-400',
    ringClass: 'border-amber-500/25',
  },
  info: {
    icon: Info,
    iconClass: 'text-indigo-400',
    ringClass: 'border-indigo-500/25',
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    ({ title, description, variant = 'info', duration = 4000 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, description, variant }]);

      if (duration > 0) {
        setTimeout(() => removeToast(id), duration);
      }
      return id;
    },
    [removeToast]
  );

  return (
    <ToastContext.Provider value={{ toast: addToast, dismissToast: removeToast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      >
        <AnimatePresence initial={false}>
          {toasts.map((item) => {
            const config = VARIANT_STYLES[item.variant] || VARIANT_STYLES.info;
            const Icon = config.icon;

            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.96 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className={`pointer-events-auto surface-card flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ${config.ringClass}`}
              >
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${config.iconClass}`} />
                <div className="min-w-0 flex-1">
                  {item.title && (
                    <p className="text-sm font-medium text-[var(--text-primary)]">{item.title}</p>
                  )}
                  {item.description && (
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {item.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => removeToast(item.id)}
                  className="rounded-md p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                  aria-label="Close notification"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
