import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  Info,
  TrendingUp,
} from 'lucide-react';
import {
  AspectTrendsBarChart,
  ProductTrendsLineChart,
  ReviewVolumeAreaChart,
  SentimentVelocityLineChart,
  TopComplaintsBarChart,
} from '../components/trends/TrendsCharts';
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
import { downloadTrendsExport, fetchTrendsAnalytics } from '../services/trendsService';

const GRANULARITY_OPTIONS = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
];

const RANGE_OPTIONS = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: '180d', label: 'Last 180 days' },
  { value: 'custom', label: 'Custom range' },
];

function DeltaBadge({ delta, suffix = ' pts', invertGood = false }) {
  if (delta === null || delta === undefined) {
    return <Badge variant="neutral">No prior data</Badge>;
  }
  if (delta === 0) {
    return <Badge variant="neutral">0{suffix}</Badge>;
  }
  const isPositiveChange = delta > 0;
  const good = invertGood ? !isPositiveChange : isPositiveChange;

  return (
    <Badge variant={good ? 'positive' : 'negative'}>
      {isPositiveChange ? (
        <ArrowUpRight className="h-3 w-3" />
      ) : (
        <ArrowDownRight className="h-3 w-3" />
      )}
      {isPositiveChange ? '+' : ''}
      {delta}
      {suffix}
    </Badge>
  );
}

