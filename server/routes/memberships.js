const router = require('express').Router();
const { pool, query, queryOne } = require('../db');
const { authMiddleware, adminOnly } = require('../middleware/auth');
const { sendPlanConfirmationEmail } = require('../services/email');

function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function normalizeMembership(m) {
  if (!m) return null;
  let features = m.features;
  if (typeof features === 'string') {
    try {
      features = JSON.parse(features);
    } catch {
      features = [];
    }
  }
  return { ...m, features: Array.isArray(features) ? features : [] };
}

// POST /api/memberships — Purchase a plan (atomic transaction)
router.post('/', authMiddleware, async (req, res, next) => {
  const planId = parseId(req.body.plan_id);
  if (!planId) return res.status(400).json({ error: 'Valid plan_id required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const planRes = await client.query('SELECT * FROM plans WHERE id = $1', [planId]);
    const plan = planRes.rows[0];
    if (!plan) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Plan not found' });
    }

    // Check if this is the user's very first subscription
    const prevCountRes = await client.query(
      'SELECT COUNT(*) AS c FROM memberships WHERE user_id = $1',
      [req.user.id]
    );
    const isFirstSubscription = (prevCountRes.rows[0]?.c || 0) === 0;

    // Expire existing active memberships
    await client.query(
      "UPDATE memberships SET status = 'expired' WHERE user_id = $1 AND status = 'active'",
      [req.user.id]
    );

    const startDate = new Date().toISOString().split('T')[0];
    const endDate = new Date(Date.now() + Number(plan.duration) * 86400000)
      .toISOString()
      .split('T')[0];

    const insertRes = await client.query(
      `INSERT INTO memberships (user_id, plan_id, start_date, end_date, status, purchased_at)
       VALUES ($1, $2, $3, $4, 'active', NOW())
       RETURNING id`,
      [req.user.id, planId, startDate, endDate]
    );
    const membershipId = insertRes.rows[0].id;

    const fullRes = await client.query(
      `SELECT m.*, p.name AS plan_name, p.price, p.features, p.badge_color
       FROM memberships m
       JOIN plans p ON p.id = m.plan_id
       WHERE m.id = $1`,
      [membershipId]
    );

    const userRes = await client.query('SELECT name, email FROM users WHERE id = $1', [
      req.user.id,
    ]);
    const owner = userRes.rows[0];

    await client.query('COMMIT');
    const membership = normalizeMembership(fullRes.rows[0]);

    // Fire-and-forget welcome/confirmation email
    if (owner) {
      sendPlanConfirmationEmail(owner, membership, { isFirstSubscription }).catch((err) => {
        console.error(
          `[EMAIL] Plan confirmation failed for ${owner.email}:`,
          err.message
        );
      });
    }

    res.status(201).json(membership);
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

// POST /api/memberships/assign — Admin assigns or changes a member's plan
router.post('/assign', authMiddleware, adminOnly, async (req, res, next) => {
  const userId = parseId(req.body.user_id);
  const planId = parseId(req.body.plan_id);
  if (!userId || !planId) {
    return res.status(400).json({ error: 'Valid user_id and plan_id required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userRes = await client.query(
      'SELECT id, name, email FROM users WHERE id = $1',
      [userId]
    );
    const targetUser = userRes.rows[0];
    if (!targetUser) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Member not found' });
    }

    const planRes = await client.query('SELECT * FROM plans WHERE id = $1', [planId]);
    const plan = planRes.rows[0];
    if (!plan) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Plan not found' });
    }

    const prevCountRes = await client.query(
      'SELECT COUNT(*) AS c FROM memberships WHERE user_id = $1',
      [userId]
    );
    const isFirstSubscription = (prevCountRes.rows[0]?.c || 0) === 0;

    await client.query(
      "UPDATE memberships SET status = 'expired' WHERE user_id = $1 AND status = 'active'",
      [userId]
    );

    const startDate = new Date().toISOString().split('T')[0];
    const endDate = new Date(Date.now() + Number(plan.duration) * 86400000)
      .toISOString()
      .split('T')[0];

    const insertRes = await client.query(
      `INSERT INTO memberships (user_id, plan_id, start_date, end_date, status, purchased_at)
       VALUES ($1, $2, $3, $4, 'active', NOW())
       RETURNING id`,
      [userId, planId, startDate, endDate]
    );
    const membershipId = insertRes.rows[0].id;

    const fullRes = await client.query(
      `SELECT m.*, p.name AS plan_name, p.price, p.features, p.badge_color
       FROM memberships m
       JOIN plans p ON p.id = m.plan_id
       WHERE m.id = $1`,
      [membershipId]
    );

    await client.query('COMMIT');
    const membership = normalizeMembership(fullRes.rows[0]);

    sendPlanConfirmationEmail(targetUser, membership, { isFirstSubscription }).catch((err) => {
      console.error(
        `[EMAIL] Plan confirmation failed for ${targetUser.email}:`,
        err.message
      );
    });

    res.status(201).json(membership);
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

// GET /api/memberships/me
router.get('/me', authMiddleware, async (req, res, next) => {
  try {
    const membership = await queryOne(
      `SELECT m.*, p.name AS plan_name, p.price, p.duration, p.features, p.badge_color, p.description
       FROM memberships m
       JOIN plans p ON p.id = m.plan_id
       WHERE m.user_id = $1 AND m.status = 'active' AND m.end_date >= CURRENT_DATE
       ORDER BY m.id DESC
       LIMIT 1`,
      [req.user.id]
    );
    if (!membership) return res.json(null);
    res.json(normalizeMembership(membership));
  } catch (err) {
    next(err);
  }
});

// GET /api/memberships/history
router.get('/history', authMiddleware, async (req, res, next) => {
  try {
    const memberships = await query(
      `SELECT m.*, p.name AS plan_name, p.price, p.badge_color
       FROM memberships m
       JOIN plans p ON p.id = m.plan_id
       WHERE m.user_id = $1
       ORDER BY m.id DESC`,
      [req.user.id]
    );
    res.json(memberships);
  } catch (err) {
    next(err);
  }
});

// GET /api/memberships (admin)
router.get('/', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const memberships = await query(`
      SELECT m.*, u.name AS user_name, u.email, p.name AS plan_name, p.price, p.badge_color
      FROM memberships m
      JOIN users u ON u.id = m.user_id
      JOIN plans p ON p.id = m.plan_id
      ORDER BY m.id DESC
    `);
    res.json(memberships);
  } catch (err) {
    next(err);
  }
});

// PUT /api/memberships/:id/cancel
router.put('/:id/cancel', authMiddleware, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid membership ID' });

    const membership = await queryOne('SELECT * FROM memberships WHERE id = $1', [id]);
    if (!membership) return res.status(404).json({ error: 'Not found' });
    if (req.user.role !== 'admin' && membership.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    await query("UPDATE memberships SET status = 'cancelled' WHERE id = $1", [id]);
    res.json({ message: 'Cancelled' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
