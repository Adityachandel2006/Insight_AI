import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  Briefcase,
  Check,
  ChevronDown,
  FileSpreadsheet,
  Headphones,
  Layers,
  Mail,
  MapPin,
  Megaphone,
  Menu,
  Moon,
  Scale,
  ShoppingBag,
  Sparkles,
  Sun,
  TrendingUp,
  UploadCloud,
  X,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useTheme } from '../context/ThemeContext';

const CURRENT_YEAR = new Date().getFullYear();

const HERO_TREND_DATA = [
  { day: 'Mon', positive: 64, neutral: 22, negative: 14 },
  { day: 'Tue', positive: 68, neutral: 19, negative: 13 },
  { day: 'Wed', positive: 62, neutral: 21, negative: 17 },
  { day: 'Thu', positive: 71, neutral: 17, negative: 12 },
  { day: 'Fri', positive: 75, neutral: 15, negative: 10 },
  { day: 'Sat', positive: 73, neutral: 17, negative: 10 },
  { day: 'Sun', positive: 78, neutral: 14, negative: 8 },
];

const DEMO_DATASETS = {
  saas: {
    label: 'SaaS Product (Sample)',
    kpis: [
      { label: 'Sample Reviews', value: '2,480', tag: 'CSV Batch' },
      { label: 'Positive Share', value: '74%', tag: '+4% wk' },
      { label: 'Neutral Share', value: '16%', tag: 'Stable' },
      { label: 'Negative Share', value: '10%', tag: 'High Priority' },
    ],
    aspects: [
      { aspect: 'Speed & UX', positive: 82, negative: 8 },
      { aspect: 'Support', positive: 71, negative: 15 },
      { aspect: 'Onboarding', positive: 76, negative: 11 },
      { aspect: 'Pricing', positive: 54, negative: 29 },
      { aspect: 'Reliability', positive: 80, negative: 9 },
    ],
    competitors: [
      { aspect: 'UX', InsightAI_Sample: 82, Rival_A: 69, Rival_B: 64 },
      { aspect: 'Speed', InsightAI_Sample: 80, Rival_A: 72, Rival_B: 58 },
      { aspect: 'Support', InsightAI_Sample: 71, Rival_A: 62, Rival_B: 75 },
      { aspect: 'Pricing', InsightAI_Sample: 54, Rival_A: 66, Rival_B: 61 },
    ],
    summary:
      'Sample customers frequently highlight dashboard responsiveness and intuitive onboarding, while recurring complaints focus on annual billing clarity.',
  },
  ecommerce: {
    label: 'E-Commerce Store (Sample)',
    kpis: [
      { label: 'Sample Reviews', value: '3,910', tag: 'Product Feed' },
      { label: 'Positive Share', value: '69%', tag: '+2% wk' },
      { label: 'Neutral Share', value: '18%', tag: 'Stable' },
      { label: 'Negative Share', value: '13%', tag: 'Shipping Spike' },
    ],
    aspects: [
      { aspect: 'Product Quality', positive: 85, negative: 7 },
      { aspect: 'Packaging', positive: 78, negative: 10 },
      { aspect: 'Delivery Speed', positive: 52, negative: 34 },
      { aspect: 'Value for Money', positive: 74, negative: 14 },
      { aspect: 'Returns', positive: 63, negative: 22 },
    ],
    competitors: [
      { aspect: 'Quality', InsightAI_Sample: 85, Rival_A: 76, Rival_B: 71 },
      { aspect: 'Delivery', InsightAI_Sample: 52, Rival_A: 74, Rival_B: 68 },
      { aspect: 'Value', InsightAI_Sample: 74, Rival_A: 65, Rival_B: 70 },
      { aspect: 'Returns', InsightAI_Sample: 63, Rival_A: 60, Rival_B: 55 },
    ],
    summary:
      'Product build quality scores strongly across recent orders, while delayed regional courier deliveries account for the majority of negative reviews.',
  },
};

