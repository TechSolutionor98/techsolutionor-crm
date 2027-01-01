import { z } from 'zod';
import { SERVICE_INTERESTS } from '../../../shared/index.js';

// Strict public referral intake schemas. No source/status/assignment fields
// are accepted from the public: attribution comes only from the referral
// code in the URL.
const websiteField = z.string().trim().max(300).regex(/^\S*$/, 'Website must not contain spaces.').default('');

export const publicReferralLeadSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  businessName: z.string().trim().max(180).default(''),
  email: z.string().trim().email().max(254).toLowerCase(),
  phone: z.string().trim().max(40).default(''),
  website: websiteField,
  country: z.string().trim().max(80).default(''),
  serviceInterest: z.array(z.enum(SERVICE_INTERESTS)).max(SERVICE_INTERESTS.length).default([]),
  estimatedBudget: z.number().min(0).max(1_000_000_000).optional(),
  notes: z.string().trim().max(4000).default(''),
}).strict();

export const publicReferralSubAgentSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254).toLowerCase(),
  phone: z.string().trim().max(40).default(''),
  businessName: z.string().trim().max(180).default(''),
  notes: z.string().trim().max(2000).default(''),
}).strict();
