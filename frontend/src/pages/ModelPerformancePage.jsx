import { useEffect, useMemo, useState } from 'react';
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
import {
  Award,
  BookOpen,
  Calendar,
  Cpu,
  Database,
  Grid,
  HelpCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { ErrorState, PageTransition } from '../components/ui/States';
import { useToast } from '../context/ToastContext';
import { fetchModelPerformanceData } from '../services/modelService';

const MODEL_LABELS = {
  vivekn_nb: 'Vivekn Enhanced NB',
  naive_bayes: 'Multinomial Naive Bayes',
  logistic_regression: 'Logistic Regression',
  svm: 'Linear SVM (Calibrated)',
  complement_nb: 'Complement Naive Bayes',
  unbalanced_baseline: 'Unbalanced LR Baseline',
};

const CORE_FOUR_ORDER = ['vivekn_nb', 'naive_bayes', 'logistic_regression', 'svm'];

const METRIC_GLOSSARY = [
  {
    name: 'Accuracy',
    summary: 'Fraction of all reviews predicted correctly across all classes.',
    caveat:
      'Can be misleading on imbalanced data—for example, predicting Positive frequently boosts Accuracy while missing minority Neutral reviews.',
  },
  {
    name: 'Precision (Macro)',
    summary: 'Average of TP / (TP + FP) across Negative, Neutral, and Positive.',
    caveat:
      'High precision means when the model flags a sentiment class (like Negative), it rarely raises false alarms.',
  },
  {
    name: 'Recall (Macro)',
    summary: 'Average of TP / (TP + FN) across all three classes equally.',
    caveat:
      'Measures how well the model catches true cases in each class, especially minority Neutral feedback.',
  },
  {
    name: 'Macro F1-Score',
    summary: 'Harmonic mean of Precision and Recall averaged equally (1/3 each) over Negative, Neutral, and Positive.',
    caveat:
      'Chosen as our Validation selection metric because it penalizes models that ignore the 9.2% Neutral minority class.',
  },
  {
    name: 'Confusion Matrix',
    summary: 'Rows show true human star-mapped labels; columns show model predictions.',
    caveat:
      'Diagonal cells are correct predictions; off-diagonal cells reveal exact confusions (such as Neutral misclassified as Positive).',
  },
  {
    name: 'Log Loss & Brier Score',
    summary: 'Evaluate how well predicted probabilities reflect true outcome likelihoods (lower is better).',
    caveat:
      'A model can have good ranking/F1 while outputting overconfident probabilities (higher Log Loss), as seen with Naive Bayes.',
  },
];

function pct(val) {
  if (typeof val !== 'number' || Number.isNaN(val)) return '—';
  return `${(val * 100).toFixed(2)}%`;
}

export function ModelPerformancePage() {
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [inspectedModel, setInspectedModel] = useState('');
  const [includeExtras, setIncludeExtras] = useState(true);

  const loadPerformance = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await fetchModelPerformanceData();
      setData(payload);
      setInspectedModel(payload.selectedModel || 'logistic_regression');
    } catch (err) {
      setError(err.message || 'Could not load ML performance benchmarks.');
      toast({ title: 'Benchmark Load Failed', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchModelPerformanceData()
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setInspectedModel(payload.selectedModel || 'logistic_regression');
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Could not load ML performance benchmarks.');
        toast({ title: 'Benchmark Load Failed', description: err.message, variant: 'error' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [toast]);

  const config = data?.config || {};
  const evaluation = useMemo(() => data?.evaluation ?? {}, [data]);
  const testEval = useMemo(() => evaluation.test_evaluation ?? {}, [evaluation]);
  const valExp = useMemo(() => evaluation.validation_experiments ?? {}, [evaluation]);
  const baselineRef = evaluation.unbalanced_baseline_reference?.test_metrics || null;
  const dataset = config.dataset || evaluation.dataset || {};
  const selectedModel = data?.selectedModel || config.selected_model || 'logistic_regression';

  const versionMap = useMemo(() => {
    const map = {};
    for (const row of data?.catalog?.sentimentModels || []) {
      map[row.name] = row.version;
    }
    return map;
  }, [data]);

  const activeModelKey = inspectedModel || selectedModel;
  const activeTestMetrics =
    activeModelKey === 'unbalanced_baseline' ? baselineRef : testEval[activeModelKey];

  const comparisonRows = useMemo(() => {
    const keys = [...CORE_FOUR_ORDER];
    if (includeExtras && testEval.complement_nb) keys.push('complement_nb');
    const rows = keys
      .filter((k) => Boolean(testEval[k]))
      .map((key) => {
        const tm = testEval[key];
        const vm = valExp[key]?.validation_metrics || {};
        return {
          key,
          model: MODEL_LABELS[key] || key,
          accuracy: Number(((tm.accuracy || 0) * 100).toFixed(2)),
          precisionMacro: Number(((tm.precision_macro || 0) * 100).toFixed(2)),
          recallMacro: Number(((tm.recall_macro || 0) * 100).toFixed(2)),
          f1Macro: Number(((tm.f1_macro || 0) * 100).toFixed(2)),
          valF1Macro: Number(((vm.f1_macro || 0) * 100).toFixed(2)),
          negF1: Number((((tm.per_class?.negative?.f1_score) || 0) * 100).toFixed(2)),
          neuF1: Number((((tm.per_class?.neutral?.f1_score) || 0) * 100).toFixed(2)),
          posF1: Number((((tm.per_class?.positive?.f1_score) || 0) * 100).toFixed(2)),
          logLoss: tm.calibration?.log_loss ?? null,
          brier: tm.calibration?.brier_score_multiclass ?? null,
          selected: key === selectedModel,
        };
      });

    if (includeExtras && baselineRef) {
      rows.push({
        key: 'unbalanced_baseline',
        model: MODEL_LABELS.unbalanced_baseline,
        accuracy: Number(((baselineRef.accuracy || 0) * 100).toFixed(2)),
        precisionMacro: Number(((baselineRef.precision_macro || 0) * 100).toFixed(2)),
        recallMacro: Number(((baselineRef.recall_macro || 0) * 100).toFixed(2)),
        f1Macro: Number(((baselineRef.f1_macro || 0) * 100).toFixed(2)),
        valF1Macro: null,
        negF1: Number((((baselineRef.per_class?.negative?.f1_score) || 0) * 100).toFixed(2)),
        neuF1: Number((((baselineRef.per_class?.neutral?.f1_score) || 0) * 100).toFixed(2)),
        posF1: Number((((baselineRef.per_class?.positive?.f1_score) || 0) * 100).toFixed(2)),
        logLoss: baselineRef.calibration?.log_loss ?? null,
        brier: baselineRef.calibration?.brier_score_multiclass ?? null,
        selected: false,
      });
    }
    return rows;
  }, [testEval, valExp, baselineRef, includeExtras, selectedModel]);

  if (loading) {
    return (
      <PageTransition>
        <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 text-sm text-[var(--text-secondary)]">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
          Loading real evaluation artifacts from Flask ML service...
        </div>
      </PageTransition>
    );
  }

  if (error || !data) {
    return (
      <PageTransition>
        <ErrorState
          title="ML Performance Unavailable"
          description={error || 'Ensure the Flask ML service is running with trained evaluation artifacts.'}
          onRetry={loadPerformance}
        />
      </PageTransition>
    );
  }

  const cmLabels = activeTestMetrics?.confusion_matrix?.labels || ['negative', 'neutral', 'positive'];
  const cmMatrix = activeTestMetrics?.confusion_matrix?.matrix || [];
  const perClass = activeTestMetrics?.per_class || {};
  const rowTotals = cmMatrix.map((row) => row.reduce((a, b) => a + b, 0));

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            ML Model Performance & Benchmarks
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Measured metrics loaded directly from saved training pipeline artifacts (`evaluation_results.json` &amp; `model_config.json`).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={includeExtras}
              onChange={(e) => setIncludeExtras(e.target.checked)}
              className="accent-indigo-500"
            />
            Show Baseline &amp; Complement NB
          </label>
          <Button variant="secondary" size="sm" onClick={loadPerformance}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Metadata Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Selected Production Model</span>
              <Award className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-base font-semibold text-[var(--text-primary)]">
              {MODEL_LABELS[selectedModel] || selectedModel}
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Criterion: {config.selection_criterion || 'Validation Macro F1-score'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Model Version</span>
              <Cpu className="h-4 w-4 text-indigo-400" />
            </div>
            <p className="mt-2 font-mono text-base font-semibold text-[var(--text-primary)]">
              {versionMap[selectedModel] || `3class-${(config.trained_at_utc || '').slice(0, 10)}`}
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Mode: {(config.classes || []).join(' / ')} + aspect Mixed
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Training Dataset</span>
              <Database className="h-4 w-4 text-indigo-400" />
            </div>
            <p className="mt-2 truncate text-sm font-semibold text-[var(--text-primary)]" title={dataset.source}>
              sealuzh/app_reviews
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Train {dataset.splits?.train?.total?.toLocaleString() || '—'} • Val {dataset.splits?.validation?.total?.toLocaleString() || '—'} • Test {dataset.splits?.test?.total?.toLocaleString() || '—'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Last Trained</span>
              <Calendar className="h-4 w-4 text-indigo-400" />
            </div>
            <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
              {config.trained_at_utc ? new Date(config.trained_at_utc).toLocaleString() : '—'}
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Imbalance ratio: {dataset.clean_deduplicated_corpus?.imbalance_ratio_max_to_min || '—'} : 1
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Model Selector + Headline Metrics */}
      <Card>
        <CardHeader
          title={`Held-Out Test Metrics: ${MODEL_LABELS[activeModelKey] || activeModelKey}`}
          description="Select any evaluated model to inspect its exact held-out test scores, confusion matrix, and per-class breakdown"
          action={
            <select
              value={activeModelKey}
              onChange={(e) => setInspectedModel(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
            >
              {comparisonRows.map((row) => (
                <option key={row.key} value={row.key}>
                  {row.model} {row.selected ? '(Selected)' : ''}
                </option>
              ))}
            </select>
          }
        />
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: 'Test Accuracy',
              val: pct(activeTestMetrics?.accuracy),
              note: 'Overall correct predictions out of 6,000 unseen test reviews.',
            },
            {
              label: 'Macro Precision',
              val: pct(activeTestMetrics?.precision_macro),
              note: 'Unweighted average precision across Negative, Neutral, Positive.',
            },
            {
              label: 'Macro Recall',
              val: pct(activeTestMetrics?.recall_macro),
              note: 'Unweighted average recall across all 3 sentiment classes.',
            },
            {
              label: 'Macro F1-Score',
              val: pct(activeTestMetrics?.f1_macro),
              note: 'Balanced harmonic mean giving equal weight to minority Neutral reviews.',
            },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
            >
              <p className="text-xs font-medium text-[var(--text-muted)]">{card.label}</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-[var(--text-primary)]">
                {card.val}
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {card.note}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Model Comparison Charts */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Model Comparison: Overall & Macro Metrics (%)"
            description="Comparing Vivekn Enhanced NB, Multinomial NB, Logistic Regression, and Linear SVM on identical held-out Test data"
          />
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonRows} margin={{ top: 10, right: 10, left: -15, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis
                  dataKey="model"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  interval={0}
                  angle={-12}
                  textAnchor="end"
                  height={50}
                />
                <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="accuracy" name="Accuracy %" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="precisionMacro" name="Macro Precision %" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="recallMacro" name="Macro Recall %" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="f1Macro" name="Macro F1 %" fill="#ec4899" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader
            title="Per-Class F1 Comparison (%)"
            description="Highlights how imbalance handling affects minority Neutral F1 versus majority Positive F1"
          />
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonRows} margin={{ top: 10, right: 10, left: -15, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis
                  dataKey="model"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  interval={0}
                  angle={-12}
                  textAnchor="end"
                  height={50}
                />
                <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="negF1" name="Negative F1 %" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="neuF1" name="Neutral F1 %" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="posF1" name="Positive F1 %" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Confusion Matrix + Per-Class Breakdown */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader
            title="3×3 Confusion Matrix"
            description={`True vs. predicted test counts for ${MODEL_LABELS[activeModelKey] || activeModelKey}`}
            action={<Grid className="h-4 w-4 text-indigo-400" />}
          />
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-center text-xs">
                <thead>
                  <tr>
                    <th className="p-2 text-left text-[11px] font-medium text-[var(--text-muted)]">
                      Actual ↓ \ Pred →
                    </th>
                    {cmLabels.map((lbl) => (
                      <th key={lbl} className="p-2 font-semibold capitalize text-[var(--text-primary)]">
                        {lbl}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cmMatrix.map((row, rIdx) => {
                    const rowSum = rowTotals[rIdx] || 1;
                    return (
                      <tr key={cmLabels[rIdx]}>
                        <td className="p-2 text-left font-semibold capitalize text-[var(--text-primary)]">
                          {cmLabels[rIdx]}
                        </td>
                        {row.map((cell, cIdx) => {
                          const isDiag = rIdx === cIdx;
                          const share = Math.round((cell / rowSum) * 100);
                          return (
                            <td key={cIdx} className="p-1.5">
                              <div
                                className={`rounded-xl border px-3 py-2.5 ${
                                  isDiag
                                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                                }`}
                              >
                                <div className="font-mono text-sm font-semibold">{cell}</div>
                                <div className="text-[10px] opacity-80">{share}% of row</div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {activeTestMetrics?.calibration && (
              <div className="mt-4 flex flex-wrap gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                <span>Log Loss: {activeTestMetrics.calibration.log_loss}</span>
                <span>Brier (Multi-class): {activeTestMetrics.calibration.brier_score_multiclass}</span>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Per-Class Performance Breakdown"
            description="Precision, Recall, F1-score, and test support per sentiment category"
          />
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Class</th>
                    <th className="py-2 px-2">Precision</th>
                    <th className="py-2 px-2">Recall</th>
                    <th className="py-2 px-2">F1-Score</th>
                    <th className="py-2 pl-2 text-right">Support (n)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {cmLabels.map((cls) => {
                    const row = perClass[cls] || {};
                    return (
                      <tr key={cls}>
                        <td className="py-3 pr-3 font-semibold capitalize text-[var(--text-primary)]">
                          <Badge
                            variant={
                              cls === 'positive'
                                ? 'positive'
                                : cls === 'negative'
                                ? 'negative'
                                : 'neutral'
                            }
                            dot
                          >
                            {cls}
                          </Badge>
                        </td>
                        <td className="py-3 px-2 font-mono">{pct(row.precision)}</td>
                        <td className="py-3 px-2 font-mono">{pct(row.recall)}</td>
                        <td className="py-3 px-2 font-mono font-semibold text-[var(--text-primary)]">
                          {pct(row.f1_score)}
                        </td>
                        <td className="py-3 pl-2 text-right font-mono text-[var(--text-muted)]">
                          {row.support ?? '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              <strong className="text-indigo-300">Empirical Tradeoff Note:</strong> On the held-out 6,000-review test set,{' '}
              <strong>Logistic Regression</strong> was selected via Validation Macro F1 (`0.6016` Test Macro F1, LogLoss `0.6617`).{' '}
              <strong>Vivekn Enhanced NB</strong> achieved `0.6042` Test Macro F1 (`76.75%` Acc) with higher LogLoss (`1.3338`), while{' '}
              <strong>Calibrated Linear SVM</strong> led raw Accuracy (`80.05%`) and calibration (`Brier=0.2940`) at lower Neutral F1 (`5.91%`).
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Full Comparison Table */}
      <Card>
        <CardHeader
          title="Experimental Benchmark Table"
          description="Exact Validation and Held-Out Test metrics across all compared algorithms"
        />
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 px-2">Val Macro F1</th>
                <th className="py-2 px-2">Test Acc</th>
                <th className="py-2 px-2">Test Macro P</th>
                <th className="py-2 px-2">Test Macro R</th>
                <th className="py-2 px-2">Test Macro F1</th>
                <th className="py-2 px-2">Neutral F1</th>
                <th className="py-2 px-2">Log Loss</th>
                <th className="py-2 pl-2">Brier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {comparisonRows.map((row) => (
                <tr
                  key={row.key}
                  onClick={() => setInspectedModel(row.key)}
                  className={`cursor-pointer transition hover:bg-[var(--bg-surface-hover)] ${
                    row.key === activeModelKey ? 'bg-indigo-500/8' : ''
                  }`}
                >
                  <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">
                    <div className="flex items-center gap-2">
                      <span>{row.model}</span>
                      {row.selected && <Badge variant="positive">Selected</Badge>}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 font-mono">{row.valF1Macro !== null ? `${row.valF1Macro}%` : '—'}</td>
                  <td className="py-2.5 px-2 font-mono">{row.accuracy}%</td>
                  <td className="py-2.5 px-2 font-mono">{row.precisionMacro}%</td>
                  <td className="py-2.5 px-2 font-mono">{row.recallMacro}%</td>
                  <td className="py-2.5 px-2 font-mono font-semibold text-[var(--text-primary)]">{row.f1Macro}%</td>
                  <td className="py-2.5 px-2 font-mono">{row.neuF1}%</td>
                  <td className="py-2.5 px-2 font-mono">{row.logLoss ?? '—'}</td>
                  <td className="py-2.5 pl-2 font-mono">{row.brier ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Metric Explanations */}
      <Card>
        <CardHeader
          title="Understanding Evaluation Metrics"
          description="Plain-English guide to interpreting classification performance on imbalanced customer reviews"
          action={<BookOpen className="h-4 w-4 text-indigo-400" />}
        />
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {METRIC_GLOSSARY.map((item) => (
            <div
              key={item.name}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <HelpCircle className="h-3.5 w-3.5 text-indigo-400" />
                {item.name}
              </div>
              <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{item.summary}</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-muted)]">{item.caveat}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </PageTransition>
  );
}
