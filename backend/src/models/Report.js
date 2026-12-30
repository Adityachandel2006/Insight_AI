import mongoose from 'mongoose';

const reportSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      trim: true,
      default: 'Customer Feedback Intelligence Report',
      maxlength: 120,
    },
    reportType: {
      type: String,
      enum: ['summary', 'trends', 'aspects', 'competitors', 'full'],
      required: true,
      default: 'full',
    },
    reportData: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: {},
    },
    fileReference: {
      csvUrl: { type: String, default: '' },
      pdfUrl: { type: String, default: '' },
      format: { type: String, enum: ['pdf', 'csv', 'both', 'json'], default: 'both' },
    },
  },
  {
    timestamps: true,
    collection: 'reports',
  }
);

reportSchema.index({ userId: 1, createdAt: -1 });
reportSchema.index({ userId: 1, reportType: 1, createdAt: -1 });

export const Report = mongoose.model('Report', reportSchema);
