import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Icon, IconTile, ROLE_ICONS } from '../../components/Icon';
import { Confirm, ErrorNote, PageLoading, Spinner, Status, useToast } from '../../components/ui';
import { get, patch, post } from '../../lib/api';
import { money, moneyExact, validity } from '../../lib/format';
import { quote } from '../../lib/pricing';
import { AdminPage, Card, Field } from './kit';
import { useMonetization } from '../../lib/monetization';

const EMPTY = {
  name: '', slug: '', icon: 'mask', tagline: '', description: '', requirements: [] as string[], visibility: 'public', requiresVerification: false,
  formId: '', currency: 'CAD', fee: '0', renewalFee: '', taxPct: '13', taxLabel: 'HST', discountType: 'none', discountValue: '0', discountEndsAt: '',
  validityValue: '12', validityUnit: 'month', expiringSoonDays: '30',
};
type FormState = typeof EMPTY;

function fromRole(r: any): FormState {
  return {
    name: r.name, slug: r.slug, icon: r.icon ?? 'mask', tagline: r.tagline ?? '', description: r.description ?? '', requirements: r.requirements ?? [],
    visibility: r.visibility, requiresVerification: r.requiresVerification, formId: r.formId ?? '', currency: r.currency, fee: String(r.feeCents / 100),
    renewalFee: r.renewalFeeCents != null ? String(r.renewalFeeCents / 100) : '', taxPct: String(r.taxRateBps / 100), taxLabel: r.taxLabel ?? '',
    discountType: r.discountType, discountValue: String(r.discountType === 'percent' ? r.discountValue / 100 : r.discountValue / 100),
    discountEndsAt: r.discountEndsAt ? r.discountEndsAt.slice(0, 10) : '', validityValue: String(r.validityValue), validityUnit: r.validityUnit, expiringSoonDays: String(r.expiringSoonDays),
  };
}
const cents = (s: string) => Math.round(Number(s || 0) * 100);

