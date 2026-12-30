import mongoose from 'mongoose';

const aspectSentimentSchema = new mongoose.Schema(
  {
    aspect: { type: String, required: true, trim: true },
    sentiment: {
      type: String,
      enum: ['Positive', 'Neutral', 'Negative'],
      required: true,
    },
    confidence: { type: Number, min: 0, max: 1, default: 0 },
    mention: { type: String, default: '' },
  },
  { _id: false }
);

const sentimentResultSchema = new mongoose.Schema(
  {
    reviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Review',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    overallSentiment: {
      type: String,
      enum: ['Positive', 'Neutral', 'Negative', 'Mixed'],
      required: true,
    },
    confidence: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
    calibratedProbabilities: {
      positive: { type: Number, min: 0, max: 1, default: 0 },
      neutral: { type: Number, min: 0, max: 1, default: 0 },
      negative: { type: Number, min: 0, max: 1, default: 0 },
    },
    emotion: {
      primary: { type: String, default: 'Neutral' },
      scores: [
        {
          emotion: String,
          score: Number,
          _id: false,
        },
      ],
    },
    aspects: [aspectSentimentSchema],
    modelName: {
      type: String,
      required: true,
      default: 'ensemble',
      trim: true,
    },
    modelVersion: {
      type: String,
      required: true,
      default: '1.0.0',
      trim: true,
    },
    analyzedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    collection: 'sentimentresults',
  }
);

// Prevent duplicate ML processing of the same review by the same model & version
sentimentResultSchema.index(
  { reviewId: 1, modelName: 1, modelVersion: 1 },
  { unique: true }
);
sentimentResultSchema.index({ userId: 1, overallSentiment: 1, analyzedAt: -1 });
sentimentResultSchema.index({ userId: 1, analyzedAt: -1 });
sentimentResultSchema.index({ 'aspects.aspect': 1, 'aspects.sentiment': 1 });

export const SentimentResult = mongoose.model('SentimentResult', sentimentResultSchema);
