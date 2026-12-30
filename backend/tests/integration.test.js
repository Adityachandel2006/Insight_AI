import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import 'dotenv/config';
import mongoose from 'mongoose';
import { createExpressApp } from '../src/app.js';
import { connectDB } from '../src/config/db.js';
import { AUTH_COOKIE_NAME } from '../src/middleware/authMiddleware.js';
import { AlertRule } from '../src/models/AlertRule.js';
import { Analysis } from '../src/models/Analysis.js';
import { AskSession } from '../src/models/AskSession.js';
import { BulkBatch } from '../src/models/BulkBatch.js';
import { SentimentAlert } from '../src/models/SentimentAlert.js';
import { User } from '../src/models/User.js';
import { runScheduledAlertSweep } from '../src/services/alertMonitorService.js';
import { createMlClient, MlServiceError } from '../src/services/mlClient.js';
import { validateAndPartitionRows } from '../src/services/fileParserService.js';

let server;
let baseUrl;
let testUserId;
let secondUserId;
let authCookie = '';
const testEmail = `integration-${Date.now()}@insightai.test`;
const secondEmail = `integration-other-${Date.now()}@insightai.test`;

async function requestJson(path, { method = 'GET', body = null, cookie = '', headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, data };
}

describe('InsightAI Full-Stack Integration (Express + MongoDB + Flask ML)', () => {
  before(async () => {
    await connectDB();
    const app = createExpressApp({ disableRateLimit: true });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    // Verify live Flask ML service is reachable before running full-stack tests
    const mlHealth = await requestJson('/api/health');
    assert.equal(mlHealth.status, 200);
    assert.equal(mlHealth.data.mongodb, 'connected');
    assert.equal(mlHealth.data.mlService, 'ok', 'Flask ML service must be running on ML_SERVICE_URL');
  });

  after(async () => {
    const userIds = [testUserId, secondUserId].filter(Boolean);
    if (userIds.length > 0) {
      await Analysis.deleteMany({ userId: { $in: userIds } });
      await AskSession.deleteMany({ userId: { $in: userIds } });
      await BulkBatch.deleteMany({ userId: { $in: userIds } });
      await AlertRule.deleteMany({ userId: { $in: userIds } });
      await SentimentAlert.deleteMany({ userId: { $in: userIds } });
      await User.deleteMany({ _id: { $in: userIds } });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it('rejects unauthenticated access to protected analysis routes', async () => {
    const res = await requestJson('/api/analyses/single', {
      method: 'POST',
      body: { text: 'Great camera and display' },
    });
    assert.equal(res.status, 401);
  });

  it('registers user, analyzes single review via Flask ML, stores in MongoDB, and retrieves it', async () => {
    const reg = await requestJson('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Integration Tester',
        email: testEmail,
        password: 'StrongPassword123!',
      },
    });
    assert.equal(reg.status, 201);
    testUserId = reg.data.user.id || reg.data.user._id;
    const setCookie = reg.headers.get('set-cookie');
    assert.ok(setCookie && setCookie.includes(`${AUTH_COOKIE_NAME}=`), 'Expected HttpOnly auth cookie');
    authCookie = setCookie.split(';')[0];

    const reviewText = 'Camera and display look super sharp, however battery drains very fast!';
    const analyzed = await requestJson('/api/analyses/single', {
      method: 'POST',
      cookie: authCookie,
      body: {
        text: reviewText,
        productName: 'IntegrationPhone X',
        model: 'ensemble',
        saveToHistory: true,
      },
    });

    assert.equal(analyzed.status, 200);
    assert.equal(analyzed.data.overallSentiment, 'Mixed');
    assert.ok(analyzed.data.confidenceScore >= 0 && analyzed.data.confidenceScore <= 1);
    assert.ok(analyzed.data.emotions && typeof analyzed.data.emotions.primary === 'string');
    assert.ok(Array.isArray(analyzed.data.aspects) && analyzed.data.aspects.length >= 2);
    assert.equal(analyzed.data.savedToHistory, true);
    assert.equal(analyzed.data.duplicatePrevented, false);

    // Verify stored inside MongoDB and returned via GET /api/analyses
    const listRes = await requestJson('/api/analyses?limit=10', { cookie: authCookie });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.total, 1);
    assert.equal(listRes.data.items[0].productName, 'IntegrationPhone X');
    assert.equal(listRes.data.items[0].overallSentiment, 'Mixed');
  });

  it('prevents duplicate MongoDB records when identical review is analyzed repeatedly', async () => {
    const reviewText = 'Camera and display look super sharp, however battery drains very fast!';

    const repeat = await requestJson('/api/analyses/single', {
      method: 'POST',
      cookie: authCookie,
      body: {
        text: `  ${reviewText}  `,
        productName: 'IntegrationPhone X',
        model: 'ensemble',
      },
    });
    assert.equal(repeat.status, 200);
    assert.equal(repeat.data.duplicatePrevented, true);

    const repeatViaSentiment = await requestJson('/api/sentiment/analyze', {
      method: 'POST',
      cookie: authCookie,
      body: {
        text: reviewText,
        productName: 'IntegrationPhone X',
        model: 'ensemble',
      },
    });
    assert.equal(repeatViaSentiment.status, 200);
    assert.equal(repeatViaSentiment.data.data.duplicatePrevented, true);

    const count = await Analysis.countDocuments({ userId: testUserId });
    assert.equal(count, 1, 'Duplicate submissions must not create duplicate DB rows');
  });

  it('validates input and returns 400 for empty or short review text', async () => {
    const emptyRes = await requestJson('/api/analyses/single', {
      method: 'POST',
      cookie: authCookie,
      body: { text: '   ' },
    });
    assert.equal(emptyRes.status, 400);
  });

  it('processes bulk CSV upload in batches via Flask ML and deduplicates intra-file rows', async () => {
    // Direct partition dedup check
    const partitioned = validateAndPartitionRows(
      [
        { review: 'Awesome performance and smooth UI!', product: 'BulkApp' },
        { review: 'Awesome performance and smooth UI!', product: 'BulkApp' },
        { review: 'Delivery arrived late with broken packaging.', product: 'BulkApp' },
      ],
      'review',
      'product'
    );
    assert.equal(partitioned.validRecords.length, 2);
    assert.equal(partitioned.invalidRecords.length, 1);

    // Live CSV multipart upload through Express -> BulkJobService -> Flask /predict/batch -> MongoDB
    const csvContent = [
      'review,product',
      '"Awesome performance and super smooth dashboard!",BulkPhone',
      '"Awesome performance and super smooth dashboard!",BulkPhone',
      '"Customer service never replied and price is overpriced.",BulkPhone',
      '"Display brightness is crisp and sharp.",BulkPhone',
    ].join('\n');

    const form = new FormData();
    form.append('file', new Blob([csvContent], { type: 'text/csv' }), 'integration_reviews.csv');
    form.append('reviewColumn', 'review');
    form.append('productColumn', 'product');
    form.append('model', 'ensemble');

    const uploadRes = await fetch(`${baseUrl}/api/bulk/process`, {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: form,
    });
    const uploadJson = await uploadRes.json();
    assert.equal(uploadRes.status, 202);
    assert.equal(uploadJson.validRows, 3);
    assert.equal(uploadJson.invalidRows, 1);

    // Poll until background bulk job completes
    let batchDetails = null;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      await new Promise((r) => setTimeout(r, 250));
      const poll = await requestJson(`/api/bulk/${uploadJson.batchId}`, { cookie: authCookie });
      if (['completed', 'partial', 'failed'].includes(poll.data?.batch?.status)) {
        batchDetails = poll.data;
        break;
      }
    }

    assert.ok(batchDetails, 'Bulk job should complete within polling window');
    assert.equal(batchDetails.batch.status, 'completed');
    assert.equal(batchDetails.batch.successCount, 3);
    assert.equal(batchDetails.batch.failedCount, 0);
  });

  it('handles ML service downtime (503), timeouts (504), invalid responses (502), and secret mismatch (502)', async () => {
    // 1. Unreachable / downtime (port with no listener)
    const downClient = createMlClient({
      baseURL: 'http://127.0.0.1:59998',
      secret: 'test',
      predictTimeoutMs: 1000,
    });
    await assert.rejects(
      () => downClient.analyzeSingleText({ text: 'Hello review' }),
      (err) => err instanceof MlServiceError && err.statusCode === 503 && err.code === 'ML_SERVICE_UNAVAILABLE'
    );

    // 2. Slow server -> timeout (504)
    const slowServer = http.createServer((_req, res) => {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{}');
      }, 400);
    });
    await new Promise((resolve) => slowServer.listen(0, '127.0.0.1', resolve));
    const slowPort = slowServer.address().port;
    const timeoutClient = createMlClient({
      baseURL: `http://127.0.0.1:${slowPort}`,
      secret: 'test',
      predictTimeoutMs: 80,
    });
    await assert.rejects(
      () => timeoutClient.analyzeSingleText({ text: 'Timeout test review' }),
      (err) => err instanceof MlServiceError && err.statusCode === 504 && err.code === 'ML_SERVICE_TIMEOUT'
    );
    await new Promise((resolve) => slowServer.close(resolve));

    // 3. Corrupted/invalid ML response schema -> 502 ML_INVALID_RESPONSE
    const badJsonServer = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ overallSentiment: 'InvalidLabel', confidenceScore: 99 }));
    });
    await new Promise((resolve) => badJsonServer.listen(0, '127.0.0.1', resolve));
    const badPort = badJsonServer.address().port;
    const invalidClient = createMlClient({
      baseURL: `http://127.0.0.1:${badPort}`,
      secret: 'test',
    });
    await assert.rejects(
      () => invalidClient.analyzeSingleText({ text: 'Schema test review' }),
      (err) => err instanceof MlServiceError && err.statusCode === 502 && err.code === 'ML_INVALID_RESPONSE'
    );
    await new Promise((resolve) => badJsonServer.close(resolve));

    // 4. Wrong internal secret rejected by live Flask service
    const badSecretClient = createMlClient({
      baseURL: process.env.ML_SERVICE_URL || 'http://127.0.0.1:5001',
      secret: 'wrong-secret-key',
    });
    await assert.rejects(
      () => badSecretClient.analyzeSingleText({ text: 'Secret check review' }),
      (err) => err instanceof MlServiceError && err.statusCode === 502 && err.code === 'ML_AUTH_MISMATCH'
    );
  });

  it('answers Ask Your Reviews questions with exact DB counts, follow-ups, insufficient evidence, and user isolation', async () => {
    // Ask question scoped to first user's stored reviews (1 IntegrationPhone X + 3 BulkPhone = 4 reviews)
    const q1 = await requestJson('/api/ask', {
      method: 'POST',
      cookie: authCookie,
      body: {
        question: 'What are the most common customer complaints?',
        filters: { productName: 'all' },
      },
    });
    assert.equal(q1.status, 200);
    const sid = q1.data.data.sessionId;
    assert.ok(sid);
    assert.equal(q1.data.data.reply.evidenceCounts.totalInScope, 4);
    assert.ok(q1.data.data.reply.supportingReviews.length >= 1);

    // Follow-up in same session context
    const q2 = await requestJson('/api/ask', {
      method: 'POST',
      cookie: authCookie,
      body: {
        question: 'What improvements should we prioritize for that?',
        sessionId: sid,
      },
    });
    assert.equal(q2.status, 200);
    assert.equal(q2.data.data.messages.length, 4);

    // Filter matching zero reviews -> insufficient evidence
    const qEmpty = await requestJson('/api/ask', {
      method: 'POST',
      cookie: authCookie,
      body: {
        question: 'Why are customers unhappy?',
        filters: { productName: 'NonExistentProductXYZ' },
      },
    });
    assert.equal(qEmpty.status, 200);
    assert.equal(qEmpty.data.data.reply.evidenceStatus, 'insufficient');
    assert.equal(qEmpty.data.data.reply.evidenceCounts.totalInScope, 0);

    // Second user registers with 0 reviews -> must NEVER see first user's reviews or sessions
    const reg2 = await requestJson('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Other Isolated User',
        email: secondEmail,
        password: 'StrongPassword123!',
      },
    });
    assert.equal(reg2.status, 201);
    secondUserId = reg2.data.user.id || reg2.data.user._id;
    const cookie2 = reg2.headers.get('set-cookie').split(';')[0];

    const scope2 = await requestJson('/api/ask/scope-options', { cookie: cookie2 });
    assert.equal(scope2.status, 200);
    assert.equal(scope2.data.data.totalReviews, 0);

    const stolenSession = await requestJson(`/api/ask/sessions/${sid}`, { cookie: cookie2 });
    assert.equal(stolenSession.status, 404);
  });

  it('monitors negative thresholds, baseline spikes, recurring complaints, sample-size guards, deduplication, and read state', async () => {
    // Configure strict rule with minSampleSize=8
    const ruleUpdate = await requestJson('/api/alerts/rules', {
      method: 'PUT',
      cookie: authCookie,
      body: {
        enabled: true,
        negativePctThreshold: 40,
        spikeDeltaPct: 20,
        minSampleSize: 8,
        minBaselineSampleSize: 8,
        minComplaintMentions: 3,
        monitorWindowDays: 7,
        baselineWindowDays: 30,
        cooldownHours: 24,
      },
    });
    assert.equal(ruleUpdate.status, 200);
    assert.equal(ruleUpdate.data.data.minSampleSize, 8);

    // 1. User currently only has 4 reviews (< minSampleSize=8): must NOT fire unreliable alerts
    const smallEval = await requestJson('/api/alerts/evaluate', {
      method: 'POST',
      cookie: authCookie,
    });
    assert.equal(smallEval.status, 200);
    assert.equal(smallEval.data.data.createdAlerts.length, 0);
    assert.ok(smallEval.data.data.skippedInsufficientSamples.length >= 1);

    // 2. Insert 10 baseline reviews (15 days ago: 1 Neg, 9 Pos -> 10% baseline) + 10 recent AlertPhone reviews (today: 7 Neg Battery, 3 Pos -> 70%)
    const now = Date.now();
    const baselineDate = new Date(now - 15 * 24 * 60 * 60 * 1000);
    const recentDate = new Date(now - 2 * 60 * 60 * 1000);
    const docs = [];
    for (let i = 0; i < 10; i += 1) {
      const isNeg = i === 0;
      docs.push({
        userId: testUserId,
        productName: 'AlertPhone',
        originalText: `Baseline sample review ${i}`,
        overallSentiment: isNeg ? 'Negative' : 'Positive',
        confidenceScore: 0.88,
        calibratedProbabilities: { positive: isNeg ? 0.1 : 0.85, neutral: 0.05, negative: isNeg ? 0.85 : 0.1 },
        aspects: [],
        reviewDate: baselineDate,
      });
    }
    for (let i = 0; i < 10; i += 1) {
      const isNeg = i < 7;
      docs.push({
        userId: testUserId,
        productName: 'AlertPhone',
        originalText: `Recent sample review ${i}`,
        overallSentiment: isNeg ? 'Negative' : 'Positive',
        confidenceScore: 0.9,
        calibratedProbabilities: { positive: isNeg ? 0.1 : 0.85, neutral: 0.05, negative: isNeg ? 0.85 : 0.1 },
        aspects: isNeg ? [{ aspect: 'Battery', sentiment: 'Negative', confidence: 0.9, mention: 'battery issue' }] : [],
        reviewDate: recentDate,
      });
    }
    await Analysis.insertMany(docs);

    const triggered = await requestJson('/api/alerts/evaluate', {
      method: 'POST',
      cookie: authCookie,
    });
    assert.equal(triggered.status, 200);
    const created = triggered.data.data.createdAlerts;
    assert.ok(created.length >= 3, 'Expected threshold, baseline spike, and recurring complaint alerts');
    const types = new Set(created.map((a) => a.alertType));
    assert.ok(types.has('threshold_exceeded'));
    assert.ok(types.has('baseline_spike'));
    assert.ok(types.has('recurring_complaint'));
    assert.ok(created[0].explanation.length > 20);

    // 3. Re-evaluating immediately must deduplicate same incidents (0 new alerts created)
    const repeatEval = await requestJson('/api/alerts/evaluate', {
      method: 'POST',
      cookie: authCookie,
    });
    assert.equal(repeatEval.status, 200);
    assert.equal(repeatEval.data.data.createdAlerts.length, 0);
    assert.ok(repeatEval.data.data.deduplicatedCount >= 3);

    // 4. Notification center list + mark single read + mark all read + cooldown still blocks duplicate
    const list1 = await requestJson('/api/alerts?limit=20', { cookie: authCookie });
    assert.equal(list1.status, 200);
    assert.ok(list1.data.data.unreadCount >= 3);

    const firstId = list1.data.data.alerts[0]._id;
    const markOne = await requestJson(`/api/alerts/${firstId}/read`, {
      method: 'PATCH',
      cookie: authCookie,
    });
    assert.equal(markOne.status, 200);
    assert.equal(markOne.data.data.isRead, true);

    const markAll = await requestJson('/api/alerts/read-all', {
      method: 'PATCH',
      cookie: authCookie,
    });
    assert.equal(markAll.status, 200);

    const listAfterRead = await requestJson('/api/alerts', { cookie: authCookie });
    assert.equal(listAfterRead.data.data.unreadCount, 0);

    // Scheduled sweep runs cleanly and still respects cooldown deduplication
    const sweepRes = await runScheduledAlertSweep();
    assert.ok(sweepRes.usersScanned >= 1);
  });

  it('serves real ML model performance benchmarks including Vivekn NB, NB, LR, and SVM', async () => {
    const unauth = await requestJson('/api/models/performance');
    assert.equal(unauth.status, 401);

    const perf = await requestJson('/api/models/performance', { cookie: authCookie });
    assert.equal(perf.status, 200);
    const body = perf.data.data;
    assert.ok(body.selectedModel);
    const testEval = body.evaluation?.test_evaluation || {};
    for (const modelKey of ['vivekn_nb', 'naive_bayes', 'logistic_regression', 'svm']) {
      assert.ok(testEval[modelKey], `Expected test evaluation metrics for ${modelKey}`);
      assert.ok(Array.isArray(testEval[modelKey].confusion_matrix?.matrix));
      assert.equal(testEval[modelKey].confusion_matrix.matrix.length, 3);
    }
  });
});
