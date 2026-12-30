import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Layers,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardContent, CardHeader } from '../ui/Card';

const SENTIMENT_COLORS = {
  Positive: '#10b981',
  Neutral: '#94a3b8',
  Negative: '#f43f5e',
  Mixed: '#f59e0b',
};

const SENTIMENT_BADGE = {
  Positive: 'positive',
  Neutral: 'neutral',
  Negative: 'negative',
  Mixed: 'warning',
};

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-strong)',
  borderRadius: '12px',
  fontSize: '12px',
};

export function BulkResultsView({
  batch,
  records,
  pagination,
  sentimentFilter,
  onSentimentFilterChange,
  onPageChange,
  onRetryFailed,
  retrying,
  onExportCsv,
  onExportPdf,
  exporting,
}) {
  const dist = batch.sentimentDistribution || {};
  const donutData = ['Positive', 'Neutral', 'Negative', 'Mixed'].map((label) => ({
    name: label,
    value: dist[label] || 0,
    color: SENTIMENT_COLORS[label],
  }));

  const aspectInsights = batch.aspectInsights || [];
  const isFinished = ['completed', 'partial', 'failed'].includes(batch.status);

  return (
    <div className="space-y-6">
      {/* Status + Export Action Bar */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  batch.status === 'completed'
                    ? 'positive'
                    : batch.status === 'partial'
                      ? 'warning'
                      : batch.status === 'failed'
                        ? 'negative'
                        : 'accent'
                }
                dot
              >
                {batch.status.toUpperCase()}
              </Badge>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {batch.filename} ({batch.fileType.toUpperCase()})
              </span>
            </div>
            <h3 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">
              Batch Analysis Results
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Column: <code>{batch.reviewColumn}</code> · Model: <code>{batch.modelUsed}</code>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {batch.failedCount > 0 && isFinished && (
              <Button
                variant="danger"
                size="md"
                onClick={onRetryFailed}
                loading={retrying}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Failed ({batch.failedCount})
              </Button>
            )}
            <Button
              variant="secondary"
              size="md"
              onClick={onExportCsv}
              disabled={!isFinished || batch.successCount === 0 || exporting === 'csv'}
              loading={exporting === 'csv'}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="md"
              onClick={onExportPdf}
              disabled={!isFinished || batch.successCount === 0 || exporting === 'pdf'}
              loading={exporting === 'pdf'}
            >
              <FileText className="h-3.5 w-3.5" />
              Download PDF Report
            </Button>
          </div>
        </div>

        {/* Live Progress Bar */}
        {!isFinished && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)]">
                Processing reviews in non-blocking batches...
              </span>
              <span className="font-mono font-semibold text-indigo-400">
                {batch.progressPct}% ({batch.processedRows}/{batch.validRows})
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)]">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                style={{ width: `${batch.progressPct}%` }}
              />
            </div>
          </div>
        )}
      </Card>

      {/* Record Counts KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Total Uploaded Rows',
            value: batch.totalRows,
            sub: `${batch.validRows} valid for analysis`,
            tone: 'accent',
          },
          {
            label: 'Succeeded',
            value: batch.successCount,
            sub: 'Saved to MongoDB',
            tone: 'positive',
            icon: CheckCircle2,
          },
          {
            label: 'Failed Records',
            value: batch.failedCount,
            sub: batch.failedCount > 0 ? 'Eligible for retry' : 'Zero ML errors',
            tone: batch.failedCount > 0 ? 'negative' : 'neutral',
            icon: XCircle,
          },
          {
            label: 'Invalid Skipped',
            value: batch.invalidRows,
            sub: 'Empty / <3 chars / >5000 chars',
            tone: batch.invalidRows > 0 ? 'warning' : 'neutral',
            icon: AlertTriangle,
          },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-secondary)]">{stat.label}</span>
              <Badge variant={stat.tone}>{stat.value}</Badge>
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)]">
              {stat.value.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">{stat.sub}</p>
          </Card>
        ))}
      </div>

      {/* Charts: Sentiment Distribution + Aspect Insights */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader
            title="Batch Sentiment Distribution"
            description="Polarity share across succeeded records"
          />
          <CardContent>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader
            title="Aspect-Level Insights"
            description="Product attributes detected across uploaded reviews"
            action={<Layers className="h-4 w-4 text-indigo-400" />}
          />
          <CardContent>
            {aspectInsights.length === 0 ? (
              <p className="py-16 text-center text-xs text-[var(--text-muted)]">
                No explicit aspect mentions detected yet.
              </p>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={aspectInsights.slice(0, 7)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="aspect" stroke="#64748b" fontSize={11} />
                    <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="positive" name="Positive" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="neutral" name="Neutral" fill="#64748b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="negative" name="Negative" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Invalid / Failed Row Diagnostics (if any) */}
      {(batch.invalidRecords?.length > 0 || batch.failedRecords?.length > 0) && (
        <Card className="border-amber-500/25">
          <CardHeader
            title="Validation & Processing Exceptions"
            description="Rows skipped during validation or requiring retry"
          />
          <CardContent className="grid gap-4 md:grid-cols-2">
            {batch.invalidRecords?.length > 0 && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                <p className="text-xs font-semibold text-amber-400">
                  Invalid Rows Skipped ({batch.invalidRows})
                </p>
                <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-[11px]">
                  {batch.invalidRecords.slice(0, 15).map((inv) => (
                    <div
                      key={`${inv.rowIndex}-${inv.reason}`}
                      className="flex items-center justify-between gap-2 text-[var(--text-secondary)]"
                    >
                      <span className="font-mono text-[var(--text-muted)]">
                        Row #{inv.rowIndex}
                      </span>
                      <span className="truncate">{inv.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {batch.failedRecords?.length > 0 && (
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5">
                <p className="text-xs font-semibold text-rose-400">
                  Failed During Analysis ({batch.failedCount})
                </p>
                <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-[11px]">
                  {batch.failedRecords.slice(0, 15).map((fail) => (
                    <div
                      key={`${fail.rowIndex}-${fail.error}`}
                      className="flex items-center justify-between gap-2 text-[var(--text-secondary)]"
                    >
                      <span className="font-mono text-rose-400">Row #{fail.rowIndex}</span>
                      <span className="truncate">{fail.error}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Analyzed Rows Table */}
      <Card>
        <CardHeader
          title="Analyzed Review Records"
          description={`Showing page ${pagination.page} of ${pagination.totalPages} (${pagination.totalRecords} records)`}
          action={
            <select
              value={sentimentFilter}
              onChange={(e) => onSentimentFilterChange(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Sentiments</option>
              <option value="Positive">Positive</option>
              <option value="Neutral">Neutral</option>
              <option value="Negative">Negative</option>
              <option value="Mixed">Mixed</option>
            </select>
          }
        />
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] uppercase">
                  <th className="py-2.5 pr-3">Row</th>
                  <th className="py-2.5 pr-3">Product</th>
                  <th className="py-2.5 pr-3">Review Text</th>
                  <th className="py-2.5 pr-3">Sentiment</th>
                  <th className="py-2.5 pr-3">Conf.</th>
                  <th className="py-2.5">Aspects</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[var(--text-muted)]">
                      No analyzed records match this sentiment filter yet.
                    </td>
                  </tr>
                ) : (
                  records.map((rec) => (
                    <tr key={rec._id} className="hover:bg-[var(--bg-surface-hover)]/40">
                      <td className="py-3 pr-3 font-mono text-[var(--text-muted)]">
                        #{rec.rowIndex ?? '-'}
                      </td>
                      <td className="py-3 pr-3 font-medium text-[var(--text-primary)]">
                        {rec.productName || '—'}
                      </td>
                      <td className="max-w-md py-3 pr-3 text-[var(--text-secondary)]">
                        <p className="line-clamp-2">{rec.originalText}</p>
                      </td>
                      <td className="py-3 pr-3">
                        <Badge variant={SENTIMENT_BADGE[rec.overallSentiment] || 'neutral'} dot>
                          {rec.overallSentiment}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3 font-mono text-[var(--text-primary)]">
                        {Math.round((rec.confidenceScore || 0) * 100)}%
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1">
                          {(rec.aspects || []).slice(0, 3).map((asp) => (
                            <Badge
                              key={asp.aspect}
                              variant={SENTIMENT_BADGE[asp.sentiment] || 'neutral'}
                            >
                              {asp.aspect}
                            </Badge>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
              <Button
                variant="secondary"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => onPageChange(pagination.page - 1)}
              >
                Previous
              </Button>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                Page {pagination.page} / {pagination.totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => onPageChange(pagination.page + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
