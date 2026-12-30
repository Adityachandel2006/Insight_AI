import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';

export const AUTH_COOKIE_NAME = 'insightai_access_token';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET environment variable must be set in production.');
    }
    return 'dev-insightai-jwt-secret-change-in-prod';
  }
  return secret;
}

export function getAuthCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
    maxAge: SEVEN_DAYS_MS,
  };
}

export function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
}

export function clearAuthCookie(res) {
  const { maxAge: _omit, ...clearOpts } = getAuthCookieOptions();
  res.clearCookie(AUTH_COOKIE_NAME, clearOpts);
}

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role || 'user',
    },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function extractTokenFromRequest(req) {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (cookieToken) return cookieToken;

  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

export function requireAuth(req, res, next) {
  const token = extractTokenFromRequest(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in to continue.',
    });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = {
      id: decoded.sub,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role || 'user',
    };
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired session token. Please sign in again.',
    });
  }
}

export function optionalAuth(req, _res, next) {
  const token = extractTokenFromRequest(req);
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = {
      id: decoded.sub,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role || 'user',
    };
  } catch {
    req.user = null;
  }
  return next();
}

export function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }

    try {
      // Verify live role from database so role updates apply immediately
      const user = await User.findById(req.user.id).select('role').lean();
      if (!user) {
        return res.status(401).json({ success: false, error: 'User account not found.' });
      }
      if (!allowedRoles.includes(user.role)) {
        return res.status(403).json({
          success: false,
          error: `Forbidden: requires ${allowedRoles.join(' or ')} role.`,
        });
      }
      req.user.role = user.role;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
