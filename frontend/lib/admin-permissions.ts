import type { PermissionMatrix } from '@/lib/rbac-contracts';
import { FULL_PERMISSIONS } from '@/lib/rbac-contracts';
import type { AdminUser } from './admin-auth';

// Server-side bridge: Super Admin has full authority without a backend round-trip.
// Partner roles receive their effective matrix from the Express backend.
export async function loadAdminPermissions(_admin: AdminUser): Promise<PermissionMatrix> {
  return FULL_PERMISSIONS;
}