import mongoose from 'mongoose';

const sentimentAlertSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    alertType: {
      type: String,
      enum: ['threshold_exceeded', 'baseline_spike', 'recurring_complaint'],
      required: true,
    },
    severity: {
      type: String,
      enum: ['warning', 'critical'],
      default: 'warning',
    },
    productName: { type: String, trim: true, default: 'All Products' },
    aspect: { type: String, trim: true, default: null },
    title: { type: String, required: true, trim: true },
    explanation: { type: String, required: true },
    incidentKey: { type: String, required: true, index: true },
    metrics: {
      recentTotal: { type: Number, default: 0 },
      recentNegativeCount: { type: Number, default: 0 },
      recentNegativePct: { type: Number, default: 0 },
      baselineTotal: { type: Number, default: 0 },
      baselineNegativeCount: { type: Number, default: 0 },
      baselineNegativePct: { type: Number, default: 0 },
      deltaPct: { type: Number, default: 0 },
      thresholdUsed: { type: Number, default: 0 },
      minSampleRequired: { type: Number, default: 10 },
      aspectNegativeCount: { type: Number, default: 0 },
      aspectTotalMentions: { type: Number, default: 0 },
    },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
    windowStart: { type: Date, default: null },
    windowEnd: { type: Date, default: null },
  },
  { timestamps: true }
);

sentimentAlertSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
sentimentAlertSchema.index({ userId: 1, incidentKey: 1, createdAt: -1 });

export const SentimentAlert = mongoose.model('SentimentAlert', sentimentAlertSchema);
