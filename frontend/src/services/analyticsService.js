import { SAMPLE_REVIEWS } from '../data/sampleDashboardData';
import api from './api';

const USE_BACKEND = import.meta.env.VITE_ENABLE_BACKEND === 'true';

const DATE_RANGE_DAYS = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  all: Infinity,
};

function formatShortDate(isoString) {
  const d = new Date(isoString);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function buildTrends(reviews) {
  const ordered = [...reviews].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  const buckets = new Map();
  ordered.forEach((rev) => {
    const dateKey = new Date(rev.createdAt).toISOString().slice(0, 10);
    if (!buckets.has(dateKey)) {
      buckets.set(dateKey, {
        dateKey,
        dateLabel: formatShortDate(rev.createdAt),
        positive: 0,
        neutral: 0,
        negative: 0,
      });
    }
    const bucket = buckets.get(dateKey);
    bucket[rev.sentiment] += 1;
  });

  return Array.from(buckets.values()).map((b) => ({
    ...b,
    netDelta: b.positive - b.negative,
  }));
}

function buildAspectBreakdown(reviews) {
  const aspectMap = new Map();

  reviews.forEach((rev) => {
    rev.aspects.forEach((item) => {
      if (!aspectMap.has(item.aspect)) {
        aspectMap.set(item.aspect, {
          aspect: item.aspect,
          positive: 0,
          neutral: 0,
          negative: 0,
          scoreSum: 0,
          count: 0,
        });
      }
      const entry = aspectMap.get(item.aspect);
      entry[item.sentiment] += 1;
      entry.scoreSum += item.score;
      entry.count += 1;
    });
  });

  return Array.from(aspectMap.values())
    .map((a) => ({
      aspect: a.aspect,
      positive: a.positive,
      neutral: a.neutral,
      negative: a.negative,
      avgScore: Number((a.scoreSum / Math.max(a.count, 1)).toFixed(2)),
    }))
    .sort((a, b) => b.positive + b.negative - (a.positive + a.negative));
}

function buildTopics(reviews) {
  const topicMap = new Map();

  reviews.forEach((rev) => {
    rev.topics.forEach((topic) => {
      if (!topicMap.has(topic)) {
        topicMap.set(topic, { topic, count: 0, pos: 0, neg: 0, neu: 0 });
      }
      const entry = topicMap.get(topic);
      entry.count += 1;
      if (rev.sentiment === 'positive') entry.pos += 1;
      else if (rev.sentiment === 'negative') entry.neg += 1;
      else entry.neu += 1;
    });
  });

  return Array.from(topicMap.values())
    .map((t) => ({
      topic: t.topic,
      count: t.count,
      dominantSentiment:
        t.neg > t.pos ? 'negative' : t.pos > t.neg ? 'positive' : 'neutral',
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 7);
}

function buildComplaintsAndPraises(reviews) {
  const complaintDrivers = new Map();
  const praiseDrivers = new Map();

  reviews.forEach((rev) => {
    rev.aspects.forEach((asp) => {
      if (asp.sentiment === 'negative') {
        const current = complaintDrivers.get(asp.aspect) || {
          aspect: asp.aspect,
          count: 0,
          sampleText: rev.text,
          product: rev.productName,
        };
        current.count += 1;
        complaintDrivers.set(asp.aspect, current);
      } else if (asp.sentiment === 'positive') {
        const current = praiseDrivers.get(asp.aspect) || {
          aspect: asp.aspect,
          count: 0,
          sampleText: rev.text,
          product: rev.productName,
        };
        current.count += 1;
        praiseDrivers.set(asp.aspect, current);
      }
    });
  });

  return {
    topComplaints: Array.from(complaintDrivers.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4),
    appreciatedFeatures: Array.from(praiseDrivers.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4),
  };
}

function buildProductSummaries(reviews) {
  const productMap = new Map();

  reviews.forEach((rev) => {
    if (!productMap.has(rev.productName)) {
      productMap.set(rev.productName, {
        productName: rev.productName,
        total: 0,
        positive: 0,
        negative: 0,
        neutral: 0,
        lastAnalyzed: rev.createdAt,
      });
    }
    const entry = productMap.get(rev.productName);
    entry.total += 1;
    entry[rev.sentiment] += 1;
    if (new Date(rev.createdAt) > new Date(entry.lastAnalyzed)) {
      entry.lastAnalyzed = rev.createdAt;
    }
  });

  return Array.from(productMap.values())
    .map((p) => ({
      ...p,
      satisfactionPct: Math.round(((p.positive + p.neutral * 0.5) / p.total) * 100),
      dominantSentiment:
        p.positive >= p.negative && p.positive >= p.neutral
          ? 'positive'
          : p.negative > p.positive
            ? 'negative'
            : 'neutral',
    }))
    .sort((a, b) => new Date(b.lastAnalyzed) - new Date(a.lastAnalyzed));
}

function buildBusinessInsights({ totalReviews, positivePct, negativePct, topComplaints, appreciatedFeatures }) {
  if (totalReviews === 0) return [];

  const insights = [];

  if (appreciatedFeatures[0]) {
    insights.push({
      id: 'ins-1',
      type: 'strength',
      title: `Strongest Loyalty Driver: ${appreciatedFeatures[0].aspect}`,
      detail: `${appreciatedFeatures[0].aspect} leads positive mentions (${appreciatedFeatures[0].count} signals). Highlight this strength in product onboarding and marketing copy.`,
    });
  }

  if (topComplaints[0]) {
    insights.push({
      id: 'ins-2',
      type: 'action',
      title: `Priority Fix Area: ${topComplaints[0].aspect}`,
      detail: `${topComplaints[0].aspect} appears in ${topComplaints[0].count} negative clauses—resolving friction around ${topComplaints[0].product} will lift overall CSAT.`,
    });
  }

  insights.push({
    id: 'ins-3',
    type: negativePct > 30 ? 'risk' : 'summary',
    title:
      negativePct > 30
        ? 'Elevated Negative Sentiment Concentration'
        : 'Healthy Net Sentiment Balance',
    detail: `Across ${totalReviews} filtered reviews, ${positivePct}% are positive and ${negativePct}% are negative. ${
      negativePct > 30
        ? 'Recommend immediate triage of high-urgency feedback items.'
        : 'Continue monitoring aspect-level shifts after upcoming releases.'
    }`,
  });

  return insights;
}

export async function getDashboardOverview({
  dateRange = '90d',
  product = 'all',
  sentiment = 'all',
} = {}) {
  if (USE_BACKEND) {
    const response = await api.get('/analytics/dashboard', {
      params: { dateRange, product, sentiment },
    });
    return response.data;
  }

  // Simulate realistic async API latency so skeletons & transitions are verifiable
  await new Promise((resolve) => setTimeout(resolve, 260));

  const maxAgeDays = DATE_RANGE_DAYS[dateRange] ?? Infinity;
  const now = Date.now();

  const filtered = SAMPLE_REVIEWS.filter((rev) => {
    const ageDays = (now - new Date(rev.createdAt).getTime()) / (1000 * 60 * 60 * 24);
    if (ageDays > maxAgeDays) return false;
    if (product !== 'all' && rev.productName !== product) return false;
    if (sentiment !== 'all' && rev.sentiment !== sentiment) return false;
    return true;
  });

  const totalReviews = filtered.length;
  const positiveCount = filtered.filter((r) => r.sentiment === 'positive').length;
  const negativeCount = filtered.filter((r) => r.sentiment === 'negative').length;
  const neutralCount = filtered.filter((r) => r.sentiment === 'neutral').length;

  const positivePct = totalReviews ? Math.round((positiveCount / totalReviews) * 100) : 0;
  const negativePct = totalReviews ? Math.round((negativeCount / totalReviews) * 100) : 0;
  const neutralPct = totalReviews ? Math.max(0, 100 - positivePct - negativePct) : 0;

  const satisfactionScore = totalReviews
    ? Math.round(((positiveCount + neutralCount * 0.5) / totalReviews) * 100)
    : 0;

  const { topComplaints, appreciatedFeatures } = buildComplaintsAndPraises(filtered);

  return {
    isSampleData: true,
    availableProducts: Array.from(new Set(SAMPLE_REVIEWS.map((r) => r.productName))),
    kpis: {
      totalReviews,
      positiveCount,
      negativeCount,
      neutralCount,
      positivePct,
      negativePct,
      neutralPct,
      satisfactionScore,
    },
    sentimentDistribution: [
      { name: 'Positive', value: positiveCount, color: '#10b981' },
      { name: 'Neutral', value: neutralCount, color: '#94a3b8' },
      { name: 'Negative', value: negativeCount, color: '#f43f5e' },
    ],
    trendsOverTime: buildTrends(filtered),
    aspectSentiment: buildAspectBreakdown(filtered),
    frequentTopics: buildTopics(filtered),
    recentActivity: [...filtered]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 5),
    topComplaints,
    appreciatedFeatures,
    aiInsights: buildBusinessInsights({
      totalReviews,
      positivePct,
      negativePct,
      topComplaints,
      appreciatedFeatures,
    }),
    analyzedProducts: buildProductSummaries(filtered),
  };
}
