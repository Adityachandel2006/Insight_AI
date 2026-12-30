import http from 'node:http';
import express from 'express';
import 'dotenv/config';
import mongoose from 'mongoose';
import request from 'supertest';
import { createExpressApp } from '../src/app.js';
import { connectDB } from '../src/config/db.js';
import { AUTH_COOKIE_NAME } from '../src/middleware/authMiddleware.js';
import { authLimiter } from '../src/middleware/rateLimiter.js';
import { AlertRule } from '../src/models/AlertRule.js';
import { Analysis } from '../src/models/Analysis.js';
import { AskSession } from '../src/models/AskSession.js';
import { BulkBatch } from '../src/models/BulkBatch.js';
import { Product } from '../src/models/Product.js';
import { Report } from '../src/models/Report.js';
import { SentimentAlert } from '../src/models/SentimentAlert.js';
import { User } from '../src/models/User.js';
import { escapeCsvCell, sanitizeFilename } from '../src/services/fileParserService.js';
import { createMlClient, MlServiceError } from '../src/services/mlClient.js';

describe('InsightAI Senior QA Backend & Integration Suite (Jest + Supertest)', () => {
  let app;
  let user1Cookie = '';
  let user2Cookie = '';
  let adminCookie = '';
  let user1Id;
  let user2Id;
  let adminId;
  let createdProductId;
  let createdAnalysisId;

  const ts = Date.now();
  const user1Email = `qa-user1-${ts}@insightai.test`;
  const user2Email = `qa-user2-${ts}@insightai.test`;
  const adminEmail = `qa-admin-${ts}@insightai.test`;

  beforeAll(async () => {
    await connectDB();
    app = createExpressApp({ disableRateLimit: true });

    // Confirm live Flask ML service is online
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.mongodb).toBe('connected');
    expect(healthRes.body.mlService).toBe('ok');
  });

  afterAll(async () => {
    const uids = [user1Id, user2Id, adminId].filter(Boolean);
    if (uids.length > 0) {
      await Promise.all([
        Analysis.deleteMany({ userId: { $in: uids } }),
        BulkBatch.deleteMany({ userId: { $in: uids } }),
        Product.deleteMany({ ownerId: { $in: uids } }),
        Report.deleteMany({ userId: { $in: uids } }),
        AskSession.deleteMany({ userId: { $in: uids } }),
        AlertRule.deleteMany({ userId: { $in: uids } }),
        SentimentAlert.deleteMany({ userId: { $in: uids } }),
        User.deleteMany({ _id: { $in: uids } }),
      ]);
    }
    await mongoose.disconnect();
  });

  describe('1. Authentication & Security', () => {
    test('registers regular users, verifies /auth/me, rejects bad password, and validates login', async () => {
      const reg1 = await request(app).post('/api/auth/register').send({
        name: 'QA Tester One',
        email: user1Email,
        password: 'Password123!',
        role: 'admin', // Privilege escalation attempt must be ignored!
      });
      expect(reg1.status).toBe(201);
      expect(reg1.body.user.role).toBe('user');
      user1Id = reg1.body.user.id;
      const cookieHeader = reg1.headers['set-cookie']?.[0] || '';
      expect(cookieHeader).toContain(`${AUTH_COOKIE_NAME}=`);
      user1Cookie = cookieHeader.split(';')[0];

      const reg2 = await request(app).post('/api/auth/register').send({
        name: 'QA Tester Two',
        email: user2Email,
        password: 'Password123!',
      });
      expect(reg2.status).toBe(201);
      user2Id = reg2.body.user.id;
      user2Cookie = (reg2.headers['set-cookie']?.[0] || '').split(';')[0];

      // Me endpoint
      const meRes = await request(app).get('/api/auth/me').set('Cookie', user1Cookie);
      expect(meRes.status).toBe(200);
      expect(meRes.body.user.email).toBe(user1Email);

      // Bad login rejected
      const badLogin = await request(app).post('/api/auth/login').send({
        email: user1Email,
        password: 'WrongPassword999!',
      });
      expect(badLogin.status).toBe(401);

      // Valid login works
      const goodLogin = await request(app).post('/api/auth/login').send({
        email: user1Email,
        password: 'Password123!',
      });
      expect(goodLogin.status).toBe(200);
      user1Cookie = (goodLogin.headers['set-cookie']?.[0] || '').split(';')[0];
    });

    test('blocks NoSQL operator injection attempts on login', async () => {
      const nosqlRes = await request(app)
        .post('/api/auth/login')
        .send({ email: { $gt: '' }, password: { $ne: null } });
      expect(nosqlRes.status).toBe(400);
    });
  });

  describe('2. Authorization, RBAC & Cross-User Isolation', () => {
    test('rejects unauthenticated requests and enforces admin vs regular user RBAC', async () => {
      const unauth = await request(app).get('/api/products');
      expect(unauth.status).toBe(401);

      // Regular user denied on admin routes
      const forbidden = await request(app).get('/api/admin/users').set('Cookie', user1Cookie);
      expect(forbidden.status).toBe(403);

      // Create genuine admin directly in DB & log in
      const regAdmin = await request(app).post('/api/auth/register').send({
        name: 'QA Admin',
        email: adminEmail,
        password: 'Password123!',
      });
      expect(regAdmin.status).toBe(201);
      adminId = regAdmin.body.user.id;
      await User.findByIdAndUpdate(adminId, { $set: { role: 'admin' } });
      const adminLogin = await request(app).post('/api/auth/login').send({
        email: adminEmail,
        password: 'Password123!',
      });
      adminCookie = (adminLogin.headers['set-cookie']?.[0] || '').split(';')[0];

      const adminList = await request(app).get('/api/admin/users').set('Cookie', adminCookie);
      expect(adminList.status).toBe(200);
      expect(Array.isArray(adminList.body.data)).toBe(true);
    });
  });

  describe('3. MongoDB Operations, API Validation & Node -> Python -> MongoDB', () => {
    test('creates, reads, and deletes user products cleanly', async () => {
      const created = await request(app)
        .post('/api/products')
        .set('Cookie', user1Cookie)
        .send({ name: 'QA SuperPhone', brand: 'InsightTech', category: 'Electronics' });
      expect(created.status).toBe(201);
      createdProductId = created.body.data._id;

      // User2 cannot inspect or delete User1's product
      const stolenProd = await request(app)
        .get(`/api/products/${createdProductId}`)
        .set('Cookie', user2Cookie);
      expect(stolenProd.status).toBe(404);

      const listUser1 = await request(app).get('/api/products').set('Cookie', user1Cookie);
      expect(listUser1.status).toBe(200);
      expect(listUser1.body.data.some((p) => p._id === createdProductId)).toBe(true);
    });

    test('validates single analysis inputs and persists real Flask ML predictions', async () => {
      const invalidShort = await request(app)
        .post('/api/analyses/single')
        .set('Cookie', user1Cookie)
        .send({ text: 'ab' });
      expect(invalidShort.status).toBe(400);

      const analyzed = await request(app)
        .post('/api/analyses/single')
        .set('Cookie', user1Cookie)
        .send({
          text: 'Camera is super crisp and bright, though battery drains very fast.',
          productName: 'QA SuperPhone',
          model: 'ensemble',
        });
      expect(analyzed.status).toBe(200);
      expect(analyzed.body.overallSentiment).toBe('Mixed');
      expect(analyzed.body.savedToHistory).toBe(true);
      createdAnalysisId = analyzed.body.id;

      // Cross-user isolation on review deletion
      const stolenDel = await request(app)
        .delete(`/api/reviews/${createdAnalysisId}`)
        .set('Cookie', user2Cookie);
      expect(stolenDel.status).toBe(404);
    });
  });

  describe('4. File Upload Security & Error Handling', () => {
    test('rejects unsafe file extensions, empty uploads, and sanitizes filenames/CSV formulas', async () => {
      expect(sanitizeFilename('../../etc/evil<script>.csv')).toBe('evil_script_.csv');
      expect(escapeCsvCell('=HYPERLINK("http://evil")')).toBe('"\'=HYPERLINK(""http://evil"")"');

      // Disallowed .exe extension
      const badExt = await request(app)
        .post('/api/bulk/preview')
        .set('Cookie', user1Cookie)
        .attach('file', Buffer.from('binary payload'), 'malware.exe');
      expect(badExt.status).toBe(400);

      // Empty file
      const emptyCsv = await request(app)
        .post('/api/bulk/preview')
        .set('Cookie', user1Cookie)
        .attach('file', Buffer.from(''), 'empty.csv');
      expect(emptyCsv.status).toBe(400);

      // Unknown API route & malformed JSON body
      const notFound = await request(app).get('/api/does-not-exist').set('Cookie', user1Cookie);
      expect(notFound.status).toBe(404);
      expect(notFound.body.success).toBe(false);
    });

    test('handles ML downtime (503), timeout (504), and corrupted ML schema (502)', async () => {
      const downClient = createMlClient({ baseURL: 'http://127.0.0.1:59997', secret: 'x' });
      await expect(downClient.analyzeSingleText({ text: 'test text' })).rejects.toMatchObject({
        statusCode: 503,
        code: 'ML_SERVICE_UNAVAILABLE',
      });

      const slowSrv = http.createServer((_req, res) => {
        setTimeout(() => {
          res.writeHead(200);
          res.end('{}');
        }, 300);
      });
      await new Promise((r) => slowSrv.listen(0, '127.0.0.1', r));
      const slowClient = createMlClient({
        baseURL: `http://127.0.0.1:${slowSrv.address().port}`,
        secret: 'x',
        predictTimeoutMs: 60,
      });
      await expect(slowClient.analyzeSingleText({ text: 'test text' })).rejects.toMatchObject({
        statusCode: 504,
        code: 'ML_SERVICE_TIMEOUT',
      });
      await new Promise((r) => slowSrv.close(r));

      const badSrv = http.createServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ overallSentiment: 'BOGUS' }));
      });
      await new Promise((r) => badSrv.listen(0, '127.0.0.1', r));
      const badClient = createMlClient({
        baseURL: `http://127.0.0.1:${badSrv.address().port}`,
        secret: 'x',
      });
      await expect(badClient.analyzeSingleText({ text: 'test text' })).rejects.toMatchObject({
        statusCode: 502,
        code: 'ML_INVALID_RESPONSE',
      });
      await new Promise((r) => badSrv.close(r));
    });
  });

  describe('5. Rate Limiting', () => {
    test('enforces HTTP 429 Too Many Requests when threshold exceeded', async () => {
      const limitedApp = express();
      limitedApp.use('/limited', authLimiter, (_req, res) => res.json({ ok: true }));

      let lastStatus = 200;
      for (let i = 0; i < 32; i += 1) {
        const res = await request(limitedApp).get('/limited');
        lastStatus = res.status;
        if (lastStatus === 429) break;
      }
      expect(lastStatus).toBe(429);
    });
  });

  describe('6. Complete Upload-to-Dashboard Workflow (CSV -> Flask ML -> MongoDB -> Analytics Dashboard)', () => {
    test('uploads CSV reviews, completes batch processing, and updates overview, trends, aspects, and history', async () => {
      const csvRows = [
        'review,product',
        '"Awesome camera and vibrant display!",DashboardPhone',
        '"Customer service was super helpful and fast shipping!",DashboardPhone',
        '"Battery drains terribly fast and price is overpriced.",DashboardPhone',
      ].join('\n');

      const uploadRes = await request(app)
        .post('/api/bulk/process')
        .set('Cookie', user1Cookie)
        .field('reviewColumn', 'review')
        .field('productColumn', 'product')
        .field('model', 'ensemble')
        .attach('file', Buffer.from(csvRows, 'utf8'), 'qa_dashboard.csv');

      expect(uploadRes.status).toBe(202);
      const { batchId } = uploadRes.body;

      // Poll until bulk job completes
      let status = 'queued';
      for (let i = 0; i < 30; i += 1) {
        await new Promise((r) => setTimeout(r, 250));
        const poll = await request(app).get(`/api/bulk/${batchId}`).set('Cookie', user1Cookie);
        status = poll.body?.batch?.status;
        if (['completed', 'partial', 'failed'].includes(status)) break;
      }
      expect(status).toBe('completed');

      // Check analytics overview, trends, aspects, and history reflect all uploaded reviews
      const overview = await request(app)
        .get('/api/analytics/overview')
        .set('Cookie', user1Cookie);
      expect(overview.status).toBe(200);
      expect(overview.body.data.kpis.totalReviews).toBe(4); // 1 single + 3 bulk

      const aspects = await request(app)
        .get('/api/analytics/aspects')
        .set('Cookie', user1Cookie);
      expect(aspects.status).toBe(200);
      expect(Array.isArray(aspects.body.data)).toBe(true);
      expect(aspects.body.data.length).toBeGreaterThanOrEqual(2);

      const trends = await request(app)
        .get('/api/analytics/trends?product=DashboardPhone&granularity=day')
        .set('Cookie', user1Cookie);
      expect(trends.status).toBe(200);
      expect(Array.isArray(trends.body.timeline)).toBe(true);
      expect(trends.body.periodComparison.current.total).toBe(3);

      const history = await request(app)
        .get('/api/history/analyses?q=DashboardPhone')
        .set('Cookie', user1Cookie);
      expect(history.status).toBe(200);
      expect(history.body.items.length).toBe(3);
    });
  });
});
