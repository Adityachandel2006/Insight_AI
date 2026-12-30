import { motion } from 'framer-motion';
import { Badge } from '../ui/Badge';

const TONE_ICON_STYLES = {
  neutral: 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]',
  accent: 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-indigo-400',
  positive: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400',
  negative: 'border-rose-500/25 bg-rose-500/10 text-rose-400',
  warning: 'border-amber-500/25 bg-amber-500/10 text-amber-400',
};

export function KpiCard({
  label,
  value,
  sublabel,
  badgeText,
  tone = 'accent',
  icon: Icon,
  index = 0,
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: index * 0.04 }}
      className="surface-card flex flex-col justify-between rounded-2xl p-4 transition-colors hover:border-[var(--border-strong)]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
        {Icon && (
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
              TONE_ICON_STYLES[tone] || TONE_ICON_STYLES.accent
            }`}
          >
            <Icon className="h-4 w-4" />
          </div>
        )}
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-[var(--text-primary)]">
          {value}
        </span>
        {badgeText && <Badge variant={tone}>{badgeText}</Badge>}
      </div>

      {sublabel && (
        <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">{sublabel}</p>
      )}
    </motion.div>
  );
}
