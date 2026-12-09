import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { Ring } from '../../components/ui';

/** Shown wherever role registration is attempted before the Master Profile is complete. */
export function ProfileGate({ completion }: { completion: number }) {
  return (
    <div className="container-narrow" style={{ padding: 'clamp(56px, 8vw, 110px) var(--gutter)' }}>
      <div className="row gap-32 wrap" style={{ alignItems: 'center' }}>
        <Ring value={completion} size={120} stroke={6} />
        <div className="stack gap-16 grow" style={{ minWidth: 280 }}>
          <span className="eyebrow">Master Profile first</span>
          <h1 className="display-m">Complete your Master Profile to register for casting roles.</h1>
          <p className="lede">Every role registration reuses your Master Profile, so it needs to be complete first. You’re {completion}% of the way there.</p>
          <Link to="/studio/profile" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>Continue my Master Profile <Icon name="arrow" size={18} /></Link>
        </div>
      </div>
    </div>
  );
}
