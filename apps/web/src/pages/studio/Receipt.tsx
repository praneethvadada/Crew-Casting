import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { PageLoading } from '../../components/ui';
import { get } from '../../lib/api';
import { dateTime, moneyExact } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';

export default function Receipt() {
  const { id } = useParams();
  const { data, isLoading } = useQuery({ queryKey: ['receipt', id], queryFn: () => get<{ receipt: any }>(`/payments/me/payments/${id}/receipt`) });
  useDocumentTitle(data ? `Receipt ${data.receipt.number}` : 'Receipt');
  if (isLoading || !data) return <PageLoading />;
  const r = data.receipt;
  return (
    <div className="container">
      <div className="row between no-print" style={{ padding: '32px 0 0' }}>
        <Link to="/studio/payments" className="btn btn-ghost btn-sm"><Icon name="arrowLeft" size={14} /> Payments</Link>
        <button className="btn btn-outline btn-sm" onClick={() => window.print()}><Icon name="receipt" size={14} /> Print / save PDF</button>
      </div>
      <article className="receipt panel">
        <div className="row between wrap gap-16" style={{ alignItems: 'flex-start' }}>
          <img src="/brand/ccs-logo-light.png?v=2" alt="Canada Casting Studio Inc." style={{ height: 96 }} />
          <div className="stack gap-4" style={{ textAlign: 'right' }}><span className="eyebrow">Official receipt</span><span className="display-s mono" style={{ fontSize: 18 }}>{r.number}</span><span className="small muted">{dateTime(r.issuedAt)}</span></div>
        </div>
        <hr style={{ margin: '32px 0' }} />
        <div className="dl" style={{ marginBottom: 32 }}><dt>Issued by</dt><dd>{r.issuer.name}, {r.issuer.country}</dd><dt>Billed to</dt><dd>{r.customerEmail}</dd><dt>Status</dt><dd>{r.status === 'succeeded' ? 'Paid in full' : r.status.replace(/_/g, ' ')}</dd></div>
        <table className="table" style={{ border: '1px solid var(--border)' }}>
          <thead><tr><th>Description</th><th style={{ textAlign: 'right' }}>Amount ({r.currency})</th></tr></thead>
          <tbody>
            <tr><td>{r.description}</td><td className="num" style={{ textAlign: 'right' }}>{moneyExact(r.subtotalCents, r.currency)}</td></tr>
            {r.discountCents > 0 && <tr><td>Discount</td><td className="num" style={{ textAlign: 'right' }}>−{moneyExact(r.discountCents, r.currency)}</td></tr>}
            {r.taxCents > 0 && <tr><td>Sales tax (HST/GST)</td><td className="num" style={{ textAlign: 'right' }}>{moneyExact(r.taxCents, r.currency)}</td></tr>}
            <tr><td><strong>Total paid</strong></td><td className="num" style={{ textAlign: 'right' }}><strong>{moneyExact(r.totalCents, r.currency)}</strong></td></tr>
            {r.refundedCents > 0 && <tr><td>Refunded</td><td className="num" style={{ textAlign: 'right' }}>−{moneyExact(r.refundedCents, r.currency)}</td></tr>}
          </tbody>
        </table>
        <p className="xsmall muted" style={{ marginTop: 32 }}>Thank you for registering with Canada Casting Studio Inc. Keep this receipt for your records.</p>
      </article>
    </div>
  );
}
