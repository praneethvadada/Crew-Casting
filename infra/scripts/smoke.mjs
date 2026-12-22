#!/usr/bin/env node
// End-to-end smoke test through the API gateway (dev stack + Mailpit + mock payments).
// Walks the complete talent journey and core admin operations.
import { loadEnv } from './env.mjs';

// ENV_FILE picks the settings of the stack under test (default .env = dev; e.g. .env.preview).
const env = loadEnv(process.env.ENV_FILE ?? '.env');
const API = process.env.API ?? 'http://localhost:4000/api/v1';
const MAILPIT = process.env.MAILPIT ?? 'http://localhost:8025';
let cookie = '';
let gate = '';
let passed = 0;

async function call(method, path, body, token, { raw = false } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie || gate ? { cookie: [gate, cookie.startsWith('ccs_site=') ? '' : cookie].filter(Boolean).join('; ') } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set?.startsWith('ccs_site=')) gate = set.split(';')[0];
  else if (set) cookie = set.split(';')[0];
  const data = raw ? res : await res.json().catch(() => ({}));
  return { status: res.status, data };
}
function ok(cond, label, extra) {
  if (!cond) { console.error(`✗ ${label}`, extra !== undefined ? JSON.stringify(extra, null, 2).slice(0, 1500) : ''); process.exit(1); }
  passed++; console.log(`✓ ${label}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function upload(token, { name, type, bytes, context = 'profile', registrationId, fieldKey }) {
  const r = await call('POST', '/media/uploads', { filename: name, mimeType: type, sizeBytes: bytes.length, context, registrationId, fieldKey }, token);
  ok(r.status === 201, `request upload ${name}`, r.data);
  const put = await fetch(r.data.upload.url, { method: 'PUT', headers: r.data.upload.headers, body: bytes });
  ok(put.ok, `direct PUT to S3 ${name} (${put.status})`, await put.text());
  const c = await call('POST', `/media/uploads/${r.data.asset.id}/complete`, {}, token);
  ok(c.status === 200, `complete upload ${name}`, c.data);
  for (let i = 0; i < 40; i++) {
    const a = await call('GET', `/media/assets/${r.data.asset.id}`, null, token);
    if (['ready', 'failed', 'rejected'].includes(a.data.asset?.status)) return a.data.asset;
    await sleep(250);
  }
  throw new Error('processing timeout');
}

// ── 0. Site passcode and monetization ──────────────────────────────────────
const sitePasscode = process.env.SITE_PASSCODE ?? env.SITE_PASSCODE;
if (sitePasscode) {
  ok((await call('GET', '/hiring/roles')).status === 403, 'site is locked without the passcode');
  const un = await call('POST', '/site/unlock', { passcode: sitePasscode });
  ok(un.status === 200 && gate.startsWith('ccs_site='), 'passcode unlocks the site');
}
const boss = await call('POST', '/auth/login', { email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD });
ok(boss.status === 200, 'admin login for settings');
// Casting roles are off by default (nothing is deleted); the role journey below needs them switched on.
const rolesSwitch = (castingRolesEnabled) => call('PUT', '/hiring/admin/settings', { castingRolesEnabled }, boss.data.accessToken);
await rolesSwitch(false);
const noRoles = await call('GET', '/hiring/roles');
ok(noRoles.status === 200 && noRoles.data.roles.length === 0, 'casting roles off (the default): the public catalogue is empty');
ok((await call('GET', '/hiring/settings/public')).data.settings.castingRolesEnabled === false, 'public settings report casting roles off');
ok((await rolesSwitch(true)).status === 200 && (await call('GET', '/hiring/roles')).data.roles.length > 0, 'casting roles switched on for the role journey');
const cfgLoaded = await call('GET', '/hiring/admin/settings', null, boss.data.accessToken);
ok(cfgLoaded.status === 200 && !Object.keys(cfgLoaded.data.settings).some((k) => k.includes('.')), 'the settings page is not handed internal flags', Object.keys(cfgLoaded.data.settings));
ok((await call('PUT', '/hiring/admin/settings', cfgLoaded.data.settings, boss.data.accessToken)).status === 200, 'the settings page can save everything it loads');
const monetize = (monetizationEnabled) => call('PUT', '/hiring/admin/settings', { monetizationEnabled }, boss.data.accessToken);
await monetize(false);
const free = await call('GET', '/hiring/roles');
ok(free.data.roles.every((r) => r.feeCents === 0 && r.quote.totalCents === 0), 'monetization off: no amounts in the public catalogue');
ok((await monetize(true)).status === 200, 'monetization turned on for the paid journey');
cookie = '';

// ── 1. Public catalogue ─────────────────────────────────────────────────────
const roles = await call('GET', '/hiring/roles');
ok(roles.status === 200 && roles.data.roles.length >= 8, `public roles listed (${roles.data.roles?.length})`);
const legal = await call('GET', '/accounts/legal');
ok(legal.data.documents.length === 3, 'current legal documents published');
ok((await call('GET', '/hiring/me/registrations')).status === 401, 'protected route rejects anonymous');
ok((await call('GET', '/hiring/internal/forms/master')).status === 404, 'internal routes unreachable via gateway');

// ── 2. Signup with versioned consent ────────────────────────────────────────
const email = `talent.${Date.now()}@example.com`;
const consents = legal.data.documents.map((d) => ({ documentType: d.type, documentVersion: d.version }));
const bad = await call('POST', '/auth/signup', { email, password: 'Cinema2026!', firstName: 'Maya', lastName: 'Singh', consents: [{ documentType: 'terms', documentVersion: '0.1' }] });
ok(bad.status === 422, 'signup rejects outdated consent version');
const signup = await call('POST', '/auth/signup', { email, password: 'Cinema2026!', firstName: 'Maya', lastName: 'Singh', consents });
ok(signup.status === 201 && signup.data.accessToken, 'signup issues access token + refresh cookie', signup.data);
let token = signup.data.accessToken;

// ── 3. Email verification via OTP (read from Mailpit) ───────────────────────
let code;
for (let i = 0; i < 30 && !code; i++) {
  await sleep(300);
  const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
  const m = list.messages?.find((x) => /verification code/.test(x.Subject));
  if (m) code = m.Subject.match(/(\d{6})/)[1];
}
ok(code, 'verification email delivered');
const v = await call('POST', '/auth/verify-email/confirm', { code }, token);
ok(v.status === 200 && v.data.user.emailVerified, 'email verified');
token = v.data.accessToken;
const ref = await call('POST', '/auth/refresh');
ok(ref.status === 200 && ref.data.accessToken, 'refresh token rotation');
token = ref.data.accessToken;

// ── 4. Master profile (dynamic form) + media ────────────────────────────────
await sleep(500);
const prof = await call('GET', '/accounts/me/profile', null, token);
ok(prof.status === 200 && prof.data.form?.steps?.length === 4, 'master profile + published master form', prof.data);
// The member number is the moment of joining: yyyyMMdd + mm + ss + SSS in UTC, kept as text.
const mno = prof.data.profile?.memberNo;
const joinedAt = typeof mno === 'string' && /^\d{15}$/.test(mno) ? Date.UTC(+mno.slice(0, 4), +mno.slice(4, 6) - 1, +mno.slice(6, 8)) : NaN;
ok(Math.abs(Date.now() - joinedAt) < 2 * 86_400_000, 'member number is 15 digits of text: the date of joining, then minute, second and millisecond', prof.data.profile);
const mr = await call('PUT', '/accounts/me/member-roles', { roles: [{ label: 'Actor', description: '' }, { label: 'Voice artist', description: 'Animation and commercials' }, { label: 'actor', description: '' }] }, token);
ok(mr.status === 200 && mr.data.profile.memberRoles.length === 2 && mr.data.profile.memberRoles[1].label === 'Voice artist', 'member roles: preset + own role saved, duplicates dropped', mr.data);
const mrBad = await call('PUT', '/accounts/me/member-roles', { roles: [{ label: '  ', description: 'x' }] }, token);
ok([400, 422].includes(mrBad.status), 'member roles: blank role name rejected', mrBad.data);
const tc = await call('GET', '/hiring/talent-categories', null, token);
ok(tc.status === 200 && tc.data.categories.length >= 9 && ['single', 'multiple'].includes(tc.data.mode), 'talent categories are listed for members with a single/multiple rule', tc.data);
const tcSave = await call('PUT', '/accounts/me/profile', { data: { talent_categories: [tc.data.categories[0].slug] } }, token);
ok(tcSave.status === 200 && tcSave.data.profile.talentCategories.length === 1, 'member saves a talent category');
const tcBad = await call('PUT', '/accounts/me/profile', { data: { talent_categories: ['not-a-category'] } }, token);
ok(tcBad.status === 422, 'unknown talent category rejected', tcBad.data);
const sharp = (await import('../../services/media-service/node_modules/sharp/lib/index.js').catch(() => import('sharp'))).default;
// The test photo carries EXIF metadata, which must not survive in storage.
const jpeg = await sharp({ create: { width: 900, height: 1200, channels: 3, background: '#7a5c2e' } }).withExif({ IFD0: { Copyright: 'CCS-SMOKE-EXIF', Artist: 'Test Camera' } }).jpeg().toBuffer();
ok(!!(await sharp(jpeg).metadata()).exif, 'test photo carries EXIF metadata before upload');
const headshot = await upload(token, { name: 'headshot.jpg', type: 'image/jpeg', bytes: jpeg, fieldKey: 'headshot' });
ok(headshot.status === 'ready' && headshot.variants?.thumb, 'image processed into responsive variants', headshot);
{
  const { S3Client, GetObjectCommand } = await import('@aws-sdk/client-s3');
  const s3 = new S3Client({ region: env.S3_REGION, endpoint: env.S3_PUBLIC_ENDPOINT || env.S3_ENDPOINT || undefined, forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }, requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' });
  const obj = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: `public-approved-media/${signup.data.user.id}/${headshot.id}/original.jpg` }));
  const stored = Buffer.from(await obj.Body.transformToByteArray());
  ok(!(await sharp(stored).metadata()).exif, 'stored original photo has EXIF/GPS metadata removed');
}
const fake = await upload(token, { name: 'fake.jpg', type: 'image/jpeg', bytes: Buffer.from('%PDF-1.4 not really an image '.repeat(20)), fieldKey: 'headshot' });
ok(fake.status === 'rejected', 'content sniffing rejects a mislabeled file');

const blocked = await call('POST', '/hiring/me/registrations', { roleId: roles.data.roles[0].id }, token);
ok(blocked.status === 422 && blocked.data.error.details?.reason === 'profile_incomplete', 'role registration blocked until master profile is complete');
const partial = await call('PUT', '/accounts/me/profile', { data: { gender: 'female', height: 999 }, stepKey: 'step_1' }, token);
ok(partial.data.errors?.height, 'partial save reports field errors');
const save = await call('PUT', '/accounts/me/profile', {
  data: {
    first_name: 'Maya', last_name: 'Singh', date_of_birth: '1994-05-12', gender: 'female', talent_categories: ['principals'], phone: '+1 416 555 0134', email,
    location: { city: 'Toronto', province: 'Ontario', country: 'Canada' }, height: 168, playing_age: '26–34',
    experience_level: 'experienced', union_status: ['ACTRA'], languages: ['English', 'Punjabi', 'Hindi'],
    bio: 'Maya Singh is a Toronto-based actor trained at George Brown Theatre School, with credits across independent film and episodic television.',
    special_skills: ['Dance', 'Accents & dialects'], headshot: [headshot.id], work_eligibility: 'citizen',
    casting_visibility_consent: { accepted: true, acceptedAt: new Date().toISOString() }, signature: { mode: 'typed', value: 'Maya Singh', signedAt: new Date().toISOString() },
  },
}, token);
ok(save.status === 200 && Object.keys(save.data.errors).length === 0, `profile saved (completion ${save.data.profile?.completion}%)`, save.data.errors);
const submit = await call('POST', '/accounts/me/profile/submit', {}, token);
ok(submit.status === 200 && submit.data.profile.completion === 100, 'master profile complete', submit.data);

// ── 5. Role registration → payment → activation ─────────────────────────────
const actor = roles.data.roles.find((r) => r.slug === 'principal-actor');
ok(actor.quote.totalCents === 33900, `pricing: CAD 300 + 13% HST = ${actor.quote.totalCents / 100}`);
const reg = await call('POST', '/hiring/me/registrations', { roleId: actor.id }, token);
ok(reg.status === 201 && reg.data.registration.status === 'draft', 'registration started (draft)');
const regId = reg.data.registration.id;
const early = await call('POST', `/hiring/me/registrations/${regId}/checkout`, {}, token);
ok(early.status === 409, 'cannot pay before completing role form');
const incomplete = await call('POST', `/hiring/me/registrations/${regId}/submit`, {}, token);
ok(incomplete.status === 422 && incomplete.data.error.details.fields.acting_reel, 'role form requires acting reel');

const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypisom'), Buffer.alloc(0x14), Buffer.from('fake video payload '.repeat(50))]);
const reel = await upload(token, { name: 'reel.mp4', type: 'video/mp4', bytes: mp4, context: 'registration', registrationId: regId, fieldKey: 'acting_reel' });
ok(['ready', 'failed'].includes(reel.status), `video accepted for processing (${reel.status})`);
const regSave = await call('PUT', `/hiring/me/registrations/${regId}`, { data: { years_acting: 9, training: 'George Brown Theatre School; Meisner intensive', acting_reel: [reel.id], availability: 'Flexible' } }, token);
const reelOk = reel.status === 'ready';
if (!reelOk) console.log('  (synthetic MP4 not transcodable here — using headshot-free path)');
const sub = await call('POST', `/hiring/me/registrations/${regId}/submit`, {}, token);
if (reelOk) ok(sub.status === 200 && sub.data.registration.status === 'form_completed', 'role form completed', sub.data);
else {
  ok(sub.status === 422, 'failed media blocks submission');
  // Upload a real playable file is out of scope for the smoke test; swap to a role without mandatory video.
}

let activeRegId = regId;
let activeRoleId = actor.id; // the role whose registration becomes active
if (!reelOk) {
  const bg = roles.data.roles.find((r) => r.slug === 'background-artist');
  const r2 = await call('POST', '/hiring/me/registrations', { roleId: bg.id }, token);
  activeRegId = r2.data.registration.id;
  activeRoleId = bg.id;
  const photo = await upload(token, { name: 'full.jpg', type: 'image/jpeg', bytes: jpeg, context: 'registration', registrationId: activeRegId, fieldKey: 'full_length_photo' });
  await call('PUT', `/hiring/me/registrations/${activeRegId}`, { data: { available_days: ['Monday', 'Friday'], notice: '24 hours', full_length_photo: [photo.id] } }, token);
  const s2 = await call('POST', `/hiring/me/registrations/${activeRegId}/submit`, {}, token);
  ok(s2.status === 200, 'background artist form completed', s2.data);
}

const checkout = await call('POST', `/hiring/me/registrations/${activeRegId}/checkout`, {}, token);
ok(checkout.status === 200 && checkout.data.payment.checkoutUrl, 'checkout created via payment service', checkout.data);
const again = await call('POST', `/hiring/me/registrations/${activeRegId}/checkout`, {}, token);
ok(again.data.payment.id === checkout.data.payment.id, 'checkout is idempotent (same payment reused)');
const sessionRef = new URL(checkout.data.payment.checkoutUrl).searchParams.get('session');
const done = await call('POST', `/payments/mock/sessions/${sessionRef}/complete`, { outcome: 'succeeded' }, token);
ok(done.status === 200, 'test checkout completed (provider-side)');
let active;
for (let i = 0; i < 30; i++) {
  await sleep(300);
  active = (await call('GET', `/hiring/me/registrations/${activeRegId}`, null, token)).data.registration;
  if (active.status === 'active') break;
}
ok(active.status === 'active' && active.expiresAt, `registration ACTIVE until ${active.expiresAt?.slice(0, 10)}`, active);
const pays = await call('GET', '/payments/me/payments', null, token);
ok(pays.data.items[0]?.status === 'succeeded' && pays.data.items[0].receiptNumber, `receipt ${pays.data.items[0]?.receiptNumber}`);

// ── 6. Casting profile, notifications ──────────────────────────────────────
const cp = await call('GET', '/hiring/me/casting-profile', null, token);
ok(cp.status === 200 && cp.data.roles.length === 1 && !cp.data.profile.phone && !cp.data.profile.data.phone, 'casting preview hides private contact data', cp.data.profile);
ok(cp.data.media.some((m) => m.id === headshot.id && m.variants?.medium), 'casting preview includes signed headshot variants');
// Casting calls were removed: productions browse profiles, the studio makes contact.
ok((await call('GET', '/hiring/opportunities', null, token)).status === 404 && (await call('GET', '/hiring/opportunities/featured')).status === 401, 'casting calls are not offered (removed)');
await sleep(800);
const notes = await call('GET', '/accounts/me/notifications', null, token);
ok(notes.data.items.some((n) => n.type === 'registration'), `notifications (${notes.data.items.length})`);

// ── 7. Admin ────────────────────────────────────────────────────────────────
const forbidden = await call('GET', '/hiring/admin/stats', null, token);
ok(forbidden.status === 403, 'talent cannot reach admin endpoints');
cookie = '';
const admin = await call('POST', '/auth/login', { email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD });
ok(admin.status === 200 && admin.data.user.role === 'super_admin', 'admin login');
const at = admin.data.accessToken;
const cfgGet = await call('GET', '/hiring/admin/talent-categories', null, at);
ok(cfgGet.status === 200 && cfgGet.data.categories.some((c) => c.slug === 'principals'), 'admin reads the talent category settings');
ok((await call('GET', '/hiring/admin/talent-categories', null, token)).status === 403, 'members cannot read the admin category settings');
const cfgBack = cfgGet.data.categories.map(({ slug, label, enabled }) => ({ slug, label, enabled }));
const single = await call('PUT', '/hiring/admin/talent-categories', { mode: 'single', categories: cfgBack }, at);
ok(single.status === 200 && single.data.mode === 'single', 'admin switches categories to single choice');
await call('PUT', '/hiring/admin/talent-categories', { mode: cfgGet.data.mode, categories: cfgBack }, at);
const stats = await call('GET', '/hiring/admin/stats', null, at);
ok(stats.status === 200 && stats.data.byRole.length >= 8, 'admin dashboard stats');
const rev = await call('GET', '/payments/admin/payments/stats', null, at);
ok(rev.data.totals.length >= 1, `revenue: ${rev.data.totals.map((t) => `${t.currency} ${(t.net / 100).toFixed(2)}`).join(', ')}`);

// Admin announcements: role audience → broadcast → talent notification → history.
const talentId = signup.data.user.id;
const aud = await call('GET', `/hiring/admin/audiences/role/${activeRoleId}`, null, at);
ok(aud.status === 200 && aud.data.userIds.includes(talentId), 'role audience includes the active talent');
const bTitle = `Smoke announcement ${Date.now()}`;
const bc = await call('POST', '/accounts/admin/notifications/broadcast', { userIds: [talentId], title: bTitle, body: 'Hello from casting', audienceLabel: 'Active Principal Actor registrations' }, at);
ok(bc.status === 200 && bc.data.recipients === 1, 'announcement sent to selected talent');
let got = false;
for (let i = 0; i < 20 && !got; i++) { await sleep(250); got = (await call('GET', '/accounts/me/notifications', null, token)).data.items.some((n) => n.title === bTitle); }
ok(got, 'talent received the announcement in-app');
const hist = await call('GET', '/accounts/admin/audit?action=admin.broadcast_sent', null, at);
ok(hist.data.items.every((x) => x.action === 'admin.broadcast_sent') && hist.data.items.some((x) => x.meta.title === bTitle), 'announcement history recorded');

// Messaging: staff closes a conversation; a reply reopens it.
const th = await call('POST', '/hiring/admin/threads', { talentUserId: talentId, subject: 'Self-tape request', body: 'Could you send a self-tape?' }, at);
ok(th.status === 201, 'staff started a conversation');
const cl = await call('POST', `/hiring/admin/threads/${th.data.thread.id}/close`, {}, at);
const mine = await call('GET', `/hiring/me/threads/${th.data.thread.id}`, null, token);
ok(cl.status === 200 && mine.data.thread.status === 'closed', 'conversation closed by staff');
await call('POST', `/hiring/me/threads/${th.data.thread.id}/messages`, { body: 'Sent it today.' }, token);
ok((await call('GET', `/hiring/me/threads/${th.data.thread.id}`, null, token)).data.thread.status === 'open', 'talent reply reopens the conversation');

// Consent: withdrawing Casting Visibility hides the talent from casting; accepting again restores it.
const cons = await call('GET', '/accounts/me/consents', null, token);
const vis = cons.data.consents.find((c) => c.documentType === 'casting_visibility' && !c.withdrawnAt);
const wd = await call('POST', `/accounts/me/consents/${vis.id}/withdraw`, {}, token);
const hidden = (await call('GET', `/hiring/admin/talent?roleId=${activeRoleId}&pageSize=100`, null, at)).data.items.find((x) => x.userId === talentId);
const pv = await call('GET', '/hiring/me/casting-profile', null, token);
ok(wd.status === 200 && hidden?.castingVisible === false && pv.data.profile.castingVisible === false, 'withdrawn casting consent marks the talent hidden from casting');
await call('POST', '/accounts/me/consents', { documentType: 'casting_visibility', documentVersion: vis.documentVersion }, token);
const back = (await call('GET', `/hiring/admin/talent?roleId=${activeRoleId}&pageSize=100`, null, at)).data.items.find((x) => x.userId === talentId);
ok(back?.castingVisible === true, 'accepting again makes the talent visible to casting');

// Exports page through every row with the current filters.
const p1 = await call('GET', '/auth/admin/users?role=talent&page=1&pageSize=100', null, at);
ok(p1.status === 200 && typeof p1.data.total === 'number' && p1.data.items.length > 0, 'admin lists page for CSV export');

// Form builder: new role "Horse Rider" end-to-end, no code change.
const form = await call('POST', '/hiring/admin/forms', { name: `Horse Rider Registration ${Date.now()}` }, at);
ok(form.status === 201, 'admin created a new form');
const fid = form.data.form.id;
let tree = (await call('GET', `/hiring/admin/forms/${fid}`, null, at)).data;
const sectionId = tree.tree.steps[0].sections[0].id;
await call('PATCH', `/hiring/admin/steps/${tree.tree.steps[0].id}`, { title: 'Riding Experience' }, at);
const f1 = await call('POST', `/hiring/admin/sections/${sectionId}/fields`, { type: 'yes_no', label: 'Do you ride competitively?', key: 'competitive', required: true }, at);
const f2 = await call('POST', `/hiring/admin/sections/${sectionId}/fields`, { type: 'long_text', label: 'Competition history', conditions: { logic: 'all', rules: [{ field: 'competitive', op: 'is_true' }] } }, at);
const f3 = await call('POST', `/hiring/admin/sections/${sectionId}/fields`, { type: 'videos', label: 'Riding videos', required: true, media: { accept: ['mp4', 'mov'], maxSizeMb: 500, maxFiles: 2 } }, at);
ok(f1.status === 201 && f2.status === 201 && f3.status === 201, 'fields added (with conditional logic)');
const dup = await call('POST', `/hiring/admin/fields/${f1.data.field.id}/duplicate`, {}, at);
ok(dup.status === 201, 'field duplicated');
await call('DELETE', `/hiring/admin/fields/${dup.data.fieldId}`, null, at);
const pub = await call('POST', `/hiring/admin/forms/${fid}/publish`, { notes: 'v1' }, at);
ok(pub.status === 200 && pub.data.version === 1, 'form published v1', pub.data);
const role = await call('POST', '/hiring/admin/roles', { name: `Horse Rider ${Date.now() % 10000}`, tagline: 'Equestrian performers', feeCents: 25000, validityValue: 12, validityUnit: 'month', taxRateBps: 1300, formId: fid }, at);
ok(role.status === 201, 'role created (CAD 250 / 12 months)');
const rp = await call('POST', `/hiring/admin/roles/${role.data.role.id}/publish`, {}, at);
ok(rp.status === 200, 'role published');
const visible = await call('GET', '/hiring/roles');
ok(visible.data.roles.some((r) => r.id === role.data.role.id), 'new role immediately visible to users');
ok(visible.data.roles.every((r) => typeof r.icon === 'string' && r.icon) && visible.data.roles.find((r) => r.slug === 'stunt-performer')?.icon === 'flame', 'every role has an icon (seeded roles keep theirs)');
const iconSet = await call('PATCH', `/hiring/admin/roles/${role.data.role.id}`, { icon: 'music' }, at);
ok(iconSet.status === 200 && iconSet.data.role.icon === 'music', 'an administrator can choose a role icon');
const locked = await call('POST', `/hiring/admin/sections/${sectionId}/fields`, { type: 'short_text', label: 'Should fail' }, at);
ok(locked.status === 409, 'published versions are read-only');
const draft = await call('POST', `/hiring/admin/forms/${fid}/draft`, {}, at);
await call('POST', `/hiring/admin/sections/${draft.data.tree.steps[0].sections[0].id}/fields`, { type: 'short_text', label: 'Draft-only field' }, at);
tree = (await call('GET', `/hiring/admin/forms/${fid}`, null, at)).data;
ok(tree.versions.length === 2 && tree.versions[0].status === 'draft', 'editing a published form creates a new draft version');
const live = await call('GET', `/hiring/roles/${role.data.role.slug}`);
ok(live.status === 200, 'published version stays live while draft is edited');

// ── Image rights: every website image carries a rights record; only in-licence images are served ──
const site = await call('GET', '/hiring/site/images');
ok(site.status === 200 && 'home.hero' in site.data.images, 'website image slots are public');
const still = await upload(at, { name: 'set-still.jpg', type: 'image/jpeg', bytes: jpeg, context: 'site' });
const noRights = await call('POST', '/hiring/admin/images', { title: 'Set still', assetId: still.id }, at);
ok(noRights.status === 422 && noRights.data.error.details?.fields?.copyrightOwner, 'image without a rights record is refused');
const img = await call('POST', '/hiring/admin/images', { title: 'Set still', assetId: still.id, alt: 'A lit film set', origin: 'client_owned', copyrightOwner: 'Canada Casting Studio Inc.', licenseType: 'Owned outright' }, at);
ok(img.status === 201 && img.data.image.issues.length === 0, 'licensed image added to the library with its rights record', img.data);
const cover = await call('PATCH', `/hiring/admin/roles/${role.data.role.id}`, { coverImageId: img.data.image.id }, at);
ok(cover.data.role?.coverImageUrl === `/api/v1/media/public/assets/${still.id}`, 'role cover served from the image library', cover.data);
const inUse = await call('POST', `/hiring/admin/images/${img.data.image.id}/archive`, {}, at);
ok(inUse.status === 409, 'an image in use cannot be archived');
await call('PATCH', `/hiring/admin/images/${img.data.image.id}`, { licenseExpiresAt: '2020-01-01' }, at);
ok((await call('GET', `/hiring/roles/${role.data.role.slug}`)).data.role.coverImageUrl === null, 'expired licence stops the image being served');

const archived = await call('POST', `/hiring/admin/roles/${role.data.role.id}/archive`, {}, at);
ok(archived.status === 200 && !(await call('GET', '/hiring/roles')).data.roles.some((r) => r.id === role.data.role.id), 'archived role removed from catalogue (test cleanup)');
await call('POST', `/hiring/admin/images/${img.data.image.id}/archive`, {}, at);
const audit = await call('GET', '/hiring/admin/audit', null, at);
ok(audit.data.items.some((a) => a.action === 'admin.form_published'), 'audit trail recorded');

// ── Monetization off: a priced role registers for free, verification still applies ──
ok((await call('PUT', '/hiring/admin/settings', { monetizationEnabled: false }, at)).status === 200, 'monetization turned off (the shipped default)');
const bgRole = (await call('GET', '/hiring/admin/roles', null, at)).data.roles.find((r) => r.slug === 'background-artist');
const freeRole = (await call('POST', '/hiring/admin/roles', { name: `Free path ${Date.now() % 100000}`, feeCents: 25000, validityValue: 6, validityUnit: 'month', requiresVerification: true, formId: bgRole.formId }, at)).data.role;
await call('POST', `/hiring/admin/roles/${freeRole.id}/publish`, {}, at);
const fr = (await call('POST', '/hiring/me/registrations', { roleId: freeRole.id }, token)).data.registration;
ok(fr.role.quote.totalCents === 0 && fr.role.feeCents === 0, 'talent sees no amount on a priced role');
const shot = await upload(token, { name: 'free.jpg', type: 'image/jpeg', bytes: jpeg, context: 'registration', registrationId: fr.id, fieldKey: 'full_length_photo' });
await call('PUT', `/hiring/me/registrations/${fr.id}`, { data: { available_days: ['Monday'], notice: '24 hours', full_length_photo: [shot.id] } }, token);
ok((await call('POST', `/hiring/me/registrations/${fr.id}/submit`, {}, token)).status === 200, 'free-path role form completed');
ok((await call('POST', `/hiring/me/registrations/${fr.id}/checkout`, {}, token)).status === 409, 'checkout refused while monetization is off');
ok((await call('POST', `/hiring/me/registrations/${fr.id}/activate-free`, {}, token)).status === 200, 'activated without payment');
const waiting = (await call('GET', `/hiring/me/registrations/${fr.id}`, null, token)).data.registration;
ok(waiting.status === 'under_verification' && waiting.totalCents === null, 'verification role waits for review', waiting.status);
await call('POST', `/hiring/admin/registrations/${fr.id}/verify`, { approve: true }, at);
const approved = (await call('GET', `/hiring/me/registrations/${fr.id}`, null, token)).data.registration;
ok(approved.status === 'active' && approved.expiresAt, 'approved free registration becomes active', approved.status);
await call('POST', `/hiring/admin/roles/${freeRole.id}/archive`, {}, at);

// ── Casting roles off again (the shipped default): talent are found by Master Profile and category ──
ok((await rolesSwitch(false)).status === 200, 'casting roles switched off again');
ok((await call('GET', '/hiring/roles', null, token)).data.roles.length === 0, 'member sees no casting roles');
const offRole = (await call('GET', '/hiring/admin/roles', null, at)).data.roles[0];
ok((await call('GET', `/hiring/roles/${offRole.slug}`, null, token)).status === 404, 'a role page is not found while roles are off');
ok((await call('POST', '/hiring/me/registrations', { roleId: offRole.id }, token)).status === 404, 'registering for a role is refused while roles are off');
const byCat = await call('GET', '/hiring/admin/talent?category=principals', null, at);
const found = byCat.data.items?.find((t) => t.userId === talentId);
ok(byCat.status === 200 && found && found.roles.length === 0 && found.categories.some((c) => c.slug === 'principals'), 'talent search by category finds a member with a complete profile and no role registration', byCat.data);
const offCat = await call('GET', '/hiring/admin/talent?category=animal-wrangler', null, at);
ok(offCat.status === 200 && !offCat.data.items.some((t) => t.userId === talentId), 'talent search does not match a category the member did not choose');
const catStats = await call('GET', '/accounts/admin/stats', null, at);
ok(catStats.status === 200 && catStats.data.byCategory.some((c) => c.slug === 'principals' && c.n >= 1), 'admin statistics count completed profiles per category', catStats.data);

// ── Notes about a user: administrators only, text only, never in the audit log ──
const notesUrl = `/auth/admin/users/${talentId}/notes`;
ok((await call('GET', notesUrl, null, token)).status === 403, 'a member cannot read notes about anyone');
ok((await call('POST', notesUrl, { title: 'Sneaky', body: [] }, token)).status === 403, 'a member cannot write a note');
const noteTitle = `Smoke note ${Date.now()}`;
const nn = await call('POST', notesUrl, { title: noteTitle, body: [
  { type: 'heading', text: 'Call summary' }, { type: 'paragraph', text: 'Asked about headshots.' },
  { type: 'bullets', text: '- send the forms\n- check the headshot' }, { type: 'paragraph', text: '   ' },
] }, at);
ok(nn.status === 201 && nn.data.note.title === noteTitle && nn.data.note.body.length === 3 && nn.data.note.body[2].text === 'send the forms\ncheck the headshot' && nn.data.note.createdBy?.name,
  'admin adds a note: title, heading, paragraph and bulleted list (empty block dropped)', nn.data);
ok((await call('POST', notesUrl, { title: 'With a picture', body: [{ type: 'image', text: 'http://example.com/a.png' }] }, at)).status === 422, 'a note cannot hold an image or any other media block');
ok((await call('POST', notesUrl, { title: '  ', body: [] }, at)).status === 422, 'a note needs a title');
const withCount = (await call('GET', `/auth/admin/users?q=${encodeURIComponent(signup.data.user.email)}&role=talent`, null, at)).data.items.find((u) => u.id === talentId);
ok(withCount?.noteCount === 1, 'the users list shows how many notes a user has', withCount);
const upd = await call('PUT', `${notesUrl}/${nn.data.note.id}`, { title: `${noteTitle} (updated)`, body: [{ type: 'numbered', text: '1. one\n2. two' }] }, at);
ok(upd.status === 200 && upd.data.note.edited === true && upd.data.note.body[0].text === 'one\ntwo', 'admin edits a note and it is marked as edited', upd.data);
const lst = await call('GET', notesUrl, null, at);
ok(lst.status === 200 && lst.data.notes.length === 1 && lst.data.notes[0].title === `${noteTitle} (updated)`, 'the notes of a user are listed', lst.data);
const noteLog = (await call('GET', '/auth/admin/audit?pageSize=40', null, at)).data.items.filter((x) => x.subject_user_id === talentId && String(x.action).startsWith('admin.note'));
ok(noteLog.some((x) => x.action === 'admin.note_created') && noteLog.some((x) => x.action === 'admin.note_updated') && !JSON.stringify(noteLog).includes('Call summary') && !JSON.stringify(noteLog).includes(noteTitle),
  'the audit log records who wrote and changed a note, never what it says', noteLog);
ok((await call('DELETE', `${notesUrl}/${nn.data.note.id}`, null, at)).status === 200 && (await call('GET', notesUrl, null, at)).data.notes.length === 0, 'admin deletes a note');

console.log(`\nAll ${passed} checks passed.`);