export function TrendsAnalyticsPage() {
  const { toast } = useToast();

  const [granularity, setGranularity] = useState('day');
  const [range, setRange] = useState('30d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [product, setProduct] = useState('all');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [exporting, setExporting] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchTrendsAnalytics({ granularity, range, startDate, endDate, product })
      .then((res) => {
        if (!active) return;
        setData(res);
        setErrorMsg('');
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [granularity, range, startDate, endDate, product, reloadTick]);

  const handleControlChange = (setter) => (value) => {
    setLoading(true);
    setter(value);
  };

  const handleExport = async (format) => {
    setExporting(format);
    try {
      await downloadTrendsExport(format, { granularity, range, startDate, endDate, product });
      toast({
        title: `Trends ${format.toUpperCase()} Exported`,
        variant: 'success',
      });
    } catch (err) {
      toast({ title: 'Export Failed', description: err.message, variant: 'error' });
    } finally {
      setExporting('');
    }
  };

  const cur = data?.periodComparison?.current;
  const prev = data?.periodComparison?.previous;
  const deltas = data?.periodComparison?.deltas;

  return (
    <PageTransition className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <Badge variant="accent" dot>
            MongoDB Aggregation Pipelines
          </Badge>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Sentiment Trends & Analytics
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Track daily, weekly, and monthly sentiment shifts, period-over-period changes,
            product/aspect trajectories, and negative feedback spikes from stored MongoDB records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            loading={exporting === 'csv'}
            onClick={() => handleExport('csv')}
            disabled={!data}
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            size="sm"
            loading={exporting === 'pdf'}
            onClick={() => handleExport('pdf')}
            disabled={!data}
          >
            <FileText className="h-3.5 w-3.5" />
            Download PDF Report
          </Button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Granularity Toggle */}
          <div className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
            {GRANULARITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleControlChange(setGranularity)(opt.value)}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  granularity === opt.value
                    ? 'bg-indigo-600 text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Date Range Select */}
          <div className="relative flex items-center">
            <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <select
              aria-label="Trend date range"
              value={range}
              onChange={(e) => handleControlChange(setRange)(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pr-7 pl-8 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
            >
              {RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {range === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Start date"
                value={startDate}
                onChange={(e) => handleControlChange(setStartDate)(e.target.value)}
                className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
              />
              <span className="text-xs text-[var(--text-muted)]">to</span>
              <input
                type="date"
                aria-label="End date"
                value={endDate}
                onChange={(e) => handleControlChange(setEndDate)(e.target.value)}
                className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
              />
            </div>
          )}

          {/* Product Filter */}
          <select
            aria-label="Filter trends by product"
            value={product}
            onChange={(e) => handleControlChange(setProduct)(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Products</option>
            {(data?.availableProducts || []).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        {data?.filters && (
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            {data.filters.currentStart.slice(0, 10)} → {data.filters.currentEnd.slice(0, 10)}
          </span>
        )}
      </div>

      {/* Loading Skeletons */}
      {loading && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <CardSkeleton key={i} lines={2} />
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <CardSkeleton lines={5} />
            <CardSkeleton lines={5} />
          </div>
        </div>
      )}

      {/* Error State */}
      {!loading && errorMsg && (
        <ErrorState
          title="Could not load Trends & Analytics"
          description={errorMsg}
          onRetry={() => {
            setLoading(true);
            setReloadTick((t) => t + 1);
          }}
        />
      )}

      {/* Empty State */}
      {!loading && !errorMsg && data && cur?.total === 0 && (
        <EmptyState
          icon={TrendingUp}
          title="No stored analyses in the selected date window"
          description="Analyze reviews in Sentiment Analyzer or upload a dataset in Bulk Analysis, or widen the date range to inspect historical sentiment trends."
        />
      )}

      {/* Main Trends Content */}
      {!loading && !errorMsg && data && cur?.total > 0 && (
        <>
          {/* Data Quality / Missing Dates & Low-Volume Honesty Notice */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--text-secondary)]">
              <Info className="h-4 w-4 shrink-0 text-indigo-400" />
              <span>{data.dataQuality.note}</span>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="neutral">
                {data.dataQuality.activeBuckets}/{data.dataQuality.totalBuckets} active buckets
              </Badge>
              {data.dataQuality.lowVolumeBucketsCount > 0 && (
                <Badge variant="warning">
                  {data.dataQuality.lowVolumeBucketsCount} low-volume
                </Badge>
              )}
            </div>
          </div>

          {/* Period-over-Period KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)]">Current Period Reviews</span>
                <DeltaBadge delta={deltas.totalReviews} suffix=" vs prior" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)]">
                {cur.total}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Previous period: {prev.total} review(s)
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)]">Positive Share</span>
                <DeltaBadge delta={deltas.positivePctDelta} />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-emerald-400">
                {cur.positivePct ?? 0}%
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Previous: {prev.positivePct !== null ? `${prev.positivePct}%` : 'No prior data'}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)]">Negative Share</span>
                <DeltaBadge delta={deltas.negativePctDelta} invertGood />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-rose-400">
                {cur.negativePct ?? 0}%
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Previous: {prev.negativePct !== null ? `${prev.negativePct}%` : 'No prior data'}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)]">Satisfaction Index</span>
                <DeltaBadge delta={deltas.satisfactionDelta} />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)]">
                {cur.satisfactionPct ?? 0}%
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Previous: {prev.satisfactionPct !== null ? `${prev.satisfactionPct}%` : 'No prior data'}
              </p>
            </Card>
          </div>

          {/* Primary Trend Charts */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <SentimentVelocityLineChart data={data.timeline} />
            </div>
            <div className="lg:col-span-6">
              <ReviewVolumeAreaChart data={data.timeline} />
            </div>
          </div>

          {/* Product-Wise & Aspect-Wise Trends */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <ProductTrendsLineChart
                data={data.productTrends}
                products={data.trackedProducts}
              />
            </div>
            <div className="lg:col-span-6">
              <AspectTrendsBarChart
                data={data.aspectTrends}
                aspects={data.trackedAspects}
              />
            </div>
          </div>

          {/* Negative Spikes Detection + Top Complaints */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardHeader
                title="Sudden Negative Feedback Spikes"
                description="Flags surges only when bucket volume has >= 2 negative reviews"
                action={<AlertTriangle className="h-4 w-4 text-amber-400" />}
              />
              <CardContent className="space-y-2.5">
                {data.negativeSpikes.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-xs text-emerald-400">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    No sudden negative feedback surges detected in the selected window.
                  </div>
                ) : (
                  data.negativeSpikes.map((spike) => (
                    <div
                      key={spike.bucket}
                      className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                          Period: {spike.bucket}
                        </span>
                        <Badge variant={spike.severity === 'high' ? 'negative' : 'warning'}>
                          {spike.negativeCount} negative ({spike.negativePct}%)
                        </Badge>
                      </div>
                      <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                        {spike.reason}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <div className="lg:col-span-6">
              <TopComplaintsBarChart data={data.topComplaints} />
            </div>
          </div>
        </>
      )}
    </PageTransition>
  );
}