const FEATURES = [
  {
    icon: BrainCircuit,
    title: 'Sentiment Detection',
    description:
      'Classifies customer reviews into positive, neutral, or negative polarity with negation-aware preprocessing and model confidence breakdown.',
    tag: 'LR · NB · SVM',
  },
  {
    icon: Layers,
    title: 'Aspect-Based Analysis',
    description:
      'Splits multi-sentence feedback into clauses to evaluate Pricing, Quality, Delivery, Support, and UX independently.',
    tag: 'Clause-Level',
  },
  {
    icon: Sparkles,
    title: 'AI Review Summaries',
    description:
      'Condenses lengthy reviews and thousands of batch entries into crisp executive takeaways and top complaint drivers.',
    tag: 'Summarization',
  },
  {
    icon: Scale,
    title: 'Competitor Intelligence',
    description:
      'Benchmark your product sentiment and aspect ratings side-by-side against competing brands to uncover positioning gaps.',
    tag: 'Benchmarking',
  },
  {
    icon: FileSpreadsheet,
    title: 'Bulk Review Processing',
    description:
      'Upload CSV or Excel spreadsheets, map review columns cleanly, and analyze entire feedback exports in a single workflow.',
    tag: 'CSV & Excel',
  },
  {
    icon: TrendingUp,
    title: 'Sentiment Trends',
    description:
      'Monitor shifts in positive and negative share over days, weeks, or releases to catch complaint spikes early.',
    tag: 'Time-Series',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    icon: UploadCloud,
    title: 'Upload reviews',
    description: 'Paste a single customer review or upload bulk CSV and Excel exports.',
  },
  {
    step: '02',
    icon: BrainCircuit,
    title: 'Analyze with AI',
    description: 'Run negation-aware NLP models for sentiment, aspects, and emotions.',
  },
  {
    step: '03',
    icon: BarChart3,
    title: 'Discover insights',
    description: 'Explore aspect heatmaps, trend shifts, competitor gaps, and summaries.',
  },
  {
    step: '04',
    icon: Zap,
    title: 'Make decisions',
    description: 'Prioritize roadmap fixes and export PDF or CSV intelligence reports.',
  },
];

const USE_CASES = [
  {
    icon: ShoppingBag,
    title: 'E-commerce',
    subtitle: 'Product & Fulfillment Teams',
    points: [
      'Separate product quality praise from courier or packaging complaints.',
      'Spot sizing, defect, or return-policy friction across SKU reviews.',
    ],
  },
  {
    icon: Megaphone,
    title: 'Marketing',
    subtitle: 'Brand & Growth Teams',
    points: [
      'Track campaign reception and competitor perception across launches.',
      'Extract authentic customer phrasing for messaging and positioning.',
    ],
  },
  {
    icon: Briefcase,
    title: 'Product Management',
    subtitle: 'Roadmap & UX Leaders',
    points: [
      'Quantify which feature requests or bugs cause the most frustration.',
      'Monitor sentiment recovery immediately after shipping product releases.',
    ],
  },
  {
    icon: Headphones,
    title: 'Customer Support',
    subtitle: 'CX & Triage Operations',
    points: [
      'Detect high-urgency anger or frustration cues in incoming feedback.',
      'Generate quick summaries of recurring support bottlenecks.',
    ],
  },
];

const PRICING_PLANS = [
  {
    name: 'Free',
    price: '$0',
    period: '/ month',
    description: 'For students, solo builders, and exploring sentiment workflows.',
    features: [
      'Single text sentiment & emotion analyzer',
      'Basic aspect-level breakdown',
      'Illustrative sample dataset explorer',
      'CSV preview export',
    ],
    cta: 'Start Free',
    highlighted: false,
  },
  {
    name: 'Pro',
    price: '$29',
    period: '/ month',
    description: 'For growing product and CX teams analyzing recurring feedback.',
    features: [
      'Bulk CSV & Excel review processing',
      'Multi-model ensemble (LR, NB, SVM)',
      'Historical trend analytics & search',
      'PDF & CSV intelligence report exports',
    ],
    cta: 'Try Pro Workspace',
    highlighted: true,
  },
  {
    name: 'Business',
    price: '$79',
    period: '/ month',
    description: 'For multi-product teams running competitor intelligence at scale.',
    features: [
      'Multi-brand competitor comparisons',
      'Executive batch review summarization',
      'Custom aspect taxonomy tracking',
      'Team workspace & priority API access',
    ],
    cta: 'Explore Business',
    highlighted: false,
  },
];

