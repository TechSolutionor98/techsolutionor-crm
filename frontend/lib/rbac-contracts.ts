// Browser-safe re-export of the shared permission contracts (types + constants only, no secrets).
export type {
  PermissionAction,
  PermissionMatrix,
  PermissionOverrides,
  PermissionResource,
  Role,
} from '../../shared/rbac';


export {
  applyOverrides,
  hasPermission,
  NAV_PERMISSIONS,
  PERMISSION_ACTIONS,
  PERMISSION_RESOURCES,
  RESOURCE_LABELS,
  ROLE_LABELS,
  EMPTY_PERMISSIONS,
  FULL_PERMISSIONS,
} from '../../shared/rbac';
