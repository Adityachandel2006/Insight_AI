const BADGE_VARIANTS = {
  neutral:
    'bg-slate-500/10 text-[var(--text-secondary)] border-slate-500/20',
  accent:
    'bg-indigo-500/10 text-indigo-500 dark:text-indigo-300 border-indigo-500/25',
  positive:
    'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  warning:
    'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
  negative:
    'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
  violet:
    'bg-violet-500/10 text-violet-600 dark:text-violet-300 border-violet-500/25',
};

export function Badge({ children, variant = 'neutral', dot = false, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral
      } ${className}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
