import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorNote, Spinner, useToast } from '../../components/ui';
import { get, put } from '../../lib/api';
import { AdminPage, Card } from './kit';

interface Row { slug?: string; label: string; enabled: boolean }
interface Config { mode: 'single' | 'multiple'; categories: Row[] }

/** Admin: the talent categories members pick in the Master Profile, and whether they may pick one or several. */
export default function Categories() {
  const toast = useToast();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['a-categories'], queryFn: () => get<Config>('/hiring/admin/talent-categories') });
  const [mode, setMode] = useState<Config['mode']>('multiple');
  const [rows, setRows] = useState<Row[]>([]);
  const [fresh, setFresh] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => { if (data) { setMode(data.mode); setRows(data.categories.map(({ slug, label, enabled }) => ({ slug, label, enabled }))); } }, [data]);

  const upd = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) => setRows((r) => { const n = [...r]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  const add = () => { const label = fresh.trim(); if (!label) return; setRows((r) => [...r, { label, enabled: true }]); setFresh(''); };
  async function save() {
    setBusy(true); setErr(null);
    try {
      await put('/hiring/admin/talent-categories', { mode, categories: rows });
      await qc.invalidateQueries({ queryKey: ['a-categories'] });
      await qc.invalidateQueries({ queryKey: ['talent-categories'] });
      toast('Talent categories saved');
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }

  return (
    <AdminPage title="Talent categories" intro="Members choose their categories in the Master Profile, and casting teams search by them. Turn a category off to hide it from new choices (people who already chose it keep it).">
      {isLoading ? <Spinner /> : (
        <div className="a-grid cols-2">
          <Card title="How members choose" action={<button className="btn btn-primary btn-sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button>}>
            <div className="stack gap-16">
              <ErrorNote error={err} />
              <div className="chip-select" role="radiogroup" aria-label="Selection type">
                <button type="button" role="radio" aria-checked={mode === 'multiple'} className={mode === 'multiple' ? 'on' : ''} onClick={() => setMode('multiple')}>Multiple choice</button>
                <button type="button" role="radio" aria-checked={mode === 'single'} className={mode === 'single' ? 'on' : ''} onClick={() => setMode('single')}>Single choice</button>
              </div>
              <p className="muted">{mode === 'multiple' ? 'A member can tick several categories, for example Principals and Voice-Over.' : 'A member picks exactly one category.'}</p>
              <p className="muted">The question itself is part of the Master Profile form (Form builder → Master Casting Profile → “Categories”). Change it to required or optional there.</p>
            </div>
          </Card>

          <Card title="Categories">
            <div className="stack gap-12">
              {rows.map((r, i) => (
                <div className="row gap-8" key={r.slug ?? `new-${i}`} style={{ alignItems: 'center' }}>
                  <div className="row gap-4">
                    <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${r.label} up`} style={{ transform: 'rotate(180deg)' }}><Icon name="chevronDown" size={16} stroke={2} /></button>
                    <button className="icon-btn" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${r.label} down`}><Icon name="chevronDown" size={16} stroke={2} /></button>
                  </div>
                  <input className="input" style={{ flex: 1, opacity: r.enabled ? 1 : 0.55 }} value={r.label} maxLength={60} onChange={(e) => upd(i, { label: e.target.value })} aria-label="Category name" />
                  <label className="switch" title={r.enabled ? 'Enabled' : 'Disabled'}>
                    <input type="checkbox" checked={r.enabled} onChange={(e) => upd(i, { enabled: e.target.checked })} aria-label={`${r.label} enabled`} /><span className="track" />
                    <span style={{ minWidth: 70 }}>{r.enabled ? 'Enabled' : 'Disabled'}</span>
                  </label>
                </div>
              ))}
              <div className="row gap-8">
                <input className="input" style={{ flex: 1 }} placeholder="Add a category" value={fresh} maxLength={60} onChange={(e) => setFresh(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
                <button className="btn btn-outline" onClick={add} disabled={!fresh.trim()}><Icon name="plus" size={18} /> Add</button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </AdminPage>
  );
}
