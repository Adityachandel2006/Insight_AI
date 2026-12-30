import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  Layers,
  Scale,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  UploadCloud,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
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
import { validateClientFile } from '../services/bulkService';
import {
  COMPARISON_CATEGORIES,
  DEFAULT_COMPARISON_CATEGORIES,
  fetchComparableProducts,
  runCompetitorComparison,
  uploadProductDataset,
} from '../services/competitorService';

const PRODUCT_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899'];

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-strong)',
  borderRadius: '12px',
  fontSize: '12px',
};

export function CompetitorComparisonPage() {
  const { toast } = useToast();
  const fileInputRef = useRef(null);

  const [availableProducts, setAvailableProducts] = useState([]);
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState(DEFAULT_COMPARISON_CATEGORIES);

  const [loadingProducts, setLoadingProducts] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [comparison, setComparison] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Upload dataset for a specific competitor/product
  const [uploadBrandName, setUploadBrandName] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadingDataset, setUploadingDataset] = useState(false);

  const applyLoadedProducts = (list, autoSelectNew = '') => {
    setAvailableProducts(list);
    setSelectedProducts((prev) => {
      if (autoSelectNew) {
        return Array.from(new Set([...prev, autoSelectNew])).slice(0, 4);
      }
      if (prev.length >= 2) return prev;
      return list.slice(0, 2).map((p) => p.productName);
    });
  };

  const loadProducts = async (autoSelectNew = '') => {
    try {
      const data = await fetchComparableProducts();
      applyLoadedProducts(data.products || [], autoSelectNew);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchComparableProducts()
      .then((data) => {
        if (!active) return;
        applyLoadedProducts(data.products || []);
        setErrorMsg('');
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err.message);
      })
      .finally(() => {
        if (active) setLoadingProducts(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleProduct = (name) => {
    setSelectedProducts((prev) => {
      if (prev.includes(name)) {
        return prev.filter((item) => item !== name);
      }
      if (prev.length >= 4) {
        toast({
          title: 'Maximum 4 Products',
          description: 'Deselect one product before adding another to compare.',
          variant: 'warning',
        });
        return prev;
      }
      return [...prev, name];
    });
  };

  const toggleCategory = (cat) => {
    setSelectedCategories((prev) => {
      if (prev.includes(cat)) {
        if (prev.length <= 3) {
          toast({
            title: 'Minimum 3 Categories',
            description: 'Keep at least 3 categories for a balanced comparison chart.',
            variant: 'warning',
          });
          return prev;
        }
        return prev.filter((c) => c !== cat);
      }
      return [...prev, cat];
    });
  };

  const handleUploadDataset = async (e) => {
    e.preventDefault();
    if (!uploadBrandName.trim()) {
      toast({
        title: 'Product Name Required',
        description: 'Enter a product or brand name (e.g. Samsung Galaxy or iPhone).',
        variant: 'warning',
      });
      return;
    }
    const fileErr = validateClientFile(uploadFile);
    if (fileErr) {
      toast({ title: 'Invalid File', description: fileErr, variant: 'warning' });
      return;
    }

    setUploadingDataset(true);
    try {
      const res = await uploadProductDataset({
        file: uploadFile,
        productName: uploadBrandName.trim(),
        model: 'ensemble',
      });
      toast({
        title: `${res.productName} Dataset Analyzed`,
        description: `Analyzed ${res.analyzedCount} reviews using unified ensemble pipeline.`,
        variant: 'success',
      });
      setUploadBrandName('');
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadProducts(res.productName);
    } catch (err) {
      toast({ title: 'Dataset Upload Failed', description: err.message, variant: 'error' });
    } finally {
      setUploadingDataset(false);
    }
  };

  const handleCompare = async () => {
    if (selectedProducts.length < 2) {
      toast({
        title: 'Select 2+ Products',
        description: 'Choose at least two products or upload their datasets first.',
        variant: 'warning',
      });
      return;
    }

    setComparing(true);
    setErrorMsg('');
    try {
      const res = await runCompetitorComparison({
        products: selectedProducts,
        categories: selectedCategories,
      });
      setComparison(res);
      toast({
        title: 'Comparison Complete',
        description: `Compared ${res.products.length} products under identical methodology.`,
        variant: 'success',
      });
    } catch (err) {
      setErrorMsg(err.message);
      toast({ title: 'Comparison Failed', description: err.message, variant: 'error' });
    } finally {
      setComparing(false);
    }
  };

  const copyComparisonSummary = async () => {
    if (!comparison?.comparisonSummary) return;
    await navigator.clipboard.writeText(comparison.comparisonSummary);
    toast({ title: 'Comparison summary copied', variant: 'success' });
  };

  // Transform data for Sentiment % Grouped BarChart
  const sentimentBarData = comparison
    ? ['Positive', 'Neutral', 'Negative', 'Mixed'].map((sent) => {
        const row = { sentiment: sent };
        comparison.products.forEach((p) => {
          row[p.productName] = p.sentimentPercentages[sent];
        });
        return row;
      })
    : [];

  // Transform data for RadarChart (defaults null unmentioned categories to 0 for polygon continuity, keeping exact values in BarChart)
  const radarData = comparison
    ? comparison.categoryMatrix.map((row) => {
        const next = { category: row.category };
        comparison.products.forEach((p) => {
          next[p.productName] = row[p.productName] ?? 0;
        });
        return next;
      })
    : [];

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="accent" dot>
            Volume-Aware Multi-Brand Benchmarking
          </Badge>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Competitor Comparison
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Compare 2–4 products using the exact same NLP pipeline while accounting for sample
            sizes, confidence margins, and aspect-level trade-offs.
          </p>
        </div>

        <Button
          size="lg"
          loading={comparing}
          disabled={selectedProducts.length < 2}
          onClick={handleCompare}
        >
          <Scale className="h-4 w-4" />
          Compare ({selectedProducts.length}) Products
        </Button>
      </div>

      {/* 1. Product Selection + Per-Product Dataset Upload */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Select Stored Products */}
        <Card className="lg:col-span-7">
          <CardHeader
            title="1. Select Products & Comparison Categories"
            description="Pick 2 to 4 products stored in MongoDB (sample size n shown on each)"
          />
          <CardContent className="space-y-5">
            {loadingProducts ? (
              <CardSkeleton lines={2} />
            ) : availableProducts.length === 0 ? (
              <EmptyState
                icon={Scale}
                title="No product datasets stored yet"
                description="Upload CSV/XLSX datasets on the right for two products (e.g., Samsung Galaxy and iPhone) to compare them."
              />
            ) : (
              <div>
                <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
                  Available Products ({availableProducts.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {availableProducts.map((prod) => {
                    const active = selectedProducts.includes(prod.productName);
                    return (
                      <button
                        key={prod.productName}
                        type="button"
                        onClick={() => toggleProduct(prod.productName)}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-all ${
                          active
                            ? 'border-indigo-500/60 bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span>{prod.productName}</span>
                        <Badge variant={active ? 'accent' : 'neutral'}>
                          n={prod.reviewCount}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="border-t border-[var(--border-subtle)] pt-4">
              <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
                Aspect Categories to Compare
              </p>
              <div className="flex flex-wrap gap-1.5">
                {COMPARISON_CATEGORIES.map((cat) => {
                  const active = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-indigo-500/40 bg-[var(--accent-soft)] text-indigo-400'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Upload Dataset for a Product */}
        <Card className="lg:col-span-5">
          <CardHeader
            title="2. Upload Product Review Dataset"
            description="Ingest a CSV/XLSX dataset for any brand using the unified pipeline"
            action={<UploadCloud className="h-4 w-4 text-indigo-400" />}
          />
          <CardContent>
            <form onSubmit={handleUploadDataset} className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Product / Brand Name *
                </label>
                <input
                  type="text"
                  value={uploadBrandName}
                  onChange={(e) => setUploadBrandName(e.target.value)}
                  placeholder="e.g. Samsung Galaxy or iPhone"
                  maxLength={80}
                  className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Reviews File (.csv or .xlsx) *
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="block w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)] file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-white hover:file:bg-indigo-500"
                />
              </div>

              <Button
                type="submit"
                variant="secondary"
                className="w-full"
                loading={uploadingDataset}
              >
                <UploadCloud className="h-3.5 w-3.5 text-indigo-400" />
                Upload & Analyze Product Dataset
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {errorMsg && (
        <ErrorState
          title="Comparison Error"
          description={errorMsg}
          onRetry={handleCompare}
        />
      )}

      {comparing && (
        <div className="grid gap-4 sm:grid-cols-2">
          <CardSkeleton lines={4} />
          <CardSkeleton lines={4} />
        </div>
      )}

      {/* Comparison Results */}
      {!comparing && comparison && (
        <div className="space-y-6">
          {/* Methodology & Sample-Size Guardrail Banners */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-xs">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-400" />
                <span>
                  <strong>Consistent Method:</strong> {comparison.analysisMethod}.{' '}
                  {comparison.methodologyNote}
                </span>
              </div>
              <Badge variant="accent">Unified Pipeline</Badge>
            </div>

            {comparison.volumeWarnings?.length > 0 && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 px-4 py-3 text-xs text-amber-300">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Volume & Sample Size Caution
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[var(--text-secondary)]">
                  {comparison.volumeWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Grounded Comparison Summary */}
          <Card className="border-[var(--border-strong)]">
            <CardHeader
              title="Comparison Summary"
              description="Evidence-bounded comparison accounting for sample size and margins of error"
              action={
                <Button variant="secondary" size="sm" onClick={copyComparisonSummary}>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Summary
                </Button>
              }
            />
            <CardContent className="space-y-3">
              <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                {comparison.comparisonSummary}
              </p>
              {comparison.categoryHighlights?.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {comparison.categoryHighlights.map((hl) => (
                    <Badge key={hl} variant="neutral">
                      <Sparkles className="h-3 w-3 text-indigo-400" />
                      {hl}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Side-by-Side Product Scorecards (Strengths, Weaknesses, Complaints, Volume) */}
          <div className="grid gap-5 md:grid-cols-2">
            {comparison.products.map((prod, idx) => (
              <Card key={prod.productName} className="flex flex-col justify-between p-5">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: PRODUCT_COLORS[idx % PRODUCT_COLORS.length] }}
                      />
                      <h3 className="text-base font-semibold text-[var(--text-primary)]">
                        {prod.productName}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="accent">n = {prod.sampleSize} reviews</Badge>
                      <Badge variant="neutral">±{prod.marginOfErrorPct}% MOE</Badge>
                    </div>
                  </div>

                  {/* Overall Satisfaction & Sentiment Percentages */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-[var(--text-secondary)]">
                        Overall Satisfaction (Sample)
                      </span>
                      <span className="font-mono text-xl font-semibold text-[var(--text-primary)]">
                        {prod.overallSatisfactionPct}%
                      </span>
                    </div>

                    <div className="mt-2.5 grid grid-cols-4 gap-2 text-center text-[11px]">
                      <div className="rounded-lg bg-emerald-500/10 py-1.5 text-emerald-400">
                        <div className="font-mono font-semibold">
                          {prod.sentimentPercentages.Positive}%
                        </div>
                        <div>Pos ({prod.sentimentCounts.Positive})</div>
                      </div>
                      <div className="rounded-lg bg-slate-500/10 py-1.5 text-[var(--text-secondary)]">
                        <div className="font-mono font-semibold">
                          {prod.sentimentPercentages.Neutral}%
                        </div>
                        <div>Neu ({prod.sentimentCounts.Neutral})</div>
                      </div>
                      <div className="rounded-lg bg-rose-500/10 py-1.5 text-rose-400">
                        <div className="font-mono font-semibold">
                          {prod.sentimentPercentages.Negative}%
                        </div>
                        <div>Neg ({prod.sentimentCounts.Negative})</div>
                      </div>
                      <div className="rounded-lg bg-amber-500/10 py-1.5 text-amber-400">
                        <div className="font-mono font-semibold">
                          {prod.sentimentPercentages.Mixed}%
                        </div>
                        <div>Mix ({prod.sentimentCounts.Mixed})</div>
                      </div>
                    </div>
                  </div>

                  {/* Strengths & Weaknesses */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                        <ThumbsUp className="h-3.5 w-3.5" />
                        Strengths
                      </div>
                      <div className="mt-2 space-y-1.5 text-[11px]">
                        {prod.strengths.length === 0 ? (
                          <p className="text-[var(--text-muted)]">No standout net-positive aspect.</p>
                        ) : (
                          prod.strengths.map((s) => (
                            <div key={s.aspect} className="flex justify-between gap-2">
                              <span className="font-medium text-[var(--text-primary)]">
                                {s.aspect}
                              </span>
                              <span className="font-mono text-emerald-400">
                                {s.satisfactionPct}% (n={s.mentions})
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                        <ThumbsDown className="h-3.5 w-3.5" />
                        Weaknesses
                      </div>
                      <div className="mt-2 space-y-1.5 text-[11px]">
                        {prod.weaknesses.length === 0 ? (
                          <p className="text-[var(--text-muted)]">No net-negative aspect found.</p>
                        ) : (
                          prod.weaknesses.map((w) => (
                            <div key={w.aspect} className="flex justify-between gap-2">
                              <span className="font-medium text-[var(--text-primary)]">
                                {w.aspect}
                              </span>
                              <span className="font-mono text-rose-400">
                                {w.negative} neg (n={w.mentions})
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Top Customer Complaints */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                    <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">
                      Customer Complaints ({prod.topComplaints.length})
                    </p>
                    {prod.topComplaints.length === 0 ? (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Zero aspect complaints in stored sample.
                      </p>
                    ) : (
                      <div className="mt-2 space-y-2 text-xs">
                        {prod.topComplaints.map((c) => (
                          <div key={c.aspect}>
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-[var(--text-primary)]">
                                {c.aspect}
                              </span>
                              <Badge variant="negative">{c.count} complaint(s)</Badge>
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-[11px] italic text-[var(--text-secondary)]">
                              “{c.example}”
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {/* Interactive Sentiment & Aspect Comparison Charts */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Sentiment % Comparison */}
            <Card className="lg:col-span-6">
              <CardHeader
                title="Sentiment Share Comparison (%)"
                description="Comparing Positive, Neutral, Negative, and Mixed percentages"
              />
              <CardContent>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={sentimentBarData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                      <XAxis dataKey="sentiment" stroke="#64748b" fontSize={11} />
                      <YAxis domain={[0, 100]} unit="%" stroke="#64748b" fontSize={11} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      {comparison.products.map((p, idx) => (
                        <Bar
                          key={p.productName}
                          dataKey={p.productName}
                          name={`${p.productName} (n=${p.sampleSize})`}
                          fill={PRODUCT_COLORS[idx % PRODUCT_COLORS.length]}
                          radius={[4, 4, 0, 0]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            {/* Aspect-Level Radar Chart */}
            <Card className="lg:col-span-6">
              <CardHeader
                title="Aspect Satisfaction Radar"
                description="Category-by-category satisfaction across Camera, Battery, Performance, Display, Price & Support"
                action={<Layers className="h-4 w-4 text-indigo-400" />}
              />
              <CardContent>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData}>
                      <PolarGrid stroke="rgba(148,163,184,0.2)" />
                      <PolarAngleAxis dataKey="category" stroke="#94a3b8" fontSize={11} />
                      <PolarRadiusAxis domain={[0, 100]} stroke="#64748b" fontSize={10} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      {comparison.products.map((p, idx) => (
                        <Radar
                          key={p.productName}
                          name={p.productName}
                          dataKey={p.productName}
                          stroke={PRODUCT_COLORS[idx % PRODUCT_COLORS.length]}
                          fill={PRODUCT_COLORS[idx % PRODUCT_COLORS.length]}
                          fillOpacity={0.18}
                        />
                      ))}
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Aspect-Level Grouped Bar Chart + Exact Mention Counts Table */}
          <Card>
            <CardHeader
              title="Aspect-Level Sentiment & Sample Counts"
              description="Missing bars indicate zero mentions for that aspect in the product's dataset"
              action={<Info className="h-4 w-4 text-[var(--text-muted)]" />}
            />
            <CardContent className="space-y-5">
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparison.categoryMatrix}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="category" stroke="#64748b" fontSize={11} />
                    <YAxis domain={[0, 100]} unit="%" stroke="#64748b" fontSize={11} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    {comparison.products.map((p, idx) => (
                      <Bar
                        key={p.productName}
                        dataKey={p.productName}
                        name={p.productName}
                        fill={PRODUCT_COLORS[idx % PRODUCT_COLORS.length]}
                        radius={[4, 4, 0, 0]}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] uppercase">
                      <th className="px-4 py-2.5">Category</th>
                      {comparison.products.map((p) => (
                        <th key={p.productName} className="px-4 py-2.5">
                          {p.productName} (Satisfaction / Mentions)
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {comparison.categoryMatrix.map((row) => (
                      <tr key={row.category}>
                        <td className="px-4 py-2.5 font-semibold text-[var(--text-primary)]">
                          {row.category}
                        </td>
                        {comparison.products.map((p) => {
                          const val = row[p.productName];
                          const count = row[`${p.productName}__n`];
                          return (
                            <td key={p.productName} className="px-4 py-2.5 font-mono">
                              {val === null || val === undefined ? (
                                <span className="text-[var(--text-muted)]">No mentions (n=0)</span>
                              ) : (
                                <span className="text-[var(--text-primary)]">
                                  {val}% <span className="text-[var(--text-muted)]">(n={count})</span>
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </PageTransition>
  );
}
