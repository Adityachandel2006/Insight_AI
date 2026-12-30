import mongoose from 'mongoose';
import { AlertRule } from '../models/AlertRule.js';
import { Analysis } from '../models/Analysis.js';
import { SentimentAlert } from '../models/SentimentAlert.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;

let schedulerTimer = null;
let initialSweepTimer = null;

function roundPct(num, denom) {
  if (!denom || denom <= 0) return 0;
  return Math.round((num / denom) * 1000) / 10;
}

export async function getOrCreateAlertRule(userId) {
  const userObjId = new mongoose.Types.ObjectId(String(userId));
  let rule = await AlertRule.findOne({ userId: userObjId });
  if (!rule) {
    rule = await AlertRule.create({ userId: userObjId });
  }
  return rule;
}

async function createAlertIfNotRepeated({ userId, candidate, cooldownHours, now }) {
  const cooldownCutoff = new Date(now.getTime() - cooldownHours * MS_PER_HOUR);
  const existing = await SentimentAlert.findOne({
    userId,
    incidentKey: candidate.incidentKey,
    $or: [{ isRead: false }, { createdAt: { $gte: cooldownCutoff } }],
  })
    .select('_id')
    .lean();

  if (existing) {
    return { created: null, deduplicated: true };
  }

  const created = await SentimentAlert.create({
    ...candidate,
    userId,
  });
  return { created, deduplicated: false };
}

