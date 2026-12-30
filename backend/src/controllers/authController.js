import bcrypt from 'bcryptjs';
import {
  clearAuthCookie,
  setAuthCookie,
  signAuthToken,
} from '../middleware/authMiddleware.js';
import { User } from '../models/User.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_STRENGTH_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

function sanitizeUserResponse(user) {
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

export async function register(req, res, next) {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const company = String(req.body?.company || '').trim().slice(0, 100);

    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ success: false, error: 'Name must be between 2 and 80 characters.' });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ success: false, error: 'Please provide a valid email address.' });
    }
    if (!PASSWORD_STRENGTH_RE.test(password)) {
      return res.status(400).json({
        success: false,
        error: 'Password must be 8–128 characters and include at least one letter and one number.',
      });
    }

    const existing = await User.findOne({ email }).lean();
    if (existing) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    // Never accept role from public signup payload — always default to 'user'
    const user = await User.create({ name, email, passwordHash, company, role: 'user' });
    const token = signAuthToken(user);
    setAuthCookie(res, token);

    return res.status(201).json({
      success: true,
      token,
      user: sanitizeUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!EMAIL_RE.test(email) || !password) {
      return res.status(400).json({ success: false, error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    const token = signAuthToken(user);
    setAuthCookie(res, token);

    return res.json({
      success: true,
      token,
      user: sanitizeUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function logout(_req, res) {
  clearAuthCookie(res);
  return res.json({
    success: true,
    message: 'Logged out successfully.',
  });
}

export async function getMe(req, res, next) {
  try {
    const user = await User.findById(req.user.id).lean();
    if (!user) {
      return res.status(404).json({ success: false, error: 'User account not found.' });
    }
    return res.json({
      success: true,
      user: sanitizeUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
}
