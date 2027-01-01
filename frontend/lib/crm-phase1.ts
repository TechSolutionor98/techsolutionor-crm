// Phase 1 CRM frontend-local contracts.
//
// The backend/shared contracts are being extended in parallel (15 lead stages,
// soft leads, today, referral). These types live in the frontend so the UI can
// code against the agreed Phase 1 contract without editing shared/**. Fields
// that older payloads may not carry are optional and every consumer must
// render a sensible fallback instead of assuming they exist.

export const LEAD_STAGES = [
  { id: 'new', label: 'New' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'qualified', label: 'Qualified' },
  { id: 'proposal_sent', label: 'Proposal Sent' },
  { id: 'negotiating', label: 'Negotiating' },
  { id: 'contract_pending', label: 'Contract Pending' },
  { id: 'kickoff', label: 'Kickoff' },
  { id: 'docs_received', label: 'Docs Received' },
  { id: 'under_review', label: 'Under Review' },
  { id: 'approved', label: 'Approved' },
  { id: 'project_started', label: 'Project Started' },
  { id: 'in_delivery', label: 'In Delivery' },
  { id: 'lost', label: 'Lost' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'dormant', label: 'Dormant' },
] as const;

export type LeadStageId = (typeof LEAD_STAGES)[number]['id'];

export const LEAD_STAGE_LABELS: Record<string, string> = Object.fromEntries(
  LEAD_STAGES.map((stage) => [stage.id, stage.label]),
);

export function stageLabel(status: string | undefined | null): string {
  if (!status) return 'New';
  return LEAD_STAGE_LABELS[status] ?? status.replaceAll('_', ' ');
}

export const SERVICE_INTERESTS = [
  'Web Development',
  'Mobile Apps',
  'UI/UX Design',
  'Digital Marketing',
  'SEO',
  'Branding',
] as const;

export const COUNTRIES = [
  'United Kingdom', 'United States', 'Canada', 'Australia', 'Ireland', 'Germany',
  'France', 'Netherlands', 'Spain', 'Italy', 'Portugal', 'Belgium', 'Switzerland',
  'Austria', 'Sweden', 'Norway', 'Denmark', 'Finland', 'Poland', 'United Arab Emirates',
  'Saudi Arabia', 'Qatar', 'Kuwait', 'Pakistan', 'India', 'Bangladesh', 'Sri Lanka',
  'Nepal', 'China', 'Japan', 'Singapore', 'Malaysia', 'Indonesia', 'Philippines',
  'Vietnam', 'Thailand', 'South Africa', 'Nigeria', 'Kenya', 'Egypt', 'Turkey',
  'Brazil', 'Mexico', 'Argentina', 'Chile', 'Colombia', 'New Zealand', 'Other',
] as const;

export const COMPENSATION_MODELS = [
  { id: 'revenue_share', label: 'Revenue Share' },
  { id: 'flat_fee', label: 'Flat Fee Per Client' },
  { id: 'basis_points', label: 'Basis Points' },
  { id: 'hybrid', label: 'Hybrid' },
] as const;

export function compensationLabel(model: string | undefined | null): string {
  if (!model) return '';
  if (model === 'flat_fee_per_client') return 'Flat Fee Per Client';
  return COMPENSATION_MODELS.find((item) => item.id === model)?.label ?? model.replaceAll('_', ' ');
}

export interface LeadRecord {
  id: string;
  reference?: string;
  name: string;
  firstName?: string;
  lastName?: string;
  businessName?: string;
  email: string;
  phone?: string;
  company?: string;
  country?: string;
  website?: string;
  serviceInterest?: string[];
  estimatedBudget?: number | string | null;
  estimatedValue?: number;
  currency?: string;
  source?: string;
  status: string;
  stage?: string;
  relationship?: string;
  assignedAgentId?: string | null;
  assignedSubAgentId?: string | null;
  notes?: string;
  nextFollowUpAt?: string | null;
  lastActivityAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  activity?: Array<{ id: string; type?: string; message: string; actorName?: string; createdAt?: string }>;
}

export function leadBusiness(lead: LeadRecord): string {
  return lead.businessName || lead.company || '';
}

export interface SoftLead {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  businessName?: string;
  source?: string;
  note?: string;
  status: string; // 'open' | 'converted' (backend-owned vocabulary)
  convertedLeadId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SoftLeadList {
  items: SoftLead[];
  total: number;
  stats?: { total: number; converted: number; conversionRate: number };
}

export interface TodayItem {
  id: string;
  name?: string;
  title?: string;
  reference?: string;
  businessName?: string;
  company?: string;
  status?: string;
  stage?: string;
  projectName?: string;
  dueDate?: string | null;
  dueAt?: string | null;
  nextFollowUpAt?: string | null;
  lastActivityAt?: string | null;
  createdAt?: string;
  projectId?: string;
  leadId?: string;
  [key: string]: unknown;
}

export interface TodayData {
  followUpsDue: { count: number; items: TodayItem[] };
  overdueTasks: { count: number; items: TodayItem[] };
  staleLeads: { count: number; items: TodayItem[] };
}

export interface PipelineSummary {
  stage: string;
  label?: string;
  count: number;
  value?: number;
}

export interface CrmOverviewPhase1 {
  leads: {
    total: number;
    newThisMonth?: number;
    open?: number;
    won?: number;
    lost?: number;
    followUpsDue?: number;
    converted?: number;
    conversionRate?: number;
  };
  clients: { total: number; active: number; inactive?: number };
  projects?: { total: number; active: number; completed?: number; overdue?: number };
  tasks?: { due: number; overdue: number };
  pipeline: PipelineSummary[];
  recentLeads?: LeadRecord[];
  upcomingFollowUps?: Array<{ id: string; name: string; nextFollowUpAt: string }>;
}

export interface ReferralInfo {
  code: string;
  referralCode?: string;
  clientPath: string;
  subAgentPath: string;
  compensationModel?: string | null;
  commissionPercent?: number | null;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function daysSince(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return null;
  return Math.max(0, Math.floor((Date.now() - time) / 86_400_000));
}

export function ageLabel(value: string | null | undefined): string {
  const days = daysSince(value);
  if (days === null) return '';
  if (days === 0) return 'today';
  if (days === 1) return '1 day in stage';
  return `${days} days in stage`;
}

/** Conversion rate may arrive as 0–1 or 0–100; normalise for display. */
/** Overview conversionRate is a 0-100 percentage; soft-lead rate scale is
 *  not pinned in the contract, so 'auto' also accepts a 0-1 fraction. */
export function formatRate(rate: number | undefined | null, scale: 'percent' | 'auto' = 'auto'): string {
  if (rate === undefined || rate === null || Number.isNaN(rate)) return '—';
  const percent = scale === 'auto' && rate <= 1 ? rate * 100 : rate;
  return `${percent.toFixed(percent % 1 === 0 ? 0 : 1)}%`;
}
