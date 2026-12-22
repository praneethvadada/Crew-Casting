import { useQuery } from '@tanstack/react-query';
import { get } from './api';

/**
 * Whether casting roles exist at all (Admin → Settings → Casting roles). Off by default: with it off, roles,
 * role registration forms, registrations and payments are hidden everywhere and members only complete their
 * Master Profile and choose categories. Treated as off until the setting has loaded, so nothing flashes up.
 */
export function useCastingRoles() {
  const q = useQuery({ queryKey: ['public-settings'], queryFn: () => get<{ settings: { monetizationEnabled?: boolean; castingRolesEnabled?: boolean } }>('/hiring/settings/public') });
  return { on: q.data?.settings.castingRolesEnabled === true, ready: !q.isPending };
}
