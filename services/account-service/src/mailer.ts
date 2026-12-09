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

/**
 * Branded, table-based email layout (renders consistently across mail clients).
 * "Fresh green" theme: white card on a soft green wash, green action button,
 * sans-serif type (mail clients cannot load Inter, so the system stack is used).
 */
const FONT = "-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
function layout(title: string, bodyHtml: string, cta?: { label: string; href: string }) {
  return `<!doctype html><html><body style="margin:0;background:#f5f8f2;font-family:${FONT};color:#1c1f1b">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f8f2;padding:40px 16px">
  <tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
      <tr><td style="padding:0 0 20px;font-size:20px;font-weight:700;color:#3a5e2a">Canada Casting Studio</td></tr>
      <tr><td style="background:#ffffff;border:1px solid #e6e9e2;border-radius:16px;padding:36px 32px">
        <h1 style="margin:0 0 18px;font-weight:700;font-size:26px;line-height:1.25;color:#1c1f1b">${esc(title)}</h1>
        <div style="font-size:17px;line-height:1.65;color:#3f453d">${bodyHtml}</div>
        ${cta ? `<p style="margin:28px 0 0"><a href="${esc(cta.href)}" style="display:inline-block;background:#4f7a3a;color:#ffffff;text-decoration:none;font-size:16px;font-weight:600;padding:14px 26px;border-radius:12px">${esc(cta.label)}</a></p>` : ''}
      </td></tr>
      <tr><td style="padding:22px 0 0;font-size:14px;line-height:1.6;color:#636a60">Canada Casting Studio Inc.<br/>You are receiving this because you have an account with us.</td></tr>
    </table>
  </td></tr></table></body></html>`;
}

type Template = (d: Record<string, any>) => { subject: string; html: string; text: string };

const templates: Record<string, Template> = {
  'verify-email': (d) => ({
    subject: `${d.code} is your Canada Casting Studio verification code`,
    text: `Hi ${d.firstName}, your verification code is ${d.code}. It expires in 15 minutes.`,
    html: layout('Verify your email', `<p>Hi ${esc(d.firstName)},</p><p>Enter this code to verify your email address:</p>
      <p style="display:inline-block;font-size:34px;font-weight:700;letter-spacing:.3em;color:#3a5e2a;background:#dcebcd;border-radius:12px;padding:12px 22px;margin:18px 0">${esc(d.code)}</p>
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
