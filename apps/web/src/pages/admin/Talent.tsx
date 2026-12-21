import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Empty, Photo } from '../../components/ui';
import { get } from '../../lib/api';
import { useDebounced } from '../../lib/hooks';
import { AdminPage, Pager } from './kit';

export default function Talent() {
  const [f, setF] = useState({ q: '', roleId: '', city: '', gender: '', ageMin: '', ageMax: '' });
  const [page, setPage] = useState(1);
  const df = useDebounced(f, 300);
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => get<{ roles: any[] }>('/hiring/roles') });
  const qs = new URLSearchParams({ ...df, page: String(page), pageSize: '24' }).toString();
  const { data, isLoading } = useQuery({ queryKey: ['a-talent', qs], queryFn: () => get<{ items: any[]; total: number; page: number; pageSize: number }>(`/hiring/admin/talent?${qs}`) });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setPage(1); };
  return (
    <AdminPage title="Talent search" intro="Search talent with an active registration. Results use each person’s casting-visible profile for the selected role.">
      <div className="toolbar">
        <input className="input search" placeholder="Search by name" value={f.q} onChange={set('q')} />
        <select className="select" value={f.roleId} onChange={set('roleId')}><option value="">All roles</option>{roles.data?.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <input className="input" style={{ width: 170 }} placeholder="City" value={f.city} onChange={set('city')} />
        <select className="select" value={f.gender} onChange={set('gender')}><option value="">Any gender</option><option value="female">Female</option><option value="male">Male</option><option value="non_binary">Non-binary</option></select>
        <input className="input" type="number" style={{ width: 110 }} placeholder="Age from" value={f.ageMin} onChange={set('ageMin')} />
        <input className="input" type="number" style={{ width: 110 }} placeholder="Age to" value={f.ageMax} onChange={set('ageMax')} />
      </div>
      {isLoading ? <p className="muted">Searching…</p> : !data?.items.length ? <Empty icon="search" title="No talent found">Try a different role or fewer filters. Only active registrations appear here.</Empty> : (
        <div className="talent-grid">
          {data.items.map((t) => (
            <Link to={`/admin/talent/${t.userId}`} className="talent-card" key={t.userId}>
              {t.headshotUrl ? <Photo src={t.headshotUrl} alt="" /> : <div className="photo tile-fallback" style={{ position: 'relative', aspectRatio: '4/5' }}><img src="/brand/ccs-mark-light.png?v=2" alt="" /></div>}
              <div className="body">
                <span className="nm">{t.name}</span>
                <span className="muted xsmall">{[t.age ? `Age ${t.age}` : null, t.city, t.province].filter(Boolean).join(' · ')}</span>
                <span className="rl">{t.roles.map((r: any) => r.name).join(' · ')}</span>
                {t.castingVisible === false && <span className="status warn" style={{ fontSize: 14 }}>Hidden from casting (consent withdrawn)</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
      {data && data.total > data.pageSize && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </AdminPage>
  );
}
