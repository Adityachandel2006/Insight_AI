import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  BrainCircuit,
  Eraser,
  Eye,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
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
  analyzeReview,
  EXAMPLE_REVIEWS,
  ILLUSTRATIVE_PREVIEW_RESULT,
  MAX_REVIEW_CHARS,
  validateReviewInput,
} from '../services/analyzerService';

const MODEL_OPTIONS = [
  { value: 'ensemble', label: 'Ensemble (All Trained Models)' },
  { value: 'best', label: 'Best Validated (Logistic Regression)' },
  { value: 'vivekn_nb', label: 'Vivekn Enhanced Naive Bayes' },
  { value: 'naive_bayes', label: 'Multinomial Naive Bayes' },
  { value: 'logistic_regression', label: 'Logistic Regression' },
  { value: 'svm', label: 'Calibrated Linear SVM' },
  { value: 'complement_nb', label: 'Complement Naive Bayes' },
];

export function SentimentAnalyzerPage() {
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();

  const [text, setText] = useState('');
  const [productName, setProductName] = useState('');
  const [model, setModel] = useState('ensemble');

  const [validationError, setValidationError] = useState('');
  const [apiError, setApiError] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const charCount = text.length;
  const isOverLimit = charCount > MAX_REVIEW_CHARS;
  const isNearLimit = charCount >= MAX_REVIEW_CHARS * 0.85 && !isOverLimit;

  const handleTextChange = (e) => {
    const next = e.target.value;
    setText(next);
    if (validationError) {
      setValidationError(validateReviewInput(next) || '');
    }
  };

  const handleAnalyze = async (e) => {
    e?.preventDefault();
    const errMsg = validateReviewInput(text);
    if (errMsg) {
      setValidationError(errMsg);
      toast({
        title: 'Invalid Review Input',
        description: errMsg,
        variant: 'warning',
      });
      return;
    }

    setValidationError('');
    setApiError('');
    setLoading(true);

    try {
      const analysis = await analyzeReview({ text, productName, model });
      setResult(analysis);
      toast({
        title: 'Analysis Complete',
        description: `Classified as ${analysis.overallSentiment} (${Math.round(
          (analysis.confidenceScore || 0) * 100
        )}% confidence).`,
        variant: 'success',
      });
    } catch (err) {
      setResult(null);
      setApiError(err.message || 'Failed to analyze review.');
      toast({
        title: 'Analysis Request Failed',
        description: err.message || 'Backend API could not be reached.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setText('');
    setProductName('');
    setValidationError('');
    setApiError('');
    setResult(null);
  };

  const handleApplyExample = (example) => {
    setText(example.text);
    setProductName(example.productName);
    setValidationError('');
    setApiError('');
  };

  const handlePreviewSampleOutput = () => {
    setText(ILLUSTRATIVE_PREVIEW_RESULT.originalText);
    setProductName(ILLUSTRATIVE_PREVIEW_RESULT.productName);
    setValidationError('');
    setApiError('');
    setResult(ILLUSTRATIVE_PREVIEW_RESULT);
    toast({
      title: 'Sample Preview Loaded',
      description: 'Showing illustrative Mixed output for the Camera/Battery example.',
      variant: 'info',
    });
  };

  return (
    <PageTransition className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent" dot>
              Single Text NLP Engine
            </Badge>
            {isAuthenticated ? (
              <Badge variant="positive">
                <ShieldCheck className="h-3 w-3" />
                History Sync Active
              </Badge>
            ) : (
              <Link to="/login">
                <Badge variant="neutral">Sign in to save history →</Badge>
              </Link>
            )}
          </div>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Sentiment & Aspect Analyzer
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Analyze any customer review for overall polarity, confidence vs. calibrated
            probabilities, aspect sentiments, emotions, and key phrases.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={handlePreviewSampleOutput}>
          <Eye className="h-3.5 w-3.5 text-indigo-400" />
          Preview Sample Output
        </Button>
      </div>

      {/* Main Input Card + Example Suggestions */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader
            title="Customer Review Input"
            description="Enter or paste a customer review to send to the InsightAI backend API."
          />
          <CardContent>
            <form onSubmit={handleAnalyze} className="space-y-4">
              {/* Metadata Row: Product Name + Model */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    Product / Brand (optional)
                  </label>
                  <input
                    type="text"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="e.g. PixelCam Pro"
                    maxLength={80}
                    className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    Classification Pipeline
                  </label>
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  >
                    {MODEL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Large Textarea */}
              <div>
                <textarea
                  rows={6}
                  value={text}
                  onChange={handleTextChange}
                  placeholder='Example: "I love the camera quality, but the battery drains very quickly."'
                  className={`w-full resize-y rounded-2xl border bg-[var(--bg-canvas)] p-4 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none ${
                    validationError || isOverLimit
                      ? 'border-rose-500/60 focus:border-rose-500'
                      : 'border-[var(--border-subtle)] focus:border-indigo-500'
                  }`}
                />

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    {validationError && (
                      <span className="font-medium text-rose-400">{validationError}</span>
                    )}
                  </div>
                  <span
                    className={`font-mono tabular-nums ${
                      isOverLimit
                        ? 'font-semibold text-rose-400'
                        : isNearLimit
                          ? 'text-amber-400'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {charCount.toLocaleString()} / {MAX_REVIEW_CHARS.toLocaleString()} chars
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={handleClear}
                  disabled={loading || (!text && !productName && !result && !apiError)}
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear
                </Button>

                <Button type="submit" size="lg" loading={loading} disabled={isOverLimit}>
                  <Send className="h-3.5 w-3.5" />
                  {loading ? 'Analyzing Review...' : 'Analyze Review'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Example Suggestions Sidebar */}
        <Card className="lg:col-span-4">
          <CardHeader
            title="Example Review Suggestions"
            description="Click any prompt to populate the analyzer"
            action={<MessageSquarePlus className="h-4 w-4 text-indigo-400" />}
          />
          <CardContent className="space-y-2.5">
            {EXAMPLE_REVIEWS.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => handleApplyExample(ex)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left transition-colors hover:border-indigo-500/40 hover:bg-[var(--bg-surface-hover)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {ex.label}
                  </span>
                  <Badge variant="neutral">{ex.productName}</Badge>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  “{ex.text}”
                </p>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Analysis Loading Animation */}
      {loading && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-4"
        >
          <Card className="border-indigo-500/30 p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 animate-pulse items-center justify-center rounded-xl bg-[var(--accent-soft)] text-indigo-400">
                <BrainCircuit className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Running NLP Sentiment & Aspect Pipeline...
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Executing negation-scoped tokenization, calibrated probability scoring, emotion
                  extraction, and aspect breakdown.
                </p>
              </div>
            </div>
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)]">
              <motion.div
                className="h-full w-1/3 rounded-full bg-indigo-500"
                animate={{ x: ['-100%', '300%'] }}
                transition={{ repeat: Infinity, duration: 1.2, ease: 'easeInOut' }}
              />
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <CardSkeleton lines={4} />
            <CardSkeleton lines={4} />
          </div>
        </motion.div>
      )}

      {/* Real API Error Display */}
      {!loading && apiError && (
        <ErrorState
          title="Backend Analysis Error"
          description={apiError}
          onRetry={handleAnalyze}
        />
      )}

      {/* Initial Empty State */}
      {!loading && !apiError && !result && (
        <EmptyState
          icon={Sparkles}
          title="Ready to analyze customer feedback"
          description='Enter a review above and click "Analyze Review" to call the backend NLP service, or click "Preview Sample Output" to inspect the 7-part output layout.'
          action={
            <Button variant="secondary" size="sm" onClick={handlePreviewSampleOutput}>
              <Eye className="h-3.5 w-3.5 text-indigo-400" />
              Preview Sample Output
            </Button>
          }
        />
      )}

      {/* Detailed 7-Section Analysis Results */}
      {!loading && !apiError && result && <AnalyzerResultPanels result={result} />}
    </PageTransition>
  );
}
