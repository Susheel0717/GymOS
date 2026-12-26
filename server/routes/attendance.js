const router = require('express').Router();
const { query, queryOne } = require('../db');
const { authMiddleware, adminOnly } = require('../middleware/auth');

// POST /api/attendance — Mark today (race-condition safe)
router.post('/', authMiddleware, async (req, res, next) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const timeNow = new Date().toTimeString().slice(0, 8);

    const inserted = await queryOne(
      `INSERT INTO attendance (user_id, date, time_in)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, date) DO NOTHING
       RETURNING *`,
      [req.user.id, today, timeNow]
    );

    if (!inserted) {
      const existing = await queryOne(
        'SELECT * FROM attendance WHERE user_id = $1 AND date = $2',
        [req.user.id, today]
      );
      return res.status(409).json({ error: 'Already marked for today', record: existing });
    }

    res.status(201).json(inserted);
  } catch (err) {
    next(err);
  }
});

// GET /api/attendance/today-status
router.get('/today-status', authMiddleware, async (req, res, next) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const record = await queryOne(
      'SELECT * FROM attendance WHERE user_id = $1 AND date = $2',
      [req.user.id, today]
    );
    res.json({ marked: !!record, record: record || null, today });
  } catch (err) {
    next(err);
  }
});

// GET /api/attendance/stats (admin)
router.get('/stats', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const monthlyStats = await query(`
      SELECT TO_CHAR(date, 'YYYY-MM') AS month, COUNT(*) AS total_visits
      FROM attendance
      GROUP BY month
      ORDER BY month DESC
      LIMIT 12
    `);
    const dailyThisMonth = await query(`
      SELECT date, COUNT(*) AS visits
      FROM attendance
      WHERE DATE_TRUNC('month', date) = DATE_TRUNC('month', CURRENT_DATE)
      GROUP BY date
      ORDER BY date
    `);
    res.json({ monthlyStats, dailyThisMonth });
  } catch (err) {
    next(err);
  }
});

// GET /api/attendance/me
router.get('/me', authMiddleware, async (req, res, next) => {
  try {
    const records = await query(
      'SELECT * FROM attendance WHERE user_id = $1 ORDER BY date DESC',
      [req.user.id]
    );

    // Compute streak
    const dates = records.map((r) => r.date).sort().reverse();
    let streak = 0;
    let checkDate = new Date();
    checkDate.setHours(0, 0, 0, 0);
    for (const d of dates) {
      const rec = new Date(d + 'T00:00:00');
      const diff = Math.floor((checkDate - rec) / 86400000);
      if (diff === 0 || diff === 1) {
        streak++;
        checkDate = rec;
      } else {
        break;
      }
    }

    res.json({ records, streak, total: records.length });
  } catch (err) {
    next(err);
  }
});

// GET /api/attendance (admin)
router.get('/', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const { date, user_id } = req.query;
    let sql = `SELECT a.*, u.name AS user_name, u.email
               FROM attendance a
               JOIN users u ON u.id = a.user_id
               WHERE 1=1`;
    const params = [];

    if (date) {
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD)' });
      }
      params.push(date);
      sql += ` AND a.date = $${params.length}`;
    }
    if (user_id) {
      const uid = Number(user_id);
      if (!Number.isInteger(uid) || uid <= 0) {
        return res.status(400).json({ error: 'Invalid user_id filter' });
      }
      params.push(uid);
      sql += ` AND a.user_id = $${params.length}`;
    }

    sql += ' ORDER BY a.date DESC, a.time_in DESC LIMIT 500';
    const records = await query(sql, params);
    res.json(records);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
