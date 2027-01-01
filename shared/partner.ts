// Shared partner-domain contracts for Agent and Sub-Agent workspaces.
import type { PermissionMatrix } from './rbac.js';

export type PartnerRole = 'agent' | 'sub_agent';
export type PartnerStatus = 'pending_activation' | 'active' | 'suspended' | 'disabled';

// Referral compensation model stored on every partner account.
// commissionPercent is 0-100 (default 50); its meaning depends on the model.
export const COMPENSATION_MODELS = ['revenue_share', 'flat_fee', 'basis_points', 'hybrid'] as const;
export type CompensationModel = (typeof COMPENSATION_MODELS)[number];

export interface PartnerReferral {
  code: string;
  referralCode: string;
  clientPath: string;
  subAgentPath: string;
  compensationModel: CompensationModel;
  commissionPercent: number;
}

export interface PartnerProfile {
  id: string;
  name: string;
  email: string;
  role: PartnerRole;
  status: PartnerStatus;
  accountReference?: string;
  referralCode?: string | null;
  compensationModel?: CompensationModel;
  commissionPercent?: number;
  parentAgent?: { id: string; name: string; reference: string } | null;
  permissions: PermissionMatrix;
}

export interface PartnerSubAgent {
  id: string;
  accountReference: string;
  name: string;
  email: string;
  status: PartnerStatus;
  referralCode?: string | null;
  compensationModel?: CompensationModel;
  commissionPercent?: number;
  createdAt?: string | null;
  permissions?: PermissionMatrix;
}

export interface PartnerOverview {
  metrics: {
    subAgents: number;
    activeSubAgents: number;
    suspendedSubAgents: number;
    pendingSubAgents: number;
    applications: number;
    pendingApplications: number;
    recentActivity: number;
  };
  subAgents: PartnerSubAgent[];
  recentApplications: Array<{ id: string; reference: string; applicantName: string; companyName: string; categoryLabel: string; statusLabel: string; submittedAt: string | null }>;
  recentActivity: Array<{ id: string; action: string; target: string; createdAt: string | null }>;
  generatedAt: string;
}

export interface PartnerApplicationList {
  items: Array<Record<string, unknown>>;
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export interface PartnerActivityList {
  items: Array<{ id: string; action: string; target: string; details?: Record<string, unknown>; createdAt: string | null }>;
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export interface PartnerSettings {
  profile: { id: string; name: string; email: string; role: PartnerRole; accountReference?: string };
  sessions: Array<{ id: string; current: boolean; createdAt: string | null; lastUsedAt: string | null; expiresAt: string | null; device: string }>;
  configuration: { invitationMode: string; passwordChangesRequireCurrentPassword: boolean };
}
