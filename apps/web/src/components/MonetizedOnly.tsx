import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useMonetization } from '../lib/monetization';
import { PageLoading } from './ui';

/** Payment screens are unreachable while monetization is off. */
export function MonetizedOnly({ children, to }: { children: ReactNode; to: string }) {
  const { on, ready } = useMonetization();
  if (!ready) return <PageLoading />;
  return on ? <>{children}</> : <Navigate to={to} replace />;
}
