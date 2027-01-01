import { z } from 'zod';
import { INVOICE_STATUSES, LEAD_SOURCES, LEAD_STATUSES, PROJECT_STATUSES, PROPOSAL_STATUSES, SERVICE_INTERESTS, TASK_STATUSES, normalizeLeadStage } from '../../../shared/index.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const isoDate = z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));

// Stage input accepts the 15 Phase 1 stages plus the legacy values
// (proposal -> proposal_sent, won -> project_started), stored mapped.
export const leadStageInputSchema = z
  .enum([...LEAD_STATUSES, 'proposal', 'won'] as const)
  .transform((value) => normalizeLeadStage(value)!);

const websiteField = z.string().trim().max(300).regex(/^\S*$/, 'Website must not contain spaces.').default('');

const leadBaseSchema = z.object({
  // Legacy name/company/estimatedValue stay accepted; the Phase 1 fields
  // (firstName/lastName/businessName/estimatedBudget) take precedence.
  name: z.string().trim().min(2).max(160).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().email().max(254).toLowerCase(),
  phone: z.string().trim().max(40).default(''),
  company: z.string().trim().max(180).default(''),
  businessName: z.string().trim().max(180).default(''),
  website: websiteField,
  country: z.string().trim().max(80).default(''),
  serviceInterest: z.array(z.enum(SERVICE_INTERESTS)).max(SERVICE_INTERESTS.length).default([]),
  source: z.enum(LEAD_SOURCES).default('manual'),
  status: leadStageInputSchema.default('new'),
  stage: leadStageInputSchema.optional(),
  assignedAgentId: objectId.nullish(),
  assignedSubAgentId: objectId.nullish(),
  salespersonId: objectId.nullish(),
  estimatedValue: z.number().min(0).max(1_000_000_000).optional(),
  estimatedBudget: z.number().min(0).max(1_000_000_000).optional(),
  currency: z.string().trim().length(3).toUpperCase().default('USD'),
  notes: z.string().trim().max(4000).default(''),
  nextFollowUpAt: isoDate.nullish(),
}).strict();

export const leadCreateSchema = leadBaseSchema.superRefine((value, ctx) => {
  if (!value.name && !(value.firstName && value.lastName)) {
    ctx.addIssue({ code: 'custom', path: ['firstName'], message: 'Enter first and last name (or a full name).' });
  }
});

// Explicit optional fields with NO defaults: zod .partial() keeps create-time
// defaults, which would wipe phone/notes/stage on a partial PATCH.
export const leadUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().email().max(254).toLowerCase().optional(),
  phone: z.string().trim().max(40).optional(),
  company: z.string().trim().max(180).optional(),
  businessName: z.string().trim().max(180).optional(),
  website: z.string().trim().max(300).regex(/^\S*$/, 'Website must not contain spaces.').optional(),
  country: z.string().trim().max(80).optional(),
  serviceInterest: z.array(z.enum(SERVICE_INTERESTS)).max(SERVICE_INTERESTS.length).optional(),
  source: z.enum(LEAD_SOURCES).optional(),
  status: leadStageInputSchema.optional(),
  stage: leadStageInputSchema.optional(),
  pipelineStage: leadStageInputSchema.optional(),
  assignedAgentId: objectId.nullish(),
  assignedSubAgentId: objectId.nullish(),
  salespersonId: objectId.nullish(),
  estimatedValue: z.number().min(0).max(1_000_000_000).optional(),
  estimatedBudget: z.number().min(0).max(1_000_000_000).optional(),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  notes: z.string().trim().max(4000).optional(),
  nextFollowUpAt: isoDate.nullish(),
}).strict();

// PATCH /leads/:id/stage { stage } (Phase 1) and the legacy
// POST /leads/:id/stage { from, to } both land here.
export const leadStageChangeSchema = z.object({
  stage: leadStageInputSchema.optional(),
  to: leadStageInputSchema.optional(),
  status: leadStageInputSchema.optional(),
  from: z.string().trim().max(40).optional(),
}).strict().superRefine((value, ctx) => {
  if (!value.stage && !value.to && !value.status) {
    ctx.addIssue({ code: 'custom', path: ['stage'], message: 'Choose a stage.' });
  }
}).transform((value) => ({ stage: (value.stage || value.to || value.status)! }));

// CSV import: header row firstName,lastName,businessName,email,phone,website,
// country,estimatedBudget,notes. Size-capped here and by the route body limit.
export const leadImportSchema = z.object({
  csv: z.string().min(1).max(400_000),
}).strict();

export const softLeadCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254).toLowerCase().optional().or(z.literal('')),
  phone: z.string().trim().max(40).default(''),
  businessName: z.string().trim().max(180).default(''),
  source: z.string().trim().max(60).default('manual'),
  note: z.string().trim().max(2000).default(''),
}).strict().superRefine((value, ctx) => {
  if (!value.email && !value.phone) {
    ctx.addIssue({ code: 'custom', path: ['email'], message: 'Enter an email or a phone number.' });
  }
});

