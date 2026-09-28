import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { PageLoading } from '../../components/ui';
import { get } from '../../lib/api';
import { isAdminUser, useAuth } from '../../lib/auth';
import { CastingPortfolio, type CastingProfileData } from '../studio/CastingProfile';
import { NewThreadModal } from './NewThread';

export default function TalentProfile() {
  const { userId } = useParams();
  const { user } = useAuth();
  const [msg, setMsg] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['a-talent-profile', userId], queryFn: () => get<CastingProfileData>(`/hiring/admin/talent/${userId}`) });
  if (isLoading || !data) return <PageLoading />;
  return (
    <div className="bleed">
      <CastingPortfolio data={data} banner={
        <div className="banner">
          <span className="row gap-12"><Link to="/admin/talent" className="link">Talent search</Link><span className="muted">Profile access is recorded in the audit log.</span></span>
          <div className="row gap-8">
            {isAdminUser(user) && <Link to={`/admin/users/${userId}`} className="btn btn-outline btn-xs">User record</Link>}
            <button className="btn btn-dark btn-xs" onClick={() => setMsg(true)}><Icon name="mail" size={16} /> Message</button>
          </div>
        </div>
      } />
      {msg && <NewThreadModal open onClose={() => setMsg(false)} talentUserId={userId!} talentName={data.profile.name} />}
    </div>
  );
}
