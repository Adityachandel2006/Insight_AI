import {
  BellRing,
  BrainCircuit,
  Cpu,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  LayoutDashboard,
  MessagesSquare,
  Scale,
  Settings,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

export const SIDEBAR_NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      {
        id: 'overview',
        label: 'Overview',
        path: '/app/overview',
        icon: LayoutDashboard,
        description: 'Executive pulse across customer sentiment, urgency, and active feedback streams.',
      },
      {
        id: 'analyzer',
        label: 'Sentiment Analyzer',
        path: '/app/analyzer',
        icon: Sparkles,
        description: 'Analyze individual reviews across LR, Naive Bayes, SVM, and ensemble pipelines.',
      },
      {
        id: 'bulk',
        label: 'Bulk Analysis',
        path: '/app/bulk',
        icon: FileSpreadsheet,
        description: 'Upload CSV or Excel datasets to run batch sentiment and complaint clustering.',
      },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      {
        id: 'aspects',
        label: 'Aspect Analysis',
        path: '/app/aspects',
        icon: Layers,
        description: 'Pinpoint praise and complaints across Pricing, Support, Performance, and UX.',
      },
      {
        id: 'insights',
        label: 'AI Insights',
        path: '/app/insights',
        icon: BrainCircuit,
        description: 'Automated emotion detection, key-phrase drivers, and review summarization.',
      },
      {
        id: 'ask-reviews',
        label: 'Ask Your Reviews',
        path: '/app/ask-reviews',
        icon: MessagesSquare,
        description: 'Conversational RAG Q&A grounded strictly in your uploaded customer reviews.',
      },
      {
        id: 'competitors',
        label: 'Competitor Comparison',
        path: '/app/competitors',
        icon: Scale,
        description: 'Benchmark product satisfaction and aspect perception against market rivals.',
      },
      {
        id: 'trends',
        label: 'Trends & Analytics',
        path: '/app/trends',
        icon: TrendingUp,
        description: 'Track sentiment velocity, emotion shifts, and anomaly spikes over time.',
      },
      {
        id: 'alerts',
        label: 'Alerts & Monitoring',
        path: '/app/alerts',
        icon: BellRing,
        description: 'Negative sentiment thresholds, baseline spike alerts, and notification center.',
      },
    ],
  },
  {
    label: 'Records & System',
    items: [
      {
        id: 'history',
        label: 'Analysis History',
        path: '/app/history',
        icon: History,
        description: 'Search, filter, and audit every previously processed review and batch.',
      },
      {
        id: 'reports',
        label: 'Reports',
        path: '/app/reports',
        icon: FileText,
        description: 'Export executive PDF briefs and sanitized CSV intelligence snapshots.',
      },
      {
        id: 'models',
        label: 'Model Performance',
        path: '/app/models',
        icon: Cpu,
        description: 'Inspect trained ML benchmarks, macro F1-scores, and 3x3 confusion matrices.',
      },
      {
        id: 'settings',
        label: 'Settings',
        path: '/app/settings',
        icon: Settings,
        description: 'Configure workspace preferences, default ML models, and account security.',
      },
    ],
  },
];

export const ALL_NAV_ITEMS = SIDEBAR_NAV_GROUPS.flatMap((group) => group.items);
