const router = require('express').Router();
const { query, queryOne } = require('../db');
const { authMiddleware, adminOnly } = require('../middleware/auth');

function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function normalizePlan(p) {
  if (!p) return null;
  let features = p.features;
  if (typeof features === 'string') {
    try {
      features = JSON.parse(features);
    } catch {
      features = [];
    }
  }
  return { ...p, features: Array.isArray(features) ? features : [] };
}

// GET /api/plans
router.get('/', async (req, res, next) => {
  try {
    const plans = await query('SELECT * FROM plans ORDER BY price ASC');
    res.json(plans.map(normalizePlan));
  } catch (err) {
    next(err);
  }
});

function validatePlanPayload(body) {
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
  const price = Number(body?.price);
  const duration = Number(body?.duration);
  const description =
    typeof body?.description === 'string' ? body.description.trim().slice(0, 300) : '';
  const features = Array.isArray(body?.features)
    ? body.features
        .filter((f) => typeof f === 'string')
        .map((f) => f.trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 30)
    : [];
  const rawColor = typeof body?.badge_color === 'string' ? body.badge_color.trim() : '';
  const badge_color = /^#[0-9a-f]{6}$/i.test(rawColor) ? rawColor : '#00ff41';

  if (!name) return { error: 'Plan name is required' };
  if (!Number.isFinite(price) || price < 0 || price > 10000000) {
    return { error: 'Price must be a valid non-negative number' };
  }
  if (!Number.isInteger(duration) || duration < 1 || duration > 3650) {
    return { error: 'Duration must be a whole number of days (1–3650)' };
  }
  return { name, price, duration, description, features, badge_color };
}

// POST /api/plans (admin)
router.post('/', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const validated = validatePlanPayload(req.body);
    if (validated.error) return res.status(400).json({ error: validated.error });

    const plan = await queryOne(
      `INSERT INTO plans (name, price, duration, description, features, badge_color)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)
       RETURNING *`,
      [
        validated.name,
        validated.price,
        validated.duration,
        validated.description,
        JSON.stringify(validated.features),
        validated.badge_color,
      ]
    );
    res.status(201).json(normalizePlan(plan));
  } catch (err) {
    next(err);
  }
});

// PUT /api/plans/:id (admin)
router.put('/:id', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid plan ID' });

    const validated = validatePlanPayload(req.body);
    if (validated.error) return res.status(400).json({ error: validated.error });

    const plan = await queryOne(
      `UPDATE plans
       SET name = $1, price = $2, duration = $3, description = $4, features = $5::jsonb, badge_color = $6
       WHERE id = $7
       RETURNING *`,
      [
        validated.name,
        validated.price,
        validated.duration,
        validated.description,
        JSON.stringify(validated.features),
        validated.badge_color,
        id,
      ]
    );
    if (!plan) return res.status(404).json({ error: 'Plan not found' });
    res.json(normalizePlan(plan));
  } catch (err) {
    next(err);
  }
});

// DELETE /api/plans/:id (admin)
router.delete('/:id', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid plan ID' });

    const deleted = await queryOne('DELETE FROM plans WHERE id = $1 RETURNING id', [id]);
    if (!deleted) return res.status(404).json({ error: 'Plan not found' });
    res.json({ message: 'Plan deleted' });
  } catch (err) {
    if (err.code === '23503') {
      return res
        .status(409)
        .json({ error: 'Cannot delete plan because members are subscribed to it' });
    }
    next(err);
  }
});

module.exports = router;
