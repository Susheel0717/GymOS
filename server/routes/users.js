const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query, queryOne } = require('../db');
const { authMiddleware, adminOnly } = require('../middleware/auth');

function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// GET /api/users (admin)
router.get('/', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const users = await query(`
      SELECT u.id, u.name, u.email, u.phone, u.dob, u.gender, u.role, u.join_date,
             m.id AS membership_id, m.plan_id AS plan_id,
             m.status AS membership_status, p.name AS plan_name, m.end_date AS plan_expires
      FROM users u
      LEFT JOIN LATERAL (
        SELECT id, status, plan_id, end_date
        FROM memberships
        WHERE user_id = u.id AND status = 'active' AND end_date >= CURRENT_DATE
        ORDER BY id DESC
        LIMIT 1
      ) m ON TRUE
      LEFT JOIN plans p ON p.id = m.plan_id
      WHERE u.role = 'member'
      ORDER BY u.id DESC
    `);
    res.json(users);
  } catch (err) {
    next(err);
  }
});

// GET /api/users/stats/overview (admin) — must be BEFORE /:id
router.get('/stats/overview', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const totalMembers =
      (await queryOne("SELECT COUNT(*) AS c FROM users WHERE role = 'member'"))?.c || 0;
    const activeMembers =
      (await queryOne(
        "SELECT COUNT(DISTINCT user_id) AS c FROM memberships WHERE status = 'active' AND end_date >= CURRENT_DATE"
      ))?.c || 0;
    const todayAttendance =
      (await queryOne('SELECT COUNT(*) AS c FROM attendance WHERE date = CURRENT_DATE'))?.c || 0;
    const monthRevenue =
      (await queryOne(`
        SELECT COALESCE(SUM(p.price), 0) AS total
        FROM memberships m
        JOIN plans p ON p.id = m.plan_id
        WHERE DATE_TRUNC('month', m.purchased_at) = DATE_TRUNC('month', NOW())
      `))?.total || 0;

    res.json({ totalMembers, activeMembers, todayAttendance, monthRevenue });
  } catch (err) {
    next(err);
  }
});

// GET /api/users/:id
router.get('/:id', authMiddleware, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user ID' });
    if (req.user.role !== 'admin' && req.user.id !== id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const user = await queryOne(
      `SELECT id, name, email, phone, dob, gender, role, join_date, emergency_contact
       FROM users WHERE id = $1`,
      [id]
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    next(err);
  }
});

// PUT /api/users/:id
router.put('/:id', authMiddleware, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user ID' });
    if (req.user.role !== 'admin' && req.user.id !== id) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { name, phone, dob, gender, emergency_contact, password } = req.body || {};
    const existing = await queryOne(
      'SELECT name, phone, dob, gender, emergency_contact FROM users WHERE id = $1',
      [id]
    );
    if (!existing) return res.status(404).json({ error: 'User not found' });

    const nextName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : existing.name;
    const nextPhone = phone !== undefined ? (typeof phone === 'string' ? phone.trim().slice(0, 30) : '') || null : existing.phone;
    const nextDob = dob !== undefined ? (typeof dob === 'string' ? dob.trim().slice(0, 20) : '') || null : existing.dob;
    const nextGender = gender !== undefined ? (typeof gender === 'string' ? gender.trim().slice(0, 30) : '') || null : existing.gender;
    const nextEmergency =
      emergency_contact !== undefined
        ? (typeof emergency_contact === 'string' ? emergency_contact.trim().slice(0, 120) : '') || null
        : existing.emergency_contact;

    let updated;
    if (password !== undefined && password !== '') {
      if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
        return res.status(400).json({ error: 'Password must be between 6 and 128 characters' });
      }
      const hash = await bcrypt.hash(password, 10);
      updated = await queryOne(
        `UPDATE users
         SET name = $1, phone = $2, dob = $3, gender = $4, emergency_contact = $5,
             password = $6, password_changed_at = NOW()
         WHERE id = $7
         RETURNING id, name, email, phone, dob, gender, role, join_date, emergency_contact`,
        [nextName, nextPhone, nextDob, nextGender, nextEmergency, hash, id]
      );
    } else {
      updated = await queryOne(
        `UPDATE users
         SET name = $1, phone = $2, dob = $3, gender = $4, emergency_contact = $5
         WHERE id = $6
         RETURNING id, name, email, phone, dob, gender, role, join_date, emergency_contact`,
        [nextName, nextPhone, nextDob, nextGender, nextEmergency, id]
      );
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/users/:id (admin)
router.delete('/:id', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user ID' });
    if (id === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own admin account' });
    }
    const deleted = await queryOne('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
    if (!deleted) return res.status(404).json({ error: 'User not found' });
    res.json({ message: 'User deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
