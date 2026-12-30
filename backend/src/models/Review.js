import crypto from 'crypto';
import mongoose from 'mongoose';

export function computeReviewHash(text = '') {
  const normalized = String(text).trim().toLowerCase().replace(/\s+/g, ' ');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

const reviewSchema = new mongoose.Schema(
  {
    reviewText: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 5000,
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AnalysisJob',
      default: null,
      index: true,
    },
    source: {
      type: String,
      enum: ['manual', 'csv', 'xlsx', 'api'],
      default: 'manual',
    },
    reviewDate: {
      type: Date,
      default: Date.now,
    },
    contentHash: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'reviews',
  }
);

reviewSchema.pre('validate', function assignContentHash(next) {
  if (this.reviewText && (!this.contentHash || this.isModified('reviewText'))) {
    this.contentHash = computeReviewHash(this.reviewText);
  }
  next();
});

// Prevent duplicate ingestion of the same review text for the same user & product
reviewSchema.index({ userId: 1, productId: 1, contentHash: 1 }, { unique: true });
reviewSchema.index({ userId: 1, reviewDate: -1 });
reviewSchema.index({ productId: 1, reviewDate: -1 });
reviewSchema.index({ userId: 1, source: 1, createdAt: -1 });
reviewSchema.index({ reviewText: 'text' });

export const Review = mongoose.model('Review', reviewSchema);
