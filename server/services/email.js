const nodemailer = require('nodemailer');

let transporter = null;

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseFromHeader(rawFrom) {
  const raw = String(rawFrom || '').trim();
  const match = raw.match(/^(?:"?([^"]*)"?\s*)?<([^>]+)>$/);
  if (match) {
    return {
      name: (match[1] || 'GymOS').trim() || 'GymOS',
      email: match[2].trim(),
    };
  }
  return { name: 'GymOS', email: raw };
}

function getBrevoSender() {
  const fromParsed = parseFromHeader(process.env.EMAIL_FROM || '');
  const email = (
    process.env.BREVO_SENDER_EMAIL ||
    fromParsed.email ||
    process.env.SMTP_USER ||
    ''
  ).trim();
  const name = (
    process.env.BREVO_SENDER_NAME ||
    fromParsed.name ||
    'GymOS'
  ).trim();
  return { name: name || 'GymOS', email };
}

function isBrevoConfigured() {
  return Boolean(process.env.BREVO_API_KEY && getBrevoSender().email);
}

function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
  );
}

function isEmailConfigured() {
  return isBrevoConfigured() || isSmtpConfigured();
}

function getEmailConfigSummary() {
  if (isBrevoConfigured()) {
    const sender = getBrevoSender();
    return {
      configured: true,
      provider: 'brevo',
      host: 'api.brevo.com (HTTPS)',
      port: 443,
      user: sender.email,
      from: `${sender.name} <${sender.email}>`,
      appUrl: process.env.APP_URL || 'http://localhost:3000',
    };
  }
  const port = Number(process.env.SMTP_PORT || 587);
  return {
    configured: isSmtpConfigured(),
    provider: isSmtpConfigured() ? 'smtp' : 'none',
    host: process.env.SMTP_HOST || null,
    port,
    user: process.env.SMTP_USER || null,
    from: process.env.EMAIL_FROM || process.env.SMTP_USER || null,
    appUrl: process.env.APP_URL || 'http://localhost:3000',
  };
}

function getTransporter() {
  if (!isSmtpConfigured()) return null;
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 587);
    const secure =
      process.env.SMTP_SECURE === 'true' ? true : port === 465;

    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

function wrapTemplate({ tag, title, accent = '#00ff41', bodyHtml, ctaLabel, ctaUrl }) {
  const safeUrl = escapeHtml(ctaUrl || process.env.APP_URL || 'http://localhost:3000');
  const ctaBlock = ctaLabel
    ? `<div style="margin-top:28px;">
         <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;border:1px solid ${accent};color:${accent};background:rgba(0,255,65,0.08);text-decoration:none;font-family:'Courier New',monospace;font-size:13px;letter-spacing:1px;border-radius:4px;">
           $ ${escapeHtml(ctaLabel)}
         </a>
       </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#0a0a0f;color:#c8d0e0;font-family:'Courier New',Consolas,monospace;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0a0a0f;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#141820;border:1px solid #1e2535;border-top:3px solid ${accent};border-radius:8px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px;">
              <div style="font-size:12px;color:#4a5568;letter-spacing:2px;margin-bottom:6px;">[ <span style="color:#e8eaf0;font-weight:700;">GYM<span style="color:#00ff41;">ØS</span></span> ]</div>
              <div style="font-size:11px;color:${accent};letter-spacing:2px;margin-bottom:10px;">&gt; ${escapeHtml(tag)}</div>
              <h1 style="margin:0 0 20px 0;font-size:22px;color:#e8eaf0;letter-spacing:2px;font-family:'Courier New',monospace;">${escapeHtml(title)}</h1>
              <div style="font-size:13px;line-height:1.75;color:#c8d0e0;">
                ${bodyHtml}
              </div>
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px;background:#0f1117;border-top:1px solid #1e2535;font-size:11px;color:#4a5568;">
              // Automated message from GymOS Systems — Please do not reply directly.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendViaBrevo({ to, subject, html, text }) {
  const sender = getBrevoSender();
  const res = await fetch(BREVO_API_URL, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': process.env.BREVO_API_KEY,
    },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.message || `HTTP ${res.status}`;
    throw new Error(`Brevo API error: ${detail}`);
  }
  console.log(`[EMAIL][BREVO] ✓ Sent "${subject}" to ${to} (${data.messageId || 'ok'})`);
  return { sent: true, provider: 'brevo', messageId: data.messageId || null };
}

async function sendMail({ to, subject, html, text }) {
  // Strip CR/LF to prevent email header injection
  const safeTo = String(to).replace(/[\r\n]+/g, '').trim();
  const safeSubject = String(subject).replace(/[\r\n]+/g, ' ').trim();

  // Prefer Brevo HTTPS API (works on Render Free Tier where SMTP ports are blocked)
  if (isBrevoConfigured()) {
    return sendViaBrevo({ to: safeTo, subject: safeSubject, html, text });
  }

  const client = getTransporter();
  if (!client) {
    console.log(`[EMAIL] Email provider not configured — skipped "${safeSubject}" to ${safeTo}`);
    return { sent: false, skipped: true, reason: 'Email provider not configured' };
  }

  const from = process.env.EMAIL_FROM || `GymOS <${process.env.SMTP_USER}>`;
  const info = await client.sendMail({ from, to: safeTo, subject: safeSubject, html, text });
  console.log(`[EMAIL][SMTP] ✓ Sent "${safeSubject}" to ${safeTo} (${info.messageId})`);
  return { sent: true, provider: 'smtp', messageId: info.messageId };
}

async function sendWelcomeEmail(user) {
  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  const name = escapeHtml(user.name);
  const email = escapeHtml(user.email);
  const joinDate = escapeHtml(user.join_date || new Date().toISOString().split('T')[0]);

  const subject = 'Welcome to GymOS — Initialization Complete';
  const text = `Welcome to GymOS, ${user.name}!\n\nYour account (${user.email}) is active as of ${joinDate}.\nLog in at ${appUrl} to track attendance and manage your plan.\n\n— GymOS Systems`;
  const html = wrapTemplate({
    tag: 'user.initialize() — SUCCESS',
    title: `WELCOME, ${user.name.split(' ')[0].toUpperCase()}`,
    accent: '#00ff41',
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello <strong style="color:#e8eaf0;">${name}</strong>,</p>
      <p style="margin:0 0 16px 0;">Your GymOS membership account has been initialized and is ready to use.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#0f1117;border:1px solid #1e2535;border-radius:4px;font-size:12px;">
        <tr><td style="color:#4a5568;width:130px;">// EMAIL</td><td style="color:#e8eaf0;">${email}</td></tr>
        <tr><td style="color:#4a5568;">// JOIN_DATE</td><td style="color:#00ff41;">${joinDate}</td></tr>
        <tr><td style="color:#4a5568;">// STATUS</td><td style="color:#00d4ff;">ACTIVE</td></tr>
      </table>
      <p style="margin:16px 0 0 0;">Mark your daily attendance, monitor your streak, and upgrade your plan anytime from your dashboard.</p>
    `,
    ctaLabel: './open-dashboard',
    ctaUrl: appUrl,
  });

  return sendMail({ to: user.email, subject, html, text });
}

