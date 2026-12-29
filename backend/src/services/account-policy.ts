export const ACCOUNT_ROLES = ['agent', 'sub_agent'] as const;
export type AccountRole = typeof ACCOUNT_ROLES[number];
export const ACCOUNT_STATUSES = ['pending_activation', 'active', 'suspended', 'disabled'] as const;
export type AccountStatus = typeof ACCOUNT_STATUSES[number];
export const ACCOUNT_TRANSITIONS: Record<AccountStatus, ReadonlySet<AccountStatus>> = {
  pending_activation: new Set(['pending_activation', 'active', 'suspended', 'disabled']),
  active: new Set(['active', 'suspended', 'disabled']),
  suspended: new Set(['suspended', 'active', 'disabled']),
  disabled: new Set(['disabled', 'active']),
};
export function canTransitionAccountStatus(from: string, to: string): to is AccountStatus { return ACCOUNT_TRANSITIONS[from as AccountStatus]?.has(to as AccountStatus) === true; }
export function requiresStatusReason(status: string) { return status === 'suspended' || status === 'disabled'; }