const FAQS = [
  {
    q: 'What file formats are supported for bulk review analysis?',
    a: 'InsightAI is designed to ingest both .csv and .xlsx/.xls spreadsheets, letting you map columns such as review text, product name, and review date before running batch analysis.',
  },
  {
    q: 'How does InsightAI handle negations like "not good" or "never crashes"?',
    a: 'Our NLP preprocessing pipeline adapts negation-scoping techniques (inspired by academic Naive Bayes & n-gram research), tagging tokens inside a negated clause so phrases like "not good" are evaluated accurately instead of matching "good" positively.',
  },
  {
    q: 'What is the difference between Sentiment Detection and Aspect-Based Analysis?',
    a: 'Sentiment Detection gives the overall polarity of a review, while Aspect-Based Analysis breaks a review into parts—so a comment like "great battery, terrible shipping" scores Battery as positive and Delivery as negative.',
  },
  {
    q: 'Are the pricing tiers on this page charging real payments?',
    a: 'No. All Free, Pro, and Business tiers shown here are illustrative SaaS plan previews only—no payment processing or billing is active.',
  },
  {
    q: 'Can I export insights for team presentations?',
    a: 'Yes. The Reports and Analysis History modules support exporting structured CSV data and formatted PDF executive summaries.',
  },
];

