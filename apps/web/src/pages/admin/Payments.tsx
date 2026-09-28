import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { ErrorNote, Status, useToast } from '../../components/ui';
import { get, post } from '../../lib/api';
import { date, dateTime, money, moneyExact } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';
import { AdminPage, Drawer, Kpi, Pager, ExportButton } from './kit';

export default function Payments() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const [q, setQ] = useState(params.get('q') ?? '');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const [openId, setOpenId] = useState<string | null>(null);
  const stats = useQuery({ queryKey: ['a-pay-stats'], queryFn: () => get<any>('/payments/admin/payments/stats') });
  const roles = useQuery({ queryKey: ['a-roles'], queryFn: () => get<{ roles: any[] }>('/hiring/admin/roles') });
  const { data, isLoading, refetch } = useQuery({ queryKey: ['a-pays', status, dq, page], queryFn: () => get<{ items: any[]; total: number; page: number; pageSize: number }>(`/payments/admin/payments?status=${status}&q=${encodeURIComponent(dq)}&page=${page}`) });
  const roleName = new Map((roles.data?.roles ?? []).map((r) => [r.id, r.name]));
  const by = (s: string) => (stats.data?.byStatus ?? []).find((x: any) => x.status === s);
  const cad = (stats.data?.totals ?? []).find((t: any) => t.currency === 'CAD');
  return (
    <AdminPage title="Payments" intro="Every registration and renewal payment, verified with the payment provider on the server."
      actions={<ExportButton name="payments" path={`/payments/admin/payments?status=${status}&q=${encodeURIComponent(dq)}`} columns={[
        ['Payment ID', (p: any) => p.id], ['Receipt', (p: any) => p.receiptNumber], ['Created', (p: any) => p.createdAt], ['Succeeded', (p: any) => p.succeededAt],
        ['Customer email', (p: any) => p.customerEmail], ['Description', (p: any) => p.description], ['Role', (p: any) => roleName.get(p.roleId) ?? ''], ['Purpose', (p: any) => p.purpose],
        ['Status', (p: any) => p.status], ['Currency', (p: any) => p.currency],
        ['Subtotal', (p: any) => (p.subtotalCents / 100).toFixed(2)], ['Discount', (p: any) => (p.discountCents / 100).toFixed(2)], ['Tax', (p: any) => (p.taxCents / 100).toFixed(2)],
        ['Total', (p: any) => (p.totalCents / 100).toFixed(2)], ['Refunded', (p: any) => (p.refundedCents / 100).toFixed(2)], ['Provider', (p: any) => p.provider], ['Provider reference', (p: any) => p.providerPaymentId ?? p.providerRef],
      ]} />}>
      <div className="kpis" style={{ marginBottom: 24 }}>
        <Kpi label="Net revenue" value={money(cad?.net ?? 0, 'CAD')} sub={`Tax collected ${money(cad?.tax ?? 0, 'CAD')}`} />
        <Kpi label="Successful" value={by('succeeded')?.n ?? 0} sub={money(by('succeeded')?.amount ?? 0, 'CAD')} />
        <Kpi label="Pending" value={by('pending')?.n ?? 0} sub="Awaiting provider confirmation" />
        <Kpi label="Failed" value={by('failed')?.n ?? 0} />
        <Kpi label="Refunded" value={(by('refunded')?.n ?? 0) + (by('partially_refunded')?.n ?? 0)} sub={money(cad?.refunded ?? 0, 'CAD')} />
      </div>
      <div className="toolbar">
        <input className="input search" placeholder="Search receipt, email or transaction ID" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select className="select" value={status} onChange={(e) => { const n = new URLSearchParams(params); if (e.target.value) n.set('status', e.target.value); else n.delete('status'); setParams(n); setPage(1); }}>
          <option value="">All statuses</option><option value="succeeded">Successful</option><option value="pending">Pending</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option><option value="refunded">Refunded</option><option value="partially_refunded">Partially refunded</option>
        </select>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Date</th><th>Customer</th><th>Role</th><th>Receipt / transaction</th><th>Status</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={6} className="muted">Loading…</td></tr>}
            {data?.items.map((p) => (
              <tr key={p.id} className="clickable" onClick={() => setOpenId(p.id)}>
                <td>{date(p.createdAt, 'medium')}<span className="sub">{new Date(p.createdAt).toLocaleTimeString('en-CA', { timeStyle: 'short' })}</span></td>
                <td>{p.customerEmail ?? '—'}</td>
                <td>{roleName.get(p.roleId) ?? '—'}<span className="sub">{p.purpose === 'registration_renewal' ? 'Renewal' : 'Registration'}</span></td>
                <td className="mono">{p.receiptNumber ?? '—'}<span className="sub">{p.providerPaymentId ?? p.providerRef?.slice(0, 22)}</span></td>
                <td><Status status={p.status} /></td>
                <td className="num" style={{ textAlign: 'right' }}><strong>{moneyExact(p.totalCents, p.currency)}</strong>{p.refundedCents > 0 && <span className="sub">−{moneyExact(p.refundedCents, p.currency)} refunded</span>}</td>
              </tr>
            ))}
            {data && !data.items.length && <tr><td colSpan={6} className="muted">No payments found.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      {openId && <PaymentDrawer id={openId} onClose={() => { setOpenId(null); refetch(); stats.refetch(); }} />}
    </AdminPage>
  );
}

function PaymentDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const toast = useToast();
  const { data, refetch } = useQuery({ queryKey: ['a-pay', id], queryFn: () => get<{ payment: any; events: any[]; refunds: any[] }>(`/payments/admin/payments/${id}`) });
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>(null);
  const p = data?.payment;
  const remaining = p ? p.totalCents - p.refundedCents : 0;
  return (
    <Drawer open onClose={onClose} eyebrow="Payment" title={p ? moneyExact(p.totalCents, p.currency) : '…'} actions={p && p.status === 'pending' ? <button className="btn btn-outline btn-xs" onClick={async () => { await post(`/payments/admin/payments/${id}/reconcile`); refetch(); toast('Checked with the payment provider'); }}><Icon name="refresh" size={16} /> Check status</button> : undefined}>
      {p && (
        <>
          <dl className="dl">
            <dt>Status</dt><dd><Status status={p.status} /></dd>
            <dt>Description</dt><dd>{p.description}</dd>
            <dt>Customer</dt><dd>{p.customerEmail}</dd>
            <dt>Receipt</dt><dd className="mono">{p.receiptNumber ?? '—'}</dd>
            <dt>Provider</dt><dd>{p.provider}</dd>
            <dt>Transaction ID</dt><dd className="mono" style={{ wordBreak: 'break-all' }}>{p.providerPaymentId ?? '—'}</dd>
            <dt>Checkout reference</dt><dd className="mono" style={{ wordBreak: 'break-all' }}>{p.providerRef}</dd>
            <dt>Subtotal</dt><dd>{moneyExact(p.subtotalCents, p.currency)}</dd>
            {p.discountCents > 0 && <><dt>Discount</dt><dd>−{moneyExact(p.discountCents, p.currency)}</dd></>}
            <dt>Tax</dt><dd>{moneyExact(p.taxCents, p.currency)}</dd>
            <dt>Created</dt><dd>{dateTime(p.createdAt)}</dd>
            {p.succeededAt && <><dt>Confirmed</dt><dd>{dateTime(p.succeededAt)}</dd></>}
            {p.failureReason && <><dt>Failure</dt><dd>{p.failureReason}</dd></>}
          </dl>
          {['succeeded', 'partially_refunded'].includes(p.status) && remaining > 0 && (
            <div className="a-card"><header><h2 style={{ fontSize: 24 }}>Issue a refund</h2></header>
              <div className="body stack gap-12">
                <ErrorNote error={error} />
                <label className="field"><span className="field-label">Amount (leave blank for the full {moneyExact(remaining, p.currency)})</span><input className="input" type="number" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
                <label className="field"><span className="field-label">Reason</span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
                <p className="muted xsmall">A full refund ends the registration term this payment bought.</p>
                <button className="btn btn-danger btn-sm" style={{ alignSelf: 'flex-start' }} disabled={reason.trim().length < 3} onClick={async () => {
                  setError(null);
                  try { await post(`/payments/admin/payments/${id}/refund`, { reason, amountCents: amount ? Math.round(Number(amount) * 100) : undefined }); toast('Refund issued'); setAmount(''); setReason(''); refetch(); }
                  catch (e) { setError(e); }
                }}>Refund</button>
              </div>
            </div>
          )}
          <div className="stack gap-8"><h3 className="title">Timeline</h3>
            <ul className="activity" style={{ border: '1px solid var(--line)', borderRadius: 8, background: 'var(--white)' }}>
              {data.events.map((e, k) => <li key={k}><span>{e.type.replace(/_/g, ' ')}{e.data?.source ? ` · ${e.data.source}` : ''}</span><span className="muted xsmall">{dateTime(e.created_at)}</span></li>)}
            </ul>
          </div>
        </>
      )}
    </Drawer>
  );
}
