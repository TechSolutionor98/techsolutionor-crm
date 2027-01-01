import { z } from 'zod';
import { COMPENSATION_MODELS, PARTNERSHIP_CATEGORIES } from '../../../shared/index.js';

const categoryIds = PARTNERSHIP_CATEGORIES.map((category) => category.id) as [string, ...string[]];

export const partnerSubAgentCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254).toLowerCase(),
  applicantType: z.enum(['individual', 'company']),
  partnershipCategory: z.enum(categoryIds),
  compensationModel: z.enum(COMPENSATION_MODELS).optional(),
  commissionPercent: z.number().min(0).max(100).optional(),
}).strict();

export const partnerProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160),
}).strict();

export const partnerStatusUpdateSchema = z.object({
  status: z.enum(['active', 'suspended', 'disabled']),
  reason: z.string().trim().min(3).max(1000).optional(),
}).strict();

export const partnerPermissionUpdateSchema = z.object({
  permissions: z.record(z.string(), z.record(z.string(), z.boolean())),
}).strict();

export const partnerInvitationCreateSchema = z.object({
  accountId: z.string().regex(/^[a-f\d]{24}$/i),
}).strict();

export const partnerSessionRevokeSchema = z.object({
  sessionId: z.string().regex(/^[a-f\d]{24}$/i),
}).strict();
