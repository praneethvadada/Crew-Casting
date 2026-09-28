import type { Db, EventBus, Logger } from '@ccs/shared';
import { sendTemplate } from './mailer.js';
import { config } from './config.js';

/** Runs `fn` once per event id (at-least-once delivery → exactly-once effect). */
async function once(db: Db, eventId: string, fn: () => Promise<void>) {
  const r = await db.query('INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING', [eventId]);
  if (!r.rowCount) return;
  try {
    await fn();
  } catch (err) {
    await db.query('DELETE FROM processed_events WHERE event_id = $1', [eventId]);
    throw err;
  }
}

export function startConsumers(db: Db, bus: EventBus, log: Logger) {
  const web = config.PUBLIC_WEB_URL;

  async function notify(userId: string, n: { type: string; title: string; body: string; link?: string; dedupeKey?: string; email?: boolean; pref?: 'email_opportunities' | 'email_messages' | 'email_registration' }) {
    const r = await db.query(
      `INSERT INTO notifications (user_id, type, title, body, link, dedupe_key) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (dedupe_key) DO NOTHING`,
      [userId, n.type, n.title, n.body, n.link ?? null, n.dedupeKey ?? null],
    );
    if (!r.rowCount || !n.email) return;
    const p = (await db.query(
      `SELECT p.email, coalesce(np.email_opportunities, true) AS email_opportunities, coalesce(np.email_messages, true) AS email_messages, coalesce(np.email_registration, true) AS email_registration
       FROM profiles p LEFT JOIN notification_preferences np ON np.user_id = p.user_id WHERE p.user_id = $1`, [userId],
    )).rows[0];
    if (!p || (n.pref && p[n.pref] === false)) return;
    await sendTemplate(log, p.email, 'notification', { title: n.title, body: n.body, link: n.link ? `${web}${n.link}` : web });
  }

  bus.subscribe('account', {
    UserRegistered: async (e, env) => once(db, env.id, async () => {
      await db.query(
        `INSERT INTO profiles (user_id, email, first_name, last_name, data) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id) DO NOTHING`,
        [e.userId, e.email, e.firstName, e.lastName, { first_name: e.firstName, last_name: e.lastName, email: e.email }],
      );
      for (const c of e.consents) {
        await db.query('INSERT INTO consents (user_id, document_type, document_version, consent_type, ip) VALUES ($1,$2,$3,$4,$5)', [e.userId, c.documentType, c.documentVersion, c.consentType ?? 'explicit', e.ip ?? null]);
      }
      await notify(e.userId, { type: 'welcome', title: 'Welcome to Canada Casting Studio', body: 'Start by building your Master Casting Profile — it is the foundation of every role you register for.', link: '/studio/profile', dedupeKey: `welcome:${e.userId}` });
    }),
    EmailVerified: async (e) => { await db.query('UPDATE profiles SET email_verified = true WHERE user_id = $1', [e.userId]); },
    EmailRequested: async (e) => sendTemplate(log, e.to, e.template, e.data),
    NotificationRequested: async (e, env) => notify(e.userId, { type: e.type, title: e.title, body: e.body, link: e.link, email: e.email, dedupeKey: `nr:${env.id}`, pref: e.type === 'opportunity' ? 'email_opportunities' : undefined }),
    PaymentSucceeded: async (e) => notify(e.userId, { type: 'payment', title: 'Payment received', body: `We received your payment of ${(e.amountCents / 100).toFixed(2)} ${e.currency}. Receipt ${e.receiptNumber}.`, link: '/studio/payments', dedupeKey: `pay-ok:${e.paymentId}`, email: true, pref: 'email_registration' }),
    PaymentFailed: async (e) => notify(e.userId, { type: 'payment', title: 'Payment was not completed', body: 'Your payment could not be completed. No charge was made — you can try again at any time.', link: e.registrationId ? `/studio/registrations/${e.registrationId}` : '/studio', dedupeKey: `pay-fail:${e.paymentId}` }),
    PaymentRefunded: async (e) => notify(e.userId, { type: 'payment', title: 'Refund issued', body: `A refund of ${(e.amountCents / 100).toFixed(2)} has been issued to your original payment method.`, link: '/studio/payments', dedupeKey: `refund:${e.paymentId}:${e.amountCents}`, email: true }),
    RoleActivated: async (e) => notify(e.userId, { type: 'registration', title: `Your ${e.roleName} registration is active`, body: `You are now visible to casting for ${e.roleName} roles until ${new Date(e.expiresAt).toLocaleDateString('en-CA', { dateStyle: 'long' })}.`, link: `/studio/registrations/${e.registrationId}`, dedupeKey: `active:${e.registrationId}:${e.expiresAt}`, email: true, pref: 'email_registration' }),
    RegistrationVerificationRequired: async (e) => notify(e.userId, { type: 'registration', title: `${e.roleName} registration under review`, body: 'Payment received. Our team is verifying your registration and will activate it shortly.', link: `/studio/registrations/${e.registrationId}`, dedupeKey: `verify:${e.registrationId}` }),
    RegistrationExpiring: async (e) => notify(e.userId, { type: 'expiry', title: `${e.roleName} registration expires soon`, body: `Renew before ${new Date(e.expiresAt).toLocaleDateString('en-CA', { dateStyle: 'long' })} to stay visible to casting. Your profile and media are kept.`, link: `/studio/registrations/${e.registrationId}`, dedupeKey: `expiring:${e.registrationId}:${e.expiresAt}`, email: true, pref: 'email_registration' }),
    RegistrationExpired: async (e, env) => notify(e.userId, { type: 'expiry', title: `${e.roleName} registration has expired`, body: 'Renew anytime — your master profile and role information are saved.', link: `/studio/registrations/${e.registrationId}`, dedupeKey: `expired:${e.registrationId}:${env.occurredAt.slice(0, 10)}`, email: true, pref: 'email_registration' }),
    RolePublished: async () => { /* reserved: announce new casting categories */ },
    MediaProcessingCompleted: async (e) => {
      if (e.status !== 'ready') await notify(e.userId, { type: 'media', title: 'A file could not be processed', body: e.error ?? 'Please try uploading it again in a supported format.', link: '/studio/media', dedupeKey: `media:${e.assetId}` });
    },
    MessageSent: async (e) => notify(e.recipientUserId, { type: 'message', title: `New message: ${e.subject}`, body: `${e.fromName} sent you a message.`, link: `/studio/messages/${e.threadId}`, dedupeKey: `msg:${e.messageId}`, email: true, pref: 'email_messages' }),
  });
}
