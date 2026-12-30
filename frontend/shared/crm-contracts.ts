// Shared contracts for the Leads & Clients and Services & Projects modules.
// Dependency-free so these types are safe in browser and server bundles.

export const LEAD_SOURCES = ['website', 'referral', 'campaign', 'manual', 'other'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const PIPELINE_STAGES = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const PIPELINE_STAGE_LABELS: Record<PipelineStage, string> = {
  new: 'New', contacted: 'Contacted', qualified: 'Qualified', proposal: 'Proposal', won: 'Won', lost: 'Lost',
};

export const TASK_STATUSES = ['todo', 'in_progress', 'blocked', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PROPOSAL_STATUSES = ['draft', 'sent', 'accepted', 'rejected'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const PROJECT_STATUSES = ['planning', 'active', 'on_hold', 'completed', 'cancelled'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const MILESTONE_STATUSES = ['pending', 'in_progress', 'completed'] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export interface LeadContact {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  country?: string;
}

export interface Lead {
  id: string;
  reference: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  country: string;
  source: LeadSource;
  status: LeadStatus;
  assignedAgentId: string | null;
  assignedSubAgentId: string | null;
  estimatedValue: number;
  currency: string;
  notes: string;
  nextFollowUpAt: string | null;
  createdAt: string;
  updatedAt: string;
  activity: LeadActivity[];
}

export interface LeadActivity {
  id: string;
  type: 'created' | 'updated' | 'status' | 'assignment' | 'follow_up' | 'note' | 'converted';
  message: string;
  actorId: string;
  actorName: string;
  createdAt: string;
  dueAt?: string;
}

export interface ClientContact {
  name: string;
  email: string;
  phone: string;
  company: string;
  country: string;
  address: string;
}

export interface Client {
  id: string;
  reference: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  country: string;
  address: string;
  source: LeadSource;
  status: 'active' | 'inactive';
  assignedAgentId: string | null;
  assignedSubAgentId: string | null;
  notes: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PipelineStageSummary {
  stage: PipelineStage;
  label: string;
  count: number;
  value: number;
}

export interface CrmOverview {
  leads: { total: number; newThisMonth: number; open: number; won: number; lost: number; followUpsDue: number };
  clients: { total: number; active: number; inactive: number };
  projects: { total: number; active: number; completed: number; overdue: number };
  pipeline: PipelineStageSummary[];
  upcomingFollowUps: Array<{ id: string; name: string; nextFollowUpAt: string; assignedAgentId: string | null; assignedSubAgentId: string | null }>;
}

export interface ServiceCatalogItem {
  id: string;
  name: string;
  description: string;
  category: string;
  pricingModel: 'fixed' | 'hourly' | 'monthly' | 'custom';
  price: number;
  currency: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMilestone {
  id: string;
  name: string;
  dueDate: string | null;
  status: MilestoneStatus;
  progress: number;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: 'low' | 'medium' | 'high';
  assigneeId: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  reference: string;
  name: string;
  clientId: string;
  clientName: string;
  serviceIds: string[];
  description: string;
  status: ProjectStatus;
  progress: number;
  startDate: string | null;
  endDate: string | null;
  assignedAgentId: string | null;
  assignedSubAgentId: string | null;
  milestones: ProjectMilestone[];
  tasks: ProjectTask[];
  createdAt: string;
  updatedAt: string;
}

export interface Proposal {
  id: string;
  reference: string;
  title: string;
  leadId: string | null;
  clientId: string | null;
  projectName: string;
  description: string;
  amount: number;
  currency: string;
  status: ProposalStatus;
  validUntil: string | null;
  assignedAgentId: string | null;
  assignedSubAgentId: string | null;
  internalNotes: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}
