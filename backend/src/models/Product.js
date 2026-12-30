import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    brand: {
      type: String,
      trim: true,
      default: '',
      maxlength: 80,
    },
    category: {
      type: String,
      trim: true,
      default: 'General',
      maxlength: 60,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    isCompetitor: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    collection: 'products',
  }
);

// Prevent duplicate product names within the same user's workspace
productSchema.index({ ownerId: 1, name: 1 }, { unique: true });
productSchema.index({ ownerId: 1, category: 1 });
productSchema.index({ ownerId: 1, createdAt: -1 });

export const Product = mongoose.model('Product', productSchema);
