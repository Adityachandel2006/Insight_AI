import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BrainCircuit,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Lightbulb,
  ListChecks,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import {
  CardSkeleton,
  EmptyState,
  ErrorState,
  PageTransition,
} from '../components/ui/States';
import { useToast } from '../context/ToastContext';
import {
  downloadSummaryExport,
  fetchReviewSummary,
  formatSummaryAsMarkdown,
} from '../services/insightsService';

const EVIDENCE_META = {
  strong: {
    badge: 'positive',
    label: 'Strong Evidence',
    boxClass: 'border-emerald-500/25 bg-emerald-500/5 text-emerald-300',
    icon: CheckCircle2,
  },
  limited: {
    badge: 'warning',
    label: 'Limited Evidence',
    boxClass: 'border-amber-500/25 bg-amber-500/8 text-amber-300',
    icon: AlertTriangle,
  },
  insufficient: {
    badge: 'negative',
    label: 'Insufficient Evidence',
    boxClass: 'border-rose-500/30 bg-rose-500/8 text-rose-300',
    icon: ShieldAlert,
  },
};

export function AiInsightsPage() {
  const { toast } = useToast();

  const [product, setProduct] = useState('all');
  const [batchId, setBatchId] = useState('all');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchReviewSummary({ product, batchId })
      .then((res) => {
        if (!active) return;
        setSummary(res);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [product, batchId, reloadTick]);

  const handleScopeChange = (setter) => (value) => {
    setLoading(true);
    setter(value);
  };

  const handleCopySummary = async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(formatSummaryAsMarkdown(summary));
      setCopied(true);
      toast({
        title: 'Summary Copied',
        description: 'Grounded executive summary copied to clipboard as Markdown.',
        variant: 'success',
      });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        title: 'Copy Failed',
        description: 'Clipboard permission was denied by browser.',
        variant: 'error',
      });
    }
  };

  const handleDownloadMarkdown = () => {
    if (!summary) return;
    const md = formatSummaryAsMarkdown(summary);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'insightai-review-summary.md';
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: 'Markdown Exported', variant: 'success' });
  };

  const handleExport = async (format) => {
    setExporting(format);
    try {
      await downloadSummaryExport(format, { product, batchId });
      toast({
        title: `${format.toUpperCase()} Report Downloaded`,
        variant: 'success',
      });
    } catch (err) {
      toast({ title: 'Export Failed', description: err.message, variant: 'error' });
    } finally {
      setExporting('');
    }
  };

  const evMeta = EVIDENCE_META[summary?.evidenceStatus || 'insufficient'];
  const EvIcon = evMeta.icon;

  return (
    <PageTransition className="space-y-6">
      {/* Header & Copy/Export Actions */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <Badge variant="accent" dot>
            Grounded Review Summarization
          </Badge>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            AI Review Insights & Executive Summary
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Synthesizes stored customer reviews via batched retrieval and TF-IDF extractive ranking—every
            insight links directly to real review counts and examples.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopySummary}
            disabled={!summary || summary.totalReviews === 0}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Summary'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleDownloadMarkdown}
            disabled={!summary || summary.totalReviews === 0}
          >
            <Download className="h-3.5 w-3.5" />
            Markdown
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={exporting === 'csv'}
            onClick={() => handleExport('csv')}
            disabled={!summary || summary.totalReviews === 0}
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            size="sm"
            loading={exporting === 'pdf'}
            onClick={() => handleExport('pdf')}
            disabled={!summary || summary.totalReviews === 0}
          >
            <FileText className="h-3.5 w-3.5" />
            PDF Report
          </Button>
        </div>
      </div>

      {/* Scope Filters */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Scope:</span>

          <select
            aria-label="Filter summary by product"
            value={product}
            onChange={(e) => handleScopeChange(setProduct)(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Products</option>
            {(summary?.availableProducts || []).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter summary by uploaded batch"
            value={batchId}
            onChange={(e) => handleScopeChange(setBatchId)(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Batches & Single Reviews</option>
            {(summary?.availableBatches || []).map((b) => (
              <option key={b._id} value={b._id}>
                {b.filename} ({b.successCount} reviews)
              </option>
            ))}
          </select>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setLoading(true);
            setReloadTick((t) => t + 1);
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Summary
        </Button>
      </div>

      {/* Loading Skeletons */}
      {loading && (
        <div className="space-y-4">
          <CardSkeleton lines={3} />
          <div className="grid gap-4 lg:grid-cols-2">
            <CardSkeleton lines={4} />
            <CardSkeleton lines={4} />
          </div>
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <ErrorState
          title="Could not generate AI Review Summary"
          description={error}
          onRetry={() => {
            setLoading(true);
            setReloadTick((t) => t + 1);
          }}
        />
      )}

      {/* Empty State when 0 reviews */}
      {!loading && !error && summary && summary.totalReviews === 0 && (
        <EmptyState
          icon={BrainCircuit}
          title="Insufficient evidence — 0 reviews in this scope"
          description="Analyze reviews in Sentiment Analyzer or upload a CSV/XLSX dataset in Bulk Analysis to generate grounded summaries, recurring complaints, and improvement plans."
        />
      )}

      {/* Summary Dashboard Content */}
      {!loading && !error && summary && summary.totalReviews > 0 && (
        <>
          {/* Evidence Strength Banner */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${evMeta.boxClass}`}
          >
            <div className="flex items-center gap-2.5">
              <EvIcon className="h-4 w-4 shrink-0" />
              <span>{summary.evidenceNote}</span>
            </div>
            <Badge variant={evMeta.badge}>{evMeta.label}</Badge>
          </div>

          {/* 1. Executive Overall Summary Card */}
          <Card className="border-[var(--accent-border)]">
            <CardHeader
              title="Executive Overview"
              description={`Synthesized across ${summary.totalReviews} stored customer review(s) (retrieval batch size: ${summary.scope?.retrievalBatchSize || 200})`}
              action={
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-indigo-400">
                  <Sparkles className="h-4 w-4" />
                </div>
              }
            />
            <CardContent className="space-y-4">
              <p className="text-base leading-relaxed font-medium text-[var(--text-primary)]">
                “{summary.executiveSummary}”
              </p>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Positive', val: summary.sentimentCounts?.Positive || 0, tone: 'positive' },
                  { label: 'Neutral', val: summary.sentimentCounts?.Neutral || 0, tone: 'neutral' },
                  { label: 'Negative', val: summary.sentimentCounts?.Negative || 0, tone: 'negative' },
                  { label: 'Mixed', val: summary.sentimentCounts?.Mixed || 0, tone: 'warning' },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5"
                  >
                    <span className="text-xs text-[var(--text-secondary)]">{s.label}</span>
                    <Badge variant={s.tone}>{s.val}</Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* 2 & 3. Positive & Negative Feedback Summaries */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="border-emerald-500/20">
              <CardHeader
                title="Positive Feedback Summary"
                description={`${summary.positiveSummary.reviewCount} review(s) with positive signals`}
                action={<ThumbsUp className="h-4 w-4 text-emerald-400" />}
              />
              <CardContent className="space-y-4">
                <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                  {summary.positiveSummary.summary}
                </p>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">
                    Representative Positive Reviews
                  </p>
                  {summary.positiveSummary.examples?.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">No positive examples available.</p>
                  ) : (
                    summary.positiveSummary.examples.map((ex, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-emerald-500/15 bg-emerald-500/5 p-3 text-xs text-[var(--text-secondary)]"
                      >
                        <span className="font-semibold text-emerald-400">
                          {ex.productName || 'Review'}:
                        </span>{' '}
                        “{ex.text}”
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="border-rose-500/20">
              <CardHeader
                title="Negative Feedback Summary"
                description={`${summary.negativeSummary.reviewCount} review(s) with negative signals`}
                action={<ThumbsDown className="h-4 w-4 text-rose-400" />}
              />
              <CardContent className="space-y-4">
                <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                  {summary.negativeSummary.summary}
                </p>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">
                    Representative Negative Reviews
                  </p>
                  {summary.negativeSummary.examples?.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">No negative examples available.</p>
                  ) : (
                    summary.negativeSummary.examples.map((ex, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-rose-500/15 bg-rose-500/5 p-3 text-xs text-[var(--text-secondary)]"
                      >
                        <span className="font-semibold text-rose-400">
                          {ex.productName || 'Review'}:
                        </span>{' '}
                        “{ex.text}”
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* 4 & 5. Recurring Complaints vs Isolated Comments + Most Appreciated Features */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Recurring vs Isolated */}
            <Card className="lg:col-span-7">
              <CardHeader
                title="Recurring Complaints vs. Isolated Comments"
                description={`Issues require >= ${summary.recurringThreshold} mention(s) to qualify as recurring`}
                action={<AlertCircle className="h-4 w-4 text-rose-400" />}
              />
              <CardContent className="space-y-4">
                <div>
                  <p className="mb-2 text-[11px] font-semibold text-rose-400 uppercase">
                    Recurring Customer Complaints ({summary.recurringComplaints?.length || 0})
                  </p>
                  {summary.recurringComplaints?.length === 0 ? (
                    <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-muted)]">
                      No complaint reached the recurring threshold ({summary.recurringThreshold}{' '}
                      mentions).
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {summary.recurringComplaints.map((comp) => (
                        <div
                          key={comp.aspect}
                          className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--text-primary)]">
                              {comp.aspect}
                            </span>
                            <Badge variant="negative">
                              {comp.mentionCount} mentions ({comp.sharePct}%)
                            </Badge>
                          </div>
                          {comp.examples?.[0] && (
                            <p className="mt-1.5 text-[11px] italic text-[var(--text-secondary)]">
                              Example ({comp.examples[0].productName}): “{comp.examples[0].mention}”
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-4">
                  <p className="mb-2 text-[11px] font-semibold text-amber-400 uppercase">
                    Isolated / Single-Mention Comments ({summary.isolatedComments?.length || 0})
                  </p>
                  {summary.isolatedComments?.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      No isolated negative aspect comments.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {summary.isolatedComments.map((iso) => (
                        <Badge key={iso.aspect} variant="warning">
                          {iso.aspect}: {iso.mentionCount} mention (isolated)
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Most Appreciated Features */}
            <Card className="lg:col-span-5">
              <CardHeader
                title="Most Appreciated Features"
                description="Top praised attributes backed by review counts"
                action={<CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              />
              <CardContent className="space-y-2.5">
                {summary.appreciatedFeatures?.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    No praised product features extracted yet.
                  </p>
                ) : (
                  summary.appreciatedFeatures.map((feat) => (
                    <div
                      key={feat.aspect}
                      className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {feat.aspect}
                        </span>
                        <Badge variant="positive">
                          {feat.mentionCount} mentions ({feat.sharePct}%)
                        </Badge>
                      </div>
                      {feat.examples?.[0] && (
                        <p className="mt-1.5 text-[11px] italic text-[var(--text-secondary)]">
                          “{feat.examples[0].mention}”
                        </p>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* 6 & 7. Key Takeaways + Suggested Business Improvements */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader
                title="Key Takeaways"
                description="Evidence-backed findings across the selected dataset"
                action={<ListChecks className="h-4 w-4 text-indigo-400" />}
              />
              <CardContent>
                <ul className="space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {(summary.keyTakeaways || []).map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-[10px] font-semibold text-indigo-400">
                        {idx + 1}
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <Card className="border-amber-500/25 lg:col-span-7">
              <CardHeader
                title="Suggested Business Improvements"
                description="Actionable next steps grounded strictly in detected complaints"
                action={<Lightbulb className="h-4 w-4 text-amber-400" />}
              />
              <CardContent className="space-y-3">
                {summary.suggestedImprovements?.length === 0 ? (
                  <p className="text-xs text-emerald-400">
                    No complaint-driven improvements required for the current review scope.
                  </p>
                ) : (
                  summary.suggestedImprovements.map((imp) => (
                    <div
                      key={imp.aspect}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {imp.aspect}
                        </span>
                        <div className="flex items-center gap-2">
                          <Badge variant={imp.priority === 'High' ? 'negative' : 'warning'}>
                            {imp.priority} Priority
                          </Badge>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {imp.supportingCount} review(s)
                          </span>
                        </div>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {imp.recommendation}
                      </p>
                      {imp.example && (
                        <p className="mt-2 text-[11px] italic text-[var(--text-muted)]">
                          Supporting complaint: “{imp.example}”
                        </p>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </PageTransition>
  );
}
