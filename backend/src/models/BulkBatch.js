import mongoose from 'mongoose';

const failedRecordSchema = new mongoose.Schema(
  {
    rowIndex: { type: Number, required: true },
    text: { type: String, required: true },
    productName: { type: String, default: '' },
    error: { type: String, required: true },
  },
  { _id: false }
);

const invalidRecordSchema = new mongoose.Schema(
  {
    rowIndex: { type: Number, required: true },
    reason: { type: String, required: true },
    rawPreview: { type: String, default: '' },
  },
  { _id: false }
);

const bulkBatchSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    filename: { type: String, required: true },
    fileType: { type: String, enum: ['csv', 'xlsx'], required: true },
    productName: { type: String, trim: true, default: '' },
    reviewColumn: { type: String, required: true },
    productColumn: { type: String, default: '' },
    modelUsed: { type: String, default: 'ensemble' },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'partial', 'failed'],
      default: 'queued',
      index: true,
    },
    totalRows: { type: Number, default: 0 },
    validRows: { type: Number, default: 0 },
    invalidRows: { type: Number, default: 0 },
    processedRows: { type: Number, default: 0 },
    successCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    progressPct: { type: Number, default: 0 },
    sentimentDistribution: {
      Positive: { type: Number, default: 0 },
      Neutral: { type: Number, default: 0 },
      Negative: { type: Number, default: 0 },
      Mixed: { type: Number, default: 0 },
    },
    aspectStats: {
      type: Map,
      of: {
        Positive: { type: Number, default: 0 },
        Neutral: { type: Number, default: 0 },
        Negative: { type: Number, default: 0 },
      },
      default: {},
    },
    failedRecords: [failedRecordSchema],
    invalidRecords: [invalidRecordSchema],
    errorMessage: { type: String, default: null },
  },
  { timestamps: true }
);

export const BulkBatch = mongoose.model('BulkBatch', bulkBatchSchema);
