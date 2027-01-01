// Shared contracts for the Leads & Clients and Services & Projects modules.
// Dependency-free so these types are safe in browser and server bundles.

export const LEAD_SOURCES = ['website', 'referral', 'campaign', 'manual', 'other', 'affiliate'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

// Phase 1 pipeline: 15 stages. LeadStatus and PipelineStage are the same set;
// a lead's `status` and `stage` fields always carry the same value.
export const LEAD_STATUSES = [
  'new', 'contacted', 'qualified', 'proposal_sent', 'negotiating', 'contract_pending',
  'kickoff', 'docs_received', 'under_review', 'approved', 'project_started', 'in_delivery',
  'lost', 'rejected', 'dormant',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const PIPELINE_STAGES = LEAD_STATUSES;
export type PipelineStage = LeadStatus;

export const PIPELINE_STAGE_LABELS: Record<PipelineStage, string> = {
  new: 'New', contacted: 'Contacted', qualified: 'Qualified', proposal_sent: 'Proposal Sent',
  negotiating: 'Negotiating', contract_pending: 'Contract Pending', kickoff: 'Kickoff',
  docs_received: 'Docs Received', under_review: 'Under Review', approved: 'Approved',
  project_started: 'Project Started', in_delivery: 'In Delivery', lost: 'Lost',
  rejected: 'Rejected', dormant: 'Dormant',
};

// Pre-Phase-1 stage values still present in stored documents. They are mapped
// on read and accepted (then stored mapped) on stage change / create / update:
//   proposal -> proposal_sent, won -> project_started.
export const LEGACY_LEAD_STAGE_MAP = { proposal: 'proposal_sent', won: 'project_started' } as const;
export type LegacyLeadStage = keyof typeof LEGACY_LEAD_STAGE_MAP;

export function normalizeLeadStage(value: unknown): PipelineStage | null {
  if (typeof value !== 'string') return null;
  if ((PIPELINE_STAGES as readonly string[]).includes(value)) return value as PipelineStage;
  if (value in LEGACY_LEAD_STAGE_MAP) return LEGACY_LEAD_STAGE_MAP[value as LegacyLeadStage];
  return null;
}

export const SERVICE_INTERESTS = [
  'Web Development', 'Mobile Apps', 'UI/UX Design', 'Digital Marketing', 'SEO', 'Branding',
] as const;
export type ServiceInterest = (typeof SERVICE_INTERESTS)[number];

// Derived relationship (backend rule, documented in crm-service mapLead):
//   client   - convertedClientId set, or stage project_started / in_delivery
//   prospect - stage proposal_sent..approved, or a proposal exists for the lead
//   lead     - everything else
export type LeadRelationship = 'lead' | 'prospect' | 'client';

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
  // Legacy aliases, always populated: name = "firstName lastName",
  // company = businessName, estimatedValue = estimatedBudget, status = stage.
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  businessName: string;
  website: string;
  country: string;
  source: LeadSource;
  status: LeadStatus;
  stage: PipelineStage;
  serviceInterest: string[];
  relationship: LeadRelationship;
  assignedAgentId: string | null;
  assignedSubAgentId: string | null;
  estimatedValue: number;
  estimatedBudget: number;
  currency: string;
  notes: string;
  nextFollowUpAt: string | null;
  lastActivityAt: string;
  referralCode?: string | null;
  convertedClientId?: string | null;
  salespersonId?: string | null;
  affiliateId?: string | null;
  createdAt: string;
  updatedAt: string;
  activity: LeadActivity[];
}

export type SoftLeadStatus = 'open' | 'converted';

export interface SoftLead {
  id: string;
  name: string;
  email: string;
  phone: string;
  businessName: string;
  source: string;
  note: string;
  status: SoftLeadStatus;
  convertedLeadId: string | null;
  assignedAgentId: string | null;
  assignedSubAgentId: string | null;
  ownerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CrmToday {
  followUpsDue: {
    count: number;
    items: Array<{ id: string; name: string; businessName: string; stage: PipelineStage; nextFollowUpAt: string }>;
  };
  overdueTasks: {
    count: number;
    items: Array<{ id: string; projectId: string; projectName: string; title: string; dueDate: string; status: TaskStatus }>;
  };
  staleLeads: {
    count: number;
    items: Array<{ id: string; name: string; businessName: string; stage: PipelineStage; lastActivityAt: string }>;
  };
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
  // Phase 2 list enrichment (GET /api/crm/clients).
  affiliateId?: string | null;
  projectsCount?: number;
  revenueTotal?: number;
  revenueCurrency?: string;
  revenueByCurrency?: Record<string, number>;
  relation?: ClientRelation;
}

export type ClientRelation = 'direct' | 'sub_agent' | 'affiliate';

export interface PipelineStageSummary {
  stage: PipelineStage;
  label: string;
  count: number;
  value: number;
}

export interface CrmOverview {
  // converted: stage project_started/in_delivery (incl. legacy won) or
  // convertedClientId set. conversionRate is a percentage (0-100, 1 decimal).
  // won is kept as the legacy alias of the project_started/in_delivery count.
  leads: {
    total: number; newThisMonth: number; open: number; won: number; lost: number;
    followUpsDue: number; converted: number; conversionRate: number;
  };
  clients: { total: number; active: number; inactive: number };
  projects: { total: number; active: number; completed: number; overdue: number };
  // due: open tasks due on/before end of today (includes overdue);
  // overdue: open tasks with dueDate before now. Scoped like projects.
  tasks: { due: number; overdue: number };
  recentLeads: Array<{ id: string; name: string; businessName: string; stage: PipelineStage; createdAt: string }>;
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
  leadId?: string | null;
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

// ---------------------------------------------------------------------------
// Phase 2: invoices, revenue, network, affiliates, team, salespeople,
// tasks list, bulk lead operations and overview analytics.
// ---------------------------------------------------------------------------

export const INVOICE_STATUSES = ['paid', 'pending', 'overdue', 'refunded', 'written_off'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export interface Invoice {
  id: string;
  reference: string;
  clientId: string;
  clientName: string;
  projectId: string | null;
  projectName: string;
  amount: number;
  currency: string;
  status: InvoiceStatus;
  issuedAt: string | null;
  paidAt: string | null;
  notes: string;
  ownerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RevenueWindows { today: number; week: number; month: number; allTime: number }

export interface RevenueData {
  currency: string;
  cards: RevenueWindows;
  cardsByCurrency: Record<string, RevenueWindows>;
  totalsByCurrency: Record<string, number>;
  perClient: Array<{ clientId: string; clientName: string; currency: string } & RevenueWindows>;
  commission: {
    ownEarned: number;
    overrideEarned: number;
    totalEarned: number;
    commissionPercent: number;
    currency: string;
  };
}

export interface NetworkItem {
  id: string;
  kind: 'client' | 'sub_agent' | 'affiliate';
  name: string;
  email: string;
  status: string;
  createdAt: string;
  detail: string;
}

export interface Affiliate {
  id: string;
  name: string;
  email: string;
  code: string;
  commissionPercent: number;
  notes: string;
  signups: number;
  clients: number;
  status: 'active' | 'disabled';
  ownerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TeamMember {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  joinedAt: string;
  expiresAt: string | null;
  accountId: string | null;
}

export interface Salesperson {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string;
  commissionPercent: number;
  status: string;
  leads: number;
  converted: number;
  conversionRate: number;
  joinedAt: string;
  createdAt: string;
}

export interface CrmTaskListItem {
  id: string;
  title: string;
  status: TaskStatus;
  completed: boolean;
  dueDate: string | null;
  priority: 'low' | 'medium' | 'high';
  leadId: string | null;
  leadName: string;
  projectId: string | null;
  projectName: string;
  createdAt: string;
  updatedAt: string;
}

export interface OverviewAnalytics {
  preset: string;
  currency: string;
  kpis: {
    grossRevenue: number;
    netRevenue: number;
    invoices: number;
    proposalWinRate: number;
    avgDealSize: number;
    activeClients: number;
    refunds: number;
    writeOffs: number;
    currency: string;
  };
  trend: Array<{ date: string; amount: number }>;
  breakdowns: {
    byClient: Array<{ clientId: string; name: string; amount: number; count: number }>;
    byProject: Array<{ projectId: string | null; name: string; amount: number; count: number }>;
    byStatus: Array<{ status: string; amount: number; count: number }>;
  };
}
