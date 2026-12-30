import mongoose from 'mongoose';

const alertRuleSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    enabled: { type: Boolean, default: true },
    negativePctThreshold: { type: Number, min: 5, max: 95, default: 35 },
    spikeDeltaPct: { type: Number, min: 5, max: 80, default: 15 },
    minSampleSize: { type: Number, min: 5, max: 500, default: 10 },
    minBaselineSampleSize: { type: Number, min: 5, max: 500, default: 10 },
    minComplaintMentions: { type: Number, min: 2, max: 100, default: 3 },
    monitorWindowDays: { type: Number, min: 1, max: 90, default: 7 },
    baselineWindowDays: { type: Number, min: 7, max: 180, default: 30 },
    cooldownHours: { type: Number, min: 1, max: 168, default: 24 },
    monitoredProducts: [{ type: String, trim: true }],
    lastEvaluatedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const AlertRule = mongoose.model('AlertRule', alertRuleSchema);
