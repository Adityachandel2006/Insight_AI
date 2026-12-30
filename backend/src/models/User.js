import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    company: {
      type: String,
      trim: true,
      default: '',
      maxlength: 100,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    preferences: {
      defaultModel: {
        type: String,
        enum: ['ensemble', 'logistic_regression', 'naive_bayes', 'svm'],
        default: 'ensemble',
      },
      emailAlerts: {
        type: Boolean,
        default: true,
      },
    },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

userSchema.index({ role: 1, createdAt: -1 });

export const User = mongoose.model('User', userSchema);
