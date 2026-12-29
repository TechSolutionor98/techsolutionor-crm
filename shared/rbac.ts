// Central role + permission contracts shared by the Express backend and Next.js frontend.
// Keep this file dependency-free so it is safe for browser bundles.

export type Role = 'super_admin' | 'agent' | 'sub_agent';

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Admin',
  agent: 'Agent',
  sub_agent: 'Sub-Agent',
};

export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'manage'] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const PERMISSION_RESOURCES = [
  'dashboard',
  'applications',
  'accounts',
  'invitations',
  'agents',
  'sub_agents',
  'network',
  'activity',
  'settings',
  'roles',
  'leads',
  'clients',
  'services',
  'projects',
  'proposals',
] as const;
export type PermissionResource = (typeof PERMISSION_RESOURCES)[number];

export const RESOURCE_LABELS: Record<PermissionResource, string> = {
  dashboard: 'Dashboard',
  applications: 'Partner applications',
  accounts: 'Partner accounts',
  invitations: 'Activation invitations',
  agents: 'Agents',
  sub_agents: 'Sub-Agents',
  network: 'Agent network',
  activity: 'Activity logs',
  settings: 'Settings',
  roles: 'Roles & permissions',
  leads: 'Leads',
  clients: 'Clients',
  services: 'Service catalog',
  projects: 'Projects',
  proposals: 'Proposals & quotations',
};

export type PermissionMatrix = Record<PermissionResource, PermissionAction[]>;

export const EMPTY_PERMISSIONS: PermissionMatrix = {
  dashboard: [],
  applications: [],
  accounts: [],
  invitations: [],
  agents: [],
  sub_agents: [],
  network: [],
  activity: [],
  settings: [],
  roles: [],
  leads: [],
  clients: [],
  services: [],
  projects: [],
  proposals: [],
};

export const FULL_PERMISSIONS: PermissionMatrix = {
  dashboard: ['view'],
  applications: ['view', 'create', 'edit', 'delete', 'approve'],
  accounts: ['view', 'create', 'edit', 'delete', 'manage'],
  invitations: ['view', 'create', 'edit', 'delete', 'manage'],
  agents: ['view', 'create', 'edit', 'delete', 'manage'],
  sub_agents: ['view', 'create', 'edit', 'delete', 'manage'],
  network: ['view'],
  activity: ['view'],
  settings: ['view', 'edit'],
  roles: ['view', 'edit'],
  leads: ['view', 'create', 'edit', 'delete', 'manage'],
  clients: ['view', 'create', 'edit', 'delete', 'manage'],
  services: ['view', 'create', 'edit', 'delete', 'manage'],
  projects: ['view', 'create', 'edit', 'delete', 'manage'],
  proposals: ['view', 'create', 'edit', 'delete', 'approve', 'manage'],
};

export const DEFAULT_ROLE_PERMISSIONS: Record<Role, PermissionMatrix> = {
  super_admin: FULL_PERMISSIONS,
  agent: {
    dashboard: ['view'],
    applications: ['view'],
    accounts: ['view'],
    invitations: [],
    agents: [],
    sub_agents: ['view'],
    network: ['view'],
    activity: ['view'],
    settings: ['view'],
    roles: [],
    leads: ['view', 'create', 'edit'],
    clients: ['view', 'create', 'edit'],
    services: ['view'],
    projects: ['view', 'edit'],
    proposals: ['view', 'create', 'edit'],
  },
  sub_agent: {
    dashboard: ['view'],
    applications: ['view'],
    accounts: [],
    invitations: [],
    agents: [],
    sub_agents: [],
    network: [],
    activity: [],
    settings: ['view'],
    roles: [],
    leads: ['view'],
    clients: ['view'],
    services: ['view'],
    projects: ['view', 'edit'],
    proposals: ['view'],
  },
};

export function permissionsForRole(role: Role): PermissionMatrix {
  return DEFAULT_ROLE_PERMISSIONS[role] ?? EMPTY_PERMISSIONS;
}

export function hasPermission(permissions: PermissionMatrix | undefined | null, resource: PermissionResource, action: PermissionAction): boolean {
  if (!permissions) return false;
  return (permissions[resource] || []).includes(action);
}

export type PermissionOverrides = Partial<Record<string, Partial<Record<PermissionAction, boolean>>>>;

export function applyOverrides(base: PermissionMatrix, overrides: PermissionOverrides | undefined | null): PermissionMatrix {
  const result: PermissionMatrix = { dashboard: [], applications: [], accounts: [], invitations: [], agents: [], sub_agents: [], network: [], activity: [], settings: [], roles: [], leads: [], clients: [], services: [], projects: [], proposals: [] };
  for (const resource of PERMISSION_RESOURCES) {
    const allowed = new Set<PermissionAction>(base[resource] || []);
    const resourceOverrides = overrides?.[resource];
    if (resourceOverrides) {
      for (const action of PERMISSION_ACTIONS) {
        if (action in resourceOverrides) {
          if (resourceOverrides[action]) allowed.add(action); else allowed.delete(action);
        }
      }
    }
    result[resource] = PERMISSION_ACTIONS.filter((action) => allowed.has(action));
  }
  return result;
}

export function sanitizeOverrides(overrides: PermissionOverrides | undefined | null): PermissionOverrides {
  const result: PermissionOverrides = {};
  if (!overrides) return result;
  for (const resource of PERMISSION_RESOURCES) {
    const resourceOverrides = overrides[resource];
    if (!resourceOverrides || typeof resourceOverrides !== 'object') continue;
    const entry: Partial<Record<PermissionAction, boolean>> = {};
    for (const action of PERMISSION_ACTIONS) {
      if (typeof resourceOverrides[action] === 'boolean') entry[action] = resourceOverrides[action] as boolean;
    }
    if (Object.keys(entry).length) result[resource] = entry;
  }
  return result;
}

// Sidebar entries shown only when the signed-in user has the matching permission.
export const NAV_PERMISSIONS: Array<{ href: string; resource: PermissionResource; action: PermissionAction; label: string }> = [
  { href: '/admin', resource: 'dashboard', action: 'view', label: 'Dashboard' },
  { href: '/admin/applications', resource: 'applications', action: 'view', label: 'Partner applications' },
  { href: '/admin/accounts', resource: 'accounts', action: 'view', label: 'Partner accounts' },
  { href: '/admin/invitations', resource: 'invitations', action: 'view', label: 'Activation invitations' },
  { href: '/admin/agents', resource: 'agents', action: 'view', label: 'Agents' },
  { href: '/admin/sub-agents', resource: 'sub_agents', action: 'view', label: 'Sub-Agents' },
  { href: '/admin/network', resource: 'network', action: 'view', label: 'Agent network' },
  { href: '/admin/activity', resource: 'activity', action: 'view', label: 'Activity logs' },
  { href: '/admin/settings', resource: 'settings', action: 'view', label: 'Settings' },
  { href: '/admin/leads', resource: 'leads', action: 'view', label: 'Leads' },
  { href: '/admin/clients', resource: 'clients', action: 'view', label: 'Clients' },
  { href: '/admin/services', resource: 'services', action: 'view', label: 'Services' },
  { href: '/admin/projects', resource: 'projects', action: 'view', label: 'Projects' },
  { href: '/admin/roles', resource: 'roles', action: 'view', label: 'Roles & permissions' },
];