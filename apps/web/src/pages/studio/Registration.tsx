import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { FormSnapshot } from '@ccs/shared/form-engine';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { Confirm, PageLoading, Status, useToast } from '../../components/ui';
import { FormWizard, displayValue } from '../../forms/FormWizard';
import { get, post, put } from '../../lib/api';
import { date, dateTime, daysUntil, money, validity } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import type { Registration as Reg } from '../../lib/queries';
import { useMonetization } from '../../lib/monetization';

const EDITING = ['draft'];

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function Registration() {
  const { on: paid } = useMonetization();
  const { id } = useParams();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [cancel, setCancel] = useState(false);
  const { data, isLoading, refetch } = useQuery({ queryKey: ['registration', id], queryFn: () => get<{ registration: Reg; form: FormSnapshot; history: any[]; periods: any[] }>(`/hiring/me/registrations/${id}`) });
  useDocumentTitle(data ? data.registration.role.name : 'Registration');
  if (isLoading || !data) return <PageLoading />;
  const { registration: r, form, history, periods } = data;
  const role = r.role;

  const wizard = (
    <FormWizard
      form={form}
      initialData={r.data}
      context={{ role: role.slug }}
      upload={{ context: 'registration', registrationId: r.id }}
      railEyebrow="Role registration"
      railTitle={<span>{role.name}<span className="muted" style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 15.5, fontWeight: 500, marginTop: 6 }}>{paid && `${money(role.quote.totalCents, role.currency)} ${role.currency} · `}{role.validityLabel}</span></span>}
      onExit={() => { toast('Your progress is saved.'); nav('/studio/roles'); }}
      reviewTitle={`Review your ${role.name} registration`}
      onSave={(d, stepKey) => put<{ errors: Record<string, string> }>(`/hiring/me/registrations/${r.id}`, { data: d, stepKey })}
      onSubmit={async () => {
        await post(`/hiring/me/registrations/${r.id}/submit`);
        qc.invalidateQueries({ queryKey: ['my-registrations'] });
        if (EDITING.includes(r.status)) nav(`/studio/registrations/${r.id}/payment`);
        else { toast('Your registration details were updated.'); setEditing(false); refetch(); }
      }}
      submitLabel={EDITING.includes(r.status) ? (paid ? 'Continue to payment' : 'Continue to activation') : 'Save changes'}
      reviewIntro={<p className="lede">These {role.name.toLowerCase()} details and media are combined with your Master Profile to form your casting profile for this role. Edit any section before continuing.</p>}
    />
  );

  if (EDITING.includes(r.status) || editing) {
    return (
      <div className="container" style={{ paddingTop: 40 }}>
        {editing && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)} style={{ marginBottom: 16 }}><Icon name="arrowLeft" size={16} /> Back to registration</button>}
        {r.verificationNote && <div className="callout" style={{ marginBottom: 24 }}><Icon name="info" /><span><strong>Note from our casting team:</strong> {r.verificationNote}</span></div>}
        {wizard}
      </div>
    );
  }

  const active = ['active', 'expiring_soon'].includes(r.status);
  const renewable = ['expiring_soon', 'expired'].includes(r.status);
  const left = daysUntil(r.expiresAt);
  return (
    <>
      <section className="page-band">
        <div className="container inner">
          <Link to="/studio/roles" className="back"><Icon name="arrowLeft" size={18} /> My casting roles</Link>
          <span className="eyebrow">Casting role registration</span>
          <div className="row gap-24 wrap" style={{ alignItems: 'baseline' }}><h1 className="display-l">{role.name}</h1><Status status={r.status} /></div>
        </div>
      </section>
      <div className="container role-body" style={{ paddingTop: 40 }}>
        <div className="stack gap-48">
          {r.status === 'under_verification' && <div className="callout info"><Icon name="shield" /><span>{paid ? 'Payment received. ' : ''}Our casting team is verifying your registration — you’ll be notified as soon as it’s active.</span></div>}
          {(r.status === 'form_completed' || r.status === 'payment_pending') && (
            <div className="callout"><Icon name="card" /><div className="row between wrap gap-16 grow"><span>Your {role.name.toLowerCase()} details are complete. {paid ? 'Pay the registration fee to activate.' : 'Activate it to become visible to casting.'}</span><Link to={`/studio/registrations/${r.id}/payment`} className="btn btn-primary btn-sm">{paid ? 'Continue to payment' : 'Activate'}</Link></div></div>
          )}
          <section className="stack gap-16">
            <div className="row between wrap gap-12"><span className="eyebrow">Registration details</span>{r.status !== 'under_verification' && <button className="btn btn-outline btn-sm" onClick={() => setEditing(true)}><Icon name="edit" size={16} /> Update details</button>}</div>
            {form.steps.filter((s) => s.enabled).map((s) => {
              const rows = s.sections.flatMap((sec) => sec.fields).filter((f) => displayValue(f, r.data[f.key]));
              if (!rows.length) return null;
              return (
                <div className="review-card" key={s.key}>
                  <header><span className="title" style={{ fontSize: 24 }}>{s.title}</span></header>
                  <dl>{rows.map((f) => <div key={f.key} style={{ display: 'contents' }}><dt>{f.label}</dt><dd>{displayValue(f, r.data[f.key])}</dd></div>)}</dl>
                </div>
              );
            })}
          </section>
          <section className="stack gap-12">
            <span className="eyebrow">History</span>
            <ol className="shotlist">
              {history.slice().reverse().map((h, k) => (
                <li key={k} className="dated"><span className="n">{new Date(h.created_at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}</span><div><strong>{h.note ?? sentence(h.to_status.replace(/_/g, ' '))}</strong><p>{dateTime(h.created_at)}</p></div></li>
              ))}
            </ol>
          </section>
        </div>
        <aside className="ticket">
          <span className="eyebrow">{active ? 'Active registration' : 'Registration'}</span>
          <div className="display-m">{role.name}</div>
          <div className="ticket-rows">
            <div><span>Status</span><Status status={r.status} /></div>
            <div><span>Registration</span><strong>{r.validityLabel ?? role.validityLabel}</strong></div>
            {r.activatedAt && <div><span>Activated</span><strong>{date(r.activatedAt)}</strong></div>}
            {r.expiresAt && <div><span>{r.status === 'expired' ? 'Expired' : 'Expires'}</span><strong>{date(r.expiresAt)}</strong></div>}
            {active && left != null && <div><span>Remaining</span><strong>{left} days</strong></div>}
          </div>
          {renewable && (
            <>
              <div className="callout"><Icon name="refresh" size={18} /><span>Renew for {paid && `${money(role.renewalQuote.totalCents, role.currency)} ${role.currency} — `}{validity(role.validityValue, role.validityUnit).toLowerCase()} {r.status === 'expiring_soon' ? 'added to your current expiry date' : 'from today'}.</span></div>
              <Link to={`/studio/registrations/${r.id}/payment?renew=1`} className="btn btn-primary btn-block">Renew registration</Link>
            </>
          )}
          {active && <Link to="/studio/casting-profile" className="btn btn-outline btn-block"><Icon name="eye" size={16} /> See how casting sees you</Link>}
          {paid && periods.length > 0 && <p className="muted">{periods.length} paid term{periods.length === 1 ? '' : 's'} on record.</p>}
          {['form_completed', 'payment_pending'].includes(r.status) && <button className="btn btn-ghost btn-sm" onClick={() => setCancel(true)}>Cancel registration</button>}
        </aside>
      </div>
      <Confirm open={cancel} title="Cancel this registration?" danger confirmLabel="Cancel registration" onClose={() => setCancel(false)}
        body="Your answers are kept, and you can restart this registration at any time."
        onConfirm={async () => { await post(`/hiring/me/registrations/${r.id}/cancel`); qc.invalidateQueries({ queryKey: ['my-registrations'] }); nav('/studio/registrations'); }} />
    </>
  );
}
