import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { Empty, PageLoading } from '../../components/ui';
import { post } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';
import { useNotifications } from '../../lib/queries';

const ICON: Record<string, string> = { registration: 'layers', expiry: 'clock', payment: 'receipt', message: 'mail', opportunity: 'clapper', media: 'image', welcome: 'sparkle', admin: 'flag' };

export default function Notifications() {
  useDocumentTitle('Notifications');
  const qc = useQueryClient();
  const { data, isLoading } = useNotifications();
  const read = async (id?: string) => { await post(id ? `/accounts/me/notifications/${id}/read` : '/accounts/me/notifications/read-all'); qc.invalidateQueries({ queryKey: ['notifications'] }); };
  return (
    <div className="container-narrow">
      <div className="page-head">
        <div className="stack"><span className="eyebrow">Updates</span><h1 className="display-l">Notifications</h1></div>
        {!!data?.unread && <button className="btn btn-outline btn-sm" onClick={() => read()}>Mark all as read</button>}
      </div>
      {isLoading ? <PageLoading /> : !data?.items.length ? <Empty icon="bell" title="You’re all caught up" /> : (
        <div className="list-card">
          {data.items.map((n) => (
            <Link to={n.link ?? '#'} key={n.id} onClick={() => !n.readAt && read(n.id)}>
              <span style={{ color: n.readAt ? 'var(--ink-3)' : 'var(--green)' }}><Icon name={ICON[n.type] ?? 'bell'} /></span>
              <div className="stack gap-4 grow"><strong style={{ fontWeight: n.readAt ? 500 : 700 }}>{n.title}</strong><span className="small muted">{n.body}</span><span className="xsmall muted">{dateTime(n.createdAt)}</span></div>
              {!n.readAt && <span className="unread" />}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
