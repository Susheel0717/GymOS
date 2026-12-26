const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { queryOne } = require('../db');

const PLACEHOLDER_SECRETS = new Set([
  'gymos_jwt_secret_2024_x9z',
  'change_this_to_a_long_random_secret',
  'secret',
  'your_secret_here',
]);

function resolveJwtSecret() {
  const configured = (process.env.JWT_SECRET || '').trim();
  const isWeak = !configured || configured.length < 32 || PLACEHOLDER_SECRETS.has(configured);

  if (isWeak) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'FATAL: JWT_SECRET must be set to a strong random string (32+ characters) in production.'
      );
    }
    console.warn(
      '[SECURITY] ⚠ Weak or missing JWT_SECRET detected — using temporary secret for this dev run. Set a 32+ char random JWT_SECRET in .env.'
    );
    return configured || crypto.randomBytes(48).toString('hex');
  }
  return configured;
}

const JWT_SECRET = resolveJwtSecret();
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: JWT_EXPIRES_IN }
  );
}

async function authMiddleware(req, res, next) {
  const header = req.headers['authorization'];
  if (!header || typeof header !== 'string') {
    return res.status(401).json({ error: 'No token provided' });
  }

  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : header.trim();
  if (!token) return res.status(401).json({ error: 'No token provided' });

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  try {
    const user = await queryOne(
      'SELECT id, email, role, password_changed_at FROM users WHERE id = $1',
      [payload.id]
    );
    if (!user) {
      return res.status(401).json({ error: 'Account no longer exists' });
    }

    // Revoke tokens issued before the last password change / reset
    if (user.password_changed_at && payload.iat) {
      const changedAtSec = Math.floor(new Date(user.password_changed_at).getTime() / 1000);
      if (payload.iat < changedAtSec) {
        return res.status(401).json({ error: 'Session invalidated by password change. Please log in again.' });
      }
    }

    // Always use live DB role to prevent stale privilege escalation
    req.user = { id: user.id, email: user.email, role: user.role };
    next();
  } catch (err) {
    next(err);
  }
}

function adminOnly(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

module.exports = { authMiddleware, adminOnly, signToken, JWT_SECRET };
