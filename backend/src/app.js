import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { requireAuth } from './middleware/authMiddleware.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { sanitizeNoSql } from './middleware/sanitizeMiddleware.js';
import adminRoutes from './routes/adminRoutes.js';
import alertRoutes from './routes/alertRoutes.js';
import analysisRoutes from './routes/analysisRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import askRoutes from './routes/askRoutes.js';
import aspectRoutes from './routes/aspectRoutes.js';
import authRoutes from './routes/authRoutes.js';
import bulkRoutes from './routes/bulkRoutes.js';
import competitorRoutes from './routes/competitorRoutes.js';
import historyRoutes from './routes/historyRoutes.js';
import insightsRoutes from './routes/insightsRoutes.js';
import modelsRoutes from './routes/modelsRoutes.js';
import productRoutes from './routes/productRoutes.js';
import reportsRoutes from './routes/reportsRoutes.js';
import reviewRoutes from './routes/reviewRoutes.js';
import sentimentRoutes from './routes/sentimentRoutes.js';
import trendsRoutes from './routes/trendsRoutes.js';
import userRoutes from './routes/userRoutes.js';
import { checkMlHealth } from './services/mlClient.js';
import { ApiError } from './utils/ApiError.js';

export function createExpressApp({ disableRateLimit = false } = {}) {
  const app = express();
  const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
  const ALLOWED_ORIGINS = new Set([
    FRONTEND_URL,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || ALLOWED_ORIGINS.has(origin)) {
          return callback(null, true);
        }
        return callback(new ApiError(403, `CORS policy blocked origin: ${origin}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(sanitizeNoSql);
  if (!disableRateLimit) {
    app.use('/api', apiLimiter);
  }

  app.get('/api/health', async (_req, res) => {
    const mongoState = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    let mlStatus = 'unreachable';
    try {
      const mlHealth = await checkMlHealth();
      if (mlHealth?.status === 'ok') mlStatus = 'ok';
    } catch {
      mlStatus = 'unreachable';
    }

    res.json({
      success: true,
      status: mongoState === 'connected' ? 'ok' : 'degraded',
      service: 'insightai-backend',
      mongodb: mongoState,
      mlService: mlStatus,
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/alerts', alertRoutes);

  app.use('/api/products', productRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api/sentiment', sentimentRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/reports', reportsRoutes);

  app.use('/api/analyses', requireAuth, analysisRoutes);
  app.use('/api/ask', askRoutes);
  app.use('/api/aspects', requireAuth, aspectRoutes);
  app.use('/api/bulk', requireAuth, bulkRoutes);
  app.use('/api/competitors', requireAuth, competitorRoutes);
  app.use('/api/history', historyRoutes);
  app.use('/api/insights', requireAuth, insightsRoutes);
  app.use('/api/models', modelsRoutes);
  app.use('/api/trends', requireAuth, trendsRoutes);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}
