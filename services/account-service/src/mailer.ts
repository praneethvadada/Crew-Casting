import nodemailer from 'nodemailer';
import type { Logger } from '@ccs/shared';
import { config } from './config.js';

/**
 * One SMTP mailbox sends every email on the platform (sign-up codes, password resets,
 * notifications). In production it logs in to the Hostinger mailbox admin@canadacastingstudio.com
 * (smtp.hostinger.com, port 465 with SSL) and sends as its alias otp@canadacastingstudio.com
 * (SMTP_USER = the mailbox, MAIL_FROM = the alias); in development it is Mailpit. A send that fails
 * throws, and the event queue retries it.
 */
const transport = nodemailer.createTransport({
  host: config.SMTP_HOST,
  port: config.SMTP_PORT,
  secure: config.SMTP_SECURE,
  auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
  // Fail fast when the mail server does not answer: a verification code is sent while the
  // member waits on the page (see /internal/email/send), other emails from a queue worker.
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000,
});

const addressOf = (s: string | undefined) => (s?.match(/<([^>]+)>/)?.[1] ?? s ?? '').trim().toLowerCase();

/**
 * Logs at start-up whether the mail server accepts the connection and login, so a wrong
 * password shows in the logs straight away instead of at the first sign-up. Never throws.
 * The sender (MAIL_FROM) may be an alias of the login mailbox; the mail server refuses
 * a sender that is neither, and that shows as a failed send in the logs.
 */
export async function checkMailer(log: Logger) {
  const from = addressOf(config.MAIL_FROM);
  const user = addressOf(config.SMTP_USER) || undefined;
  try {
    await transport.verify();
    log.info({ host: config.SMTP_HOST, port: config.SMTP_PORT, secure: config.SMTP_SECURE, user, from }, 'mail server ready');
  } catch (err) {
    log.error({ err, host: config.SMTP_HOST, port: config.SMTP_PORT, secure: config.SMTP_SECURE }, 'mail server check failed: emails (sign-up codes included) will not be sent until SMTP_* is fixed');
  }
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Branded, table-based email layout (renders consistently across mail clients).
 * "Fresh green" theme: white card on a soft green wash, green action button,
 * sans-serif type (mail clients cannot load Inter, so the system stack is used).
 */
const FONT = "-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
function layout(title: string, bodyHtml: string, cta?: { label: string; href: string }) {
  return `<!doctype html><html><body style="margin:0;background:#f1f2f6;font-family:${FONT};color:#1b1f27">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f2f6;padding:40px 16px">
  <tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
      <tr><td style="padding:0 0 20px;font-size:20px;font-weight:700;color:#0b6a9e">Canada Casting Studio</td></tr>
      <tr><td style="background:#ffffff;border:1px solid #e4e5ea;border-radius:16px;padding:36px 32px">
        <h1 style="margin:0 0 18px;font-weight:700;font-size:26px;line-height:1.25;color:#1b1f27">${esc(title)}</h1>
        <div style="font-size:17px;line-height:1.65;color:#3a414d">${bodyHtml}</div>
        ${cta ? `<p style="margin:28px 0 0"><a href="${esc(cta.href)}" style="display:inline-block;background:#3db8f6;color:#0f2d45;text-decoration:none;font-size:16px;font-weight:600;padding:14px 26px;border-radius:12px">${esc(cta.label)}</a></p>` : ''}
      </td></tr>
      <tr><td style="padding:22px 0 0;font-size:14px;line-height:1.6;color:#5b6270">Canada Casting Studio Inc.<br/>You are receiving this because you have an account with us.</td></tr>
    </table>
  </td></tr></table></body></html>`;
}

type Template = (d: Record<string, any>) => { subject: string; html: string; text: string };

const templates: Record<string, Template> = {
  'verify-email': (d) => ({
    subject: `${d.code} is your Canada Casting Studio verification code`,
    text: `Hi ${d.firstName}, your verification code is ${d.code}. It expires in 15 minutes.`,
    html: layout('Verify your email', `<p>Hi ${esc(d.firstName)},</p><p>Enter this code to verify your email address:</p>
      <p style="display:inline-block;font-size:34px;font-weight:700;letter-spacing:.3em;color:#0b6a9e;background:#d6eefc;border-radius:12px;padding:12px 22px;margin:18px 0">${esc(d.code)}</p>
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

/**
 * Turns a failed send into a reason and a sentence a member can read. Mail-server internals
 * (login errors, raw responses) go to the log, not to the page; the one exception is a
 * recipient's server refusing the address, because that tells the member what to fix.
 */
export function mailFailure(err: any, to: string): { reason: 'email_rejected' | 'email_not_sent'; message: string } {
  const code = String(err?.code ?? '');
  const status = Number(err?.responseCode ?? 0);
  if (code === 'EENVELOPE' && /RCPT/i.test(String(err?.command ?? '')) && status >= 500) {
    const said = String(err?.response ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
    return { reason: 'email_rejected', message: `The email server for ${to} refused the address${said ? ` ("${said}")` : ''}. Check the address is correct.` };
  }
  const why =
    code === 'EAUTH' ? 'Our email service refused our sign-in'
    : ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNREFUSED'].includes(code) ? 'Our email service could not be reached'
    : code === 'EENVELOPE' || code === 'EMESSAGE' ? 'Our email service refused the message'
    : 'Our email service returned an error';
  return { reason: 'email_not_sent', message: `${why}. Please try again in a few minutes.` };
}

export async function sendTemplate(log: Pick<Logger, 'info'>, to: string, template: string, data: Record<string, unknown>) {
  const t = templates[template];
  if (!t) throw new Error(`Unknown email template ${template}`);
  const msg = t(data);
  const info = await transport.sendMail({ from: config.MAIL_FROM, to, ...msg });
  // Which server took it and what it answered, so "sent but never arrived" can be traced
  // (for example a preview still pointed at its Mailpit test mailbox). No recipient address.
  log.info({ template, host: config.SMTP_HOST, response: info.response, messageId: info.messageId }, 'email sent');
}
