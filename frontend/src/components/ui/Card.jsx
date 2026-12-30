export function Card({ children, className = '', hoverable = false, ...props }) {
  return (
    <div
      className={`surface-card rounded-2xl transition-colors duration-200 ${
        hoverable ? 'hover:border-[var(--border-strong)]' : ''
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, description, action, className = '' }) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-3 ${className}`}>
      <div>
        {title && (
          <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            {title}
          </h3>
        )}
        {description && (
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardContent({ children, className = '' }) {
  return <div className={`px-5 pb-5 ${className}`}>{children}</div>;
}
