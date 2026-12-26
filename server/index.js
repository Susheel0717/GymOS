const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { pool, initDB } = require('./db');
const { startReminderScheduler, stopReminderScheduler } = require('./services/reminders');

const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

// ── Security Headers (Helmet) ──
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

// ── Restricted CORS ──
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow same-origin / non-browser requests (no Origin header)
      if (!origin) return callback(null, true);
      if (allowedOrigins.length === 0) {
        try {
          const parsed = new URL(origin);
          if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
            return callback(null, true);
          }
        } catch {}
        return callback(null, false);
      }
      return callback(null, allowedOrigins.includes(origin));
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ── Body Size Limit ──
app.use(express.json({ limit: '100kb' }));

// ── Rate Limiters ──
const makeLimiter = (windowMs, max, message) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: message },
  });

const apiLimiter = makeLimiter(
  15 * 60 * 1000,
  200,
  'Too many requests. Please try again in a few minutes.'
);
const loginLimiter = makeLimiter(
  15 * 60 * 1000,
  15,
  'Too many login attempts. Please wait 15 minutes and try again.'
);
const registerLimiter = makeLimiter(
  60 * 60 * 1000,
  10,
  'Too many accounts created from this IP. Please try again later.'
);
const forgotLimiter = makeLimiter(
  15 * 60 * 1000,
  5,
  'Too many password reset requests. Please wait 15 minutes.'
);
const resetLimiter = makeLimiter(
  15 * 60 * 1000,
  10,
  'Too many reset attempts. Please wait 15 minutes.'
);
const emailAdminLimiter = makeLimiter(
  15 * 60 * 1000,
  10,
  'Too many email trigger requests. Please wait a bit.'
);

app.use('/api', apiLimiter);
app.use('/api/auth/login', loginLimiter);
app.use('/api/auth/register', registerLimiter);
app.use('/api/auth/forgot-password', forgotLimiter);
app.use('/api/auth/reset-password', resetLimiter);
app.use('/api/email/test', emailAdminLimiter);
app.use('/api/email/run-reminders', emailAdminLimiter);

app.use(express.static(path.join(__dirname, '..', 'public')));

// Health check endpoint (no internal error leakage)
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'postgresql' });
  } catch (err) {
    console.error('[HEALTH] DB check failed:', err.message);
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

// Initialize DB then mount routes
initDB()
  .then(() => {
    app.use('/api/auth', require('./routes/auth'));
    app.use('/api/users', require('./routes/users'));
    app.use('/api/plans', require('./routes/plans'));
    app.use('/api/memberships', require('./routes/memberships'));
    app.use('/api/attendance', require('./routes/attendance'));
    app.use('/api/email', require('./routes/email'));

    // 404 for unknown API routes
    app.use('/api/*', (req, res) => {
      res.status(404).json({ error: 'API route not found' });
    });

    // SPA fallback
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
    });

    // Global error handler
    app.use((err, req, res, next) => {
      if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'Invalid JSON payload' });
      }
      if (err.type === 'entity.too.large') {
        return res.status(413).json({ error: 'Request payload too large' });
      }
      console.error('[SERVER ERROR]', err.message);
      res.status(err.status || 500).json({
        error: err.status ? err.message : 'Internal server error',
      });
    });

    const server = app.listen(PORT, () => {
      console.log(`\n╔══════════════════════════════════════╗`);
      console.log(`║   GymOS Server running on port ${PORT}   ║`);
      console.log(`║   http://localhost:${PORT}             ║`);
      console.log(`╚══════════════════════════════════════╝\n`);
    });

    startReminderScheduler();

    // Graceful shutdown
    const shutdown = async () => {
      console.log('\n[SERVER] Shutting down...');
      stopReminderScheduler();
      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error('[FATAL] Startup failed:', err.message);
    process.exit(1);
  });
