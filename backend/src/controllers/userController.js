import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';

const PASSWORD_STRENGTH_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

function formatUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    company: user.company || '',
    role: user.role,
    preferences: user.preferences || { defaultModel: 'ensemble', emailAlerts: true },
    createdAt: user.createdAt,
  };
}

export async function getProfile(req, res, next) {
  try {
    const user = await User.findById(req.user.id).lean();
    if (!user) return next(new ApiError(404, 'User profile not found.'));

    return sendSuccess(res, {
      message: 'User profile retrieved.',
      data: formatUser(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateProfile(req, res, next) {
  try {
    const updates = {};
    if (req.body?.name !== undefined) {
      updates.name = String(req.body.name).trim();
    }
    if (req.body?.company !== undefined) {
      updates.company = String(req.body.company).trim().slice(0, 100);
    }
    if (req.body?.preferences && typeof req.body.preferences === 'object') {
      const allowedModels = ['ensemble', 'logistic_regression', 'naive_bayes', 'svm'];
      const nextPrefs = {};
      if (allowedModels.includes(req.body.preferences.defaultModel)) {
        nextPrefs['preferences.defaultModel'] = req.body.preferences.defaultModel;
      }
      if (typeof req.body.preferences.emailAlerts === 'boolean') {
        nextPrefs['preferences.emailAlerts'] = req.body.preferences.emailAlerts;
      }
      Object.assign(updates, nextPrefs);
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!user) return next(new ApiError(404, 'User account not found.'));

    return sendSuccess(res, {
      message: 'Profile updated successfully.',
      data: formatUser(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function changePassword(req, res, next) {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword) {
      return next(new ApiError(400, 'Current password is required.'));
    }
    if (!PASSWORD_STRENGTH_RE.test(newPassword)) {
      return next(
        new ApiError(
          400,
          'New password must be 8–128 characters and include at least one letter and one number.'
        )
      );
    }
    if (currentPassword === newPassword) {
      return next(new ApiError(400, 'New password must differ from your current password.'));
    }

    const user = await User.findById(req.user.id).select('+passwordHash');
    if (!user) return next(new ApiError(404, 'User account not found.'));

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      return next(new ApiError(401, 'Current password is incorrect.'));
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();

    return sendSuccess(res, {
      message: 'Password updated successfully.',
      data: { updated: true },
    });
  } catch (err) {
    return next(err);
  }
}
