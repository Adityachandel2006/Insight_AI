import { useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  Filter,
  MessageSquareText,
  MinusCircle,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  UploadCloud,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  AspectSentimentBarChart,
  FrequentTopicsChart,
  PosVsNegTrendChart,
  SentimentDonutChart,
  SentimentTrendsLineChart,
} from '../components/dashboard/DashboardCharts';
import {
  AiBusinessInsightsPanel,
  ComplaintsAndPraisePanel,
  RecentActivityPanel,
  RecentlyAnalyzedProductsPanel,
} from '../components/dashboard/DashboardPanels';
import { KpiCard } from '../components/dashboard/KpiCard';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import {
  CardSkeleton,
  EmptyState,
  ErrorState,
  PageTransition,
} from '../components/ui/States';
import { useToast } from '../context/ToastContext';
import { getDashboardOverview } from '../services/analyticsService';

const DATE_OPTIONS = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
];

const SENTIMENT_OPTIONS = [
  { value: 'all', label: 'All Sentiments' },
  { value: 'positive', label: 'Positive' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'negative', label: 'Negative' },
];

export function OverviewPage() {
  const { toast } = useToast();

  const [dateRange, setDateRange] = useState('90d');
  const [product, setProduct] = useState('all');
  const [sentiment, setSentiment] = useState('all');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;

    getDashboardOverview({ dateRange, product, sentiment })
      .then((result) => {
        if (!active) return;
        setData(result);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load dashboard analytics.');
        toast({
          title: 'Dashboard Load Failed',
          description: 'Could not retrieve feedback metrics.',
          variant: 'error',
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dateRange, product, sentiment, reloadTick, toast]);

  const handleFilterChange = (setter) => (value) => {
    setLoading(true);
    setter(value);
  };

  const retryLoad = () => {
    setLoading(true);
    setReloadTick((prev) => prev + 1);
  };

  const hasActiveFilter = dateRange !== '90d' || product !== 'all' || sentiment !== 'all';

  const resetFilters = () => {
    setLoading(true);
    setDateRange('90d');
    setProduct('all');
    setSentiment('all');
  };

  return (
    <PageTransition className="space-y-6">
      {/* Top Action & Filter Bar */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent" dot>
              Executive Overview
            </Badge>
            {data?.isSampleData && (
              <Badge variant="neutral">Sample Dataset Mode (API Ready)</Badge>
            )}
          </div>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Customer Sentiment Intelligence
          </h2>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/app/analyzer">
            <Button variant="secondary" size="md">
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              Analyze Text
            </Button>
          </Link>
          <Link to="/app/bulk">
            <Button size="md">
              <UploadCloud className="h-3.5 w-3.5" />
              Upload Reviews
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-1 text-xs font-medium text-[var(--text-secondary)]">
            <Filter className="h-3.5 w-3.5 text-indigo-400" />
            Filters
          </span>

          {/* Date Range Filter */}
          <div className="relative flex items-center">
            <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <select
              aria-label="Date range filter"
              value={dateRange}
              onChange={(e) => handleFilterChange(setDateRange)(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pr-7 pl-8 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
            >
              {DATE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Product Filter */}
          <select
            aria-label="Product filter"
            value={product}
            onChange={(e) => handleFilterChange(setProduct)(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Products</option>
            {(data?.availableProducts || []).map((prodName) => (
              <option key={prodName} value={prodName}>
                {prodName}
              </option>
            ))}
          </select>

          {/* Sentiment Filter */}
          <select
            aria-label="Sentiment filter"
            value={sentiment}
            onChange={(e) => handleFilterChange(setSentiment)(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
          >
            {SENTIMENT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {hasActiveFilter && (
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </Button>
        )}
      </div>

      {/* Loading Skeletons */}
      {loading && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <CardSkeleton key={idx} lines={1} />
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <CardSkeleton lines={5} />
            </div>
            <div className="lg:col-span-8">
              <CardSkeleton lines={5} />
            </div>
          </div>
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <ErrorState
          title="Could not load dashboard metrics"
          description={error}
          onRetry={retryLoad}
        />
      )}

      {/* Empty State */}
      {!loading && !error && data && data.kpis.totalReviews === 0 && (
        <EmptyState
          title="No reviews match your selected filters"
          description="Try expanding the date range or clearing the product and sentiment filters to see customer feedback intelligence."
          action={
            <Button size="sm" onClick={resetFilters}>
              <RotateCcw className="h-3.5 w-3.5" />
              Clear All Filters
            </Button>
          }
        />
      )}

      {/* Main Dashboard Content */}
      {!loading && !error && data && data.kpis.totalReviews > 0 && (
        <>
          {/* Top 5 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard
              index={0}
              label="Total Reviews Analyzed"
              value={data.kpis.totalReviews.toLocaleString()}
              badgeText={product === 'all' ? 'All Products' : product}
              sublabel="Filtered feedback volume"
              tone="accent"
              icon={MessageSquareText}
            />
            <KpiCard
              index={1}
              label="Positive Reviews"
              value={data.kpis.positiveCount.toLocaleString()}
              badgeText={`${data.kpis.positivePct}%`}
              sublabel="Favorable sentiment share"
              tone="positive"
              icon={ThumbsUp}
            />
            <KpiCard
              index={2}
              label="Negative Reviews"
              value={data.kpis.negativeCount.toLocaleString()}
              badgeText={`${data.kpis.negativePct}%`}
              sublabel="Requires product attention"
              tone="negative"
              icon={ThumbsDown}
            />
            <KpiCard
              index={3}
              label="Neutral Reviews"
              value={data.kpis.neutralCount.toLocaleString()}
              badgeText={`${data.kpis.neutralPct}%`}
              sublabel="Mixed or balanced tone"
              tone="neutral"
              icon={MinusCircle}
            />
            <KpiCard
              index={4}
              label="Customer Satisfaction"
              value={`${data.kpis.satisfactionScore}%`}
              badgeText={
                data.kpis.satisfactionScore >= 70
                  ? 'Healthy'
                  : data.kpis.satisfactionScore >= 50
                    ? 'Moderate'
                    : 'At Risk'
              }
              sublabel="Weighted CSAT index"
              tone={
                data.kpis.satisfactionScore >= 70
                  ? 'positive'
                  : data.kpis.satisfactionScore >= 50
                    ? 'warning'
                    : 'negative'
              }
              icon={Award}
            />
          </div>

          {/* Charts Row 1: Donut + Trends Over Time */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <SentimentDonutChart
                data={data.sentimentDistribution}
                total={data.kpis.totalReviews}
              />
            </div>
            <div className="lg:col-span-8">
              <SentimentTrendsLineChart data={data.trendsOverTime} />
            </div>
          </div>

          {/* Charts Row 2: Aspect Sentiment + Frequent Topics */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <AspectSentimentBarChart data={data.aspectSentiment} />
            </div>
            <div className="lg:col-span-6">
              <FrequentTopicsChart data={data.frequentTopics} />
            </div>
          </div>

          {/* Charts Row 3: Positive vs Negative Trends + AI Business Insights */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <PosVsNegTrendChart data={data.trendsOverTime} />
            </div>
            <div className="lg:col-span-5">
              <AiBusinessInsightsPanel insights={data.aiInsights} />
            </div>
          </div>

          {/* Recently Analyzed Products */}
          <RecentlyAnalyzedProductsPanel
            products={data.analyzedProducts}
            selectedProduct={product}
            onSelectProduct={handleFilterChange(setProduct)}
          />

          {/* Top Complaints, Appreciated Features & Recent Activity */}
          <div className="grid gap-5 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <ComplaintsAndPraisePanel
                complaints={data.topComplaints}
                features={data.appreciatedFeatures}
              />
            </div>
            <div className="xl:col-span-5">
              <RecentActivityPanel items={data.recentActivity} />
            </div>
          </div>
        </>
      )}
    </PageTransition>
  );
}
