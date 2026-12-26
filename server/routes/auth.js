const crypto = require('crypto');
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { pool, queryOne } = require('../db');
const { signToken, authMiddleware } = require('../middleware/auth');
const {
  isEmailConfigured,
  sendWelcomeEmail,
  sendPasswordResetEmail,
} = require('../services/email');

const RESET_CODE_EXPIRY_MINUTES = 15;
const MAX_RESET_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanStr(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

// POST /api/auth/register
router.post('/register', async (req, res, next) => {
  try {
    const name = cleanStr(req.body?.name, 100);
    const normalizedEmail = cleanStr(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const phone = cleanStr(req.body?.phone, 30) || null;
    const dob = cleanStr(req.body?.dob, 20) || null;
    const gender = cleanStr(req.body?.gender, 30) || null;
    const emergency_contact = cleanStr(req.body?.emergency_contact, 120) || null;

    if (!name || !normalizedEmail || !password) {
      return res.status(400).json({ error: 'Name, email and password are required' });
    }
    if (!EMAIL_RE.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 6 and 128 characters' });
    }

    const existing = await queryOne('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    const hash = await bcrypt.hash(password, 10);
    const user = await queryOne(
      `INSERT INTO users (name, email, password, phone, dob, gender, emergency_contact, join_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_DATE)
       RETURNING id, name, email, role, join_date`,
      [name, normalizedEmail, hash, phone, dob, gender, emergency_contact]
    );
    const token = signToken(user);
    // Fire-and-forget welcome email (skipped when registration wizard immediately activates a plan
    // so the new user gets a single combined Welcome + Plan Activated email)
    if (!req.body?.skip_welcome_email) {
      sendWelcomeEmail(user).catch((err) => {
        console.error(`[EMAIL] Welcome email failed for ${user.email}:`, err.message);
      });
    }
    res.status(201).json({ token, user });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email already registered' });
    }
    next(err);
  }
});

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const email = cleanStr(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    const user = await queryOne('SELECT * FROM users WHERE email = $1', [email]);
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = signToken(user);
    const { password: _, password_changed_at: __, ...safeUser } = user;
    res.json({ token, user: safeUser });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/forgot-password — Send 6-digit OTP reset code via email
router.post('/forgot-password', async (req, res, next) => {
  try {
    const email = (req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: 'Email address is required' });
    }

    if (!isEmailConfigured()) {
      return res.status(503).json({
        error: 'Email service is not configured. Ask admin to set SMTP settings in .env.',
      });
    }

    const genericMsg =
      'If an account with that email exists, a 6-digit reset code has been sent.';
    const user = await queryOne(
      'SELECT id, name, email FROM users WHERE email = $1',
      [email]
    );
    if (!user) {
      return res.json({ message: genericMsg });
    }

    // Invalidate any previous unused codes for this user
    await pool.query(
      'UPDATE password_resets SET used = TRUE WHERE user_id = $1 AND used = FALSE',
      [user.id]
    );

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = await bcrypt.hash(code, 10);

    await pool.query(
      `INSERT INTO password_resets (user_id, code_hash, expires_at)
       VALUES ($1, $2, NOW() + ($3 || ' minutes')::interval)`,
      [user.id, codeHash, String(RESET_CODE_EXPIRY_MINUTES)]
    );

    await sendPasswordResetEmail(user, code, RESET_CODE_EXPIRY_MINUTES);
    res.json({ message: genericMsg });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/reset-password — Verify 6-digit OTP and set a new password
router.post('/reset-password', async (req, res, next) => {
  const email = cleanStr(req.body?.email, 160).toLowerCase();
  const code = typeof req.body?.code === 'string' || typeof req.body?.code === 'number'
    ? String(req.body.code).trim()
    : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!email || !code || !newPassword) {
    return res
      .status(400)
      .json({ error: 'Email, 6-digit code, and new password are required' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Invalid email address' });
  }
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Reset code must be exactly 6 digits' });
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return res
      .status(400)
      .json({ error: 'New password must be between 6 and 128 characters' });
  }

  try {
    const user = await queryOne('SELECT id FROM users WHERE email = $1', [email]);
    if (!user) {
      return res.status(400).json({ error: 'Invalid or expired reset code' });
    }

    const resetRow = await queryOne(
      `SELECT id, code_hash, attempts
       FROM password_resets
       WHERE user_id = $1 AND used = FALSE AND expires_at > NOW()
       ORDER BY id DESC
       LIMIT 1`,
      [user.id]
    );
    if (!resetRow) {
      return res.status(400).json({ error: 'Invalid or expired reset code' });
    }

    if (resetRow.attempts >= MAX_RESET_ATTEMPTS) {
      await pool.query('UPDATE password_resets SET used = TRUE WHERE id = $1', [
        resetRow.id,
      ]);
      return res.status(429).json({
        error: 'Too many invalid attempts. Please request a new reset code.',
      });
    }

    const match = await bcrypt.compare(code, resetRow.code_hash);
    if (!match) {
      const nextAttempts = resetRow.attempts + 1;
      await pool.query(
        'UPDATE password_resets SET attempts = $1, used = $2 WHERE id = $3',
        [nextAttempts, nextAttempts >= MAX_RESET_ATTEMPTS, resetRow.id]
      );
      const remaining = MAX_RESET_ATTEMPTS - nextAttempts;
      return res.status(400).json({
        error:
          remaining > 0
            ? `Incorrect code. ${remaining} attempt(s) remaining.`
            : 'Too many invalid attempts. Please request a new reset code.',
      });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE users SET password = $1, password_changed_at = NOW() WHERE id = $2',
        [newHash, user.id]
      );
      await client.query('UPDATE password_resets SET used = TRUE WHERE user_id = $1', [
        user.id,
      ]);
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    res.json({ message: 'Password reset successful. You can now log in.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', authMiddleware, async (req, res, next) => {
  try {
    const user = await queryOne(
      `SELECT id, name, email, phone, dob, gender, role, join_date, emergency_contact
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
