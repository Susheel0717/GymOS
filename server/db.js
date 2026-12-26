const { Pool, types } = require('pg');
const bcrypt = require('bcryptjs');

// Keep DATE columns (OID 1082) as 'YYYY-MM-DD' strings to match frontend expectations
// and avoid local timezone shifts.
types.setTypeParser(1082, (val) => val);
// Parse BIGINT (OID 20, e.g. COUNT(*)) as JS integer
types.setTypeParser(20, (val) => parseInt(val, 10));
// Parse NUMERIC (OID 1700, e.g. price / SUM(price)) as JS float
types.setTypeParser(1700, (val) => parseFloat(val));

const connectionString = process.env.DATABASE_URL;

function shouldUseSSL(url) {
  if (process.env.DATABASE_SSL === 'true') return { rejectUnauthorized: false };
  if (process.env.DATABASE_SSL === 'false') return false;
  if (!url) return false;
  const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
  return isLocal ? false : { rejectUnauthorized: false };
}

const pool = new Pool({
  connectionString,
  ssl: shouldUseSSL(connectionString),
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('[DB] Unexpected idle client error:', err.message);
});

async function query(text, params = []) {
  const result = await pool.query(text, params);
  return result.rows;
}

async function queryOne(text, params = []) {
  const result = await pool.query(text, params);
  return result.rows[0] || null;
}

async function initDB() {
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL is not set. Copy .env.example to .env and add your PostgreSQL connection string.'
    );
  }

  // Test connection early for a clear startup error
  await pool.query('SELECT 1');

  // ── Schema ──
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id                  SERIAL PRIMARY KEY,
      name                TEXT NOT NULL,
      email               TEXT UNIQUE NOT NULL,
      password            TEXT NOT NULL,
      phone               TEXT,
      dob                 TEXT,
      gender              TEXT,
      role                TEXT NOT NULL DEFAULT 'member',
      join_date           DATE NOT NULL DEFAULT CURRENT_DATE,
      emergency_contact   TEXT,
      password_changed_at TIMESTAMPTZ
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

    CREATE TABLE IF NOT EXISTS plans (
      id          SERIAL PRIMARY KEY,
      name        TEXT NOT NULL,
      price       NUMERIC(10, 2) NOT NULL,
      duration    INTEGER NOT NULL,
      description TEXT,
      features    JSONB NOT NULL DEFAULT '[]'::jsonb,
      badge_color TEXT NOT NULL DEFAULT '#00ff41'
    );

    CREATE TABLE IF NOT EXISTS memberships (
      id           SERIAL PRIMARY KEY,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id      INTEGER NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
      start_date   DATE NOT NULL,
      end_date     DATE NOT NULL,
      status       TEXT NOT NULL DEFAULT 'active',
      purchased_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id      SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date    DATE NOT NULL,
      time_in TIME,
      UNIQUE(user_id, date)
    );

    CREATE TABLE IF NOT EXISTS email_reminders (
      id            SERIAL PRIMARY KEY,
      membership_id INTEGER NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      days_before   INTEGER NOT NULL,
      email         TEXT NOT NULL,
      sent_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(membership_id, days_before)
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash  TEXT NOT NULL,
      attempts   INTEGER NOT NULL DEFAULT 0,
      used       BOOLEAN NOT NULL DEFAULT FALSE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_memberships_user_status ON memberships(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
    CREATE INDEX IF NOT EXISTS idx_attendance_user_date ON attendance(user_id, date DESC);
    CREATE INDEX IF NOT EXISTS idx_email_reminders_sent_at ON email_reminders(sent_at DESC);
    CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id, used, expires_at);
  `);

  // ── Seed plans ──
  const planCount = await queryOne('SELECT COUNT(*) AS c FROM plans');
  if (!planCount || planCount.c === 0) {
    const seedPlans = [
      {
        name: 'STARTER',
        price: 999,
        duration: 30,
        description: 'Begin your initialization sequence',
        features: [
          'Access to main gym floor',
          'Locker room access',
          'Basic fitness assessment',
          '2 group classes/month',
          'Mobile app access',
        ],
        badge_color: '#00ff41',
      },
      {
        name: 'PRO',
        price: 1799,
        duration: 30,
        description: 'Overclock your performance',
        features: [
          'Everything in STARTER',
          'Unlimited group classes',
          'Personal trainer (2x/month)',
          'Nutrition consultation',
          'Pool & spa access',
          'Priority equipment booking',
        ],
        badge_color: '#00d4ff',
      },
      {
        name: 'ELITE',
        price: 2999,
        duration: 30,
        description: 'Root access to peak performance',
        features: [
          'Everything in PRO',
          'Dedicated personal trainer',
          'Weekly body composition scan',
          'Custom meal plan',
          '24/7 gym access',
          'Guest passes (4/month)',
          'VIP locker room',
        ],
        badge_color: '#ff00ff',
      },
    ];

    for (const p of seedPlans) {
      await pool.query(
        `INSERT INTO plans (name, price, duration, description, features, badge_color)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
        [p.name, p.price, p.duration, p.description, JSON.stringify(p.features), p.badge_color]
      );
    }
    console.log('[DB] ✓ Plans seeded');
  }

  // ── Seed admin ──
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@gymos.io';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
  const adminExists = await queryOne('SELECT id FROM users WHERE email = $1', [adminEmail]);
  if (!adminExists) {
    const hash = await bcrypt.hash(adminPassword, 10);
    await pool.query(
      `INSERT INTO users (name, email, password, role)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email) DO NOTHING`,
      ['Administrator', adminEmail, hash]
    );
    console.log(`[DB] ✓ Admin seeded  →  ${adminEmail} / ${adminPassword}`);
  }

  console.log('[DB] ✓ PostgreSQL connected and schema ready');
  return pool;
}

module.exports = { pool, query, queryOne, initDB };
