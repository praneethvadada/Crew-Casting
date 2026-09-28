/** Platform-wide user roles (authorization). */
export const USER_ROLES = ['talent', 'casting', 'admin', 'super_admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const ADMIN_ROLES: readonly UserRole[] = ['admin', 'super_admin'];
export const isAdmin = (role?: string | null) => role === 'admin' || role === 'super_admin';

/** Role-registration lifecycle. Status belongs to a registration, never to the user. */
export const REGISTRATION_STATUSES = [
  'draft',
  'form_completed',
  'payment_pending',
  'paid',
  'under_verification',
  'active',
  'expiring_soon',
  'expired',
  'cancelled',
] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

/** Data classification drives storage prefix and who may read a piece of data. */
export const DATA_CLASSIFICATIONS = ['public', 'private', 'restricted'] as const;
export type DataClassification = (typeof DATA_CLASSIFICATIONS)[number];

export const PAYMENT_STATUSES = [
  'created',
  'pending',
  'succeeded',
  'failed',
  'cancelled',
  'refunded',
  'partially_refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const MEDIA_STATUSES = [
  'pending_upload',
  'uploaded',
  'processing',
  'ready',
  'failed',
  'rejected',
  'deleted',
] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];

export const MEDIA_CATEGORIES = ['image', 'video', 'pdf', 'document'] as const;
export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];

export interface AuthContext {
  userId: string;
  role: UserRole;
  email?: string;
  name?: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
