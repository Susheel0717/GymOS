const cron = require('node-cron');
const { query, pool } = require('../db');
const { isEmailConfigured, sendRenewalReminderEmail } = require('./email');

let scheduledTask = null;
let isRunning = false;

function getReminderDays() {
  const raw = process.env.REMINDER_DAYS || '7,3,1';
  const days = raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0);
  return [...new Set(days)].sort((a, b) => b - a);
}

function getReminderSchedule() {
  return process.env.REMINDER_CRON || '0 9 * * *';
}

async function runRenewalReminders() {
  if (isRunning) {
    return { status: 'already_running', checked: 0, sent: 0, skipped: 0, failed: 0 };
  }

  isRunning = true;
  const daysList = getReminderDays();
  const summary = { days: daysList, checked: 0, sent: 0, skipped: 0, failed: 0 };

  try {
    if (daysList.length === 0) {
      return summary;
    }

    const due = await query(
      `SELECT m.id AS membership_id,
              m.user_id,
              m.end_date,
              (m.end_date - CURRENT_DATE) AS days_left,
              u.name,
              u.email,
              p.name AS plan_name,
              p.price
       FROM memberships m
       JOIN users u ON u.id = m.user_id
       JOIN plans p ON p.id = m.plan_id
       WHERE m.status = 'active'
         AND (m.end_date - CURRENT_DATE) = ANY($1::int[])
         AND NOT EXISTS (
           SELECT 1 FROM email_reminders r
           WHERE r.membership_id = m.id
             AND r.days_before = (m.end_date - CURRENT_DATE)
         )
       ORDER BY m.end_date ASC`,
      [daysList]
    );

    summary.checked = due.length;

    if (!isEmailConfigured()) {
      summary.skipped = due.length;
      if (due.length > 0) {
        console.log(
          `[REMINDERS] ${due.length} renewal reminder(s) due, skipped because SMTP is not configured.`
        );
      }
      return summary;
    }

    for (const row of due) {
      try {
        const result = await sendRenewalReminderEmail(
          { name: row.name, email: row.email },
          {
            plan_name: row.plan_name,
            price: row.price,
            end_date: row.end_date,
          },
          row.days_left
        );

        if (result.sent) {
          await pool.query(
            `INSERT INTO email_reminders (membership_id, user_id, days_before, email)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (membership_id, days_before) DO NOTHING`,
            [row.membership_id, row.user_id, row.days_left, row.email]
          );
          summary.sent++;
        } else {
          summary.skipped++;
        }
      } catch (err) {
        summary.failed++;
        console.error(
          `[REMINDERS] Failed to send reminder to ${row.email}:`,
          err.message
        );
      }
    }

    console.log(
      `[REMINDERS] Run complete — checked:${summary.checked} sent:${summary.sent} skipped:${summary.skipped} failed:${summary.failed}`
    );
    return summary;
  } finally {
    isRunning = false;
  }
}

function startReminderScheduler() {
  const schedule = getReminderSchedule();
  if (!cron.validate(schedule)) {
    console.error(`[REMINDERS] Invalid REMINDER_CRON expression: "${schedule}"`);
    return null;
  }

  const options = {};
  if (process.env.REMINDER_TZ) {
    options.timezone = process.env.REMINDER_TZ;
  }

  scheduledTask = cron.schedule(
    schedule,
    () => {
      runRenewalReminders().catch((err) => {
        console.error('[REMINDERS] Scheduled run failed:', err.message);
      });
    },
    options
  );

  console.log(
    `[REMINDERS] ✓ Scheduler active (${schedule}, days: ${getReminderDays().join(', ')})`
  );
  return scheduledTask;
}

function stopReminderScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}

module.exports = {
  getReminderDays,
  getReminderSchedule,
  runRenewalReminders,
  startReminderScheduler,
  stopReminderScheduler,
};
