import { z } from 'zod';
import { PARTNERSHIP_CATEGORIES } from '../../../shared/partnership-categories.js';

const categoryIds = PARTNERSHIP_CATEGORIES.map((category) => category.id) as [string, ...string[]];

export const integrationRequestSchema = z.object({
  sourceApplicationId: z.string().regex(/^[a-f0-9]{24}$/i),
  applicationReference: z.string().regex(/^TSW-[A-F0-9]{24}$/i),
  applicantType: z.enum(['individual', 'company']),
  categoryId: z.enum(categoryIds),
  partnerModel: z.string(),
  fullName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(5),
  country: z.string().min(2),
  submittedAt: z.string().datetime(),
  emailVerified: z.boolean(),
  website: z.string().url().or(z.literal('')).optional(),
  emailVerifiedAt: z.string().optional(),
  companyName: z.string().optional(),
  jobTitle: z.string().optional(),
  companyProfile: z.record(z.string(), z.unknown()).optional(),
  individualProfile: z.record(z.string(), z.unknown()).optional(),
  acknowledgements: z.object({
    acceptsTerms: z.boolean(),
    confirmsAuthority: z.boolean(),
    acceptsPrivacy: z.boolean(),
  }),
  electronicSignature: z.object({
    method: z.literal('drawn-signature'),
    imageDataUrl: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/),
    signedAt: z.string().datetime().optional(),
  }),
  categoryData: z.record(z.string(), z.string().min(1)),
  bankDetails: z.object({
    bankName: z.string().min(1),
    accountHolder: z.string().min(1),
    accountNumber: z.string().min(1),
    currency: z.string().min(1),
    bankCountry: z.string().optional(),
    iban: z.string().regex(/^(?:[A-Z]{2}\d{2}[A-Z0-9]{11,30})?$/).optional(),
    swift: z.string().regex(/^(?:[A-Z0-9]{8}(?:[A-Z0-9]{3})?)?$/).optional(),
  }),
});
