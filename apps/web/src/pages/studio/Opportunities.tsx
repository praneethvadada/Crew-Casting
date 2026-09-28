import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Empty, PageLoading, Status } from '../../components/ui';
import { get } from '../../lib/api';
import { date, daysUntil } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';

export default function Opportunities() {
  useDocumentTitle('Casting calls');
  const [only, setOnly] = useState(true);
  const { data, isLoading } = useQuery({ queryKey: ['opportunities'], queryFn: () => get<{ items: any[] }>('/hiring/opportunities') });
  const items = (data?.items ?? []).filter((o) => !only || o.eligible);
  return (
    <div className="container">
      <div className="page-head">
        <div className="stack"><span className="eyebrow">Casting calls</span><h1 className="display-l">Productions <span className="italic accent">casting now.</span></h1><p className="lede">Casting calls matched to your active registrations. Submit directly — our team handles all production contact.</p></div>
        <div className="segmented"><button className={only ? 'on' : ''} onClick={() => setOnly(true)}>Matching my roles</button><button className={!only ? 'on' : ''} onClick={() => setOnly(false)}>All open calls</button></div>
      </div>
      {isLoading ? <PageLoading /> : !items.length ? (
        <Empty icon="clapper" title={only ? 'No calls match your roles yet' : 'No open casting calls'} action={only ? <button className="btn btn-outline btn-sm" onClick={() => setOnly(false)}>See all open calls</button> : undefined}>
          {only ? 'Casting calls for your active registrations appear here. Register for more categories to see more opportunities.' : 'New casting calls are published regularly. We’ll notify you when one matches.'}
        </Empty>
      ) : (
        <div className="opp-grid" style={{ paddingBottom: 40 }}>
          {items.map((o) => {
            const left = daysUntil(o.deadline);
            return (
              <Link to={`/studio/opportunities/${o.id}`} className="opp" key={o.id}>
                <div className="body">
                  {o.myApplication ? <Status status={o.myApplication} /> : o.eligible ? <span className="status ok">Matches your roles</span> : null}
                  <span className="prod">{o.production}</span>
                  <span className="ttl">{o.title}</span>
                  <p className="muted" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{o.description}</p>
                  <div className="specs">
                    <div><small>Role</small>{o.roleName ?? 'Open'}</div>
                    <div><small>Location</small>{o.locationCity ?? '—'}</div>
                    <div><small>Shoot</small>{o.shootStart ? date(o.shootStart, 'medium') : 'TBC'}</div>
                    <div><small>Closes</small>{left != null && left <= 7 ? <span style={{ color: 'var(--warn)' }}>{left} days left</span> : date(o.deadline, 'medium')}</div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