export async function evaluateUserAlerts(userId, { now = new Date() } = {}) {
  const userObjId = new mongoose.Types.ObjectId(String(userId));
  const rule = await getOrCreateAlertRule(userObjId);

  if (!rule.enabled) {
    return {
      evaluated: false,
      reason: 'Monitoring is currently paused for this account.',
      rule,
      createdAlerts: [],
      deduplicatedCount: 0,
      skippedInsufficientSamples: [],
    };
  }

  const windowEnd = new Date(now);
  const recentStart = new Date(windowEnd.getTime() - rule.monitorWindowDays * MS_PER_DAY);
  const baselineStart = new Date(recentStart.getTime() - rule.baselineWindowDays * MS_PER_DAY);

  const [agg] = await Analysis.aggregate([
    {
      $match: {
        userId: userObjId,
        reviewDate: { $gte: baselineStart, $lte: windowEnd },
      },
    },
    {
      $addFields: {
        period: {
          $cond: [{ $gte: ['$reviewDate', recentStart] }, 'recent', 'baseline'],
        },
        negFlag: {
          $cond: [{ $eq: ['$overallSentiment', 'Negative'] }, 1, 0],
        },
        resolvedProduct: {
          $ifNull: ['$productName', 'Unspecified'],
        },
      },
    },
    {
      $facet: {
        globalPeriods: [
          {
            $group: {
              _id: '$period',
              total: { $sum: 1 },
              negativeCount: { $sum: '$negFlag' },
            },
          },
        ],
        productPeriods: [
          {
            $match: {
              productName: { $nin: [null, ''] },
            },
          },
          {
            $group: {
              _id: { product: '$resolvedProduct', period: '$period' },
              total: { $sum: 1 },
              negativeCount: { $sum: '$negFlag' },
            },
          },
        ],
        recentAspects: [
          { $match: { period: 'recent' } },
          { $unwind: '$aspects' },
          {
            $group: {
              _id: {
                product: {
                  $cond: [
                    { $in: ['$productName', [null, '']] },
                    'All Products',
                    '$productName',
                  ],
                },
                aspect: '$aspects.aspect',
              },
              negativeCount: {
                $sum: { $cond: [{ $eq: ['$aspects.sentiment', 'Negative'] }, 1, 0] },
              },
              positiveCount: {
                $sum: { $cond: [{ $eq: ['$aspects.sentiment', 'Positive'] }, 1, 0] },
              },
              totalMentions: { $sum: 1 },
            },
          },
        ],
      },
    },
  ]);

  const scopes = new Map();
  const ensureScope = (name) => {
    if (!scopes.has(name)) {
      scopes.set(name, {
        recentTotal: 0,
        recentNegative: 0,
        baselineTotal: 0,
        baselineNegative: 0,
      });
    }
    return scopes.get(name);
  };

  for (const row of agg?.globalPeriods || []) {
    const s = ensureScope('All Products');
    if (row._id === 'recent') {
      s.recentTotal = row.total;
      s.recentNegative = row.negativeCount;
    } else {
      s.baselineTotal = row.total;
      s.baselineNegative = row.negativeCount;
    }
  }

  for (const row of agg?.productPeriods || []) {
    const prod = row._id?.product;
    if (!prod) continue;
    if (
      Array.isArray(rule.monitoredProducts) &&
      rule.monitoredProducts.length > 0 &&
      !rule.monitoredProducts.includes(prod)
    ) {
      continue;
    }
    const s = ensureScope(prod);
    if (row._id.period === 'recent') {
      s.recentTotal = row.total;
      s.recentNegative = row.negativeCount;
    } else {
      s.baselineTotal = row.total;
      s.baselineNegative = row.negativeCount;
    }
  }

  const candidates = [];
  const skippedInsufficientSamples = [];

  for (const [scopeName, counts] of scopes.entries()) {
    if (counts.recentTotal < rule.minSampleSize) {
      if (counts.recentTotal > 0) {
        skippedInsufficientSamples.push({
          scope: scopeName,
          recentTotal: counts.recentTotal,
          minRequired: rule.minSampleSize,
          reason: `Insufficient recent sample size (n=${counts.recentTotal} < minimum n=${rule.minSampleSize}) to treat negative percentage as a reliable trend.`,
        });
      }
      continue;
    }

    const recentNegPct = roundPct(counts.recentNegative, counts.recentTotal);
    const baselineNegPct = roundPct(counts.baselineNegative, counts.baselineTotal);
    const deltaPct = Math.round((recentNegPct - baselineNegPct) * 10) / 10;

    // 1. Threshold exceeded check
    if (recentNegPct >= rule.negativePctThreshold) {
      const severity =
        recentNegPct >= rule.negativePctThreshold + 15 || recentNegPct >= 60
          ? 'critical'
          : 'warning';
      candidates.push({
        alertType: 'threshold_exceeded',
        severity,
        productName: scopeName,
        aspect: null,
        title: `High negative sentiment on ${scopeName} (${recentNegPct}%)`,
        explanation:
          `Negative reviews reached ${recentNegPct}% (${counts.recentNegative} of ${counts.recentTotal} reviews) ` +
          `over the last ${rule.monitorWindowDays} day(s), exceeding your ${rule.negativePctThreshold}% threshold ` +
          `(minimum sample size n=${rule.minSampleSize} met).`,
        incidentKey: `${String(userObjId)}|threshold_exceeded|${scopeName}|overall`,
        metrics: {
          recentTotal: counts.recentTotal,
          recentNegativeCount: counts.recentNegative,
          recentNegativePct: recentNegPct,
          baselineTotal: counts.baselineTotal,
          baselineNegativeCount: counts.baselineNegative,
          baselineNegativePct: baselineNegPct,
          deltaPct,
          thresholdUsed: rule.negativePctThreshold,
          minSampleRequired: rule.minSampleSize,
        },
        windowStart: recentStart,
        windowEnd,
      });
    }

    // 2. Historical baseline spike check (requires minimum sample sizes in BOTH periods)
    if (counts.baselineTotal < rule.minBaselineSampleSize) {
      if (recentNegPct >= 20) {
        skippedInsufficientSamples.push({
          scope: `${scopeName} (baseline comparison)`,
          baselineTotal: counts.baselineTotal,
          minRequired: rule.minBaselineSampleSize,
          reason: `Baseline comparison skipped: historical baseline has n=${counts.baselineTotal} reviews (requires n=${rule.minBaselineSampleSize}).`,
        });
      }
    } else if (deltaPct >= rule.spikeDeltaPct && recentNegPct >= 20) {
      const severity = deltaPct >= rule.spikeDeltaPct * 1.6 || recentNegPct >= 55 ? 'critical' : 'warning';
      candidates.push({
        alertType: 'baseline_spike',
        severity,
        productName: scopeName,
        aspect: null,
        title: `Sudden negative spike on ${scopeName} (+${deltaPct} pts)`,
        explanation:
          `Negative feedback jumped from the ${rule.baselineWindowDays}-day baseline of ${baselineNegPct}% ` +
          `(${counts.baselineNegative}/${counts.baselineTotal} reviews) to ${recentNegPct}% ` +
          `(${counts.recentNegative}/${counts.recentTotal} reviews) in the last ${rule.monitorWindowDays} day(s) ` +
          `(+${deltaPct} percentage points, exceeding your +${rule.spikeDeltaPct} pts spike rule).`,
        incidentKey: `${String(userObjId)}|baseline_spike|${scopeName}|overall`,
        metrics: {
          recentTotal: counts.recentTotal,
          recentNegativeCount: counts.recentNegative,
          recentNegativePct: recentNegPct,
          baselineTotal: counts.baselineTotal,
          baselineNegativeCount: counts.baselineNegative,
          baselineNegativePct: baselineNegPct,
          deltaPct,
          thresholdUsed: rule.spikeDeltaPct,
          minSampleRequired: rule.minSampleSize,
        },
        windowStart: recentStart,
        windowEnd,
      });
    }
  }

  // 3. Recurring product complaints (aspect level, strictly gated by sample size + complaint threshold)
  const globalCounts = scopes.get('All Products') || { recentTotal: 0 };
  for (const aspRow of agg?.recentAspects || []) {
    const prodName = aspRow._id?.product || 'All Products';
    const aspectName = aspRow._id?.aspect;
    if (!aspectName) continue;

    const scopeTotal =
      (scopes.get(prodName)?.recentTotal) || globalCounts.recentTotal || 0;
    const negCnt = aspRow.negativeCount || 0;
    const totMentions = aspRow.totalMentions || 0;
    const negSharePct = roundPct(negCnt, totMentions);

    if (scopeTotal < rule.minSampleSize) {
      continue;
    }

    if (negCnt >= rule.minComplaintMentions && negSharePct >= 35) {
      const severity = negCnt >= rule.minComplaintMentions * 2 || negSharePct >= 70 ? 'critical' : 'warning';
      candidates.push({
        alertType: 'recurring_complaint',
        severity,
        productName: prodName,
        aspect: aspectName,
        title: `Recurring ${aspectName} complaints on ${prodName}`,
        explanation:
          `Detected ${negCnt} negative ${aspectName} mentions out of ${totMentions} total ${aspectName} mentions ` +
          `(${negSharePct}% negative, across n=${scopeTotal} recent reviews in the last ${rule.monitorWindowDays} day(s)), ` +
          `meeting your recurring complaint minimum of ${rule.minComplaintMentions} mentions.`,
        incidentKey: `${String(userObjId)}|recurring_complaint|${prodName}|${aspectName}`,
        metrics: {
          recentTotal: scopeTotal,
          recentNegativeCount: negCnt,
          recentNegativePct: negSharePct,
          thresholdUsed: rule.minComplaintMentions,
          minSampleRequired: rule.minSampleSize,
          aspectNegativeCount: negCnt,
          aspectTotalMentions: totMentions,
        },
        windowStart: recentStart,
        windowEnd,
      });
    }
  }

  const createdAlerts = [];
  let deduplicatedCount = 0;

  for (const candidate of candidates) {
    const { created, deduplicated } = await createAlertIfNotRepeated({
      userId: userObjId,
      candidate,
      cooldownHours: rule.cooldownHours,
      now: windowEnd,
    });
    if (created) createdAlerts.push(created);
    if (deduplicated) deduplicatedCount += 1;
  }

  rule.lastEvaluatedAt = windowEnd;
  await rule.save();

  return {
    evaluated: true,
    evaluatedAt: windowEnd,
    rule,
    createdAlerts,
    deduplicatedCount,
    skippedInsufficientSamples,
  };
}

