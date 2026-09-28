import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { Confirm, ErrorNote, PageLoading, useToast } from '../../components/ui';
import { get, post, put } from '../../lib/api';
import { date } from '../../lib/format';
import { Drawer, AdminPage, Kpi } from './kit';
import { ImageEditor, ImagePicker, RightsStatus, Thumb, originLabel, useLibrary, type BrandImage } from './imagery-shared';

interface Slot { key: string; label: string; hint: string; image: BrandImage | null }

export default function Imagery() {
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const lib = useLibrary(tab);
  const active = useLibrary('active');
  const slots = useQuery({ queryKey: ['a-site-images'], queryFn: () => get<{ slots: Slot[] }>('/hiring/admin/site-images') });
  const [editing, setEditing] = useState<BrandImage | 'new' | null>(null);
  const [slotPick, setSlotPick] = useState<Slot | null>(null);
  const [archive, setArchive] = useState<BrandImage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const s = active.data?.summary;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['a-images'] });
    qc.invalidateQueries({ queryKey: ['a-site-images'] });
    qc.invalidateQueries({ queryKey: ['site-images'] });
  };
  async function assign(slot: Slot, img: BrandImage | null) {
    setError(null);
    try {
      await put(`/hiring/admin/site-images/${slot.key}`, { imageId: img?.id ?? null });
      refresh();
      toast(img ? `${slot.label} updated` : `${slot.label} cleared`);
    } catch (e) { setError(e); }
  }
  async function doArchive(img: BrandImage, restore = false) {
    setError(null);
    try {
      await post(`/hiring/admin/images/${img.id}/${restore ? 'restore' : 'archive'}`);
      refresh(); setEditing(null); setArchive(null);
      toast(restore ? 'Image restored' : 'Image archived');
    } catch (e) { setError(e); setArchive(null); }
  }

  if (lib.isLoading || slots.isLoading) return <PageLoading />;
  return (
    <AdminPage
      title="Imagery & rights"
      intro="Every photograph on the website comes from this library, with the evidence that we may use it. Placeholders are never shown in production, and images whose licence has expired stop showing automatically."
      actions={<button className="btn btn-gold btn-sm" onClick={() => setEditing('new')}><Icon name="plus" size={16} /> Add image</button>}
    >
      <ErrorNote error={error} />
      {s && (
        <div className="kpis" style={{ marginBottom: 32 }}>
          <Kpi label="Images in the library" value={s.total as number} />
          <Kpi label="Placeholders in use" value={s.placeholdersInUse as number} sub={s.hidePlaceholders ? 'Hidden on this environment' : 'Replace before launch'} />
          <Kpi label="Missing rights details" value={s.missingRights as number} sub={(s.missingRights as number) > 0 ? 'Complete the rights record' : 'All recorded'} />
          <Kpi label="Licences expiring (60 days)" value={s.expiringSoon as number} sub={(s.expired as number) > 0 ? `${s.expired} expired — not shown` : undefined} />
        </div>
      )}

      <section className="a-card" style={{ marginBottom: 32 }}>
        <header><h2>Website photographs</h2><span className="muted small">The homepage uses at most three photographs.</span></header>
        <div className="slot-list">
          {slots.data?.slots.map((slot) => (
            <div className="slot" key={slot.key}>
              <Thumb image={slot.image} width={112} />
              <div className="stack gap-4 grow">
                <strong>{slot.label}</strong>
                <span className="muted small">{slot.hint}</span>
                {slot.image ? <span className="row gap-12 wrap"><span className="small">{slot.image.title}</span><RightsStatus image={slot.image} /></span> : <span className="small muted">Empty — the page shows a typographic composition instead.</span>}
              </div>
              <div className="row gap-8">
                <button className="btn btn-outline btn-sm" onClick={() => setSlotPick(slot)}>{slot.image ? 'Change' : 'Choose image'}</button>
                {slot.image && <button className="btn btn-ghost btn-sm" onClick={() => assign(slot, null)}>Clear</button>}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="a-card">
        <header>
          <h2>Image library</h2>
          <div className="segmented" role="tablist">
            <button className={tab === 'active' ? 'on' : ''} onClick={() => setTab('active')}>In use & available</button>
            <button className={tab === 'archived' ? 'on' : ''} onClick={() => setTab('archived')}>Archived</button>
          </div>
        </header>
        <div className="table-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="table">
            <thead><tr><th>Image</th><th>Rights</th><th>Owner / creator</th><th>Licence until</th><th>Used on</th></tr></thead>
            <tbody>
              {lib.data?.items.map((img) => (
                <tr key={img.id} className="clickable" onClick={() => setEditing(img)}>
                  <td><span className="role-cell"><Thumb image={img} width={56} /><span><strong>{img.title}</strong><span className="sub">{originLabel(img.origin)}</span></span></span></td>
                  <td><RightsStatus image={img} /><span className="sub">{img.licenseType ?? '—'}</span></td>
                  <td>{img.copyrightOwner ?? '—'}<span className="sub">{img.creator ?? ''}</span></td>
                  <td style={{ whiteSpace: 'nowrap' }}>{img.licenseExpiresAt ? date(img.licenseExpiresAt, 'medium') : img.isPlaceholder ? '—' : 'No expiry'}</td>
                  <td>{img.usage.length ? img.usage.map((u) => u.name).join(', ') : <span className="muted">Not used</span>}</td>
                </tr>
              ))}
              {lib.data?.items.length === 0 && <tr><td colSpan={5} className="muted">No images here.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <Drawer
        open={!!editing}
        onClose={() => setEditing(null)}
        eyebrow={editing === 'new' ? 'Image library' : 'Image & rights record'}
        title={editing === 'new' ? 'Add an image' : editing?.title ?? ''}
        actions={editing && editing !== 'new' ? (editing.status === 'active'
          ? <button className="btn btn-ghost btn-sm" onClick={() => setArchive(editing)}>Archive</button>
          : <button className="btn btn-outline btn-sm" onClick={() => doArchive(editing, true)}>Restore</button>) : undefined}
      >
        {editing && (
          <>
            {editing !== 'new' && editing.usage.length > 0 && (
              <div className="callout info"><Icon name="info" /><span>Used on: {editing.usage.map((u, k) => <span key={u.id}>{k > 0 && ', '}{u.type === 'role' ? <Link className="link" to={`/admin/roles/${u.id}`}>{u.name}</Link> : u.type === 'casting_call' ? <Link className="link" to={`/admin/opportunities/${u.id}`}>{u.name}</Link> : u.name}</span>)}. Changes apply everywhere it is used.</span></div>
            )}
            <ImageEditor key={editing === 'new' ? 'new' : editing.id} image={editing === 'new' ? null : editing} onSaved={(img) => setEditing(img)} />
          </>
        )}
      </Drawer>

      <ImagePicker open={!!slotPick} title={slotPick?.label} onClose={() => setSlotPick(null)} onPick={(img) => { const sl = slotPick!; setSlotPick(null); assign(sl, img); }} />
      <Confirm open={!!archive} title="Archive this image?" body="It will no longer be offered in the library. Images that are in use must be replaced first." confirmLabel="Archive" onConfirm={() => archive && doArchive(archive)} onClose={() => setArchive(null)} />
    </AdminPage>
  );
}
