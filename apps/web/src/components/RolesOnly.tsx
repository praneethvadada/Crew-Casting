import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useCastingRoles } from '../lib/features';
import { PageLoading } from './ui';

/** Casting role pages are unreachable while casting roles are switched off. */
export function RolesOnly({ children, to }: { children: ReactNode; to: string }) {
  const { on, ready } = useCastingRoles();
  if (!ready) return <PageLoading />;
  return on ? <>{children}</> : <Navigate to={to} replace />;
}
