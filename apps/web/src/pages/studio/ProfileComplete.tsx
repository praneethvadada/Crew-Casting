import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { PageLoading, Photo } from '../../components/ui';
import { useDocumentTitle } from '../../lib/hooks';
import { useAsset, useProfile } from '../../lib/queries';

export default function ProfileComplete() {
  useDocumentTitle('Master Profile completed');
  const { data } = useProfile();
  const head = useAsset(data?.profile.headshotAssetId);
  if (!data) return <PageLoading />;
  const p = data.profile;
  const url = head.data?.asset.variants?.medium ?? head.data?.asset.url;
  return (
    <div className="container onboard">
      <div className="stack gap-24">
        <span className="status ok" style={{ fontSize: 18 }}>Master Profile completed</span>
        <h1 className="display-l">Your casting identity <span className="italic accent">is ready.</span></h1>
        <p className="lede">Next, choose the casting roles you want to be seen for. Each role has its own requirements, fee and validity — and every one of them reuses the profile you just built.</p>
        <div className="row gap-12 wrap">
          <Link to="/studio/register" className="btn btn-gold">Register for casting roles <Icon name="arrow" size={18} /></Link>
          <Link to="/studio/casting-profile" className="btn btn-outline">Preview my casting profile</Link>
        </div>
      </div>
      <div className="stack gap-16" style={{ alignItems: 'center' }}>
        {url ? <Photo src={url} alt="" style={{ width: 'min(360px, 80vw)', aspectRatio: '4/5', border: '8px solid var(--white)', boxShadow: 'var(--shadow-photo)', animation: 'irisIn 1.5s var(--ease-cut) both' }} /> : null}
        <div className="display-s">{p.displayName || `${p.firstName} ${p.lastName}`}</div>
        {p.city && <span className="muted">{p.city}{p.province ? `, ${p.province}` : ''}</span>}
      </div>
    </div>
  );
}
