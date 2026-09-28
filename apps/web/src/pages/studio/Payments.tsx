import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Empty, PageLoading, Status } from '../../components/ui';
import { get } from '../../lib/api';
import { date, moneyExact } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';

export default function Payments() {
  useDocumentTitle('Payments');
  const { data, isLoading } = useQuery({ queryKey: ['payments'], queryFn: () => get<{ items: any[] }>('/payments/me/payments') });
  return (
    <div className="container">
      <div className="page-head"><div className="stack"><span className="eyebrow">Billing</span><h1 className="display-l">Payments & receipts</h1></div></div>
      {isLoading ? <PageLoading /> : !data?.items.length ? <Empty icon="receipt" title="No payments yet">Registration fees and renewals will appear here with downloadable receipts.</Empty> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Description</th><th>Receipt</th><th>Status</th><th style={{ textAlign: 'right' }}>Amount</th><th /></tr></thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id}>
                  <td className="num">{date(p.createdAt, 'medium')}</td>
                  <td>{p.description}</td>
                  <td className="mono">{p.receiptNumber ?? '—'}</td>
                  <td><Status status={p.status} /></td>
                  <td className="num" style={{ textAlign: 'right' }}>{moneyExact(p.totalCents, p.currency)}{p.refundedCents > 0 && <div className="xsmall muted">−{moneyExact(p.refundedCents, p.currency)} refunded</div>}</td>
                  <td>{p.receiptNumber && <Link to={`/studio/payments/${p.id}/receipt`} className="link small">Receipt</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
