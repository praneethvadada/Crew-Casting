import { useQuery } from '@tanstack/react-query';
import { get } from './api';

/**
 * Whether prices and payments are shown (Admin → Settings). Off by default, and
 * treated as off until the setting has loaded so an amount never flashes up.
 * Prices belong to casting role registrations, so they are also off whenever casting roles are off.
 */
export function useMonetization() {
  const q = useQuery({ queryKey: ['public-settings'], queryFn: () => get<{ settings: { monetizationEnabled?: boolean; castingRolesEnabled?: boolean } }>('/hiring/settings/public') });
  const s = q.data?.settings;
  return { on: s?.monetizationEnabled === true && s?.castingRolesEnabled === true, ready: !q.isPending };
}
