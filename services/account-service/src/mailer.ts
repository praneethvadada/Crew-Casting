import nodemailer from 'nodemailer';
import type { Logger } from '@ccs/shared';
import { config } from './config.js';

const transport = nodemailer.createTransport({
  host: config.SMTP_HOST,
  port: config.SMTP_PORT,
  secure: config.SMTP_SECURE,
  auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
});

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Branded, table-based email layout (renders consistently across mail clients). */
function layout(title: string, bodyHtml: string, cta?: { label: string; href: string }) {
  return `<!doctype html><html><body style="margin:0;background:#0b0a09;font-family:Georgia,'Times New Roman',serif;color:#e9e2d4">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0a09;padding:40px 16px">
  <tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
      <tr><td style="padding:0 0 28px;text-align:center;letter-spacing:.32em;font-size:12px;color:#c9a24b">CANADA CASTING STUDIO</td></tr>
      <tr><td style="border-top:1px solid #3a3122;border-bottom:1px solid #3a3122;padding:36px 8px">
        <h1 style="margin:0 0 18px;font-weight:400;font-size:26px;color:#f4ecdb">${esc(title)}</h1>
        <div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#cfc6b5">${bodyHtml}</div>
        ${cta ? `<p style="margin:28px 0 0"><a href="${esc(cta.href)}" style="display:inline-block;background:#c9a24b;color:#140f06;text-decoration:none;font-family:Helvetica,Arial,sans-serif;font-size:13px;letter-spacing:.14em;text-transform:uppercase;padding:14px 26px">${esc(cta.label)}</a></p>` : ''}
      </td></tr>
      <tr><td style="padding:24px 0 0;text-align:center;font-family:Helvetica,Arial,sans-serif;font-size:11px;color:#7d7466">Canada Casting Studio Inc. · Cinema. Talent. Casting. Opportunity.<br/>You are receiving this because you have an account with us.</td></tr>
    </table>
  </td></tr></table></body></html>`;
}

type Template = (d: Record<string, any>) => { subject: string; html: string; text: string };

const templates: Record<string, Template> = {
  'verify-email': (d) => ({
    subject: `${d.code} is your Canada Casting Studio verification code`,
    text: `Hi ${d.firstName}, your verification code is ${d.code}. It expires in 15 minutes.`,
    html: layout('Verify your email', `<p>Hi ${esc(d.firstName)},</p><p>Enter this code to verify your email address:</p>
      <p style="font-family:Georgia,serif;font-size:34px;letter-spacing:.3em;color:#f4ecdb;margin:18px 0">${esc(d.code)}</p>
      <p>The code expires in 15 minutes. If you didn't create an account, you can ignore this email.</p>`),
  }),
  'password-reset': (d) => ({
    subject: 'Reset your Canada Casting Studio password',
    text: `Hi ${d.firstName}, reset your password here (valid 30 minutes): ${d.link}`,
    html: layout('Reset your password', `<p>Hi ${esc(d.firstName)},</p><p>We received a request to reset your password. This link is valid for 30 minutes.</p><p>If you didn't request this, no action is needed.</p>`, { label: 'Choose a new password', href: d.link }),
  }),
  notification: (d) => ({
    subject: d.title,
    text: `${d.body}${d.link ? `\n\n${d.link}` : ''}`,
    html: layout(d.title, `<p>${esc(d.body)}</p>`, d.link ? { label: d.cta ?? 'Open Canada Casting Studio', href: d.link } : undefined),
  }),
};

export async function sendTemplate(log: Logger, to: string, template: string, data: Record<string, unknown>) {
  const t = templates[template];
  if (!t) throw new Error(`Unknown email template ${template}`);
  const msg = t(data);
  await transport.sendMail({ from: config.MAIL_FROM, to, ...msg });
  log.info({ template }, 'email sent');
}
