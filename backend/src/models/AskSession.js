import mongoose from 'mongoose';

const supportingReviewSchema = new mongoose.Schema(
  {
    analysisId: { type: String, default: '' },
    quote: { type: String, required: true },
    productName: { type: String, default: 'Unspecified' },
    sentiment: { type: String, default: 'Neutral' },
    confidenceScore: { type: Number, default: 0 },
    reviewDate: { type: Date, default: null },
    aspects: [
      {
        aspect: String,
        sentiment: String,
        _id: false,
      },
    ],
    relevanceScore: { type: Number, default: 0 },
  },
  { _id: false }
);

const askMessageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: { type: String, required: true },
    evidenceStatus: {
      type: String,
      enum: ['strong', 'limited', 'insufficient'],
      default: 'strong',
    },
    intent: { type: String, default: 'general' },
    focusedAspect: { type: String, default: null },
    evidenceCounts: {
      totalInScope: { type: Number, default: 0 },
      matchedReviews: { type: Number, default: 0 },
      positive: { type: Number, default: 0 },
      negative: { type: Number, default: 0 },
      neutral: { type: Number, default: 0 },
      mixed: { type: Number, default: 0 },
    },
    keyInsights: [{ type: String }],
    supportingReviews: [supportingReviewSchema],
    followUpSuggestions: [{ type: String }],
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const askSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: { type: String, trim: true, default: 'New Review Q&A' },
    filters: {
      productName: { type: String, default: 'all' },
      startDate: { type: String, default: '' },
      endDate: { type: String, default: '' },
    },
    messages: [askMessageSchema],
  },
  { timestamps: true }
);

askSessionSchema.index({ userId: 1, updatedAt: -1 });

export const AskSession = mongoose.model('AskSession', askSessionSchema);