async function sendPlanConfirmationEmail(user, membership, { isFirstSubscription = false } = {}) {
  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  const accent = /^#[0-9a-f]{6}$/i.test(membership.badge_color || '')
    ? membership.badge_color
    : '#00d4ff';
  const name = escapeHtml(user.name);
  const firstName = escapeHtml((user.name || 'MEMBER').split(' ')[0].toUpperCase());
  const planName = escapeHtml(membership.plan_name);
  const price = escapeHtml(membership.price);
  const startDate = escapeHtml(membership.start_date);
  const endDate = escapeHtml(membership.end_date);

  const subject = isFirstSubscription
    ? `Welcome to GymOS — ${membership.plan_name} Plan Activated!`
    : `GymOS Plan Activated — ${membership.plan_name}`;
  const text = isFirstSubscription
    ? `Welcome to GymOS, ${user.name}!\n\nThank you for joining! Your ${membership.plan_name} plan (₹${membership.price}) is now active.\nStart Date: ${membership.start_date}\nExpires On: ${membership.end_date}\n\nVisit ${appUrl} to mark attendance and track your streak.\n\n— GymOS Systems`
    : `Hi ${user.name},\n\nYour ${membership.plan_name} plan (₹${membership.price}) is now active.\nStart Date: ${membership.start_date}\nExpires On: ${membership.end_date}\n\nManage your plan at ${appUrl}.\n\n— GymOS Systems`;
  const introHtml = isFirstSubscription
    ? `<p style="margin:0 0 14px 0;">Welcome to <strong style="color:#00ff41;">GymOS</strong>, <strong style="color:#e8eaf0;">${name}</strong>!</p>
       <p style="margin:0 0 16px 0;">Your account is initialized and your first subscription is now live. Here are your membership details:</p>`
    : `<p style="margin:0 0 14px 0;">Hello <strong style="color:#e8eaf0;">${name}</strong>,</p>
       <p style="margin:0 0 16px 0;">Your new gym configuration is live. Here are your membership details:</p>`;
  const html = wrapTemplate({
    tag: isFirstSubscription ? 'user.welcome() — SUBSCRIPTION ACTIVE' : 'plan.activate() — COMMITTED',
    title: isFirstSubscription ? `WELCOME, ${firstName}` : `${membership.plan_name} ACTIVATED`,
    accent,
    bodyHtml: `
      ${introHtml}
      <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#0f1117;border:1px solid #1e2535;border-radius:4px;font-size:12px;">
        <tr><td style="color:#4a5568;width:130px;">// PLAN</td><td style="color:${accent};font-weight:700;">${planName}</td></tr>
        <tr><td style="color:#4a5568;">// AMOUNT</td><td style="color:#00ff41;">₹${price}</td></tr>
        <tr><td style="color:#4a5568;">// START_DATE</td><td style="color:#e8eaf0;">${startDate}</td></tr>
        <tr><td style="color:#4a5568;">// EXPIRES_ON</td><td style="color:#e8eaf0;">${endDate}</td></tr>
      </table>
      <p style="margin:16px 0 0 0;">We'll automatically send you a reminder before your plan expires so you never lose your streak.</p>
    `,
    ctaLabel: isFirstSubscription ? './open-dashboard' : './view-membership',
    ctaUrl: appUrl,
  });

  return sendMail({ to: user.email, subject, html, text });
}

