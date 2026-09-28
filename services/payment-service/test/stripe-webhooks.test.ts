// Offline check of Stripe webhook handling: events signed with the Stripe
// library itself must be accepted; tampered, unsigned or foreign-signed ones rejected.
// Run: npm test -w @ccs/payment-service   (no Stripe account or network needed)
import Stripe from 'stripe';
import { StripeProvider } from '../src/providers/stripe.js';
const secret = 'whsec_test_local_only';
const provider = new StripeProvider('sk_test_dummy_for_signature_check', secret);
const stripe = new Stripe('sk_test_dummy_for_signature_check');
const sign = (payload: string, s = secret) => stripe.webhooks.generateTestHeaderString({ payload, secret: s });
const event = (type: string) => JSON.stringify({ id: 'evt_test_1', object: 'event', type, data: { object: { id: 'cs_test_123', object: 'checkout.session' } } });
const results: string[] = [];
const ok = (c: boolean, l: string) => { results.push(`${c ? 'PASS' : 'FAIL'} ${l}`); if (!c) process.exitCode = 1; };

const p1 = event('checkout.session.completed');
const n1 = await provider.parseWebhook(Buffer.from(p1), { 'stripe-signature': sign(p1) });
ok(n1?.eventId === 'evt_test_1' && n1.providerRef === 'cs_test_123', 'genuine signed checkout.session.completed is accepted');
const tampered = p1.replace('cs_test_123', 'cs_test_999');
await provider.parseWebhook(Buffer.from(tampered), { 'stripe-signature': sign(p1) }).then(() => ok(false, 'tampered body rejected'), () => ok(true, 'tampered body is rejected'));
await provider.parseWebhook(Buffer.from(p1), { 'stripe-signature': sign(p1, 'whsec_wrong') }).then(() => ok(false, 'wrong secret'), () => ok(true, 'signature from another secret is rejected'));
await provider.parseWebhook(Buffer.from(p1), {}).then(() => ok(false, 'missing sig'), () => ok(true, 'missing signature is rejected'));
const p2 = event('customer.created');
ok((await provider.parseWebhook(Buffer.from(p2), { 'stripe-signature': sign(p2) })) === null, 'unrelated event types are ignored');
for (const t of ['checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired']) {
  const p = event(t); ok((await provider.parseWebhook(Buffer.from(p), { 'stripe-signature': sign(p) }))?.type === t, `${t} is handled`);
}
console.log(results.join('\n'));