export async function runScheduledAlertSweep() {
  try {
    const activeUserIds = await Analysis.distinct('userId', { userId: { $ne: null } });
    let totalCreated = 0;
    for (const uid of activeUserIds) {
      const res = await evaluateUserAlerts(uid);
      totalCreated += res.createdAlerts.length;
    }
    if (totalCreated > 0) {
      console.log(`[AlertMonitor] Scheduled sweep triggered ${totalCreated} new sentiment alert(s).`);
    }
    return { usersScanned: activeUserIds.length, totalCreated };
  } catch (err) {
    console.error('[AlertMonitor] Scheduled sweep error:', err.message);
    return { usersScanned: 0, totalCreated: 0, error: err.message };
  }
}

export function startAlertMonitorScheduler() {
  stopAlertMonitorScheduler();
  const intervalMs = Number(process.env.ALERT_MONITOR_INTERVAL_MS || 5 * 60 * 1000);
  if (intervalMs <= 0) return;

  initialSweepTimer = setTimeout(() => {
    runScheduledAlertSweep();
  }, 8000);
  if (initialSweepTimer.unref) initialSweepTimer.unref();

  schedulerTimer = setInterval(() => {
    runScheduledAlertSweep();
  }, intervalMs);
  if (schedulerTimer.unref) schedulerTimer.unref();
}

export function stopAlertMonitorScheduler() {
  if (initialSweepTimer) {
    clearTimeout(initialSweepTimer);
    initialSweepTimer = null;
  }
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
