import mongoose from 'mongoose';

const aspectSchema = new mongoose.Schema(
  {
    aspect: { type: String, required: true },
    sentiment: {
      type: String,
      enum: ['Positive', 'Neutral', 'Negative'],
      required: true,
    },
    confidence: { type: Number, min: 0, max: 1 },
    mention: { type: String },
  },
  { _id: false }
);

const analysisSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BulkBatch',
      default: null,
      index: true,
    },
    rowIndex: { type: Number, default: null },
    productName: { type: String, trim: true, default: null, index: true },
    source: {
      type: String,
      enum: ['manual', 'csv', 'xlsx'],
      default: 'manual',
    },
    originalText: { type: String, required: true },
    dedupHash: { type: String, default: null, index: true },
    modelUsed: { type: String, default: 'ensemble' },
    overallSentiment: {
      type: String,
      enum: ['Positive', 'Neutral', 'Negative', 'Mixed'],
      required: true,
      index: true,
    },
    confidenceScore: { type: Number, min: 0, max: 1, required: true },
    calibratedProbabilities: {
      positive: { type: Number, default: 0 },
      neutral: { type: Number, default: 0 },
      negative: { type: Number, default: 0 },
    },
    aspects: [aspectSchema],
    emotions: {
      primary: { type: String },
      scores: [
        {
          emotion: String,
          score: Number,
          _id: false,
        },
      ],
    },
    indicators: {
      positive: [String],
      negative: [String],
      negations: [String],
    },
    importantPhrases: [
      {
        phrase: String,
        polarity: String,
        weight: Number,
        _id: false,
      },
    ],
    urgency: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'low',
    },
    explanation: { type: String },
    reviewDate: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

analysisSchema.index({ createdAt: -1 });
analysisSchema.index({ userId: 1, dedupHash: 1 });

export const Analysis = mongoose.model('Analysis', analysisSchema);
