import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { useDocumentTitle } from '../../lib/hooks';
import { initials } from '../../lib/format';
import { downloadCsv, fetchAllPages, stamp, toCsv, type Column } from '../../lib/csv';
import { Spinner, useToast } from '../../components/ui';

export function AdminPage({ title, intro, crumbs, actions, children }: { title: ReactNode; intro?: ReactNode; crumbs?: { to: string; label: string }[]; actions?: ReactNode; children: ReactNode }) {
  useDocumentTitle(typeof title === 'string' ? `${title} · Operations` : 'Operations');
  return (
    <>
      <div className="admin-title">
        <div>
          {crumbs && <div className="crumbs">{crumbs.map((c, i) => <span key={c.to} className="row gap-8">{i > 0 && <Icon name="chevron" size={14} />}<Link to={c.to}>{c.label}</Link></span>)}</div>}
          <h1>{title}</h1>
          {intro && <p>{intro}</p>}
        </div>
        {actions && <div className="row gap-12 wrap">{actions}</div>}
      </div>
      {children}
    </>
  );
}

export function Kpi({ label, value, sub, to }: { label: string; value: ReactNode; sub?: ReactNode; to?: string }) {
  return (
    <div className="kpi">
      <span className="label">{label}</span>
      <span className="value">{value}</span>
      {sub && (to ? <Link to={to} className="sub">{sub}</Link> : <span className="sub">{sub}</span>)}
    </div>
  );
}

export function Card({ title, action, children, flush }: { title: ReactNode; action?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className="a-card">
      <header><h2>{title}</h2>{action}</header>
      {flush ? children : <div className="body">{children}</div>}
    </section>
  );
}

export function Person({ name, sub, img }: { name: string; sub?: ReactNode; img?: string | null }) {
  return (
    <span className="person">
      <span className="avatar">{img ? <img src={img} alt="" /> : initials(name)}</span>
      <span style={{ minWidth: 0 }}><strong>{name}</strong>{sub && <span>{sub}</span>}</span>
    </span>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pager">
      <span>{total === 0 ? 'No results' : `Showing ${(page - 1) * pageSize + 1}–${Math.min(total, page * pageSize)} of ${total}`}</span>
      <div className="row gap-8">
        <button className="btn btn-outline btn-xs" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button className="btn btn-outline btn-xs" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, title, eyebrow, children, actions }: { open: boolean; onClose: () => void; title: ReactNode; eyebrow?: string; children: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true">
        <header>
          <div className="stack gap-8">{eyebrow && <span className="eyebrow plain">{eyebrow}</span>}<h2 className="display-s">{title}</h2></div>
          <div className="row gap-8">{actions}<button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close"><Icon name="close" size={22} /></button></div>
        </header>
        <div className="content">{children}</div>
      </aside>
    </>
  );
}

export function Field({ label, hint, children, full }: { label: string; hint?: ReactNode; children: ReactNode; full?: boolean }) {
  return (
    <label className={`field ${full ? 'full' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-help">{hint}</span>}
    </label>
  );
}

export const shortId = (id?: string | null) => (id ? id.slice(0, 8) : '—');

/** "Export CSV" for a paginated admin list — exports every row matching the current filters. */
export function ExportButton<T>({ path, name, columns }: { path: string; name: string; columns: Column<T>[] }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function run() {
    setBusy(true);
    try {
      const rows = await fetchAllPages<T>(path);
      downloadCsv(`ccs-${name}-${stamp()}.csv`, toCsv(rows, columns));
      toast(`Exported ${rows.length} row${rows.length === 1 ? '' : 's'}`);
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  }
  return <button className="btn btn-outline btn-sm" onClick={run} disabled={busy}>{busy ? <Spinner size={16} /> : <Icon name="receipt" size={16} />} Export CSV</button>;
}
