import { z } from 'zod';
import { LEAD_SOURCES, LEAD_STATUSES, PROJECT_STATUSES, PROPOSAL_STATUSES, TASK_STATUSES } from '../../../shared/index.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const isoDate = z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));

export const leadCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254).toLowerCase(),
  phone: z.string().trim().max(40).default(''),
  company: z.string().trim().max(180).default(''),
  country: z.string().trim().max(80).default(''),
  source: z.enum(LEAD_SOURCES).default('manual'),
  status: z.enum(LEAD_STATUSES).default('new'),
  assignedAgentId: objectId.nullish(),
  assignedSubAgentId: objectId.nullish(),
  estimatedValue: z.number().min(0).max(1_000_000_000).default(0),
  currency: z.string().trim().length(3).toUpperCase().default('USD'),
  notes: z.string().trim().max(4000).default(''),
  nextFollowUpAt: isoDate.nullish(),
}).strict();

export const leadUpdateSchema = leadCreateSchema.partial().extend({
  pipelineStage: z.enum(LEAD_STATUSES).optional(),
}).strict();

export const leadAssignmentSchema = z.object({
  assignedAgentId: objectId.nullable(),
  assignedSubAgentId: objectId.nullable().default(null),
}).strict();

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

export const pipelineStageSchema = z.object({
  from: z.enum(LEAD_STATUSES),
  to: z.enum(LEAD_STATUSES),
}).strict();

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

export const taskCreateSchema = z.object({
  projectId: objectId,
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).default(''),
  status: z.enum(TASK_STATUSES).default('todo'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  assigneeId: objectId.nullish(),
  dueDate: isoDate.nullish(),
}).strict();

export const taskUpdateSchema = taskCreateSchema.omit({ projectId: true }).partial().strict();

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
  status: z.string().trim().max(40).default('').or(z.literal(undefined)),
  source: z.string().trim().max(40).default('').or(z.literal(undefined)),
  stage: z.string().trim().max(40).default('').or(z.literal(undefined)),
  clientId: z.string().trim().max(24).default('').or(z.literal(undefined)),
  agentId: z.string().trim().max(24).default('').or(z.literal(undefined)),
  page: z.coerce.number().int().min(1).max(10000).default(1).or(z.literal(undefined)),
  limit: z.coerce.number().int().min(1).max(100).default(20).or(z.literal(undefined)),
}).strict();
