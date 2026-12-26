const router = require('express').Router();
const { query } = require('../db');
const { authMiddleware, adminOnly } = require('../middleware/auth');
const { getEmailConfigSummary, sendTestEmail } = require('../services/email');
const {
  getReminderDays,
  getReminderSchedule,
  runRenewalReminders,
} = require('../services/reminders');

// GET /api/email/status (admin)
router.get('/status', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const recentReminders = await query(
      `SELECT r.id, r.membership_id, r.days_before, r.email, r.sent_at,
              u.name AS user_name
       FROM email_reminders r
       LEFT JOIN users u ON u.id = r.user_id
       ORDER BY r.sent_at DESC
       LIMIT 25`
    );

    res.json({
      smtp: getEmailConfigSummary(),
      reminders: {
        schedule: getReminderSchedule(),
        daysBefore: getReminderDays(),
        timezone: process.env.REMINDER_TZ || 'server-default',
      },
      recentReminders,
    });
  } catch (err) {
    next(err);
  }
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST /api/email/test (admin)
router.post('/test', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const rawTo = typeof req.body?.to === 'string' ? req.body.to : req.user.email || '';
    const to = rawTo.trim().toLowerCase();
    if (!to || !EMAIL_RE.test(to)) {
      return res.status(400).json({ error: 'Valid recipient email is required' });
    }

    const result = await sendTestEmail(to);
    if (result.skipped) {
      return res.status(400).json({
        error: 'SMTP is not configured. Set SMTP_HOST, SMTP_USER, and SMTP_PASS in .env',
      });
    }
    res.json({ message: `Test email sent to ${to}`, ...result });
  } catch (err) {
    console.error('[EMAIL] Test send failed:', err.message);
    res.status(502).json({ error: 'Failed to send test email. Check SMTP settings and server logs.' });
  }
});

// POST /api/email/run-reminders (admin)
router.post('/run-reminders', authMiddleware, adminOnly, async (req, res, next) => {
  try {
    const summary = await runRenewalReminders();
    res.json({ message: 'Renewal reminder check completed', summary });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
