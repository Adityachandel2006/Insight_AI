import { motion } from 'framer-motion';
import {
  AlertCircle,
  BookmarkCheck,
  BrainCircuit,
  CheckCircle2,
  Gauge,
  HelpCircle,
  Layers,
  MinusCircle,
  Sparkles,
  Tag,
  ThumbsDown,
  ThumbsUp,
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
import { Badge } from '../ui/Badge';
import { Card, CardContent, CardHeader } from '../ui/Card';

const SENTIMENT_META = {
  positive: {
    label: 'Positive',
    badge: 'positive',
    ring: 'border-emerald-500/30 bg-emerald-500/5',
    text: 'text-emerald-400',
    icon: ThumbsUp,
  },
  negative: {
    label: 'Negative',
    badge: 'negative',
    ring: 'border-rose-500/30 bg-rose-500/5',
    text: 'text-rose-400',
    icon: ThumbsDown,
  },
  neutral: {
    label: 'Neutral',
    badge: 'neutral',
    ring: 'border-slate-500/30 bg-slate-500/5',
    text: 'text-[var(--text-secondary)]',
    icon: MinusCircle,
  },
  mixed: {
    label: 'Mixed',
    badge: 'warning',
    ring: 'border-amber-500/30 bg-amber-500/5',
    text: 'text-amber-400',
    icon: AlertCircle,
  },
};

function getSentimentMeta(value) {
  const key = String(value || 'neutral').toLowerCase();
  return SENTIMENT_META[key] || SENTIMENT_META.neutral;
}

const EMOTION_BAR_COLORS = {
  Happiness: '#10b981',
  Excitement: '#8b5cf6',
  Neutral: '#64748b',
  Frustration: '#f59e0b',
  Anger: '#f43f5e',
  Sadness: '#3b82f6',
  Joy: '#10b981',
  Trust: '#6366f1',
  Surprise: '#8b5cf6',
};

export function AnalyzerResultPanels({ result }) {
  const overallKey = String(result.overallSentiment || 'neutral').toLowerCase();
  const overallMeta = getSentimentMeta(overallKey);
  const OverallIcon = overallMeta.icon;

  const confidencePct = Math.round((result.confidenceScore ?? 0) * 100);
  const probs = result.calibratedProbabilities || {
    positive: 0,
    neutral: 0,
    negative: 0,
  };
  const posProbPct = Math.round((probs.positive ?? 0) * 100);
  const neuProbPct = Math.round((probs.neutral ?? 0) * 100);
  const negProbPct = Math.round((probs.negative ?? 0) * 100);

  const aspects = result.aspects || [];
  const positiveIndicators = result.indicators?.positive || [];
  const negativeIndicators = result.indicators?.negative || [];
  const negationCues = result.indicators?.negations || [];
  const emotionScores = result.emotions?.scores || [];
  const importantPhrases = result.importantPhrases || [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-5"
    >
      {/* Top Banner if illustrative preview */}
      {result.isIllustrativePreview && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/8 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-amber-300">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              <strong>Illustrative Sample Preview</strong> — Showing the expected 7-part output
              structure. Clicking <strong>Analyze Review</strong> always calls your real backend API.
            </span>
          </div>
          <Badge variant="warning">Sample Preview</Badge>
        </div>
      )}

      {/* 1 & 2: Overall Sentiment + Model Confidence vs Probability Calibration */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* 1. Overall Sentiment Card */}
        <Card className={`lg:col-span-5 ${overallMeta.ring}`}>
          <CardHeader
            title="Overall Sentiment"
            description={
              result.productName
                ? `Product: ${result.productName}`
                : 'Aggregate polarity classification'
            }
            action={
              result.savedToHistory ? (
                <Badge variant="positive">
                  <BookmarkCheck className="h-3 w-3" />
                  Saved to History
                </Badge>
              ) : (
                <Link
                  to="/login"
                  className="text-[11px] font-medium text-indigo-400 hover:underline"
                >
                  Login to save history
                </Link>
              )
            }
          />
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-2xl border border-current/20 bg-[var(--bg-surface)] ${overallMeta.text}`}
              >
                <OverallIcon className="h-6 w-6" />
              </div>
              <div>
                <p className={`text-2xl font-semibold tracking-tight ${overallMeta.text}`}>
                  {overallMeta.label}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                  Pipeline: {result.modelUsed || 'ensemble'}
                </p>
              </div>
            </div>

            {/* 7. Short Explanation */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-400">
                <BrainCircuit className="h-3.5 w-3.5" />
                Result Explanation
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {result.explanation}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* 2. Model Confidence vs Calibrated Probability */}
        <Card className="lg:col-span-7">
          <CardHeader
            title="Confidence Score vs. Probability Calibration"
            description="Separating classifier decision certainty from calibrated per-class probabilities"
            action={<Gauge className="h-4 w-4 text-indigo-400" />}
          />
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {/* Confidence Score */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Model Confidence Score
                  </span>
                  <Badge variant="accent">Decision Certainty</Badge>
                </div>
                <p className="mt-2 font-mono text-3xl font-semibold text-[var(--text-primary)]">
                  {confidencePct}%
                </p>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)]">
                  <div
                    className="h-full rounded-full bg-indigo-500 transition-all duration-500"
                    style={{ width: `${confidencePct}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Reflects how strongly the model&apos;s features align with the predicted outcome
                  (including Mixed conflict detection).
                </p>
              </div>

              {/* Calibrated Class Probabilities */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Calibrated Probabilities
                  </span>
                  <Badge variant="neutral">Sums to 100%</Badge>
                </div>

                <div className="mt-3 space-y-2.5">
                  {[
                    { label: 'Positive', pct: posProbPct, bar: 'bg-emerald-500' },
                    { label: 'Neutral', pct: neuProbPct, bar: 'bg-slate-400' },
                    { label: 'Negative', pct: negProbPct, bar: 'bg-rose-500' },
                  ].map((row) => (
                    <div key={row.label}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-secondary)]">{row.label}</span>
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {row.pct}%
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)]">
                        <div
                          className={`h-full rounded-full ${row.bar}`}
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)]">
              <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />
              <span>
                <strong>Why show both?</strong> In a <em>Mixed</em> review, positive and negative
                calibrated probabilities can each be ~42–45% while overall Mixed detection confidence
                remains high (86%).
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 6. Aspect-Wise Sentiment */}
      <Card>
        <CardHeader
          title="Aspect-Wise Sentiment Breakdown"
          description="Clause-level polarity detected across specific product attributes"
          action={<Layers className="h-4 w-4 text-indigo-400" />}
        />
        <CardContent>
          {aspects.length === 0 ? (
            <p className="py-4 text-xs text-[var(--text-muted)]">
              No explicit product aspects were isolated in this review.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {aspects.map((asp, idx) => {
                const meta = getSentimentMeta(asp.sentiment);
                return (
                  <div
                    key={`${asp.aspect}-${idx}`}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {asp.aspect}
                      </span>
                      <Badge variant={meta.badge} dot>
                        {meta.label}
                      </Badge>
                    </div>
                    {asp.mention && (
                      <p className="mt-2 text-xs italic text-[var(--text-secondary)]">
                        “{asp.mention}”
                      </p>
                    )}
                    {typeof asp.confidence === 'number' && (
                      <p className="mt-2 font-mono text-[11px] text-[var(--text-muted)]">
                        Aspect confidence: {Math.round(asp.confidence * 100)}%
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3 & 4: Indicators + Detected Emotions */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* 3. Positive & Negative Indicators */}
        <Card className="lg:col-span-6">
          <CardHeader
            title="Positive & Negative Indicators"
            description="Key signal clauses and negation triggers driving polarity"
          />
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Positive Indicators
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {positiveIndicators.length > 0 ? (
                  positiveIndicators.map((ind) => (
                    <Badge key={ind} variant="positive">
                      + {ind}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-[var(--text-muted)]">
                    No strong positive indicators detected.
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                <AlertCircle className="h-3.5 w-3.5" />
                Negative Indicators
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {negativeIndicators.length > 0 ? (
                  negativeIndicators.map((ind) => (
                    <Badge key={ind} variant="negative">
                      − {ind}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-[var(--text-muted)]">
                    No negative indicators detected.
                  </span>
                )}
              </div>
            </div>

            {negationCues.length > 0 && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Negation-Scoped Tokens:
                </span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {negationCues.map((tok) => (
                    <code
                      key={tok}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-indigo-400"
                    >
                      {tok}
                    </code>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 4. Detected Emotions */}
        <Card className="lg:col-span-6">
          <CardHeader
            title="Detected Emotions"
            description={`Primary tone: ${result.emotions?.primary || 'Balanced'}`}
          />
          <CardContent>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={emotionScores} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis type="number" domain={[0, 100]} unit="%" stroke="#64748b" fontSize={11} />
                  <YAxis
                    type="category"
                    dataKey="emotion"
                    width={84}
                    stroke="#64748b"
                    fontSize={11}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="score" name="Intensity %" radius={[0, 6, 6, 0]}>
                    {emotionScores.map((item) => (
                      <Cell
                        key={item.emotion}
                        fill={EMOTION_BAR_COLORS[item.emotion] || '#6366f1'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 5. Important Words & Phrases */}
      <Card>
        <CardHeader
          title="Important Words & Phrases"
          description="High-impact n-grams ranked by TF-IDF / feature weight"
          action={<Tag className="h-4 w-4 text-indigo-400" />}
        />
        <CardContent>
          {importantPhrases.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No high-weight phrases extracted.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {importantPhrases.map((item) => {
                const meta = getSentimentMeta(item.polarity);
                return (
                  <div
                    key={item.phrase}
                    className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
                  >
                    <Badge variant={meta.badge} dot>
                      {item.phrase}
                    </Badge>
                    {typeof item.weight === 'number' && (
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {item.weight.toFixed(2)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}
