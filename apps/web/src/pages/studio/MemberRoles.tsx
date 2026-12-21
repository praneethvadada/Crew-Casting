import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { useToast } from '../../components/ui';
import { put } from '../../lib/api';
import type { Profile } from '../../lib/queries';

type MemberRole = { label: string; description: string };
const PRESETS = ['Actor', 'Crew'];
const same = (a: MemberRole[], b: MemberRole[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * "Roles" on the member's own profile page: how they describe themselves (Actor, Crew, or a role of their
 * own with a detailed description). This is separate from casting role registrations (Principal Actor,
 * Dancer…), which have their own flow, requirements and visibility.
 */
export function MemberRoles({ profile }: { profile: Profile }) {
  const saved = profile.memberRoles ?? [];
  const [roles, setRoles] = useState<MemberRole[]>(saved);
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  useEffect(() => setRoles(saved), [JSON.stringify(saved)]); // eslint-disable-line react-hooks/exhaustive-deps

  const has = (label: string) => roles.some((r) => r.label === label);
  const toggle = (label: string) => setRoles((cur) => (cur.some((r) => r.label === label) ? cur.filter((r) => r.label !== label) : [...cur, { label, description: '' }]));
  const custom = roles.map((r, i) => ({ r, i })).filter(({ r }) => !PRESETS.includes(r.label));
  const patch = (i: number, p: Partial<MemberRole>) => setRoles((cur) => cur.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const clean = roles.map((r) => ({ label: r.label.trim(), description: r.description.trim() })).filter((r) => r.label);
  const dirty = !same(clean, saved);

  const save = async () => {
    setSaving(true);
    try {
      const r = await put<{ profile: Profile }>('/accounts/me/member-roles', { roles: clean });
      qc.setQueryData(['profile'], (old: any) => (old ? { ...old, profile: { ...old.profile, ...r.profile } } : old));
      toast('Your roles are saved.');
    } catch (e: any) { toast(e?.message ?? 'Could not save your roles.'); }
    setSaving(false);
  };

  return (
    <div className="member-roles">
      <div className="label-sm">Roles</div>
      <div className="role-chips">
        {PRESETS.map((l) => <button key={l} type="button" className={`chip ${has(l) ? 'on' : ''}`} aria-pressed={has(l)} onClick={() => toggle(l)}>{l}</button>)}
        {custom.map(({ r, i }) => <span key={i} className="chip on static">{r.label.trim() || 'New role'}</span>)}
        <button type="button" className="chip" onClick={() => setRoles((cur) => [...cur, { label: '', description: '' }])} disabled={roles.length >= 6}><Icon name="plus" size={16} /> Create your own</button>
      </div>
      {custom.map(({ r, i }) => (
        <div key={i} className="own-role">
          <label className="field-label" htmlFor={`own-role-${i}`}>Your own role</label>
          <input id={`own-role-${i}`} className="input" value={r.label} maxLength={60} placeholder="Name your role, for example Voice artist" onChange={(e) => patch(i, { label: e.target.value })} />
          <label className="field-label" htmlFor={`own-desc-${i}`}>Describe it in detail</label>
          <textarea id={`own-desc-${i}`} className="textarea" rows={3} maxLength={1500} value={r.description} placeholder="What do you do, what have you worked on, what should casting teams know?" onChange={(e) => patch(i, { description: e.target.value })} />
          <button type="button" className="link" onClick={() => setRoles((cur) => cur.filter((_, k) => k !== i))}>Remove this role</button>
        </div>
      ))}
      {dirty && (
        <div className="row gap-12" style={{ marginTop: 14 }}>
          <button className="btn btn-primary btn-sm" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save roles'}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setRoles(saved)} disabled={saving}>Cancel</button>
        </div>
      )}
    </div>
  );
}