function AnimatedNumber({ target, suffix = '' }) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    let frame;
    const duration = 900;
    const start = performance.now();

    const step = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(target * eased));
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    };

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return (
    <span className="font-mono tabular-nums">
      {value.toLocaleString()}
      {suffix}
    </span>
  );
}

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoTab, setDemoTab] = useState('sentiment');
  const [demoDomain, setDemoDomain] = useState('saas');
  const [openFaq, setOpenFaq] = useState(0);

  const currentDataset = DEMO_DATASETS[demoDomain];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* 1. Navigation Bar */}
      <header className="glass-surface sticky top-0 z-40 border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight">InsightAI</span>
          </Link>

          <nav className="hidden items-center gap-7 text-xs font-medium text-[var(--text-secondary)] md:flex">
            <a href="#features" className="transition-colors hover:text-[var(--text-primary)]">
              Features
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-[var(--text-primary)]">
              How it works
            </a>
            <a href="#solutions" className="transition-colors hover:text-[var(--text-primary)]">
              Solutions
            </a>
            <a href="#pricing" className="transition-colors hover:text-[var(--text-primary)]">
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden items-center gap-2 sm:flex">
              <Link to="/login">
                <Button variant="ghost" size="md">
                  Login
                </Button>
              </Link>
              <Link to="/register">
                <Button size="md">
                  Get Started
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] md:hidden"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] md:hidden"
            >
              <div className="flex flex-col gap-1 px-4 py-3 text-sm">
                {[
                  { label: 'Features', href: '#features' },
                  { label: 'How it works', href: '#how-it-works' },
                  { label: 'Solutions', href: '#solutions' },
                  { label: 'Pricing', href: '#pricing' },
                  { label: 'FAQ', href: '#faq' },
                ].map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg px-3 py-2 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    {item.label}
                  </a>
                ))}
                <div className="mt-2 flex gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <Link to="/login" className="flex-1" onClick={() => setMobileMenuOpen(false)}>
                    <Button variant="secondary" className="w-full">
                      Login
                    </Button>
                  </Link>
                  <Link to="/register" className="flex-1" onClick={() => setMobileMenuOpen(false)}>
                    <Button className="w-full">Get Started</Button>
                  </Link>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* 2. Hero Section */}
      <section className="relative overflow-hidden pt-14 pb-20 sm:pt-20 sm:pb-28">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 h-[420px] w-[780px] -translate-x-1/2 rounded-full bg-indigo-500/12 blur-[120px]"
        />

        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            className="mx-auto max-w-3xl text-center"
          >
            <Badge variant="accent" dot className="mb-5">
              AI-Powered Customer Feedback Intelligence
            </Badge>

            <h1 className="text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl sm:leading-[1.12]">
              Turn Customer Feedback Into Business Intelligence.
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Analyze thousands of customer reviews, uncover hidden opinions and make smarter
              business decisions with AI-powered sentiment intelligence.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link to="/app/analyzer">
                <Button size="lg">
                  Start Analyzing
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <a href="#interactive-demo">
                <Button variant="secondary" size="lg">
                  Explore Demo
                </Button>
              </a>
            </div>
          </motion.div>

          {/* Animated Sentiment Statistics Strip (Sample Telemetry) */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="mx-auto mt-10 grid max-w-4xl grid-cols-2 gap-3 sm:grid-cols-4"
          >
            {[
              { label: 'Sample Positive Share', num: 74, suffix: '%', badge: 'positive' },
              { label: 'Sample Neutral Share', num: 16, suffix: '%', badge: 'neutral' },
              { label: 'Sample Negative Share', num: 10, suffix: '%', badge: 'negative' },
              { label: 'Aspects Tracked', num: 6, suffix: '+', badge: 'accent' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="surface-card rounded-2xl p-4 text-center transition-colors hover:border-[var(--border-strong)]"
              >
                <p className="text-[11px] font-medium text-[var(--text-muted)]">{stat.label}</p>
                <p className="mt-1.5 text-2xl font-semibold text-[var(--text-primary)]">
                  <AnimatedNumber target={stat.num} suffix={stat.suffix} />
                </p>
                <div className="mt-1.5 flex justify-center">
                  <Badge variant={stat.badge}>Demo Metric</Badge>
                </div>
              </div>
            ))}
          </motion.div>

          {/* Hero Dashboard Preview Illustration */}
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.16, ease: 'easeOut' }}
            className="mt-10"
          >
            <div className="surface-card overflow-hidden rounded-2xl border border-[var(--border-strong)] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 py-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-500/40" />
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-500/40" />
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-500/40" />
                </div>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  InsightAI Workspace — Sample Preview
                </span>
                <Badge variant="accent" dot>
                  UI Preview
                </Badge>
              </div>

              <div className="grid gap-5 p-5 lg:grid-cols-12">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 lg:col-span-8">
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Sentiment Velocity (Sample Data)
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Positive vs negative share across 7-day sample window
                      </p>
                    </div>
                    <TrendingUp className="h-4 w-4 text-indigo-400" />
                  </div>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={HERO_TREND_DATA}>
                        <defs>
                          <linearGradient id="heroPosFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <XAxis
                          dataKey="day"
                          stroke="#64748b"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          stroke="#64748b"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                          unit="%"
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-strong)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="positive"
                          name="Positive %"
                          stroke="#6366f1"
                          strokeWidth={2}
                          fillOpacity={1}
                          fill="url(#heroPosFill)"
                        />
                        <Area
                          type="monotone"
                          dataKey="negative"
                          name="Negative %"
                          stroke="#f43f5e"
                          strokeWidth={1.75}
                          fillOpacity={0}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-3 lg:col-span-4">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Sample Clause Breakdown
                    </p>
                    <p className="mt-2 text-xs italic leading-relaxed text-[var(--text-secondary)]">
                      “The interface is fast and intuitive, but checkout billing took two retries.”
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge variant="positive">UI/UX: Positive</Badge>
                      <Badge variant="negative">Billing: Negative</Badge>
                      <Badge variant="warning">Emotion: Frustration</Badge>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-indigo-400">
                      <Sparkles className="h-3.5 w-3.5" />
                      Actionable Summary
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      Prioritize fixing checkout retry handling while preserving current dashboard
                      performance.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 3. Problem & Solution Section */}
      <section className="border-t border-[var(--border-subtle)] py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <Badge variant="neutral">Why InsightAI</Badge>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Stop guessing from scattered spreadsheets
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Customer feedback arrives faster than teams can manually tag it. InsightAI replaces
              ad-hoc reading with structured NLP intelligence.
            </p>
          </div>

          <div className="mt-10 grid gap-5 lg:grid-cols-2">
            <Card className="border-rose-500/20 p-6">
              <div className="flex items-center gap-2.5 text-rose-400">
                <AlertCircle className="h-4 w-4" />
                <span className="text-xs font-semibold tracking-wide uppercase">The Problem</span>
              </div>
              <h3 className="mt-3 text-lg font-semibold text-[var(--text-primary)]">
                Manual review reading does not scale
              </h3>
              <ul className="mt-4 space-y-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                  Teams skim a handful of reviews and over-index on the loudest single complaint.
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                  Star ratings hide root causes—a 3-star review might praise product quality while
                  warning about broken delivery.
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                  Hours spent tagging CSV rows delay bug fixes and competitor response.
                </li>
              </ul>
            </Card>

            <Card className="border-indigo-500/25 p-6">
              <div className="flex items-center gap-2.5 text-indigo-400">
                <Sparkles className="h-4 w-4" />
                <span className="text-xs font-semibold tracking-wide uppercase">
                  The InsightAI Solution
                </span>
              </div>
              <h3 className="mt-3 text-lg font-semibold text-[var(--text-primary)]">
                Structured sentiment, aspect, and emotion intelligence
              </h3>
              <ul className="mt-4 space-y-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  Processes single reviews or bulk CSV/Excel files automatically using calibrated ML
                  classifiers.
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  Scores individual aspects (Pricing, Support, UX, Delivery) and emotional urgency
                  separately.
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  Delivers trend charts, competitor benchmarks, and exportable PDF/CSV reports in
                  one place.
                </li>
              </ul>
            </Card>
          </div>
        </div>
      </section>

      {/* 4. Features Section */}
      <section id="features" className="border-t border-[var(--border-subtle)] py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <Badge variant="accent">Core Features</Badge>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Everything required for feedback intelligence
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Purpose-built modules engineered around real NLP pipelines and clear analytics.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <motion.div
                  key={feature.title}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.25, delay: index * 0.04 }}
                >
                  <Card hoverable className="h-full p-5 transition-transform duration-200 hover:-translate-y-0.5">
                    <div className="flex items-center justify-between">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-indigo-400">
                        <Icon className="h-4 w-4" />
                      </div>
                      <Badge variant="neutral">{feature.tag}</Badge>
                    </div>
                    <h3 className="mt-4 text-sm font-semibold text-[var(--text-primary)]">
                      {feature.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {feature.description}
                    </p>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. How It Works */}
      <section id="how-it-works" className="border-t border-[var(--border-subtle)] py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-center">
            <Badge variant="violet">How It Works</Badge>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Four steps from raw text to confident action
            </h2>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.step} className="relative p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-indigo-400">
                      STEP {item.step}
                    </span>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]">
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {item.description}
                  </p>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Interactive Dashboard Preview */}
      <section id="interactive-demo" className="border-t border-[var(--border-subtle)] py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Badge variant="accent">Interactive Preview</Badge>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                Explore how InsightAI visualizes feedback
              </h2>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Switch datasets and analytical lenses below using illustrative sample data.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={demoDomain === 'saas' ? 'primary' : 'secondary'}
                onClick={() => setDemoDomain('saas')}
              >
                SaaS Sample
              </Button>
              <Button
                size="sm"
                variant={demoDomain === 'ecommerce' ? 'primary' : 'secondary'}
                onClick={() => setDemoDomain('ecommerce')}
              >
                E-Commerce Sample
              </Button>
            </div>
          </div>

          <Card className="mt-8 overflow-hidden p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'sentiment', label: 'Sentiment Overview' },
                  { id: 'aspects', label: 'Aspect Analysis' },
                  { id: 'competitors', label: 'Competitor Benchmark' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDemoTab(tab.id)}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      demoTab === tab.id
                        ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-indigo-400'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {currentDataset.label}
              </span>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-4">
              {currentDataset.kpis.map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                >
                  <p className="text-[11px] text-[var(--text-muted)]">{kpi.label}</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-[var(--text-primary)]">
                    {kpi.value}
                  </p>
                  <span className="mt-1 inline-block text-[11px] text-indigo-400">{kpi.tag}</span>
                </div>
              ))}
            </div>

            <div className="mt-5 grid gap-5 lg:grid-cols-12">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 lg:col-span-8">
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {demoTab === 'sentiment' ? (
                      <AreaChart data={HERO_TREND_DATA}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                        <XAxis dataKey="day" stroke="#64748b" fontSize={11} />
                        <YAxis stroke="#64748b" fontSize={11} unit="%" />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-strong)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="positive"
                          name="Positive %"
                          stroke="#6366f1"
                          fill="#6366f1"
                          fillOpacity={0.18}
                          strokeWidth={2}
                        />
                        <Area
                          type="monotone"
                          dataKey="neutral"
                          name="Neutral %"
                          stroke="#94a3b8"
                          fill="#94a3b8"
                          fillOpacity={0.08}
                          strokeWidth={1.5}
                        />
                        <Area
                          type="monotone"
                          dataKey="negative"
                          name="Negative %"
                          stroke="#f43f5e"
                          fill="#f43f5e"
                          fillOpacity={0.12}
                          strokeWidth={1.75}
                        />
                      </AreaChart>
                    ) : demoTab === 'aspects' ? (
                      <BarChart data={currentDataset.aspects}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                        <XAxis dataKey="aspect" stroke="#64748b" fontSize={11} />
                        <YAxis stroke="#64748b" fontSize={11} unit="%" />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-strong)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="positive" name="Positive %" fill="#6366f1" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="negative" name="Negative %" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    ) : (
                      <BarChart data={currentDataset.competitors}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                        <XAxis dataKey="aspect" stroke="#64748b" fontSize={11} />
                        <YAxis stroke="#64748b" fontSize={11} unit="%" />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-strong)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar
                          dataKey="InsightAI_Sample"
                          name="Your Brand (Sample)"
                          fill="#6366f1"
                          radius={[6, 6, 0, 0]}
                        />
                        <Bar dataKey="Rival_A" name="Competitor A" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="Rival_B" name="Competitor B" fill="#64748b" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 lg:col-span-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-indigo-400">
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Summary (Sample)
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {currentDataset.summary}
                  </p>
                </div>
                <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
                  <Link to="/app/overview">
                    <Button className="w-full" size="md">
                      Open Full Interactive Dashboard
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* 7. Use-Case / Solutions Section */}
      <section id="solutions" className="border-t border-[var(--border-subtle)] py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <Badge variant="neutral">Solutions</Badge>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Tailored for every customer-facing team
            </h2>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {USE_CASES.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.title} hoverable className="p-6">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-indigo-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">{item.subtitle}</p>
                    </div>
                  </div>
                  <ul className="mt-4 space-y-2 text-xs text-[var(--text-secondary)]">
                    {item.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. Pricing Section (Illustrative Only) */}
      <section id="pricing" className="border-t border-[var(--border-subtle)] py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <Badge variant="warning">Illustrative Plans — No Payment Processing</Badge>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Simple, transparent SaaS tiers
            </h2>
            <p className="mt-2 text-xs text-[var(--text-secondary)] sm:text-sm">
              Note: These Free, Pro, and Business plans are illustrative UI previews for the
              platform architecture. Billing and payment checkout are not active.
            </p>
          </div>

          <div className="mt-10 grid gap-5 lg:grid-cols-3">
            {PRICING_PLANS.map((plan) => (
              <Card
                key={plan.name}
                className={`flex flex-col justify-between p-6 ${
                  plan.highlighted
                    ? 'border-indigo-500/45 ring-1 ring-indigo-500/25'
                    : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      {plan.name}
                    </h3>
                    {plan.highlighted && <Badge variant="accent">Recommended</Badge>}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="font-mono text-3xl font-semibold text-[var(--text-primary)]">
                      {plan.price}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">{plan.period}</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {plan.description}
                  </p>

                  <ul className="mt-5 space-y-2.5 border-t border-[var(--border-subtle)] pt-5 text-xs text-[var(--text-secondary)]">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6">
                  <Link to="/register">
                    <Button
                      variant={plan.highlighted ? 'primary' : 'secondary'}
                      className="w-full"
                    >
                      {plan.cta}
                    </Button>
                  </Link>
                  <p className="mt-2 text-center text-[10px] text-[var(--text-muted)]">
                    Illustrative plan · No card required
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 9. FAQ Section */}
      <section id="faq" className="border-t border-[var(--border-subtle)] py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <div className="text-center">
            <Badge variant="neutral">FAQ</Badge>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Frequently asked questions
            </h2>
          </div>

          <div className="mt-8 space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <Card key={item.q} className="overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                  >
                    <span className="text-sm font-medium text-[var(--text-primary)]">{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-indigo-400' : ''
                      }`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18 }}
                        className="overflow-hidden"
                      >
                        <p className="border-t border-[var(--border-subtle)] px-5 py-4 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* 10. Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-12">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <span className="text-sm font-semibold">InsightAI</span>
            </div>
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-[var(--text-secondary)]">
              Customer Feedback Intelligence Platform built with React, Tailwind CSS, Node.js,
              Express, MongoDB, and Python Flask ML pipelines.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">Navigation</p>
            <ul className="mt-3 space-y-2 text-xs text-[var(--text-secondary)]">
              <li>
                <a href="#features" className="hover:text-[var(--text-primary)]">
                  Features
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="hover:text-[var(--text-primary)]">
                  How it works
                </a>
              </li>
              <li>
                <a href="#solutions" className="hover:text-[var(--text-primary)]">
                  Solutions
                </a>
              </li>
              <li>
                <a href="#pricing" className="hover:text-[var(--text-primary)]">
                  Pricing
                </a>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">Contact</p>
            <ul className="mt-3 space-y-2 text-xs text-[var(--text-secondary)]">
              <li className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-indigo-400" />
                <span>contact@insightai.dev</span>
              </li>
              <li className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-indigo-400" />
                <span>Academic & SaaS Capstone Build</span>
              </li>
              <li className="pt-1">
                <Link to="/app/overview" className="font-medium text-indigo-400 hover:underline">
                  Open Workspace →
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mx-auto mt-10 flex max-w-6xl flex-col items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 pt-6 text-[11px] text-[var(--text-muted)] sm:flex-row sm:px-6">
          <span>© {CURRENT_YEAR} InsightAI. All rights reserved.</span>
          <span>React · Express · MongoDB · Python Flask</span>
        </div>
      </footer>
    </div>
  );
}
