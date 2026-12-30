import mongoose from 'mongoose';

const competitorComparisonSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    products: [{ type: String, required: true }],
    categories: [{ type: String }],
    analysisMethod: { type: String, default: 'ensemble' },
    volumeBalanced: { type: Boolean, default: true },
    comparisonSummary: { type: String },
    snapshot: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

export const CompetitorComparison = mongoose.model(
  'CompetitorComparison',
  competitorComparisonSchema
);
