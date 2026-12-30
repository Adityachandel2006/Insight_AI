import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCheck,
  CheckCircle2,
  Info,
  Loader2,
  Play,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { PageTransition } from '../components/ui/States';
import { useToast } from '../context/ToastContext';
import {
  deleteAlertFromHistory,
  fetchAlertRules,
  fetchAlerts,
  markAlertAsRead,
  markAllAlertsAsRead,
  runAlertEvaluationNow,
  saveAlertRules,
} from '../services/alertService';

const ALERT_TYPE_LABELS = {
  threshold_exceeded: 'Threshold Exceeded',
  baseline_spike: 'Historical Baseline Spike',
  recurring_complaint: 'Recurring Product Complaint',
};

export function AlertsMonitoringPage() {
  const { toast } = useToast();

  const [rule, setRule] = useState({
    enabled: true,
    negativePctThreshold: 35,
    spikeDeltaPct: 15,
    minSampleSize: 10,
    minBaselineSampleSize: 10,
    minComplaintMentions: 3,
    monitorWindowDays: 7,
    baselineWindowDays: 30,
    cooldownHours: 24,
  });
  const [alerts, setAlerts] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [diagnostics, setDiagnostics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingRule, setSavingRule] = useState(false);
  const [evaluating, setEvaluating] = useState(false);

  const applyLoadedState = (ruleData, alertData) => {
    if (ruleData) {
      setRule({
        enabled: ruleData.enabled ?? true,
        negativePctThreshold: ruleData.negativePctThreshold ?? 35,
        spikeDeltaPct: ruleData.spikeDeltaPct ?? 15,
        minSampleSize: ruleData.minSampleSize ?? 10,
        minBaselineSampleSize: ruleData.minBaselineSampleSize ?? 10,
        minComplaintMentions: ruleData.minComplaintMentions ?? 3,
        monitorWindowDays: ruleData.monitorWindowDays ?? 7,
        baselineWindowDays: ruleData.baselineWindowDays ?? 30,
        cooldownHours: ruleData.cooldownHours ?? 24,
        lastEvaluatedAt: ruleData.lastEvaluatedAt || null,
      });
    }
    setAlerts(alertData.alerts || []);
    setUnreadCount(alertData.unreadCount || 0);
  };

  const loadData = async (nextStatus = statusFilter) => {
    try {
      const [ruleData, alertData] = await Promise.all([
        fetchAlertRules(),
        fetchAlerts({ status: nextStatus, limit: 30 }),
      ]);
      applyLoadedState(ruleData, alertData);
    } catch (err) {
      toast({ title: 'Failed to load alerts', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchAlertRules(),
      fetchAlerts({ status: 'all', limit: 30 }),
    ])
      .then(([ruleData, alertData]) => {
        if (!active) return;
        applyLoadedState(ruleData, alertData);
      })
      .catch((err) => {
        if (!active) return;
        toast({ title: 'Failed to load alerts', description: err.message, variant: 'error' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [toast]);

  const handleSaveRules = async (e) => {
    e.preventDefault();
    setSavingRule(true);
    try {
      const updated = await saveAlertRules(rule);
      setRule((prev) => ({ ...prev, ...updated }));
      toast({ title: 'Monitoring thresholds saved', variant: 'success' });
    } catch (err) {
      toast({ title: 'Could not save rules', description: err.message, variant: 'error' });
    } finally {
      setSavingRule(false);
    }
  };

  const handleRunEvaluation = async () => {
    setEvaluating(true);
    try {
      const result = await runAlertEvaluationNow();
      setDiagnostics(result);
      await loadData(statusFilter);
      toast({
        title: 'Monitoring Evaluation Complete',
        description:
          result.createdAlerts?.length > 0
            ? `${result.createdAlerts.length} new alert(s) triggered.`
            : 'No new alerts triggered under current sample-size and cooldown rules.',
        variant: result.createdAlerts?.length > 0 ? 'warning' : 'success',
      });
    } catch (err) {
      toast({ title: 'Evaluation failed', description: err.message, variant: 'error' });
    } finally {
      setEvaluating(false);
    }
  };

  const handleMarkRead = async (alertId) => {
    try {
      await markAlertAsRead(alertId);
      await loadData(statusFilter);
    } catch (err) {
      toast({ title: 'Action failed', description: err.message, variant: 'error' });
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllAlertsAsRead();
      await loadData(statusFilter);
      toast({ title: 'All alerts marked as read', variant: 'success' });
    } catch (err) {
      toast({ title: 'Action failed', description: err.message, variant: 'error' });
    }
  };

  const handleDelete = async (alertId) => {
    try {
      await deleteAlertFromHistory(alertId);
      setAlerts((prev) => prev.filter((a) => a._id !== alertId));
      toast({ title: 'Alert deleted', variant: 'success' });
    } catch (err) {
      toast({ title: 'Delete failed', description: err.message, variant: 'error' });
    }
  };

  const handleFilterChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    loadData(nextStatus);
  };

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Negative Sentiment Monitoring & Alerts
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Configure threshold and spike rules with strict minimum sample-size guards and incident deduplication.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={unreadCount > 0 ? 'warning' : 'positive'} dot>
            {unreadCount} Unread Alert{unreadCount === 1 ? '' : 's'}
          </Badge>
          <Button
            variant="primary"
            onClick={handleRunEvaluation}
            disabled={evaluating || !rule.enabled}
          >
            {evaluating ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Play className="mr-1.5 h-4 w-4" />
            )}
            Run Monitor Check Now
          </Button>
        </div>
      </div>

      {/* Rule Configuration Card */}
      <Card>
        <CardHeader
          title="Threshold & Sample-Size Configuration"
          description="Alerts fire only when minimum sample sizes are met, preventing noisy spikes on small review counts."
          action={
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={rule.enabled}
                onChange={(e) => setRule((r) => ({ ...r, enabled: e.target.checked }))}
                className="h-4 w-4 accent-indigo-500"
              />
              Scheduled Monitoring Enabled
            </label>
          }
        />
        <CardContent>
          <form onSubmit={handleSaveRules} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Negative % Threshold
              </label>
              <input
                type="number"
                min={5}
                max={95}
                value={rule.negativePctThreshold}
                onChange={(e) => setRule((r) => ({ ...r, negativePctThreshold: Number(e.target.value) }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Baseline Spike (+% pts)
              </label>
              <input
                type="number"
                min={5}
                max={80}
                value={rule.spikeDeltaPct}
                onChange={(e) => setRule((r) => ({ ...r, spikeDeltaPct: Number(e.target.value) }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Min Recent Sample Size (n)
              </label>
              <input
                type="number"
                min={5}
                max={500}
                value={rule.minSampleSize}
                onChange={(e) => setRule((r) => ({ ...r, minSampleSize: Number(e.target.value) }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Min Baseline Sample Size (n)
              </label>
              <input
                type="number"
                min={5}
                max={500}
                value={rule.minBaselineSampleSize}
                onChange={(e) => setRule((r) => ({ ...r, minBaselineSampleSize: Number(e.target.value) }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Min Complaint Mentions
              </label>
              <input
                type="number"
                min={2}
                max={100}
                value={rule.minComplaintMentions}
                onChange={(e) => setRule((r) => ({ ...r, minComplaintMentions: Number(e.target.value) }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Recent Window (Days)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={rule.monitorWindowDays}
                onChange={(e) => setRule((r) => ({ ...r, monitorWindowDays: Number(e.target.value) }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Historical Baseline (Days)
              </label>
              <input
                type="number"
                min={7}
                max={180}
                value={rule.baselineWindowDays}
                onChange={(e) => setRule((r) => ({ ...r, baselineWindowDays: Number(e.target.value) }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Incident Cooldown (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={rule.cooldownHours}
                onChange={(e) => setRule((r) => ({ ...r, cooldownHours: Number(e.target.value) }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="flex items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
              <span className="text-xs text-[var(--text-muted)]">
                {rule.lastEvaluatedAt
                  ? `Last checked: ${new Date(rule.lastEvaluatedAt).toLocaleString()}`
                  : 'Background monitor runs periodically after startup.'}
              </span>
              <Button type="submit" variant="secondary" disabled={savingRule}>
                {savingRule ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
                Save Thresholds
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Diagnostic Sample-Size Guards & Deduplication Info */}
      {diagnostics && (
        <Card>
          <CardHeader
            title="Latest Evaluation Diagnostics"
            description="Scopes skipped due to small sample size or deduplicated cooldowns"
            action={<Info className="h-4 w-4 text-indigo-400" />}
          />
          <CardContent className="space-y-2 text-xs">
            <p className="text-[var(--text-secondary)]">
              Triggered: <strong>{diagnostics.createdAlerts?.length || 0}</strong> • Deduplicated (already active/in cooldown):{' '}
              <strong>{diagnostics.deduplicatedCount || 0}</strong>
            </p>
            {(diagnostics.skippedInsufficientSamples || []).map((item, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong>{item.scope}:</strong> {item.reason}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Alert History */}
      <Card>
        <CardHeader
          title="Alert History"
          description="Each alert records exact sample sizes, baseline comparison, and trigger rationale"
          action={
            <div className="flex flex-wrap items-center gap-2">
              {['all', 'unread'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleFilterChange(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    statusFilter === st
                      ? 'bg-indigo-600 text-white'
                      : 'border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                  }`}
                >
                  {st === 'all' ? 'All' : `Unread (${unreadCount})`}
                </button>
              ))}
              {unreadCount > 0 && (
                <Button size="sm" variant="secondary" onClick={handleMarkAllRead}>
                  <CheckCheck className="mr-1 h-3.5 w-3.5" />
                  Mark All Read
                </Button>
              )}
            </div>
          }
        />
        <CardContent>
          {loading ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">Loading alert history...</p>
          ) : alerts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center">
              <BellRing className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
              <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">No alerts found</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Click &ldquo;Run Monitor Check Now&rdquo; or wait for the scheduled background job.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => {
                const m = alert.metrics || {};
                return (
                  <div
                    key={alert._id}
                    className={`rounded-2xl border p-4 transition ${
                      !alert.isRead
                        ? 'border-amber-500/40 bg-amber-500/5'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] opacity-85'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <ShieldAlert
                          className={`h-4 w-4 ${
                            alert.severity === 'critical' ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        />
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {alert.title}
                        </span>
                        <Badge variant={alert.severity === 'critical' ? 'negative' : 'warning'}>
                          {alert.severity}
                        </Badge>
                        <Badge variant="neutral">
                          {ALERT_TYPE_LABELS[alert.alertType] || alert.alertType}
                        </Badge>
                        {!alert.isRead && <Badge variant="accent">Unread</Badge>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {new Date(alert.createdAt).toLocaleString()}
                        </span>
                        {!alert.isRead && (
                          <Button size="sm" variant="secondary" onClick={() => handleMarkRead(alert._id)}>
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            Mark Read
                          </Button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(alert._id)}
                          aria-label="Delete alert"
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {alert.explanation}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-3 font-mono text-[11px] text-[var(--text-muted)]">
                      <span>Product: {alert.productName || 'All Products'}</span>
                      {alert.aspect && <span>Aspect: {alert.aspect}</span>}
                      <span>Recent: {m.recentNegativeCount ?? 0}/{m.recentTotal ?? 0} ({m.recentNegativePct ?? 0}%)</span>
                      {m.baselineTotal > 0 && (
                        <span>
                          Baseline: {m.baselineNegativeCount ?? 0}/{m.baselineTotal} ({m.baselineNegativePct ?? 0}%) | Δ +{m.deltaPct ?? 0} pts
                        </span>
                      )}
                      <span>Min Sample Guard: n≥{m.minSampleRequired ?? 10}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </PageTransition>
  );
}