export default function RoleEditor() {
  const { on: paid } = useMonetization();
  const { id } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const role = useQuery({ queryKey: ['a-role', id], enabled: !isNew, queryFn: () => get<{ role: any; stats: any[] }>(`/hiring/admin/roles/${id}`) });
  const forms = useQuery({ queryKey: ['a-forms'], queryFn: () => get<{ forms: any[] }>('/hiring/admin/forms') });
  const [f, setF] = useState<FormState>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [archive, setArchive] = useState(false);
  const [newReq, setNewReq] = useState('');
  useEffect(() => { if (role.data) { setF(fromRole(role.data.role)); setDirty(false); } }, [role.data]);
  if (!isNew && !role.data) return <PageLoading />;
  const r = role.data?.role;
  const regCount: number = role.data?.stats.reduce((n: number, s: any) => n + s.n, 0) ?? 0;
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => { setF((x) => ({ ...x, [k]: v })); setDirty(true); };
  const inp = (k: keyof FormState) => ({ value: f[k] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value as any) });

  const pricing = {
    feeCents: cents(f.fee), renewalFeeCents: f.renewalFee === '' ? null : cents(f.renewalFee), taxRateBps: Math.round(Number(f.taxPct || 0) * 100),
    discountType: f.discountType as 'none' | 'percent' | 'fixed', discountValue: f.discountType === 'percent' ? Math.round(Number(f.discountValue || 0) * 100) : cents(f.discountValue),
    discountEndsAt: f.discountEndsAt ? new Date(`${f.discountEndsAt}T23:59:59`).toISOString() : null,
  };
  const q = quote(pricing);
  const roleForms = (forms.data?.forms ?? []).filter((x) => x.kind !== 'master_profile');
  const selectedForm = roleForms.find((x) => x.id === f.formId);

  async function save() {
    setBusy(true); setError(null);
    try {
      const body = {
        name: f.name, ...(f.slug ? { slug: f.slug } : {}), icon: f.icon, tagline: f.tagline || null, description: f.description || null,
        requirements: f.requirements, visibility: f.visibility, requiresVerification: f.requiresVerification, formId: f.formId || null, currency: f.currency,
        ...pricing, taxLabel: f.taxLabel || null, validityValue: Number(f.validityValue), validityUnit: f.validityUnit, expiringSoonDays: Number(f.expiringSoonDays),
      };
      const res = isNew ? await post<{ role: any }>('/hiring/admin/roles', body) : await patch<{ role: any }>(`/hiring/admin/roles/${id}`, body);
      toast(isNew ? 'Role created as a draft' : 'Changes saved');
      qc.invalidateQueries({ queryKey: ['a-roles'] }); qc.invalidateQueries({ queryKey: ['roles'] });
      setDirty(false);
      if (isNew) nav(`/admin/roles/${res.role.id}`, { replace: true }); else role.refetch();
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  async function action(a: 'publish' | 'unpublish' | 'archive') {
    try {
      if (dirty) await save();
      await post(`/hiring/admin/roles/${id}/${a}`);
      toast(a === 'publish' ? 'Published — the role is now available to users' : a === 'unpublish' ? 'Unpublished — hidden from users' : 'Role archived');
      role.refetch(); qc.invalidateQueries({ queryKey: ['a-roles'] }); qc.invalidateQueries({ queryKey: ['roles'] });
      if (a === 'archive') nav('/admin/roles');
    } catch (e) { setError(e); }
  }

  return (
    <AdminPage title={isNew ? 'New casting role' : f.name || 'Role'} crumbs={[{ to: '/admin/roles', label: 'Casting roles' }]}
      intro={isNew ? 'Create the role, set its price and validity, assign a registration form, then publish.' : <span className="row gap-12 wrap"><Status status={r.status} label={r.status === 'draft' ? 'Unpublished' : undefined} /><span>{regCount} registration{regCount === 1 ? '' : 's'}</span><span>Public address /casting-roles/{r.slug}</span></span>}
      actions={<>
        {!isNew && r.status !== 'archived' && <button className="btn btn-ghost btn-sm" onClick={() => setArchive(true)}>Archive</button>}
        {!isNew && (r.status === 'published' ? <button className="btn btn-outline btn-sm" onClick={() => action('unpublish')}>Unpublish</button> : <button className="btn btn-dark btn-sm" onClick={() => action('publish')}>Publish</button>)}
        <button className="btn btn-primary btn-sm" onClick={save} disabled={busy || !f.name || (!dirty && !isNew)}>{busy ? <Spinner size={16} /> : isNew ? 'Create role' : 'Save changes'}</button>
      </>}>
      <ErrorNote error={error} />
      <div className="editor" style={{ marginTop: error ? 20 : 0 }}>
        <div className="stack gap-24">
          <Card title="Details">
            <div className="form-grid">
              <Field label="Role name"><input className="input" {...inp('name')} placeholder="e.g. Horse Rider" /></Field>
              <Field label="Web address" hint="Lower-case letters, numbers and dashes. Leave blank to generate."><input className="input" {...inp('slug')} placeholder="horse-rider" /></Field>
              <Field label="Tagline" full><input className="input" {...inp('tagline')} placeholder="One line shown on the casting board" /></Field>
              <Field label="Description" full><textarea className="textarea" {...inp('description')} rows={4} /></Field>
              <div className="field full">
                <span className="field-label">What users will be asked for</span>
                <span className="field-help">Short list shown on the role page before registration (the form defines the actual questions).</span>
                <div className="list-editor">
                  {f.requirements.map((x, i) => (
                    <div className="item" key={i}>
                      <input className="input" value={x} onChange={(e) => set('requirements', f.requirements.map((y, j) => (j === i ? e.target.value : y)))} />
                      <button className="icon-btn danger" onClick={() => set('requirements', f.requirements.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="trash" size={18} /></button>
                    </div>
                  ))}
                  <div className="item">
                    <input className="input" value={newReq} onChange={(e) => setNewReq(e.target.value)} placeholder="e.g. Riding videos" onKeyDown={(e) => { if (e.key === 'Enter' && newReq.trim()) { set('requirements', [...f.requirements, newReq.trim()]); setNewReq(''); } }} />
                    <button className="btn btn-outline btn-sm" disabled={!newReq.trim()} onClick={() => { set('requirements', [...f.requirements, newReq.trim()]); setNewReq(''); }}>Add</button>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card title="Icon">
            <p className="muted" style={{ marginBottom: 14 }}>Shown on the role's card on the website and in the studio. Choose the one that fits the role best.</p>
            <div className="icon-picker" role="radiogroup" aria-label="Role icon">
              {ROLE_ICONS.map((i) => (
                <button key={i.value} type="button" role="radio" aria-checked={f.icon === i.value} aria-label={i.label} title={i.label} className={f.icon === i.value ? 'on' : ''} onClick={() => set('icon', i.value)}>
                  <Icon name={i.value} size={26} />
                </button>
              ))}
            </div>
          </Card>

          {paid && (
          <Card title="Pricing">
            <div className="form-grid">
              <Field label="Registration fee"><div className="input-affix"><span>$</span><input className="input" type="number" min={0} step="0.01" {...inp('fee')} style={{ paddingLeft: 36 }} /></div></Field>
              <Field label="Currency"><select className="select" {...inp('currency')}><option value="CAD">CAD — Canadian dollar</option><option value="USD">USD — US dollar</option></select></Field>
              <Field label="Renewal fee" hint="Leave blank to charge the registration fee on renewal."><div className="input-affix"><span>$</span><input className="input" type="number" min={0} step="0.01" {...inp('renewalFee')} style={{ paddingLeft: 36 }} /></div></Field>
              <div />
              <Field label="Tax rate (%)"><input className="input" type="number" min={0} max={50} step="0.001" {...inp('taxPct')} /></Field>
              <Field label="Tax label" hint="Shown at checkout, e.g. HST or GST."><input className="input" {...inp('taxLabel')} /></Field>
              <Field label="Discount"><select className="select" {...inp('discountType')}><option value="none">No discount</option><option value="percent">Percentage</option><option value="fixed">Fixed amount</option></select></Field>
              {f.discountType !== 'none' && <Field label={f.discountType === 'percent' ? 'Discount (%)' : 'Discount amount ($)'}><input className="input" type="number" min={0} step="0.01" {...inp('discountValue')} /></Field>}
              {f.discountType !== 'none' && <Field label="Discount ends" hint="Optional"><input className="input" type="date" {...inp('discountEndsAt')} /></Field>}
            </div>
          </Card>
          )}

          <Card title="Validity">
            <div className="form-grid">
              <Field label="Registration lasts"><div className="pair"><input className="input" type="number" min={1} {...inp('validityValue')} /><select className="select" {...inp('validityUnit')}><option value="day">Days</option><option value="month">Months</option><option value="year">Years</option></select></div></Field>
              <Field label="Renewal reminder" hint="Days before expiry when the registration shows as “Expiring soon” and reminders are sent."><input className="input" type="number" min={1} max={365} {...inp('expiringSoonDays')} /></Field>
            </div>
            <p className="muted" style={{ marginTop: 14 }}>Expiry is calculated automatically from the activation date. Existing registrations keep their original validity.</p>
          </Card>

          <Card title="Registration">
            <div className="form-grid">
              <Field label="Registration form" hint={selectedForm && !selectedForm.published ? 'This form has no published version yet — publish it in the form builder.' : 'The questions and media this role requires.'}>
                <select className="select" {...inp('formId')}><option value="">Select a form…</option>{roleForms.map((x) => <option key={x.id} value={x.id}>{x.name}{x.published ? ` (v${x.published.version})` : ' (unpublished)'}</option>)}</select>
              </Field>
              <Field label="Visibility"><select className="select" {...inp('visibility')}><option value="public">Listed publicly</option><option value="hidden">Hidden (direct link only)</option></select></Field>
              <label className="switch full" style={{ gridColumn: '1 / -1' }}>
                <input type="checkbox" checked={f.requiresVerification} onChange={(e) => set('requiresVerification', e.target.checked)} /><span className="track" />
                <span><strong>Require verification before activation</strong><br /><span className="muted xsmall">After submission, our team reviews the registration before it becomes active.</span></span>
              </label>
            </div>
            <div className="row gap-12" style={{ marginTop: 16 }}>
              {f.formId && <Link to={`/admin/forms/${f.formId}`} className="btn btn-outline btn-sm"><Icon name="edit" size={16} /> Open in form builder</Link>}
              <Link to="/admin/forms" className="btn btn-ghost btn-sm">Create a new form</Link>
            </div>
          </Card>
        </div>

        <div className="side">
          <div className="a-card">
            <header><h2>Preview</h2><span className="muted xsmall">As users see it</span></header>
            <div className="body stack gap-16">
              <div className="preview-row">
                <div className="row gap-16"><IconTile name={f.icon} /><div className="stack gap-4"><span className="name">{f.name || 'Role name'}</span><span className="muted small">{f.tagline || 'Tagline shown in the casting categories list'}</span></div></div>
                <div className="terms">{paid && <strong>{money(q.subtotalCents, f.currency)} {f.currency}</strong>}<span>{validity(Number(f.validityValue) || 1, f.validityUnit)}</span></div>
              </div>
              {paid && (
              <div className="ticket-rows">
                <div><span>Registration fee</span><strong>{moneyExact(q.subtotalCents, f.currency)}</strong></div>
                {q.discountCents > 0 && <div><span>Discount</span><strong>−{moneyExact(q.discountCents, f.currency)}</strong></div>}
                {q.taxCents > 0 && <div><span>{f.taxLabel || 'Tax'}</span><strong>{moneyExact(q.taxCents, f.currency)}</strong></div>}
                <div className="total"><span>User pays</span><strong style={{ fontSize: 36 }}>{money(q.totalCents, f.currency)}</strong></div>
              </div>
              )}
              {dirty && <p className="muted xsmall">Unsaved changes. {paid ? 'Price changes apply to new checkouts only.' : ''}</p>}
            </div>
          </div>
        </div>
      </div>
      <Confirm open={archive} title="Archive this role?" danger confirmLabel="Archive" onClose={() => setArchive(false)} onConfirm={() => action('archive')}
        body="It will be removed from the website and no new registrations can start. Existing registrations continue until they expire." />
    </AdminPage>
  );
}
