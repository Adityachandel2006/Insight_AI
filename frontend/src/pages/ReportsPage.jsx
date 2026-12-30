import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Calendar,
  Download,
  FileText,
  Lock,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  downloadIntelligenceReport,
  fetchReportPreview,
  fetchSavedReports,
  saveReportSnapshot,
} from '../services/reportsService';

const SENTIMENT_COLORS = {
  Positive: '#10b981',
  Neutral: '#94a3b8',
  Negative: '#f43f5e',
  Mixed: '#f59e0b',
};

export function ReportsPage() {
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();

  const [title, setTitle] = useState('Customer Feedback Intelligence Report');
  const [range, setRange] = useState('30d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [product, setProduct] = useState('all');

  const [report, setReport] = useState(null);
  const [savedReports, setSavedReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [exporting, setExporting] = useState('');
  const [saving, setSaving] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;

    const params = {
      title,
      range,
      product,
      ...(range === 'custom' ? { startDate, endDate } : {}),
    };

    Promise.all([fetchReportPreview(params), fetchSavedReports()])
      .then(([previewData, savedList]) => {
        if (!active) return;
        setReport(previewData);
        setSavedReports(savedList);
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
  }, [isAuthenticated, title, range, startDate, endDate, product, reloadTick]);

  const handleControl = (setter) => (value) => {
    setLoading(true);
    setter(value);
  };

  const handleSaveReport = async () => {
    setSaving(true);
    try {
      await saveReportSnapshot({
        title,
        range,
        startDate,
        endDate,
        productName: product,
        type: 'full',
      });
      toast({ title: 'Report Snapshot Saved', variant: 'success' });
      const list = await fetchSavedReports();
      setSavedReports(list);
    } catch (err) {
      toast({ title: 'Save Failed', description: err.message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async (format) => {
    setExporting(format);
    try {
      await downloadIntelligenceReport(format, {
        title,
        range,
        product,
        ...(range === 'custom' ? { startDate, endDate } : {}),
      });
      toast({
        title: `${format.toUpperCase()} Report Exported`,
        variant: 'success',
      });
    } catch (err) {
      toast({ title: 'Export Failed', description: err.message, variant: 'error' });
    } finally {
      setExporting('');
    }
  };

  if (!isAuthenticated) {
    return (
      <PageTransition className="space-y-6">
        <EmptyState
          icon={Lock}
          title="Sign in to generate and export your private Reports"
          description="Reports aggregate only your own analyzed reviews and bulk uploads, including AI summaries, aspect analysis, and PDF/CSV exports."
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link to="/login">
                <Button size="md">Sign In</Button>
              </Link>
              <Link to="/register">
                <Button variant="secondary" size="md">
                  Create Account
                </Button>
              </Link>
            </div>
          }
        />
      </PageTransition>
    );
  }

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <Badge variant="accent" dot>
            User-Scoped Intelligence Exports
          </Badge>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Reports & Exports
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Build executive PDF and CSV intelligence reports grounded in your own reviews,
            including sentiment distribution, aspect analysis, key complaints, and AI summaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            loading={saving}
            onClick={handleSaveReport}
            disabled={!report}
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-indigo-400" />
            Save Snapshot
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={exporting === 'csv'}
            onClick={() => handleExport('csv')}
            disabled={!report}
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            size="sm"
            loading={exporting === 'pdf'}
            onClick={() => handleExport('pdf')}
            disabled={!report}
          >
            <FileText className="h-3.5 w-3.5" />
            Generate PDF Report
          </Button>
        </div>
      </div>

      {/* Report Configuration Toolbar */}
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              Report Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
              className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              Time Period
            </label>
            <div className="relative flex items-center">
              <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <select
                value={range}
                onChange={(e) => handleControl(setRange)(e.target.value)}
                className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pr-3 pl-8 text-xs text-[var(--text-primary)]"
              >
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="all">All Time</option>
                <option value="custom">Custom Range</option>
              </select>
            </div>
          </div>

          <div className="md:col-span-4">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              Product Filter
            </label>
            <select
              value={product}
              onChange={(e) => handleControl(setProduct)(e.target.value)}
              className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Products</option>
              {(report?.availableProducts || []).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        {range === 'custom' && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
            <input
              type="date"
              value={startDate}
              onChange={(e) => handleControl(setStartDate)(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
            />
            <span className="text-xs text-[var(--text-muted)]">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => handleControl(setEndDate)(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
            />
          </div>
        )}
      </Card>

      {loading && (
        <div className="grid gap-4 lg:grid-cols-2">
          <CardSkeleton lines={4} />
          <CardSkeleton lines={4} />
        </div>
      )}

      {!loading && errorMsg && (
        <ErrorState
          title="Could not build Report Preview"
          description={errorMsg}
          onRetry={() => {
            setLoading(true);
            setReloadTick((t) => t + 1);
          }}
        />
      )}

      {!loading && !errorMsg && report && (
        <div className="space-y-6">
          {/* Report Metadata Strip */}
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {report.reportMeta.title}
                </h3>
                <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                  Generated: {new Date(report.reportMeta.generatedAt).toLocaleString()} · Period:{' '}
                  {report.reportMeta.periodLabel} · Owner: {report.reportMeta.ownerEmail}
                </p>
              </div>
              <Badge variant="accent">{report.totalReviews} Reviews Included</Badge>
            </div>
          </Card>

          {/* Sentiment Distribution + AI Summaries */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader
                title="Sentiment Distribution"
                description="Counts and shares across your selected period"
              />
              <CardContent className="space-y-4">
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={report.sentimentDistribution}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                      <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                      <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-strong)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="count" name="Reviews" radius={[6, 6, 0, 0]}>
                        {report.sentimentDistribution.map((entry) => (
                          <Cell
                            key={entry.label}
                            fill={SENTIMENT_COLORS[entry.label] || '#6366f1'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {report.sentimentDistribution.map((s) => (
                    <div
                      key={s.label}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
                    >
                      <span>{s.label}</span>
                      <span className="font-mono font-semibold">
                        {s.count} ({s.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader
                title="AI Executive & Polarity Summaries"
                description="Grounded directly in your account's stored reviews"
                action={<Sparkles className="h-4 w-4 text-indigo-400" />}
              />
              <CardContent className="space-y-4">
                <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4">
                  <p className="text-xs font-semibold text-indigo-400">Executive Summary</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-primary)]">
                    {report.aiSummary.executiveSummary}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 text-xs">
                    <p className="font-semibold text-emerald-400">Positive Summary</p>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {report.aiSummary.positiveSummary?.summary}
                    </p>
                  </div>
                  <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5 text-xs">
                    <p className="font-semibold text-rose-400">Negative Summary</p>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {report.aiSummary.negativeSummary?.summary}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Aspect-Wise Analysis + Key Complaints */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader
                title="Aspect-Wise Analysis"
                description="Breakdown per product feature"
              />
              <CardContent>
                {report.aspectAnalysis.length === 0 ? (
                  <p className="py-6 text-xs text-[var(--text-muted)]">
                    No aspect-level data in this period.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] uppercase">
                          <th className="py-2 pr-3">Aspect</th>
                          <th className="py-2 pr-3">Mentions</th>
                          <th className="py-2 pr-3">Pos / Neu / Neg</th>
                          <th className="py-2">Satisfaction</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {report.aspectAnalysis.map((a) => (
                          <tr key={a.aspect}>
                            <td className="py-2.5 pr-3 font-semibold text-[var(--text-primary)]">
                              {a.aspect}
                            </td>
                            <td className="py-2.5 pr-3 font-mono">{a.total}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px]">
                              <span className="text-emerald-400">+{a.positive}</span> /{' '}
                              {a.neutral} /{' '}
                              <span className="text-rose-400">−{a.negative}</span>
                            </td>
                            <td className="py-2.5 font-mono font-semibold">{a.satisfactionPct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-rose-500/20 lg:col-span-5">
              <CardHeader
                title="Key Complaints"
                description="Top negative drivers detected"
                action={<AlertTriangle className="h-4 w-4 text-rose-400" />}
              />
              <CardContent className="space-y-2.5">
                {report.keyComplaints.length === 0 ? (
                  <p className="py-6 text-xs text-[var(--text-muted)]">
                    No negative complaints found in this period.
                  </p>
                ) : (
                  report.keyComplaints.map((c) => (
                    <div
                      key={c.aspect}
                      className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {c.aspect}
                        </span>
                        <Badge variant="negative">{c.complaintCount} complaint(s)</Badge>
                      </div>
                      {c.example && (
                        <p className="mt-1.5 text-[11px] italic text-[var(--text-secondary)]">
                          “{c.example}”
                        </p>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Saved Report Snapshots */}
          {savedReports.length > 0 && (
            <Card>
              <CardHeader
                title="Saved Report Snapshots"
                description="Previously archived intelligence reports in your account"
              />
              <CardContent>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {savedReports.map((rep) => (
                    <div
                      key={rep._id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-[var(--text-primary)]">
                          {rep.title}
                        </span>
                        <Badge variant="neutral">
                          {rep.reportData?.totalReviews ?? rep.totalReviews ?? 0} rev
                        </Badge>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                        {rep.reportData?.periodLabel ?? rep.periodLabel} ·{' '}
                        {new Date(rep.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </PageTransition>
  );
}
