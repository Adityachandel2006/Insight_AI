import mongoose from 'mongoose';

const analysisJobSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    fileHash: {
      type: String,
      default: null,
    },
    totalReviews: {
      type: Number,
      default: 0,
      min: 0,
    },
    processedReviews: {
      type: Number,
      default: 0,
      min: 0,
    },
    failedReviews: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'partial', 'failed'],
      default: 'queued',
    },
    errorMessage: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'analysisjobs',
  }
);

analysisJobSchema.index({ userId: 1, createdAt: -1 });
analysisJobSchema.index({ userId: 1, status: 1 });
// Prevent duplicate concurrent/completed processing of identical uploaded file hashes per user
analysisJobSchema.index(
  { userId: 1, fileHash: 1 },
  {
    unique: true,
    partialFilterExpression: {
      fileHash: { $type: 'string' },
      status: { $in: ['queued', 'processing', 'completed'] },
    },
  }
);

export const AnalysisJob = mongoose.model('AnalysisJob', analysisJobSchema);
