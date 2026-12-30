import {
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Package,
  Sparkles,
  ThumbsUp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../ui/Badge';
import { Card, CardContent, CardHeader } from '../ui/Card';

const SENTIMENT_BADGE = {
  positive: 'positive',
  neutral: 'neutral',
  negative: 'negative',
};

const INSIGHT_TONE = {
  strength: 'positive',
  action: 'warning',
  risk: 'negative',
  summary: 'accent',
};

export function RecentActivityPanel({ items }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Recent Analysis Activity"
        description="Latest customer reviews processed across channels"
        action={
          <Link
            to="/app/history"
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:underline"
          >
            View all
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        }
      />
      <CardContent className="space-y-3">
        {items.map((item) => (
          <div
            key={item.id}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 transition-colors hover:border-[var(--border-strong)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {item.productName}
                </span>
                <Badge variant={SENTIMENT_BADGE[item.sentiment]} dot>
                  {item.sentiment}
                </Badge>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)]">
                <Clock className="h-3 w-3" />
                {new Date(item.createdAt).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                })}
                {' · '}
                {Math.round(item.confidence * 100)}% conf
              </span>
            </div>
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              {item.text}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {item.topics.slice(0, 3).map((topic) => (
                <span
                  key={topic}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]"
                >
                  {topic}
                </span>
              ))}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function ComplaintsAndPraisePanel({ complaints, features }) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Card className="h-full">
        <CardHeader
          title="Top Customer Complaints"
          description="Highest-frequency negative aspect drivers"
          action={<AlertTriangle className="h-4 w-4 text-rose-400" />}
        />
        <CardContent className="space-y-2.5">
          {complaints.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              No negative complaints in the current filter view.
            </p>
          ) : (
            complaints.map((item) => (
              <div
                key={item.aspect}
                className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {item.aspect}
                  </span>
                  <Badge variant="negative">{item.count} complaints</Badge>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                  “{item.sampleText}”
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card className="h-full">
        <CardHeader
          title="Most Appreciated Features"
          description="Top positive drivers winning customer loyalty"
          action={<ThumbsUp className="h-4 w-4 text-emerald-400" />}
        />
        <CardContent className="space-y-2.5">
          {features.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              No positive feature highlights in the current filter view.
            </p>
          ) : (
            features.map((item) => (
              <div
                key={item.aspect}
                className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {item.aspect}
                  </span>
                  <Badge variant="positive">{item.count} praises</Badge>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                  “{item.sampleText}”
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function AiBusinessInsightsPanel({ insights }) {
  return (
    <Card className="h-full border-[var(--accent-border)]">
      <CardHeader
        title="AI-Generated Business Insights"
        description="Automated recommendations synthesized from active reviews"
        action={
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-indigo-400">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
        }
      />
      <CardContent className="space-y-3">
        {insights.map((insight) => (
          <div
            key={insight.id}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--text-primary)]">{insight.title}</p>
              <Badge variant={INSIGHT_TONE[insight.type] || 'accent'}>
                {insight.type}
              </Badge>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {insight.detail}
            </p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function RecentlyAnalyzedProductsPanel({ products, selectedProduct, onSelectProduct }) {
  return (
    <Card>
      <CardHeader
        title="Recently Analyzed Products"
        description="Click a product to filter the dashboard view"
        action={<Package className="h-4 w-4 text-[var(--text-muted)]" />}
      />
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((prod) => {
            const isSelected = selectedProduct === prod.productName;
            return (
              <button
                key={prod.productName}
                type="button"
                onClick={() =>
                  onSelectProduct(isSelected ? 'all' : prod.productName)
                }
                className={`rounded-xl border p-3.5 text-left transition-all ${
                  isSelected
                    ? 'border-indigo-500/60 bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {prod.productName}
                  </span>
                  <Badge variant={SENTIMENT_BADGE[prod.dominantSentiment]}>
                    {prod.satisfactionPct}%
                  </Badge>
                </div>
                <p className="mt-2 font-mono text-[11px] text-[var(--text-muted)]">
                  {prod.total} reviews · +{prod.positive} / -{prod.negative}
                </p>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
