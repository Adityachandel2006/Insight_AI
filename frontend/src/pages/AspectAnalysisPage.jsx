import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Layers,
  Lightbulb,
  MessageSquareQuote,
  Scale,
  Send,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
  ABSA_PRESETS,
  analyzeTextAspects,
  fetchAspectAnalytics,
} from '../services/aspectService';

const SENTIMENT_BADGE = {
  Positive: 'positive',
  Neutral: 'neutral',
  Negative: 'negative',
};

const PRODUCT_PALETTE = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-strong)',
  borderRadius: '12px',
  fontSize: '12px',
};

export function AspectAnalysisPage() {
  const { toast } = useToast();

  // Live single-review ABSA tester state
  const [reviewText, setReviewText] = useState(ABSA_PRESETS[0].text);
  const [absaMode, setAbsaMode] = useState('baseline');
  const [testingAbsa, setTestingAbsa] = useState(false);
  const [absaResult, setAbsaResult] = useState(null);
  const [absaError, setAbsaError] = useState('');

  // Aggregate MongoDB aspect analytics state
  const [selectedProduct, setSelectedProduct] = useState('all');
  const [analytics, setAnalytics] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);
  const [analyticsError, setAnalyticsError] = useState('');
  const [focusedAspect, setFocusedAspect] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchAspectAnalytics(selectedProduct)
      .then((data) => {
        if (!active) return;
        setAnalytics(data);
        setAnalyticsError('');
        setFocusedAspect((prev) => {
          if (prev && data.aspectStats?.some((a) => a.aspect === prev)) return prev;
          return data.aspectStats?.[0]?.aspect || null;
        });
      })
      .catch((err) => {
        if (!active) return;
        setAnalyticsError(err.message);
      })
      .finally(() => {
        if (active) setLoadingAnalytics(false);
      });

    return () => {
      active = false;
    };
  }, [selectedProduct, reloadTick]);

  const handleRunAbsa = async (e) => {
    e?.preventDefault();
    if (!reviewText.trim() || reviewText.trim().length < 3) {
      toast({
        title: 'Invalid Review',
        description: 'Enter at least 3 characters to extract aspects.',
        variant: 'warning',
      });
      return;
    }

    setTestingAbsa(true);
    setAbsaError('');
    try {
      const res = await analyzeTextAspects({
        text: reviewText.trim(),
        mode: absaMode,
        includeAbsent: true,
      });
      setAbsaResult(res);
      toast({
        title: 'Aspect Extraction Complete',
        description: `Detected ${res.multiAspectCount} product aspect(s) independently.`,
        variant: 'success',
      });
    } catch (err) {
      setAbsaResult(null);
      setAbsaError(err.message);
      toast({
        title: 'ABSA Request Failed',
        description: err.message,
        variant: 'error',
      });
    } finally {
      setTestingAbsa(false);
    }
  };

  const handleProductChange = (nextProduct) => {
    setLoadingAnalytics(true);
    setSelectedProduct(nextProduct);
  };

  const activeAspectDetail = analytics?.aspectStats?.find(
    (item) => item.aspect === focusedAspect
  );

  const highestRatedAspect = analytics?.aspectStats?.length
    ? [...analytics.aspectStats].sort((a, b) => b.positivePct - a.positivePct)[0]
    : null;

  return (
    <PageTransition className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="accent" dot>
            Separate Clause Extraction & Classification
          </Badge>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Aspect-Based Sentiment Analysis
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Isolate individual product features inside multi-topic reviews, evaluate each aspect
            independently, compare products, and surface improvement priorities.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter aspect analytics by product"
            value={selectedProduct}
            onChange={(e) => handleProductChange(e.target.value)}
            className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Stored Products</option>
            {(analytics?.availableProducts || []).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 1. Interactive Single-Review ABSA Extractor & Classifier */}
      <Card>
        <CardHeader
          title="Multi-Aspect Clause Analyzer"
          description="Extracts each aspect clause separately so praise on one feature never overwrites complaints on another."
          action={
            <div className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-indigo-400" />
              <select
                value={absaMode}
                onChange={(e) => setAbsaMode(e.target.value)}
                className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
              >
                <option value="baseline">Baseline (Clause Extractor + ML)</option>
                <option value="transformer">Transformer ABSA (Optional)</option>
              </select>
            </div>
          }
        />
        <CardContent className="space-y-4">
          <form onSubmit={handleRunAbsa} className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {ABSA_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setReviewText(preset.text)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-indigo-500/40 hover:text-[var(--text-primary)]"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <textarea
                rows={3}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder='e.g. "The camera is excellent, battery backup is poor, and the phone is reasonably priced."'
                className="flex-1 resize-y rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 focus:outline-none"
              />
              <Button type="submit" size="lg" loading={testingAbsa} className="sm:self-end">
                <Send className="h-3.5 w-3.5" />
                Extract Aspects
              </Button>
            </div>
          </form>

          {absaError && (
            <ErrorState title="ABSA Engine Notice" description={absaError} />
          )}

          {absaResult && (
            <div className="space-y-4 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Detected Aspects ({absaResult.multiAspectCount})
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Transformer option:{' '}
                  {absaResult.transformerAvailable ? 'Enabled' : 'Not enabled (using Baseline)'}
                </span>
              </div>

              {absaResult.aspects?.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No catalog aspects matched in this review text.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {absaResult.aspects.map((item) => (
                    <div
                      key={item.aspect}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {item.aspect}
                        </span>
                        <Badge variant={SENTIMENT_BADGE[item.sentiment] || 'neutral'} dot>
                          {item.sentiment}
                        </Badge>
                      </div>
                      <p className="mt-2 text-xs italic text-[var(--text-secondary)]">
                        “{item.mention}”
                      </p>
                      <p className="mt-2 font-mono text-[11px] text-[var(--text-muted)]">
                        Clause conf: {Math.round((item.confidence || 0) * 100)}% · {item.method}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {absaResult.absentAspects?.length > 0 && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3">
                  <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Aspects Not Mentioned in This Review ({absaResult.absentAspects.length}):
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {absaResult.absentAspects.map((abs) => (
                      <Badge key={abs.aspect} variant="neutral">
                        {abs.aspect}: Not Mentioned
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {absaResult.improvementSuggestions?.length > 0 && (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                    <Lightbulb className="h-3.5 w-3.5" />
                    Immediate Improvement Suggestion
                  </div>
                  <div className="mt-2 space-y-1.5 text-xs text-[var(--text-secondary)]">
                    {absaResult.improvementSuggestions.map((s) => (
                      <p key={s.aspect}>
                        <strong className="text-[var(--text-primary)]">{s.aspect}:</strong>{' '}
                        {s.suggestion}
                      </p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Aggregate Aspect Intelligence from MongoDB */}
      {loadingAnalytics && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <CardSkeleton key={i} lines={2} />
          ))}
        </div>
      )}

      {!loadingAnalytics && analyticsError && (
        <ErrorState
          title="Could not load MongoDB Aspect Analytics"
          description={analyticsError}
          onRetry={() => {
            setLoadingAnalytics(true);
            setReloadTick((t) => t + 1);
          }}
        />
      )}

      {!loadingAnalytics && !analyticsError && analytics && analytics.totalAspectMentions === 0 && (
        <EmptyState
          icon={Layers}
          title="No stored aspect analyses in MongoDB yet"
          description="Analyze reviews in Sentiment Analyzer or upload a CSV/XLSX batch in Bulk Analysis to populate frequency stats, cross-product comparisons, and complaint hotspots."
        />
      )}

      {!loadingAnalytics && !analyticsError && analytics && analytics.totalAspectMentions > 0 && (
        <>
          {/* Summary KPI Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Total Aspect Mentions</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)]">
                {analytics.totalAspectMentions}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Across {analytics.totalReviewsWithAspects} stored reviews
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Most Complained Feature</p>
              <p className="mt-2 text-lg font-semibold text-rose-400">
                {analytics.mostComplained[0]?.aspect || 'None'}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                {analytics.mostComplained[0]
                  ? `${analytics.mostComplained[0].negative} negative mentions (${analytics.mostComplained[0].negativePct}%)`
                  : 'Zero negative aspects'}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Highest-Rated Feature</p>
              <p className="mt-2 text-lg font-semibold text-emerald-400">
                {highestRatedAspect?.aspect || '—'}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                {highestRatedAspect
                  ? `${highestRatedAspect.positivePct}% positive sentiment`
                  : ''}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Products Compared</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)]">
                {analytics.comparisonProducts.length}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Distinct product lines tracked
              </p>
            </Card>
          </div>

          {/* Interactive Charts Row */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Aspect-Wise Sentiment Distribution */}
            <Card className="lg:col-span-6">
              <CardHeader
                title="Aspect-Wise Sentiment Distribution"
                description="Positive, neutral, and negative mention counts per feature"
              />
              <CardContent>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.aspectStats}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                      <XAxis dataKey="aspect" stroke="#64748b" fontSize={11} />
                      <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="positive" name="Positive" stackId="a" fill="#10b981" />
                      <Bar dataKey="neutral" name="Neutral" stackId="a" fill="#64748b" />
                      <Bar
                        dataKey="negative"
                        name="Negative"
                        stackId="a"
                        fill="#f43f5e"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            {/* Cross-Product Aspect Comparison */}
            <Card className="lg:col-span-6">
              <CardHeader
                title="Cross-Product Aspect Comparison"
                description="Aspect satisfaction score (%) across stored products"
                action={<Scale className="h-4 w-4 text-indigo-400" />}
              />
              <CardContent>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.productComparison}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                      <XAxis dataKey="aspect" stroke="#64748b" fontSize={11} />
                      <YAxis domain={[0, 100]} unit="%" stroke="#64748b" fontSize={11} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      {analytics.comparisonProducts.map((prod, idx) => (
                        <Bar
                          key={prod}
                          dataKey={prod}
                          name={prod}
                          fill={PRODUCT_PALETTE[idx % PRODUCT_PALETTE.length]}
                          radius={[4, 4, 0, 0]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Interactive Aspect Cards + Examples Drawer */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Aspect Frequency & Polarity Cards
                </h3>
                <span className="text-xs text-[var(--text-muted)]">
                  Click any card to inspect real review examples
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {analytics.aspectStats.map((item) => {
                  const isFocused = item.aspect === focusedAspect;
                  return (
                    <button
                      key={item.aspect}
                      type="button"
                      onClick={() => setFocusedAspect(item.aspect)}
                      className={`surface-card rounded-2xl p-4 text-left transition-all ${
                        isFocused
                          ? 'border-indigo-500/60 ring-1 ring-indigo-500/25'
                          : 'hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {item.aspect}
                        </span>
                        <Badge variant="accent">{item.mentionSharePct}% share</Badge>
                      </div>

                      <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
                        {item.totalMentions} mentions · avg conf {Math.round(item.avgConfidence * 100)}%
                      </p>

                      {/* Mini stacked bar */}
                      <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)]">
                        <div
                          className="bg-emerald-500"
                          style={{ width: `${item.positivePct}%` }}
                        />
                        <div
                          className="bg-rose-500"
                          style={{ width: `${item.negativePct}%` }}
                        />
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[11px]">
                        <span className="text-emerald-400">+{item.positive} pos</span>
                        <span className="text-[var(--text-muted)]">{item.neutral} neu</span>
                        <span className="text-rose-400">−{item.negative} neg</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Aspect Examples + Improvement Suggestions */}
            <div className="space-y-5 lg:col-span-5">
              {activeAspectDetail && (
                <Card>
                  <CardHeader
                    title={`${activeAspectDetail.aspect} — Review Examples`}
                    description="Real positive and negative clauses extracted from stored reviews"
                    action={<MessageSquareQuote className="h-4 w-4 text-indigo-400" />}
                  />
                  <CardContent className="space-y-4">
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                        <ThumbsUp className="h-3.5 w-3.5" />
                        Positive Examples ({activeAspectDetail.positive})
                      </div>
                      <div className="mt-2 space-y-2">
                        {activeAspectDetail.positiveExamples.length === 0 ? (
                          <p className="text-[11px] text-[var(--text-muted)]">
                            No positive examples recorded for this aspect yet.
                          </p>
                        ) : (
                          activeAspectDetail.positiveExamples.map((ex, i) => (
                            <div key={i} className="text-xs text-[var(--text-secondary)]">
                              <span className="font-semibold text-[var(--text-primary)]">
                                {ex.productName}:
                              </span>{' '}
                              “{ex.mention}”
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                        <ThumbsDown className="h-3.5 w-3.5" />
                        Negative Examples ({activeAspectDetail.negative})
                      </div>
                      <div className="mt-2 space-y-2">
                        {activeAspectDetail.negativeExamples.length === 0 ? (
                          <p className="text-[11px] text-[var(--text-muted)]">
                            No negative examples recorded for this aspect yet.
                          </p>
                        ) : (
                          activeAspectDetail.negativeExamples.map((ex, i) => (
                            <div key={i} className="text-xs text-[var(--text-secondary)]">
                              <span className="font-semibold text-[var(--text-primary)]">
                                {ex.productName}:
                              </span>{' '}
                              “{ex.mention}”
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Improvement Suggestions Based on Detected Complaints */}
              <Card className="border-amber-500/25">
                <CardHeader
                  title="Improvement Suggestions"
                  description="Prioritized recommendations based on detected complaints"
                  action={<AlertTriangle className="h-4 w-4 text-amber-400" />}
                />
                <CardContent className="space-y-3">
                  {analytics.improvementSuggestions.length === 0 ? (
                    <div className="flex items-center gap-2 text-xs text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      No recurring complaints detected in the current product selection.
                    </div>
                  ) : (
                    analytics.improvementSuggestions.map((item) => (
                      <div
                        key={item.aspect}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {item.aspect}
                          </span>
                          <Badge variant="negative">
                            {item.complaintCount} complaints ({item.negativePct}%)
                          </Badge>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {item.suggestion}
                        </p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </PageTransition>
  );
}