// Omitted fields keep their current value, so a salesperson-only assignment
// ({ salespersonId }) works; at least one field must be present.
export const leadAssignmentSchema = z.object({
  assignedAgentId: objectId.nullable().optional(),
  assignedSubAgentId: objectId.nullable().optional(),
  salespersonId: objectId.nullable().optional(),
}).strict().superRefine((value, ctx) => {
  if (value.assignedAgentId === undefined && value.assignedSubAgentId === undefined
    && value.salespersonId === undefined) {
    ctx.addIssue({ code: 'custom', path: ['assignedAgentId'], message: 'Choose an assignee.' });
  }
});

export const followUpSchema = z.object({
  dueAt: isoDate,
  note: z.string().trim().max(1000).default(''),
}).strict();

export const clientCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254).toLowerCase(),
  phone: z.string().trim().max(40).default(''),
  company: z.string().trim().max(180).default(''),
  country: z.string().trim().max(80).default(''),
  address: z.string().trim().max(400).default(''),
  source: z.enum(LEAD_SOURCES).default('manual'),
  status: z.enum(['active', 'inactive']).default('active'),
  assignedAgentId: objectId.nullish(),
  assignedSubAgentId: objectId.nullish(),
  notes: z.string().trim().max(4000).default(''),
}).strict();

export const clientUpdateSchema = clientCreateSchema.partial().strict();

// Legacy name kept for compatibility; accepts { from, to } and { stage }.
export const pipelineStageSchema = leadStageChangeSchema;

export const serviceCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).default(''),
  category: z.string().trim().min(2).max(80).default('General'),
  pricingModel: z.enum(['fixed', 'hourly', 'monthly', 'custom']).default('fixed'),
  price: z.number().min(0).max(1_000_000_000).default(0),
  currency: z.string().trim().length(3).toUpperCase().default('USD'),
  status: z.enum(['active', 'inactive']).default('active'),
}).strict();

export const serviceUpdateSchema = serviceCreateSchema.partial().strict();

export const milestoneSchema = z.object({
  id: objectId.optional(),
  name: z.string().trim().min(2).max(160),
  dueDate: isoDate.nullish(),
  status: z.enum(['pending', 'in_progress', 'completed']).default('pending'),
  progress: z.number().int().min(0).max(100).default(0),
}).strict();

// Phase 2: a task may link to a lead, a project, both, or neither.
// 'completed'/'open' are accepted aliases for done/todo.
export const taskStatusInputSchema = z
  .enum([...TASK_STATUSES, 'completed', 'open'] as const)
  .transform((value) => (value === 'completed' ? 'done' : value === 'open' ? 'todo' : value));

export const taskCreateSchema = z.object({
  projectId: objectId.nullish(),
  leadId: objectId.nullish(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).default(''),
  status: taskStatusInputSchema.default('todo'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  assigneeId: objectId.nullish(),
  dueDate: isoDate.nullish(),
}).strict();

export const taskUpdateSchema = z.object({
  projectId: objectId.nullish(),
  leadId: objectId.nullish(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  status: taskStatusInputSchema.optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  assigneeId: objectId.nullish(),
  dueDate: isoDate.nullish(),
}).strict();

export const projectCreateSchema = z.object({
  name: z.string().trim().min(2).max(180),
  clientId: objectId,
  serviceIds: z.array(objectId).max(50).default([]),
  description: z.string().trim().max(4000).default(''),
  status: z.enum(PROJECT_STATUSES).default('planning'),
  progress: z.number().int().min(0).max(100).default(0),
  startDate: isoDate.nullish(),
  endDate: isoDate.nullish(),
  assignedAgentId: objectId.nullish(),
  assignedSubAgentId: objectId.nullish(),
  milestones: z.array(milestoneSchema).max(50).default([]),
}).strict();

export const projectUpdateSchema = projectCreateSchema.omit({ clientId: true }).partial().strict();

export const proposalCreateSchema = z.object({
  title: z.string().trim().min(2).max(180),
  leadId: objectId.nullish(),
  clientId: objectId.nullish(),
  projectName: z.string().trim().max(180).default(''),
  description: z.string().trim().max(4000).default(''),
  amount: z.number().min(0).max(1_000_000_000).default(0),
  currency: z.string().trim().length(3).toUpperCase().default('USD'),
  status: z.enum(PROPOSAL_STATUSES).default('draft'),
  validUntil: isoDate.nullish(),
  assignedAgentId: objectId.nullish(),
  assignedSubAgentId: objectId.nullish(),
  internalNotes: z.string().trim().max(4000).default(''),
}).strict();

export const proposalUpdateSchema = proposalCreateSchema.partial().strict();

export const listQuerySchema = z.object({
  q: z.string().trim().max(160).default('').or(z.literal(undefined)),
  search: z.string().trim().max(160).default('').or(z.literal(undefined)),
  status: z.string().trim().max(40).default('').or(z.literal(undefined)),
  source: z.string().trim().max(40).default('').or(z.literal(undefined)),
  stage: z.string().trim().max(40).default('').or(z.literal(undefined)),
  country: z.string().trim().max(80).default('').or(z.literal(undefined)),
  dateFrom: z.string().trim().max(40).default('').or(z.literal(undefined)),
  dateTo: z.string().trim().max(40).default('').or(z.literal(undefined)),
  clientId: z.string().trim().max(24).default('').or(z.literal(undefined)),
  agentId: z.string().trim().max(24).default('').or(z.literal(undefined)),
  page: z.coerce.number().int().min(1).max(10000).default(1).or(z.literal(undefined)),
  limit: z.coerce.number().int().min(1).max(100).default(20).or(z.literal(undefined)),
  relation: z.enum(['all', 'direct', 'sub_agent', 'affiliate']).default('all').or(z.literal(undefined)),
}).strict();

// ---------------------------------------------------------------------------
// Phase 2 schemas
// ---------------------------------------------------------------------------

const moneyAmount = z.number().positive().max(1_000_000_000);
const currencyCode = z.string().trim().length(3).regex(/^[A-Za-z]{3}$/).toUpperCase();
const percent = z.number().min(0).max(100);

export const invoiceCreateSchema = z.object({
  clientId: objectId,
  projectId: objectId.nullish(),
  amount: moneyAmount,
  currency: currencyCode.default('USD'),
  status: z.enum(INVOICE_STATUSES).default('pending'),
  issuedAt: isoDate.nullish(),
  paidAt: isoDate.nullish(),
  notes: z.string().trim().max(4000).default(''),
}).strict();

export const invoiceUpdateSchema = z.object({
  status: z.enum(INVOICE_STATUSES).optional(),
  paidAt: isoDate.nullish(),
  amount: moneyAmount.optional(),
  notes: z.string().trim().max(4000).optional(),
  currency: currencyCode.optional(),
  issuedAt: isoDate.nullish(),
  projectId: objectId.nullish(),
}).strict();

export const affiliateCreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(254).toLowerCase().optional().or(z.literal('')),
  commissionPercent: percent.default(10),
  notes: z.string().trim().max(4000).default(''),
}).strict();

