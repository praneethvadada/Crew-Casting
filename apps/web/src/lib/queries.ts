import { useQuery } from '@tanstack/react-query';
import type { FormSnapshot } from '@ccs/shared/form-engine';
import { get } from './api';
import { useCastingRoles } from './features';
import type { Asset } from './upload';

export interface Profile {
  userId: string; email: string; firstName: string; lastName: string; displayName: string | null; dateOfBirth: string | null; gender: string | null;
  phone: string | null; city: string | null; province: string | null; country: string | null; headshotAssetId: string | null;
  data: Record<string, unknown>; completion: number; completedAt: string | null; emailVerified: boolean;
  /** The moment the member joined, as text: yyyyMMdd + mm + ss + SSS (UTC). */
  memberNo: string | null; memberRoles: { label: string; description: string }[]; talentCategories?: string[]; createdAt: string;
}
export interface Role {
  id: string; slug: string; name: string; tagline: string; description: string; icon: string; currency: string; feeCents: number;
  renewalFeeCents: number | null; taxRateBps: number; taxLabel: string | null; validityValue: number; validityUnit: string; validityLabel: string;
  requiresVerification: boolean; requirements: string[]; expiringSoonDays: number;
  quote: { subtotalCents: number; discountCents: number; taxCents: number; totalCents: number };
  renewalQuote: { subtotalCents: number; discountCents: number; taxCents: number; totalCents: number };
  myRegistration?: { id: string; status: string; expiresAt: string | null } | null;
  status?: string; formId?: string | null;
}
export interface Registration {
  id: string; roleId: string; status: string; storedStatus: string; data: Record<string, unknown>; completion: number; submittedAt: string | null;
  currency: string | null; totalCents: number | null; validityValue: number | null; validityUnit: string | null; validityLabel: string | null;
  paidAt: string | null; startedAt: string | null; activatedAt: string | null; expiresAt: string | null; currentPaymentId: string | null;
  verificationNote: string | null; createdAt: string; role: Role;
}

export const useProfile = () => useQuery({ queryKey: ['profile'], queryFn: () => get<{ profile: Profile; form: FormSnapshot | null }>('/accounts/me/profile') });
/** The talent categories members choose from (Admin → Talent categories). */
export const useTalentCategories = () => useQuery({ queryKey: ['talent-categories'], queryFn: () => get<{ mode: 'single' | 'multiple'; categories: { slug: string; label: string }[] }>('/hiring/talent-categories') });
export const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: () => get<{ roles: Role[] }>('/hiring/roles') });
export const useMyRegistrations = () => useQuery({ queryKey: ['my-registrations'], queryFn: () => get<{ registrations: Registration[] }>('/hiring/me/registrations') });
/** Notification kinds that only make sense while casting roles exist; they are left out while roles are switched off. */
const ROLE_NOTIFICATIONS = new Set(['registration', 'expiry', 'payment']);
export function useNotifications() {
  const { on: rolesOn } = useCastingRoles();
  return useQuery({
    queryKey: ['notifications'],
    queryFn: () => get<{ items: any[]; unread: number }>('/accounts/me/notifications'),
    refetchInterval: 60_000,
    select: (d) => {
      if (rolesOn) return d;
      const items = d.items.filter((n) => !ROLE_NOTIFICATIONS.has(n.type));
      return { items, unread: items.filter((n) => !n.readAt).length };
    },
  });
}
export const useThreads = () => useQuery({ queryKey: ['threads'], queryFn: () => get<{ items: any[]; unread: number }>('/hiring/me/threads'), refetchInterval: 60_000 });
export const useAsset = (id?: string | null) => useQuery({ queryKey: ['asset', id], enabled: !!id, queryFn: () => get<{ asset: Asset }>(`/media/assets/${id}`), staleTime: 5 * 60_000 });
