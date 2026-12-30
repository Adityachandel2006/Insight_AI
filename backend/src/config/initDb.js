import 'dotenv/config';
import mongoose from 'mongoose';
import { AnalysisJob } from '../models/AnalysisJob.js';
import { Product } from '../models/Product.js';
import { Report } from '../models/Report.js';
import { Review } from '../models/Review.js';
import { SentimentResult } from '../models/SentimentResult.js';
import { User } from '../models/User.js';
import { connectDB } from './db.js';

const CANONICAL_MODELS = [
  User,
  Product,
  Review,
  SentimentResult,
  AnalysisJob,
  Report,
];

export async function initializeDatabase() {
  await connectDB();

  const summary = [];
  for (const Model of CANONICAL_MODELS) {
    await Model.createCollection().catch(() => {});
    await Model.syncIndexes();
    const indexes = await Model.collection.indexes();
    summary.push({
      collection: Model.collection.collectionName,
      indexCount: indexes.length,
      indexes: indexes.map((ix) => ix.name),
    });
  }

  return summary;
}

if (process.argv[1] && process.argv[1].endsWith('initDb.js')) {
  initializeDatabase()
    .then((summary) => {
      console.log('[DB Init] Synchronized all 6 canonical collections and indexes:');
      console.table(
        summary.map((s) => ({
          Collection: s.collection,
          Indexes: s.indexCount,
          Names: s.indexes.join(', '),
        }))
      );
      return mongoose.disconnect();
    })
    .then(() => {
      console.log('[DB Init] Complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[DB Init Error]', err);
      process.exit(1);
    });
}
