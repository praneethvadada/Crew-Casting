import { useQuery } from '@tanstack/react-query';
import { get } from './api';

/**
 * Whether prices and payments are shown (Admin → Settings). Off by default, and
 * treated as off until the setting has loaded so an amount never flashes up.
 */
export function useMonetization() {
  const q = useQuery({ queryKey: ['public-settings'], queryFn: () => get<{ settings: { monetizationEnabled?: boolean } }>('/hiring/settings/public') });
  return { on: q.data?.settings.monetizationEnabled === true, ready: !q.isPending };
}