async function sendRenewalReminderEmail(user, membership, daysLeft) {
  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  const name = escapeHtml(user.name);
  const planName = escapeHtml(membership.plan_name);
  const price = escapeHtml(membership.price);
  const endDate = escapeHtml(membership.end_date);
  const whenText =
    daysLeft === 0
      ? 'today'
      : daysLeft === 1
      ? 'in 1 day'
      : `in ${daysLeft} days`;
  const accent = daysLeft <= 1 ? '#ff003c' : '#ffb800';

  const subject = `GymOS Renewal Reminder — ${membership.plan_name} expires ${whenText}`;
  const text = `Hi ${user.name},\n\nFriendly reminder: your ${membership.plan_name} plan expires ${whenText} (on ${membership.end_date}).\nRenew now at ${appUrl} (₹${membership.price}) to keep uninterrupted gym access and your attendance streak.\n\n— GymOS Systems`;
  const html = wrapTemplate({
    tag: `plan.renewal_warning(days_left=${daysLeft})`,
    title: `EXPIRES ${whenText.toUpperCase()}`,
    accent,
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello <strong style="color:#e8eaf0;">${name}</strong>,</p>
      <p style="margin:0 0 16px 0;">Your <strong style="color:#e8eaf0;">${planName}</strong> membership expires <strong style="color:${accent};">${escapeHtml(whenText)}</strong>.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#0f1117;border:1px solid #1e2535;border-radius:4px;font-size:12px;">
        <tr><td style="color:#4a5568;width:130px;">// PLAN</td><td style="color:#e8eaf0;">${planName}</td></tr>
        <tr><td style="color:#4a5568;">// EXPIRES_ON</td><td style="color:${accent};">${endDate}</td></tr>
        <tr><td style="color:#4a5568;">// RENEWAL_PRICE</td><td style="color:#00ff41;">₹${price}</td></tr>
      </table>
      <p style="margin:16px 0 0 0;">Renew before expiration to keep uninterrupted access to the gym floor and protect your streak.</p>
    `,
    ctaLabel: './renew-plan',
    ctaUrl: appUrl,
  });

  return sendMail({ to: user.email, subject, html, text });
}

async function sendPasswordResetEmail(user, code, expiryMinutes = 15) {
  const name = escapeHtml(user.name);
  const safeCode = escapeHtml(code);
  const subject = 'GymOS Password Reset Code';
  const text = `Hi ${user.name},\n\nYour GymOS password reset code is: ${code}\n\nThis code expires in ${expiryMinutes} minutes.\nIf you did not request a password reset, you can safely ignore this email.\n\n— GymOS Systems`;
  const html = wrapTemplate({
    tag: 'auth.password_reset()',
    title: 'PASSWORD RESET CODE',
    accent: '#00d4ff',
    bodyHtml: `
      <p style="margin:0 0 14px 0;">Hello <strong style="color:#e8eaf0;">${name}</strong>,</p>
      <p style="margin:0 0 18px 0;">Use the 6-digit verification code below to reset your GymOS password:</p>
      <div style="text-align:center;margin:20px 0;padding:18px;background:#0f1117;border:1px solid #00d4ff;border-radius:6px;">
        <span style="font-size:32px;font-weight:700;letter-spacing:10px;color:#00ff41;font-family:'Courier New',monospace;">${safeCode}</span>
      </div>
      <p style="margin:0 0 8px 0;font-size:12px;color:#ffb800;">⚠ This code expires in ${escapeHtml(expiryMinutes)} minutes and can only be used once.</p>
      <p style="margin:0;font-size:12px;color:#4a5568;">If you didn't request this reset, you can safely ignore this email—your password has not been changed.</p>
    `,
  });

  return sendMail({ to: user.email, subject, html, text });
}

async function sendTestEmail(toEmail) {
  const subject = 'GymOS SMTP Test — Email Delivery Online';
  const text = `Success! Your GymOS automated email system is configured and working.\nTimestamp: ${new Date().toISOString()}`;
  const html = wrapTemplate({
    tag: 'email.ping() — PONG',
    title: 'EMAIL SYSTEM ONLINE',
    accent: '#00ff41',
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Your GymOS SMTP configuration is working properly.</p>
      <p style="margin:0;color:#4a5568;">Timestamp: <span style="color:#00d4ff;">${escapeHtml(new Date().toISOString())}</span></p>
    `,
  });

  return sendMail({ to: toEmail, subject, html, text });
}

module.exports = {
  isEmailConfigured,
  getEmailConfigSummary,
  sendWelcomeEmail,
  sendPlanConfirmationEmail,
  sendRenewalReminderEmail,
  sendPasswordResetEmail,
  sendTestEmail,
};
