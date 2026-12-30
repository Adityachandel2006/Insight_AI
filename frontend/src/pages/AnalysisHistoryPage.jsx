import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Calendar,
  Eye,
  FileSpreadsheet,
  History,
  Lock,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnalyzerResultPanels } from '../components/analyzer/AnalyzerResultPanels';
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
  deleteAnalysisRecord,
  fetchAnalysisDetail,
  fetchBulkHistory,
  fetchIndividualHistory,
} from '../services/historyService';

const SENTIMENT_BADGE = {
  Positive: 'positive',
  Neutral: 'neutral',
  Negative: 'negative',
  Mixed: 'warning',
};

function formatDateTime(iso) {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AnalysisHistoryPage() {
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();

  const [tab, setTab] = useState('individual');
  const [q, setQ] = useState(() => searchParams.get('q') || '');
  const [sentiment, setSentiment] = useState('all');
  const [source, setSource] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [individualData, setIndividualData] = useState({
    items: [],
    pagination: { page: 1, totalPages: 1, total: 0 },
  });
  const [bulkData, setBulkData] = useState({
    batches: [],
    pagination: { page: 1, totalPages: 1, total: 0 },
  });

  const [selectedItem, setSelectedItem] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    let active = true;

    const promise =
      tab === 'individual'
        ? fetchIndividualHistory({
            page,
            limit: 12,
            q,
            sentiment,
            source,
            startDate,
            endDate,
          })
        : fetchBulkHistory({ page, limit: 10, q, startDate, endDate });

    promise
      .then((res) => {
        if (!active) return;
        if (tab === 'individual') {
          setIndividualData(res);
        } else {
          setBulkData(res);
        }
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
  }, [isAuthenticated, tab, page, q, sentiment, source, startDate, endDate, reloadTick]);

  const handleOpenDetails = async (id) => {
    setLoadingDetail(true);
    try {
      const detail = await fetchAnalysisDetail(id);
      setSelectedItem(detail);
    } catch (err) {
      toast({ title: 'Could not load details', description: err.message, variant: 'error' });
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDelete = async (id) => {
    setDeletingId(id);
    try {
      await deleteAnalysisRecord(id);
      toast({ title: 'Record deleted', variant: 'success' });
      setConfirmDeleteId(null);
      if (selectedItem?._id === id) setSelectedItem(null);
      setLoading(true);
      setReloadTick((t) => t + 1);
    } catch (err) {
      toast({ title: 'Delete Failed', description: err.message, variant: 'error' });
    } finally {
      setDeletingId('');
    }
  };

  if (!isAuthenticated) {
    return (
      <PageTransition className="space-y-6">
        <EmptyState
          icon={Lock}
          title="Sign in to access your private Analysis History"
          description="Every single review analysis and bulk CSV/XLSX upload is isolated to its owner account. Sign in or create an account to view, filter, inspect, and manage your records."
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

  const activePagination =
    tab === 'individual' ? individualData.pagination : bulkData.pagination;

  return (
    <PageTransition className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="accent" dot>
            Private User Records
          </Badge>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Analysis History
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Search, filter, inspect full NLP results, and manage your previously analyzed reviews
            and bulk dataset uploads.
          </p>
        </div>

        <div className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setPage(1);
              setTab('individual');
            }}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              tab === 'individual'
                ? 'bg-indigo-600 text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Individual Analyses
          </button>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setPage(1);
              setTab('bulk');
            }}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              tab === 'bulk'
                ? 'bg-indigo-600 text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Bulk Uploads
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="surface-card flex flex-wrap items-center gap-3 rounded-2xl p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setLoading(true);
              setPage(1);
              setQ(e.target.value);
            }}
            placeholder={
              tab === 'individual'
                ? 'Search by review text or product...'
                : 'Search by filename or product...'
            }
            className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 focus:outline-none"
          />
        </div>

        {tab === 'individual' && (
          <>
            <select
              aria-label="Filter history by sentiment"
              value={sentiment}
              onChange={(e) => {
                setLoading(true);
                setPage(1);
                setSentiment(e.target.value);
              }}
              className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Sentiments</option>
              <option value="Positive">Positive</option>
              <option value="Neutral">Neutral</option>
              <option value="Negative">Negative</option>
              <option value="Mixed">Mixed</option>
            </select>

            <select
              aria-label="Filter history by source"
              value={source}
              onChange={(e) => {
                setLoading(true);
                setPage(1);
                setSource(e.target.value);
              }}
              className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Sources</option>
              <option value="manual">Single Text</option>
              <option value="csv">CSV Upload</option>
              <option value="xlsx">Excel Upload</option>
            </select>
          </>
        )}

        <div className="flex items-center gap-2">
          <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            type="date"
            aria-label="Start date filter"
            value={startDate}
            onChange={(e) => {
              setLoading(true);
              setPage(1);
              setStartDate(e.target.value);
            }}
            className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
          />
          <span className="text-xs text-[var(--text-muted)]">to</span>
          <input
            type="date"
            aria-label="End date filter"
            value={endDate}
            onChange={(e) => {
              setLoading(true);
              setPage(1);
              setEndDate(e.target.value);
            }}
            className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
          />
        </div>
      </div>

      {loading && <CardSkeleton lines={5} />}

      {!loading && errorMsg && (
        <ErrorState
          title="Could not load Analysis History"
          description={errorMsg}
          onRetry={() => {
            setLoading(true);
            setReloadTick((t) => t + 1);
          }}
        />
      )}

      {/* Individual Analyses Table */}
      {!loading && !errorMsg && tab === 'individual' && (
        <Card>
          <CardHeader
            title="Individual Text Analyses"
            description={`${activePagination.total} matching record(s) in your account`}
          />
          <CardContent>
            {individualData.items.length === 0 ? (
              <EmptyState
                icon={History}
                title="No matching analyses found"
                description="Analyze reviews while signed in or widen your search and date filters."
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] uppercase">
                        <th className="py-2.5 pr-3">Date & Time</th>
                        <th className="py-2.5 pr-3">Product</th>
                        <th className="py-2.5 pr-3">Review</th>
                        <th className="py-2.5 pr-3">Sentiment</th>
                        <th className="py-2.5 pr-3">Source</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {individualData.items.map((item) => (
                        <tr key={item._id} className="hover:bg-[var(--bg-surface-hover)]/40">
                          <td className="py-3 pr-3 font-mono text-[11px] whitespace-nowrap text-[var(--text-muted)]">
                            {formatDateTime(item.createdAt)}
                          </td>
                          <td className="py-3 pr-3 font-medium text-[var(--text-primary)]">
                            {item.productName || '—'}
                          </td>
                          <td className="max-w-md py-3 pr-3 text-[var(--text-secondary)]">
                            <p className="line-clamp-2">{item.originalText}</p>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-2">
                              <Badge variant={SENTIMENT_BADGE[item.overallSentiment] || 'neutral'} dot>
                                {item.overallSentiment}
                              </Badge>
                              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                {Math.round((item.confidenceScore || 0) * 100)}%
                              </span>
                            </div>
                          </td>
                          <td className="py-3 pr-3">
                            <Badge variant="neutral">{item.source}</Badge>
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={loadingDetail}
                                onClick={() => handleOpenDetails(item._id)}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Details
                              </Button>

                              {confirmDeleteId === item._id ? (
                                <Button
                                  variant="danger"
                                  size="sm"
                                  loading={deletingId === item._id}
                                  onClick={() => handleDelete(item._id)}
                                >
                                  Confirm
                                </Button>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setConfirmDeleteId(item._id)}
                                  aria-label="Delete analysis"
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {activePagination.totalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => {
                        setLoading(true);
                        setPage((p) => p - 1);
                      }}
                    >
                      Previous
                    </Button>
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      Page {activePagination.page} of {activePagination.totalPages}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page >= activePagination.totalPages}
                      onClick={() => {
                        setLoading(true);
                        setPage((p) => p + 1);
                      }}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Bulk Uploads History Table */}
      {!loading && !errorMsg && tab === 'bulk' && (
        <Card>
          <CardHeader
            title="Bulk Upload History"
            description={`${activePagination.total} bulk dataset(s) uploaded under your account`}
          />
          <CardContent>
            {bulkData.batches.length === 0 ? (
              <EmptyState
                icon={FileSpreadsheet}
                title="No bulk uploads found"
                description="Upload a CSV or Excel dataset in Bulk Analysis while signed in to see it tracked here."
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] uppercase">
                        <th className="py-2.5 pr-3">Uploaded At</th>
                        <th className="py-2.5 pr-3">Filename</th>
                        <th className="py-2.5 pr-3">Product</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5 pr-3">Records</th>
                        <th className="py-2.5">Sentiment Breakdown</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {bulkData.batches.map((b) => (
                        <tr key={b._id}>
                          <td className="py-3 pr-3 font-mono text-[11px] whitespace-nowrap text-[var(--text-muted)]">
                            {formatDateTime(b.createdAt)}
                          </td>
                          <td className="py-3 pr-3 font-medium text-[var(--text-primary)]">
                            {b.filename}{' '}
                            <span className="font-mono text-[10px] text-[var(--text-muted)]">
                              ({b.fileType.toUpperCase()})
                            </span>
                          </td>
                          <td className="py-3 pr-3 text-[var(--text-secondary)]">
                            {b.productName || 'Per-row / Unspecified'}
                          </td>
                          <td className="py-3 pr-3">
                            <Badge
                              variant={
                                b.status === 'completed'
                                  ? 'positive'
                                  : b.status === 'partial'
                                    ? 'warning'
                                    : b.status === 'failed'
                                      ? 'negative'
                                      : 'accent'
                              }
                            >
                              {b.status}
                            </Badge>
                          </td>
                          <td className="py-3 pr-3 font-mono text-[var(--text-primary)]">
                            {b.successCount}/{b.totalRows} ok
                          </td>
                          <td className="py-3">
                            <div className="flex flex-wrap gap-1.5 text-[11px]">
                              <Badge variant="positive">+{b.sentimentDistribution?.Positive || 0}</Badge>
                              <Badge variant="neutral">{b.sentimentDistribution?.Neutral || 0}</Badge>
                              <Badge variant="negative">−{b.sentimentDistribution?.Negative || 0}</Badge>
                              <Badge variant="warning">Mix {b.sentimentDistribution?.Mixed || 0}</Badge>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {activePagination.totalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => {
                        setLoading(true);
                        setPage((p) => p - 1);
                      }}
                    >
                      Previous
                    </Button>
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      Page {activePagination.page} of {activePagination.totalPages}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page >= activePagination.totalPages}
                      onClick={() => {
                        setLoading(true);
                        setPage((p) => p + 1);
                      }}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Detail Modal Viewer */}
      <AnimatePresence>
        {selectedItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              className="surface-card max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    Analyzed: {formatDateTime(selectedItem.createdAt)}
                  </span>
                  <h3 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
                    Complete Analysis Details
                  </h3>
                  <p className="mt-1 text-xs italic text-[var(--text-secondary)]">
                    “{selectedItem.originalText}”
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                  aria-label="Close details"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <AnalyzerResultPanels result={{ ...selectedItem, savedToHistory: true }} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </PageTransition>
  );
}
