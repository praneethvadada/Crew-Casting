import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { AssetThumb, Lightbox } from '../../components/Media';
import { Empty, Status, useToast } from '../../components/ui';
import { get, post } from '../../lib/api';
import { bytes, date } from '../../lib/format';
import type { Asset } from '../../lib/upload';
import { AdminPage, Kpi, Pager } from './kit';

export default function MediaModeration() {
  const [params] = useSearchParams();
  const toast = useToast();
  const [f, setF] = useState({ category: '', status: '', classification: '', approved: params.get('approved') ?? '' });
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<Asset | null>(null);
  const stats = useQuery({ queryKey: ['a-media-stats'], queryFn: () => get<any>('/media/admin/stats') });
  const qs = new URLSearchParams({ ...f, page: String(page), pageSize: '36' }).toString();
  const { data, refetch } = useQuery({ queryKey: ['a-media', qs], queryFn: () => get<{ items: any[]; total: number; page: number; pageSize: number }>(`/media/admin/assets?${qs}`) });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setPage(1); };
  const cat = (c: string) => (stats.data?.byCategory ?? []).find((x: any) => x.category === c);
  async function moderate(id: string, action: 'approve' | 'reject' | 'unapprove') {
    await post(`/media/admin/assets/${id}/moderate`, { action });
    toast(action === 'approve' ? 'Approved for casting visibility' : action === 'reject' ? 'Rejected — the user has been notified' : 'Approval removed');
    refetch(); stats.refetch();
  }
  async function open(a: any) { setPreview((await get<{ asset: Asset }>(`/media/assets/${a.id}`)).asset); }
  return (
    <AdminPage title="Media review" intro="All uploaded photographs, videos and documents. Files are type-checked and processed automatically; casting-visible media can be approved or rejected here.">
      <div className="kpis" style={{ marginBottom: 24 }}>
        {['image', 'video', 'pdf', 'document'].map((c) => <Kpi key={c} label={c === 'image' ? 'Photographs' : c === 'video' ? 'Videos' : c === 'pdf' ? 'PDFs' : 'Documents'} value={cat(c)?.n ?? 0} sub={`${bytes(Number(cat(c)?.bytes ?? 0))} · ${cat(c)?.new7 ?? 0} this week`} />)}
        <Kpi label="Awaiting approval" value={stats.data?.awaitingApproval ?? 0} sub="Casting-visible, not yet approved" />
      </div>
      <div className="toolbar">
        <select className="select" value={f.category} onChange={set('category')}><option value="">All types</option><option value="image">Photographs</option><option value="video">Videos</option><option value="pdf">PDFs</option><option value="document">Documents</option></select>
        <select className="select" value={f.status} onChange={set('status')}><option value="">Any status</option><option value="ready">Ready</option><option value="processing">Processing</option><option value="failed">Failed</option><option value="rejected">Rejected</option></select>
        <select className="select" value={f.classification} onChange={set('classification')}><option value="">Any visibility</option><option value="public">Casting-visible</option><option value="private">Private</option><option value="restricted">Restricted</option></select>
        <select className="select" value={f.approved} onChange={set('approved')}><option value="">Approved or not</option><option value="false">Not approved</option><option value="true">Approved</option></select>
      </div>
      {!data?.items.length ? <Empty icon="image" title="No media matches these filters" /> : (
        <div className="media-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))' }}>
          {data.items.map((a) => (
            <div key={a.id} className="stack gap-8">
              <button className={`media-tile ${a.category === 'pdf' || a.category === 'document' ? 'doc' : ''}`} onClick={() => open(a)} style={{ textAlign: 'left', color: 'inherit', cursor: 'zoom-in' }}>
                {a.status === 'ready' && a.classification !== 'restricted' ? <AssetThumb asset={a} /> : <div className="docface"><span className="ext">{a.classification === 'restricted' ? <Icon name="lock" size={26} /> : a.extension.toUpperCase()}</span><span className="xsmall">{a.filename}</span></div>}
              </button>
              <div className="stack gap-4">
                <div className="row between gap-8"><Status status={a.status === 'locked' ? 'ready' : a.status} /><span className="muted xsmall">{a.classification === 'public' ? (a.approved ? 'Approved' : 'Not approved') : a.classification === 'private' ? 'Private' : 'Restricted'}</span></div>
                <Link to={`/admin/users/${a.ownerUserId}`} className="link xsmall">Owner · {date(a.createdAt, 'medium')}</Link>
                {a.error && <span className="xsmall" style={{ color: 'var(--danger)' }}>{a.error}</span>}
                {a.classification === 'public' && a.status === 'ready' && (
                  <div className="row gap-8">
                    {!a.approved ? <button className="btn btn-dark btn-xs" onClick={() => moderate(a.id, 'approve')}>Approve</button> : <button className="btn btn-ghost btn-xs" onClick={() => moderate(a.id, 'unapprove')}>Unapprove</button>}
                    <button className="btn btn-ghost btn-xs" onClick={() => moderate(a.id, 'reject')}>Reject</button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      <Lightbox asset={preview} onClose={() => setPreview(null)} />
    </AdminPage>
  );
}
