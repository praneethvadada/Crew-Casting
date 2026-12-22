import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { PageLoading, Photo } from '../../components/ui';
import { useDocumentTitle } from '../../lib/hooks';
import { useAsset, useProfile } from '../../lib/queries';
import { useCastingRoles } from '../../lib/features';
import { useMonetization } from '../../lib/monetization';

export default function ProfileComplete() {
  const { on: paid } = useMonetization();
  const { on: rolesOn } = useCastingRoles();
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
        {rolesOn ? (
          <>
            <p className="lede">Next, choose the casting roles you want to be seen for. Each role has its own requirements{paid ? ', fee' : ''} and validity — and every one of them reuses the profile you just built.</p>
            <div className="row gap-12 wrap">
              <Link to="/studio/register" className="btn btn-primary">Register for casting roles <Icon name="arrow" size={18} /></Link>
              <Link to="/studio/casting-profile" className="btn btn-outline">Preview my casting profile</Link>
            </div>
          </>
        ) : (
          <>
            <p className="lede">Casting professionals can now find you by the categories you chose. Add photos, videos and reels to your Portfolio so your casting profile stands out.</p>
            <div className="row gap-12 wrap">
              <Link to="/studio/media" className="btn btn-primary">Go to my Portfolio <Icon name="arrow" size={18} /></Link>
              <Link to="/studio/casting-profile" className="btn btn-outline">Preview my casting profile</Link>
            </div>
          </>
        )}
      </div>
      <div className="stack gap-16" style={{ alignItems: 'center' }}>
        {url ? <Photo src={url} alt="" style={{ width: 'min(260px, 70vw)', aspectRatio: '1', borderRadius: '50%', border: '6px solid var(--sky-soft)' }} /> : <span className="icon-tile lg" style={{ width: 120, height: 120 }}><Icon name="user" size={56} /></span>}
        <div className="display-s">{p.displayName || `${p.firstName} ${p.lastName}`}</div>
        {p.city && <span className="muted">{p.city}{p.province ? `, ${p.province}` : ''}</span>}
      </div>
    </div>
  );
}
