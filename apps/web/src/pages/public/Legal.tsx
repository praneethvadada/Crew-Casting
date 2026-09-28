import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { PageLoading } from '../../components/ui';
import { get } from '../../lib/api';
import { date } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';

export default function Legal() {
  const { type } = useParams();
  const { data, isLoading, error } = useQuery({ queryKey: ['legal', type], queryFn: () => get<{ document: any }>(`/accounts/legal/${type}`) });
  useDocumentTitle(data?.document.title ?? 'Legal');
  if (isLoading) return <PageLoading />;
  if (error || !data) return <div className="container-narrow" style={{ padding: '120px var(--gutter)' }}><h1 className="display-m">Document not found</h1></div>;
  return (
    <article style={{ minHeight: '80vh' }}>
      <div className="container-narrow" style={{ padding: '96px var(--gutter) 120px' }}>
        <span className="eyebrow">Version {data.document.version} · Effective {date(data.document.publishedAt)}</span>
        <h1 className="display-l" style={{ margin: '16px 0 40px' }}>{data.document.title}</h1>
        <div style={{ whiteSpace: 'pre-wrap', fontSize: 18, lineHeight: 1.8, color: 'var(--text-2)' }}>{data.document.body}</div>
      </div>
    </article>
  );
}
