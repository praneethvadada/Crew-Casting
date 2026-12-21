import { Link } from 'react-router';

/**
 * Official Canada Casting Studio artwork — never redrawn. All files are built
 * from the supplied transparent logo (infra/brand/ccs-logo-source.png) by
 * infra/scripts/brand-assets.cjs, which only trims, crops and resizes it.
 */
type Tone = 'light' | 'dark';
const src = (name: 'logo' | 'mark' | 'wordmark', tone: Tone) =>
  tone === 'dark' ? `/brand/ccs-${name}.png?v=2` : `/brand/ccs-${name}-light.png?v=2`;
const blend = (_tone: Tone): React.CSSProperties => ({});

export function Logo({ height = 160, className, tone = 'light' }: { height?: number; className?: string; tone?: Tone }) {
  const file = src('logo', tone);
  return <img src={file} alt="Canada Casting Studio Inc." style={{ height, width: 'auto', ...blend(tone) }} className={className} draggable={false} />;
}

export function Mark({ height = 40, className, tone = 'light' }: { height?: number; className?: string; tone?: Tone }) {
  return <img src={src('mark', tone)} alt="" aria-hidden style={{ height, width: 'auto', ...blend(tone) }} className={className} draggable={false} />;
}

/** Mark + wordmark side by side for headers, where the stacked logo is too small to read. */
export function Lockup({ to = '/', height = 40, compact = false, tone = 'light' }: { to?: string; height?: number; compact?: boolean; tone?: Tone }) {
  return (
    <Link to={to} className="lockup" aria-label="Canada Casting Studio Inc. — home">
      <Mark height={height} tone={tone} />
      {!compact && <img src={src('wordmark', tone)} alt="Canada Casting Studio" style={{ height: height * 0.5, width: 'auto', ...blend(tone) }} className="lockup-word" draggable={false} />}
    </Link>
  );
}