export const affiliateUpdateSchema = z.object({
  status: z.enum(['active', 'disabled']).optional(),
  name: z.string().trim().min(1).max(160).optional(),
  email: z.string().trim().email().max(254).toLowerCase().optional().or(z.literal('')),
  commissionPercent: percent.optional(),
  notes: z.string().trim().max(4000).optional(),
}).strict();

// Contract roles (Admin/Manager/Member/Viewer) plus the labels the Phase 2
// frontend sends (salesperson/manager/support/admin). Stored as sent.
export const TEAM_ROLES = [
  'Admin', 'Manager', 'Member', 'Viewer',
  'admin', 'manager', 'member', 'viewer', 'salesperson', 'support',
] as const;

export const teamInviteSchema = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  role: z.enum(TEAM_ROLES).default('Member'),
  name: z.string().trim().max(160).optional(),
}).strict();

export const salespersonCreateSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().max(80).default(''),
  email: z.string().trim().email().max(254).toLowerCase(),
  phone: z.string().trim().max(40).default(''),
  commissionPercent: percent.default(0),
  status: z.enum(['active', 'inactive', 'disabled']).default('active'),
}).strict();

export const salespersonUpdateSchema = z.object({
  status: z.enum(['active', 'inactive', 'disabled']).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().max(80).optional(),
  email: z.string().trim().email().max(254).toLowerCase().optional(),
  phone: z.string().trim().max(40).optional(),
  commissionPercent: percent.optional(),
}).strict();

// Contract actions plus the Phase 2 frontend aliases, normalized here:
// update_stage -> stage, assign -> assign_salesperson, send_email -> email.
export const bulkLeadsSchema = z.object({
  action: z.enum(['stage', 'assign_salesperson', 'export', 'email', 'update_stage', 'assign', 'send_email'])
    .transform((value) => (value === 'update_stage' ? 'stage'
      : value === 'assign' ? 'assign_salesperson'
        : value === 'send_email' ? 'email' : value)),
  leadIds: z.array(objectId).min(1).max(500),
  stage: leadStageInputSchema.optional(),
  salespersonId: objectId.nullable().optional(),
  subject: z.string().trim().min(1).max(300).optional(),
  message: z.string().trim().min(1).max(10000).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.action === 'stage' && !value.stage) {
    ctx.addIssue({ code: 'custom', path: ['stage'], message: 'Choose a stage.' });
  }
  if (value.action === 'assign_salesperson' && value.salespersonId === undefined) {
    ctx.addIssue({ code: 'custom', path: ['salespersonId'], message: 'Choose a salesperson.' });
  }
  if (value.action === 'email' && (!value.subject || !value.message)) {
    ctx.addIssue({ code: 'custom', path: ['subject'], message: 'Enter an email subject and message.' });
  }
});
